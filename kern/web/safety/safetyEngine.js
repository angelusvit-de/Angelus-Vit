/* Angelus Vit – Sicherheitsengine für den Schutzcheck (Ampel ROT / GELB / GRÜN)
 *
 * Deterministisch: Die Stufe entsteht ausschließlich aus dem versionierten
 * Regelkatalog (rulesCatalog.json). Texterkennung liefert nur Text, den die
 * Engine prüft; eine unsichere Erkennung macht die Ampel höchstens strenger,
 * nie milder.
 *
 * Fail-Safe: Grün ("Keine Warnzeichen erkannt") nur, wenn das Produkt erkannt
 * ist, Zutaten vorliegen, der Rückrufabgleich erfolgreich und aktuell war, ein
 * gültiges Datum vorliegt und keine Regel Gelb oder Rot auslöst. Sonst
 * mindestens Gelb.
 *
 * Datenschutz: Läuft vollständig im Browser. Gewählte Personengruppen
 * werden nie an den Server geschickt. Medikamente werden nicht abgefragt.
 *
 * Läuft im Browser (window.SafetyEngine) und in Node-Tests (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SafetyEngine = factory();
})(this, function () {
  'use strict';

  var RANG = { info: 1, yellow: 2, red: 3 };
  var DOMAENEN = {
    S: 'Rückruf und Verpackung',
    A: 'Tierische Rohware',
    B: 'Pflanzliche Keime, Schimmel, Toxine',
    C: 'Verarbeitung, Verpackung, Theke',
    D: 'Alkohol, Koffein, Schadstoffe',
    E: 'Pflanzenstoffe, Mineralien, Lebendkulturen',
    F: 'Datum und Kühlkette',
    Q: 'Datenlage'
  };
  var KOHORTEN = ['chemo_neutropenia', 'transplant_immunosupp', 'biologics_autoimmune',
                  'hiv_primary_immunodef', 'pregnancy_lactation', 'elderly_frail'];
  var OCR_MINDEST_ZUVERSICHT = 0.8;
  var regexCache = {};

  function rx(muster) {
    if (!regexCache[muster]) regexCache[muster] = new RegExp(muster, 'giu');
    regexCache[muster].lastIndex = 0;
    return regexCache[muster];
  }

  function klein(s) { return String(s || '').toLowerCase(); }
  function liste(x) { return Array.isArray(x) ? x : (x ? [x] : []); }

  /* Negationen durch Leerzeichen gleicher Länge ersetzen: So bleiben die
   * Positionen erhalten und matchedText stammt exakt aus dem Original. */
  function ausblenden(text, muster) {
    var t = text;
    liste(muster).forEach(function (m) {
      t = t.replace(rx(m), function (treffer) { return new Array(treffer.length + 1).join(' '); });
    });
    return t;
  }

  function stufeMax(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return RANG[a] >= RANG[b] ? a : b;
  }

  // ------------------------------------------------------------ Datum
  function zwei(n) { return (n < 10 ? '0' : '') + n; }

  function datumLesen(text) {
    var t = String(text || '');
    var m = t.match(/(\d{1,2})\s?[.\/\-]\s?(\d{1,2})\s?[.\/\-]\s?(\d{4}|\d{2})(?!\d)/);
    if (m) {
      var j = +m[3]; if (m[3].length === 2) j += 2000;
      var d = new Date(j, +m[2] - 1, +m[1]);
      if (d.getMonth() === +m[2] - 1 && d.getDate() === +m[1]) {
        return { date: d, text: zwei(+m[1]) + '.' + zwei(+m[2]) + '.' + j, roh: m[0] };
      }
    }
    m = t.match(/(?:^|[^\d.\/])(\d{1,2})\s?[.\/]\s?(20\d{2})(?!\d)/);
    if (m && +m[1] >= 1 && +m[1] <= 12) {
      // Monat/Jahr: gilt bis zum Monatsende
      return { date: new Date(+m[2], +m[1], 0), text: zwei(+m[1]) + '.' + m[2], roh: m[0].trim() };
    }
    return null;
  }

  function datumsArt(text) {
    var t = klein(text);
    if (/zu\s+verbrauchen|verbrauchsdatum|verbr\.\s*bis/.test(t)) return 'use_by';
    return 'best_before';
  }

  function tageBis(datum, jetzt) {
    var a = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
    var b = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate());
    return Math.round((b - a) / 86400000);
  }

  // ------------------------------------------------------------ Temperatur
  /* Höchste angegebene Lagertemperatur (nur plausible Kühlwerte 0–15 °C). */
  function lagerTemperatur(text) {
    var t = String(text || ''), re = /([+-]?\s?\d{1,2})(?:[,.]\d)?\s*°\s*c/gi, m, max = null, roh = null;
    while ((m = re.exec(t)) !== null) {
      var w = parseInt(m[1].replace(/\s/g, ''), 10);
      if (w < 0 || w > 15) continue;
      if (max === null || w > max) { max = w; roh = m[0]; }
    }
    return max === null ? null : { max: max, roh: roh };
  }

  // ------------------------------------------------------------ Kohorten
  function aktiveKohorten(eingabe) {
    var k = liste(eingabe).filter(function (x) { return KOHORTEN.indexOf(x) !== -1 || x === 'infant_household'; });
    var nurSaeugling = k.length === 1 && k[0] === 'infant_household';
    // Ohne Auswahl (oder nur "Säugling") gilt: alle Gruppen, strengste Stufe.
    if (!k.length || nurSaeugling) return { liste: KOHORTEN.concat(nurSaeugling ? ['infant_household'] : []), strikt: true };
    return { liste: k, strikt: false };
  }

  // Nur nach Personengruppe. Medikamente werden bewusst nicht abgefragt.
  function stufeFuer(regel, kohorten) {
    var s = null;
    kohorten.forEach(function (k) { s = stufeMax(s, regel.severityByCohort[k]); });
    return s;
  }

  // ------------------------------------------------------------ Text-Treffer
  /* Sucht den ersten Treffer einer Regel in den Textquellen. */
  function textTreffer(regel, quellen) {
    var muster = (regel.matchers.terms || []).map(function (t) {
      return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).concat(regel.regex || []);
    for (var q = 0; q < quellen.length; q++) {
      var original = quellen[q].text;
      if (!original) continue;
      var t = ausblenden(klein(original), regel.negations.strip);
      for (var i = 0; i < muster.length; i++) {
        var re = rx(muster[i]), m = re.exec(t);
        if (m) return { quelle: quellen[q].art, matchedText: original.substr(m.index, m[0].length).trim() || m[0] };
      }
    }
    return null;
  }

  function tagTreffer(tags, gesucht) {
    var vorhanden = liste(tags).map(klein);
    for (var i = 0; i < liste(gesucht).length; i++) {
      if (vorhanden.indexOf(klein(gesucht[i])) !== -1) return gesucht[i];
    }
    return null;
  }

  function aufgehoben(regel, gesamtText) {
    var t = klein(gesamtText);
    return liste(regel.negations.cancelIf).some(function (m) { return rx(m).test(t); });
  }

  function signal(regel, stufe, treffer, zusatz) {
    var s = {
      ruleId: regel.id,
      domain: regel.domain,
      domainDe: DOMAENEN[regel.domain] || regel.domain,
      level: stufe,
      titleDe: regel.titleDe,
      reasonDe: regel.reasonDe,
      actionDe: regel.actionDe,
      hygieneTipDe: regel.hygieneTipDe || '',
      // Würde vollständiges Durcherhitzen die Stufe senken? (Zubereitungshinweis)
      heatable: !!regel.heatedLevel,
      matchedText: treffer ? treffer.matchedText : '',
      source: treffer ? treffer.quelle : '',
      sourceRef: regel.sourceRef || { status: 'ungeprüft', ref: null }
    };
    if (zusatz) for (var k in zusatz) s[k] = zusatz[k];
    return s;
  }

  function systemSignal(id, domain, stufe, titel, grund, tun, matched) {
    return {
      ruleId: id, domain: domain, domainDe: DOMAENEN[domain], level: stufe,
      titleDe: titel, reasonDe: grund, actionDe: tun, hygieneTipDe: '',
      matchedText: matched || '', source: 'system', sourceRef: { status: 'Grundregel', ref: null }
    };
  }

  // ------------------------------------------------------------ Bewertung
  /* eingabe:
   *  product        { name, kategorien[], labels[], zutaten } oder null
   *  recallStatus   'active' | 'clear' | 'unclear' | 'unknown'
   *  recallCurrent  true, wenn der Abgleich gegen aktuelle Daten lief
   *  cohorts[]
   *  preparation    'unknown' | 'raw' | 'heated'
   *  labelText      Etikett-Text (Texterkennung oder eingetippt)
   *  ocrConfidence  0–1 oder null, wenn keine Texterkennung
   *  expiryText     z. B. "14.11.2027" oder "zu verbrauchen bis 03.05.2021"
   *  packagingDamage true/false
   *  now            Date (für Tests)
   */
  function evaluate(eingabe, katalog) {
    eingabe = eingabe || {};
    var jetzt = eingabe.now ? new Date(eingabe.now) : new Date();
    var p = eingabe.product || {};
    var regeln = (katalog && katalog.rules) || [];
    var koh = aktiveKohorten(eingabe.cohorts);
    var erhitzt = eingabe.preparation === 'heated';
    var labelText = String(eingabe.labelText || '');
    var zutaten = String(p.zutaten || '');
    var name = String(p.name || '');
    var signale = [];

    var quellen = [
      { art: 'zutaten', text: zutaten },
      { art: 'etikett', text: labelText },
      { art: 'name', text: name }
    ];
    var gesamtText = [name, zutaten, labelText].join(' \n ');

    // ---- Grundregel: aktiver Rückruf überschreibt alles
    if (eingabe.recallStatus === 'active') {
      signale.push(systemSignal('recall_active', 'S', 'red', 'Aktiver Rückruf',
        'Für dieses Produkt liegt eine amtliche Rückrufmeldung vor.',
        'Nicht essen. Zurückbringen oder verschlossen entsorgen. Auch Erhitzen hebt den Rückruf nicht auf.'));
    } else if (eingabe.recallStatus === 'unclear') {
      signale.push(systemSignal('recall_unclear', 'S', 'yellow', 'Möglicher Rückruf',
        'Eine Rückrufmeldung passt möglicherweise zu diesem Produkt.', 'Datum und Charge auf der Packung mit der Meldung vergleichen.'));
    }

    // ---- Regeln aus dem Katalog
    var datumsInfo = null;
    regeln.forEach(function (regel) {
      var stufe = stufeFuer(regel, koh.liste);
      if (!stufe) return;

      if (regel.kind === 'packaging') {
        if (eingabe.packagingDamage) signale.push(signal(regel, stufe, { quelle: 'angabe', matchedText: 'Verpackung als beschädigt angegeben' }));
        return;
      }
      if (regel.kind === 'temperature') {
        var temp = lagerTemperatur(labelText + ' ' + zutaten);
        if (temp && temp.max > 5) signale.push(signal(regel, stufe, { quelle: 'etikett', matchedText: temp.roh }));
        return;
      }
      if (regel.kind === 'expiry') return;   // unten gesammelt

      if (tagTreffer(p.kategorien, regel.offCategories)) return;
      var treffer = null, tag = tagTreffer(p.kategorien, regel.matchers.categories) || tagTreffer(p.labels, regel.matchers.labels);
      if (tag) treffer = { quelle: 'kategorie', matchedText: tag };
      if (!treffer) treffer = textTreffer(regel, quellen);

      if (regel.kind === 'alcohol') {
        // Spuren unter 0,5 % vol: Gelb statt Rot
        var spur = /(<|unter|weniger\s+als|max\.?)\s*0[,.]5\s*%\s*vol/i.exec(gesamtText) ||
                   /alkohol\w*[^.\n]{0,30}(<|unter|weniger\s+als|max\.?)\s*0[,.]5\s*%/i.exec(gesamtText);
        if (spur) {
          signale.push(signal(regel, 'yellow', { quelle: 'etikett', matchedText: spur[0] },
            { titleDe: 'Enthält Spuren von Alkohol', actionDe: 'Nur nach Rücksprache mit dem Behandlungsteam.' }));
          return;
        }
      }
      if (!treffer) return;
      if (aufgehoben(regel, gesamtText)) return;

      // Durcherhitzen: nur bei ausdrücklicher Angabe und nur, wo die Regel es erlaubt
      var heatedByLabel = liste(regel.heatedPhrases).some(function (m) { return rx(m).test(klein(gesamtText)); });
      var darfAbstufen = heatedByLabel || (erhitzt && !regel.heatedOnlyByLabel);
      if (darfAbstufen && regel.heatedLevel && RANG[regel.heatedLevel] < RANG[stufe]) {
        signale.push(signal(regel, regel.heatedLevel, treffer, { downgradedBy: heatedByLabel ? 'etikett' : 'zubereitung', originalLevel: stufe }));
        return;
      }
      signale.push(signal(regel, stufe, treffer));
    });

    // ---- Datum
    var datum = datumLesen(eingabe.expiryText);
    if (!datum) {
      // Datum aus dem Etikett nur mit Stichwort davor, sonst wäre jede Zahl ein Datum
      var stelle = /(zu verbrauchen bis|mindestens haltbar bis|mhd|verbr\.?)[^\n]{0,30}/i.exec(labelText);
      if (stelle) datum = datumLesen(stelle[0]);
    }
    var datumGueltig = false;
    if (datum) {
      var art = datumsArt((eingabe.expiryText || '') + ' ' + labelText);
      var rest = tageBis(datum.date, jetzt);
      var regelId = null;
      if (rest < 0) regelId = art === 'use_by' ? 'use_by_expired' : 'best_before_expired';
      else if (art === 'use_by' && rest <= 1) regelId = 'use_by_last_day';
      else datumGueltig = true;
      if (regelId) {
        var dr = regeln.filter(function (r) { return r.id === regelId; })[0];
        var ds = dr && stufeFuer(dr, koh.liste);
        if (dr && ds) signale.push(signal(dr, ds, { quelle: 'datum', matchedText: datum.roh }));
        if (regelId === 'use_by_last_day') datumGueltig = true;
      }
      datumsInfo = { type: art, date: datum.text, daysLeft: rest };
    }

    // ---- Lose/Charge erkennen (nur Extraktion)
    var los = /(?:^|\s)(?:l|los|charge|lot)\s?[:.]?\s?([a-z0-9][a-z0-9\-\/]{2,})/i.exec(labelText);

    // ---- Datenlage
    var kategorien = liste(p.kategorien);
    var identifiziert = !!(name.trim() || kategorien.length || zutaten.trim());
    var hatZutaten = !!(zutaten.trim() || labelText.trim());
    var dataCompleteness = !identifiziert && !hatZutaten ? 'minimal'
      : (hatZutaten && datum ? 'complete' : 'partial');

    var risikoKategorie = tagTreffer(kategorien, katalog.riskCategories.categories) ||
      textTreffer({ matchers: { terms: katalog.riskCategories.terms }, regex: katalog.riskCategories.regex, negations: { strip: [] } },
                  [{ art: 'name', text: name }]);

    if (!identifiziert && !hatZutaten) {
      signale.push(systemSignal('data_minimal', 'Q', 'yellow', 'Produkt nicht bekannt',
        'Zu diesem Produkt liegen keine Zutaten oder Produktdaten vor. Das ist keine Entwarnung.',
        'Zutatenliste auf der Packung lesen oder abfotografieren.'));
    } else if (!hatZutaten && risikoKategorie) {
      signale.push(systemSignal('data_missing_risk', 'Q', 'yellow', 'Zutaten fehlen bei einer Risiko-Kategorie',
        'Bei Käse, Wurst, Fisch, Salat, Milch, Ei, Fertigkost und Nahrungsergänzung muss die Zutatenliste geprüft sein.',
        'Zutatenliste auf der Packung lesen oder abfotografieren.', typeof risikoKategorie === 'string' ? risikoKategorie : risikoKategorie.matchedText));
    }
    if (eingabe.ocrConfidence != null && eingabe.ocrConfidence < OCR_MINDEST_ZUVERSICHT) {
      signale.push(systemSignal('ocr_low_confidence', 'Q', 'yellow', 'Texterkennung unsicher',
        'Der Text vom Foto wurde nicht sicher erkannt. Es kann etwas übersehen worden sein.',
        'Zutaten selbst auf der Packung prüfen oder ein schärferes Foto machen.'));
    }
    if (eingabe.recallStatus !== 'active' && (eingabe.recallStatus !== 'clear' || eingabe.recallCurrent !== true)) {
      if (eingabe.recallStatus !== 'unclear') {
        var ohneDaten = eingabe.recallCurrent !== true;
        signale.push(systemSignal('recall_not_checked', 'Q', 'yellow', 'Rückrufabgleich unvollständig',
          'Der Abgleich mit den amtlichen Rückrufen war nicht vollständig oder nicht aktuell möglich.',
          ohneDaten ? 'Rückrufe konnten noch nicht geprüft werden. Die App prüft nach, sobald aktuelle Daten da sind.' : 'Produktnamen eintragen und erneut prüfen.'));
      }
    }

    // ---- Ampel
    var hoechste = null;
    signale.forEach(function (s) { if (s.level !== 'info') hoechste = stufeMax(hoechste, s.level); });
    var gruenMoeglich = identifiziert && hatZutaten && eingabe.recallStatus === 'clear' &&
      eingabe.recallCurrent === true && datum && datumGueltig;
    var ampel = hoechste === 'red' ? 'red' : (hoechste === 'yellow' || !gruenMoeglich ? 'yellow' : 'green');

    // Grün nicht möglich, aber kein Signal erklärt das: fehlendes Datum benennen
    if (ampel === 'yellow' && !hoechste && !datum) {
      signale.push(systemSignal('expiry_missing', 'Q', 'yellow', 'Datum fehlt',
        'Ohne Mindesthaltbarkeits- oder Verbrauchsdatum lässt sich nicht prüfen, ob das Produkt noch verzehrt werden sollte.',
        'Datum von der Packung eintragen.'));
    }

    signale.sort(function (a, b) { return RANG[b.level] - RANG[a.level]; });
    // Gruppen in der Reihenfolge ihres ernstesten Signals
    var gruppen = {}, gruppenFolge = [];
    signale.forEach(function (s) {
      if (!gruppen[s.domain]) { gruppen[s.domain] = []; gruppenFolge.push(s.domain); }
      gruppen[s.domain].push(s);
    });

    var KOPF = {
      red:    ['Nicht essen', 'Mindestens ein ernstes Warnzeichen trifft für die gewählte Personengruppe zu.'],
      yellow: ['Vorsicht – bitte prüfen', 'Nicht alles ließ sich prüfen oder es gibt Hinweise, die du beachten solltest.'],
      green:  ['Keine Warnzeichen erkannt', 'Im geprüften Umfang wurde kein Warnzeichen gefunden. Das ist keine Garantie.']
    };
    var ersteAktion = signale.filter(function (s) { return s.level === ampel; })[0];

    // Fehlten nur aktuelle Rückrufdaten: die Stufe, die gilt, sobald der
    // Abgleich nachgeholt ist und keinen Rückruf ergibt
    var nachAbgleich = eingabe.recallStatus === 'unknown' && eingabe.recallCurrent !== true
      ? evaluate(Object.assign({}, eingabe, { recallStatus: 'clear', recallCurrent: true }), katalog).ampel : null;

    return {
      ampel: ampel,
      ampelNachAbgleich: nachAbgleich,
      headlineDe: KOPF[ampel][0],
      actionDe: ersteAktion ? ersteAktion.actionDe : KOPF[ampel][1],
      dataCompleteness: dataCompleteness,
      signals: signale,
      groups: gruppen,
      groupOrder: gruppenFolge,
      cohortsApplied: koh.liste,
      strictDefault: koh.strikt,
      preparation: eingabe.preparation || 'unknown',
      extracted: { expiry: datumsInfo, lot: los ? los[1] : null },
      audit: {
        recallChecked: eingabe.recallStatus === 'active' ||
          (eingabe.recallCurrent === true && (eingabe.recallStatus === 'clear' || eingabe.recallStatus === 'unclear')),
        ingredientsChecked: hatZutaten,
        expiryChecked: !!datum,
        tempChecked: !!(labelText.trim() || zutaten.trim()),
        alcoholChecked: hatZutaten || !!name.trim(),
        ocrUsed: eingabe.ocrConfidence != null,
        ruleCatalogVersion: katalog.catalogVersion,
        checkedAt: jetzt.toISOString()
      }
    };
  }

  return {
    evaluate: evaluate,
    KOHORTEN: KOHORTEN,
    DOMAENEN: DOMAENEN,
    _intern: { datumLesen: datumLesen, lagerTemperatur: lagerTemperatur }
  };
});
