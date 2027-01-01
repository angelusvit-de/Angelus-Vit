/* Angelus Vit Küche – Rechenlogik für Mengen und offene Aufgaben.
 *
 * Reine Logik: keine Oberfläche, kein Speicher, kein Netz. Auch Mängel bei der
 * Annahme, Reklamationen und der Bestand werden hier berechnet.
 *
 * Datenform am Produkt:
 *   menge: { geliefert, angenommen, rest, einheit, bestaetigt: { von, zeit } }
 *   Mit Mängeln zusätzlich lautLieferschein. Beispiel: 12 laut Lieferschein,
 *   2 fehlen, 1 zurückgewiesen: geliefert 10, angenommen 9, rest 9.
 * Fehlt sie (ältere Einträge), ist die Menge UNBEKANNT, nicht 0.
 * Einheiten werden nie umgerechnet und nie zusammengezählt. Wird der Rest in
 * einer anderen Einheit gezählt, steht die Annahme unverändert in
 *   menge.annahme: { geliefert, angenommen, einheit }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Lager = factory();
})(this, function () {
  'use strict';

  var EINHEITEN = [
    { id: 'stueck', label: 'Stück', komma: false },
    { id: 'packung', label: 'Packung', mehrzahl: 'Packungen', komma: false },
    { id: 'karton', label: 'Karton', mehrzahl: 'Kartons', komma: false },
    { id: 'kg', label: 'kg', komma: true },
    { id: 'liter', label: 'Liter', komma: true }
  ];
  var HOECHSTENS = 99999;

  function einheit(id) { return EINHEITEN.filter(function (e) { return e.id === id; })[0] || null; }
  // Auf Tausendstel runden, damit 0,1 + 0,2 genau 0,3 ergibt
  function rund(n) { return Math.round(n * 1000) / 1000; }

  /* Eingabe lesen: { wert } oder { fehler }. mitNull: 0 ist erlaubt (Rest). */
  function mengeLesen(text, einheitId, mitNull) {
    var e = einheit(einheitId);
    if (!e) return { fehler: 'Bitte eine Einheit wählen.' };
    var t = String(text == null ? '' : text).trim();
    if (!t) return { fehler: 'Bitte eine Menge eintragen.' };
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) && !/^0\./.test(t)) return { fehler: 'Bitte die Menge ohne Tausenderpunkt eintragen.' };
    if (!/^\d+([.,]\d+)?$/.test(t)) return { fehler: 'Bitte die Menge als Zahl eintragen.' };
    var n = Number(t.replace(',', '.'));
    if (!e.komma && n !== Math.floor(n)) return { fehler: 'Komma-Werte gibt es nur bei kg und Liter.' };
    if (e.komma && !/^\d+([.,]\d{1,3})?$/.test(t)) return { fehler: 'Bitte höchstens drei Stellen nach dem Komma.' };
    if (n === 0 && mitNull) return { wert: 0 };
    if (n <= 0) return { fehler: 'Die Menge muss größer als 0 sein.' };
    if (n > HOECHSTENS) return { fehler: 'Die Menge ist zu groß. Bitte prüfen.' };
    return { wert: rund(n) };
  }

  /* Plus und Minus: in ganzen Schritten, nie auf 0 oder darunter. Mit mitNull
   * geht es bis 0. Nie negativ. */
  function schritt(text, einheitId, richtung, mitNull) {
    var g = mengeLesen(text, einheitId, mitNull);
    if (g.fehler) return 1;
    var n = rund(g.wert + richtung);
    if (mitNull && n <= 0) return 0;
    return n <= 0 || n > HOECHSTENS ? g.wert : n;
  }

  function zahlText(n) { return String(rund(n)).replace('.', ','); }
  function mengeText(n, einheitId) {
    var e = einheit(einheitId);
    if (!e || !istZahl(n)) return 'Menge unbekannt';
    return zahlText(n) + ' ' + (n === 1 ? e.label : e.mehrzahl || e.label);
  }
  function istZahl(n) { return typeof n === 'number' && isFinite(n) && n >= 0; }

  /* Neuer Eintrag aus der Annahme. Ohne Mängel ist alles angenommen. */
  function neueMenge(wert, einheitId, von, zeit) {
    return { geliefert: wert, angenommen: wert, rest: wert, einheit: einheitId, bestaetigt: { von: von || '', zeit: zeit } };
  }
  function bekannt(p) {
    return !!(p && p.menge && einheit(p.menge.einheit) && istZahl(p.menge.rest));
  }
  function restText(p) { return bekannt(p) ? mengeText(p.menge.rest, p.menge.einheit) : 'Menge unbekannt'; }
  // Was wirklich angenommen wurde (ohne Fehlendes und Zurückgewiesenes)
  function angenommenText(p) {
    var a = angenommen(p);
    return a ? mengeText(a.wert, a.einheit) : 'Menge unbekannt';
  }
  // { wert, einheit } oder null
  function angenommen(p) {
    var a = p && p.menge && (p.menge.annahme || p.menge);
    return a && einheit(a.einheit) && istZahl(a.angenommen) ? { wert: a.angenommen, einheit: a.einheit } : null;
  }
  // Einheit der Lieferung: in ihr stehen auch die gemeldeten Mängel
  function annahmeEinheit(p) { return p && p.menge ? (p.menge.annahme || p.menge).einheit : ''; }
  function lieferant(p) { return (p && p.wareneingang && p.wareneingang.lieferant) || ''; }

  /* Reste zusammenzählen: je Einheit getrennt, Unbekanntes extra gezählt. */
  function summen(produkte) {
    var je = {}, unbekannt = 0;
    (produkte || []).forEach(function (p) {
      if (!bekannt(p)) { unbekannt++; return; }
      je[p.menge.einheit] = rund((je[p.menge.einheit] || 0) + p.menge.rest);
    });
    return {
      je: EINHEITEN.filter(function (e) { return e.id in je; }).map(function (e) { return { einheit: e.id, menge: je[e.id] }; }),
      unbekannt: unbekannt
    };
  }

  /* Verbraucht oder entsorgt: der Rest ist 0, das Produkt bleibt gespeichert,
   * damit ein späterer Rückruf weiter warnt. Eine unbekannte Menge bleibt
   * unbekannt. Gibt ein neues Objekt zurück. */
  function verbrauchen(p, von, zeit) {
    var neu = Object.assign({}, p, { erledigt: { von: von, zeit: zeit } });
    if (bekannt(p)) neu.menge = Object.assign({}, p.menge, { rest: 0, bestaetigt: { von: von, zeit: zeit } });
    return neu;
  }
  /* "Rest angeben". 0 ergibt genau denselben Stand wie "Aufgebraucht". War die
   * Menge unbekannt, bleibt unbekannt, wie viel angenommen wurde. Ungültige
   * Werte (negativ, keine Zahl, unbekannte Einheit) ergeben null. Eine andere
   * Einheit heißt neu gezählt, nicht umgerechnet. */
  function restSetzen(p, wert, einheitId, von, zeit) {
    if (!istZahl(wert) || !einheit(einheitId)) return null;
    if (wert === 0) return verbrauchen(p, von, zeit);
    var neu = Object.assign({}, p);
    var m = Object.assign({ geliefert: null, angenommen: null }, p.menge);
    if (m.einheit && m.einheit !== einheitId) {
      var an = m.annahme || { geliefert: m.geliefert, angenommen: m.angenommen, einheit: m.einheit };
      var zurueck = an.einheit === einheitId;
      m.geliefert = zurueck ? an.geliefert : null;
      m.angenommen = zurueck ? an.angenommen : null;
      if (zurueck) delete m.annahme; else m.annahme = an;
    }
    neu.menge = Object.assign(m, { rest: rund(wert), einheit: einheitId, bestaetigt: { von: von, zeit: zeit } });
    return neu;
  }
  // Mehr Rest als angenommen: kann stimmen, aber bitte nachfragen
  function restZuGross(p, wert) { return bekannt(p) && istZahl(p.menge.angenommen) && wert > p.menge.angenommen; }

  /* Der letzte Schritt ("Aufgebraucht", "Rest angeben") lässt sich zurücknehmen,
   * solange sich am Produkt seitdem nichts davon geändert hat. */
  function mengenStand(p) { return { menge: p.menge || null, erledigt: p.erledigt || null }; }
  function schrittMerken(vorher, nachher, text, zeit) {
    return { id: nachher.id, text: text, zeit: zeit, vorher: mengenStand(vorher), nachher: mengenStand(nachher) };
  }
  function ruecknehmbar(s, p) {
    return !!(s && p && String(p.id) === String(s.id) && !p.ausgesondert && !p.rueckrufGeklaert &&
      JSON.stringify(mengenStand(p)) === JSON.stringify(s.nachher));
  }
  function zuruecknehmen(s, p) {
    var neu = Object.assign({}, p);
    ['menge', 'erledigt'].forEach(function (k) { if (s.vorher[k]) neu[k] = s.vorher[k]; else delete neu[k]; });
    return neu;
  }

  function istVerbraucht(p) { return !!(p && (p.erledigt || p.verbraucht)); }

  // ------------------------------------------------------------ Datum
  /* Letzter gültiger Tag als 'JJJJ-MM-TT' oder ''. Nur Monat: gilt bis
   * Monatsende. Ältere Produkte haben nur mhd (TT.MM.JJJJ, MM.JJJJ). */
  function ablauf(p) {
    var iso = (p && p.mhdIso) || '', m;
    if (!iso && (m = /^(?:(\d{2})\.)?(\d{2})\.(\d{4})$/.exec(String((p && p.mhd) || '').trim()))) iso = m[3] + '-' + m[2] + (m[1] ? '-' + m[1] : '');
    if (!(m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(iso))) return '';
    var letzter = new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate();
    if (+m[2] < 1 || +m[2] > 12 || (m[3] && (+m[3] < 1 || +m[3] > letzter))) return '';
    return m[3] ? iso : iso + '-' + letzter;
  }

  // ------------------------------------------------------------ Bestand
  /* 'rueckruf'   offener Rückruf, auch nach Verbrauch: bleibt sichtbar
   * 'erledigt'   aufgebraucht, entsorgt oder ausgesondert
   * 'abgelaufen' bleibt sichtbar, zählt nicht als verfügbar
   * 'da'         verfügbar */
  function zustand(p, heute) {
    if (rueckrufOffen(p)) return 'rueckruf';
    if (istVerbraucht(p) || p.ausgesondert || p.status === 'warn') return 'erledigt';
    var iso = ablauf(p);
    return iso && iso < heute ? 'abgelaufen' : 'da';
  }

  /* Gleicher Barcode gehört zusammen, ohne Barcode der gleiche Name. Ware ohne
   * beides bleibt für sich. */
  function artikelSchluessel(p) {
    var code = String((p && p.barcode) || '').trim(), name = String((p && p.name) || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (code && code !== '–') return 'b:' + code;
    return name && name !== 'unbekanntes produkt' ? 'n:' + name : 'i:' + p.id;
  }

  /* Artikel mit ihren Lieferungen, frühestes MHD zuerst:
   * [{ schluessel, name, posten: [{ p, zustand, ablauf }], erledigt: [p],
   *    verfuegbar: { je, unbekannt }, ablauf }]
   * Artikel mit Rückruf zuerst, dann mit abgelaufener Ware, dann nach Name. */
  function bestand(produkte, heute) {
    var je = {}, artikel = [];
    (produkte || []).forEach(function (p) {
      var k = artikelSchluessel(p), a = je[k];
      if (!a) { a = je[k] = { schluessel: k, name: '', posten: [], erledigt: [] }; artikel.push(a); }
      if (!a.name || a.name === 'Unbekanntes Produkt') a.name = p.name || 'Unbekanntes Produkt';
      var z = zustand(p, heute);
      if (z === 'erledigt') a.erledigt.push(p);
      else a.posten.push({ p: p, zustand: z, ablauf: ablauf(p) });
    });
    artikel.forEach(function (a) {
      a.posten.sort(function (x, y) { return (x.ablauf || '9') < (y.ablauf || '9') ? -1 : (x.ablauf || '9') > (y.ablauf || '9') ? 1 : 0; });
      var da = a.posten.filter(function (x) { return x.zustand === 'da'; });
      a.verfuegbar = summen(da.map(function (x) { return x.p; }));
      a.ablauf = da.length ? da[0].ablauf : '';
      a.rang = a.posten.some(function (x) { return x.zustand === 'rueckruf'; }) ? 0 : a.posten.some(function (x) { return x.zustand === 'abgelaufen'; }) ? 1 : 2;
    });
    return artikel.sort(function (a, b) { return a.rang - b.rang || a.name.localeCompare(b.name, 'de'); });
  }

  /* "9 Kartons und 2,5 kg", dazu Lieferungen mit unbekannter Menge */
  function verfuegbarText(s) {
    var teile = s.je.map(function (x) { return mengeText(x.menge, x.einheit); });
    if (s.unbekannt) teile.push(s.je.length || s.unbekannt > 1 ? s.unbekannt + (s.unbekannt === 1 ? ' Lieferung' : ' Lieferungen') + ' mit unbekannter Menge' : 'Menge unbekannt');
    return teile.join(' und ') || 'nichts';
  }

  // ------------------------------------------------------------ Mindestbestand
  /* m: { schluessel, name, menge, einheit }. Bleibt auch ohne Ware gespeichert.
   * Ergebnis je Artikel: { m, stand, rest, fehlt }
   *   'genug'   in der gewünschten Einheit ist genug da
   *   'knapp'   rest und fehlt sind bekannt
   *   'zaehlen' Menge unbekannt oder andere Einheit: keine Rechnung */
  function mindestPruefen(mindest, produkte, heute) {
    var je = {};
    bestand(produkte, heute).forEach(function (a) { je[a.schluessel] = a; });
    return (mindest || []).map(function (m) {
      var v = je[m.schluessel] ? je[m.schluessel].verfuegbar : { je: [], unbekannt: 0 };
      var rest = 0, andere = false;
      v.je.forEach(function (x) { if (x.einheit === m.einheit) rest = x.menge; else if (x.menge > 0) andere = true; });
      if (rest >= m.menge) return { m: m, stand: 'genug', rest: rest, fehlt: 0 };
      if (v.unbekannt || andere) return { m: m, stand: 'zaehlen', rest: null, fehlt: null };
      return { m: m, stand: 'knapp', rest: rest, fehlt: rund(m.menge - rest) };
    });
  }
  function mindestText(x) {
    if (x.stand === 'zaehlen') return x.m.name + ': Menge unklar, gewünscht ' + mengeText(x.m.menge, x.m.einheit) + '. Bitte nachzählen.';
    return x.m.name + ' vermutlich knapp: ' + (x.rest > 0 ? 'noch etwa ' + mengeText(x.rest, x.m.einheit) + ', gewünscht ' + zahlText(x.m.menge)
      : 'nichts mehr da, gewünscht ' + mengeText(x.m.menge, x.m.einheit)) + '. Bitte nachsehen.';
  }

  /* "Kurz zählen": ein Schritt je Lieferung, ohne Ware ein Schritt je Artikel.
   * fertig: Kennungen schon erledigter Schritte. */
  function zaehlSchritte(mindest, produkte, heute) {
    var je = {}, l = [];
    bestand(produkte, heute).forEach(function (a) { je[a.schluessel] = a; });
    (mindest || []).forEach(function (m) {
      var da = je[m.schluessel] ? je[m.schluessel].posten.filter(function (x) { return x.zustand === 'da'; }) : [];
      da.forEach(function (x) { l.push({ id: 'p:' + x.p.id, m: m, p: x.p }); });
      if (!da.length) l.push({ id: 'm:' + m.schluessel, m: m, p: null });
    });
    return l;
  }

  function einkaufsText(pruefung, kueche, datum) {
    var knapp = pruefung.filter(function (x) { return x.stand === 'knapp'; }), unklar = pruefung.filter(function (x) { return x.stand === 'zaehlen'; });
    return ['Einkaufsliste' + (kueche ? ' ' + kueche : '') + ', ' + datum, ''].concat(
      knapp.map(function (x) { return '- ' + x.m.name + ': etwa ' + mengeText(x.fehlt, x.m.einheit); }),
      unklar.length ? [].concat(knapp.length ? [''] : [], ['Menge unklar, bitte vorher nachzählen:'], unklar.map(function (x) { return '- ' + x.m.name + ' (gewünscht ' + mengeText(x.m.menge, x.m.einheit) + ')'; })) : []
    ).join('\n');
  }

  // ------------------------------------------------------------ Aufgaben
  /* Ein Rückruf ist erst erledigt, wenn eine Person die Ware als ausgesondert
   * bestätigt oder, bei schon verbrauchter Ware, die Klärung bestätigt hat. */
  function rueckrufOffen(p) {
    return !!p && p.status === 'warn' && !p.ausgesondert && !p.rueckrufGeklaert;
  }
  /* heute, morgen: 'JJJJ-MM-TT' (lokales Datum) */
  function offeneAufgaben(produkte, heute, morgen) {
    var rueckrufe = [], datum = [];
    (produkte || []).forEach(function (p) {
      if (p.status === 'warn') {
        if (rueckrufOffen(p)) rueckrufe.push({ p: p, verbraucht: istVerbraucht(p) });
        return;
      }
      if (p.ausgesondert || istVerbraucht(p)) return;
      var iso = ablauf(p);
      if (iso && iso <= morgen) datum.push({ p: p, art: iso < heute ? 'abgelaufen' : iso === heute ? 'heute' : 'morgen' });
    });
    return { rueckrufe: rueckrufe, datum: datum };
  }

  /* "Zuerst verbrauchen": eine Liste, das Dringendste zuerst.
   * datum: aus offeneAufgaben, bald: aus Haltbarkeit.baldVerbrauchen.
   * art 'abgelaufen' | 'offen' (zu lange geöffnet) | 'tage' (noch so viele Tage).
   * Nennen beide ein Datum, zählt das frühere. */
  function zuerst(datum, bald) {
    var je = {}, l = [], schon = {};
    (bald || []).forEach(function (x) { je[x.p.id] = x.b; });
    function dazu(p, tage, b) {
      schon[p.id] = true;
      if (b && b.art === 'ueberschritten') l.push({ p: p, art: 'offen', tage: -1 });
      else l.push({ p: p, art: 'tage', tage: b ? Math.min(tage, Math.max(0, b.tage)) : tage });
    }
    (datum || []).forEach(function (x) {
      if (x.art === 'abgelaufen') { schon[x.p.id] = true; l.push({ p: x.p, art: 'abgelaufen', tage: -2 }); }
      else dazu(x.p, x.art === 'heute' ? 0 : 1, je[x.p.id]);
    });
    (bald || []).forEach(function (x) { if (!schon[x.p.id]) dazu(x.p, Infinity, x.b); });
    return l.sort(function (a, b) { return a.tage - b.tage || String(a.p.name).localeCompare(String(b.p.name), 'de'); });
  }

  // ------------------------------------------------------------ Mängel
  var GRUENDE = [
    { id: 'zu_wenig', label: 'Zu wenig geliefert' },
    { id: 'beschaedigt', label: 'Beschädigt' },
    { id: 'falsch', label: 'Falscher Artikel' },
    { id: 'mhd_kurz', label: 'MHD zu kurz' },
    { id: 'sonstiges', label: 'Sonstiges' }
  ];
  var BEHANDLUNG = { fehlt: 'nicht geliefert', zurueckgewiesen: 'zurückgewiesen', angenommen: 'trotzdem angenommen' };
  function grundText(id) { return (GRUENDE.filter(function (g) { return g.id === id; })[0] || { label: 'Sonstiges' }).label; }

  /* Ein Mangel: { grund, menge, behandlung }. Was fehlt, kann weder angenommen
   * noch zurückgewiesen werden. */
  function behandlungFuer(grund, gewaehlt) {
    return grund === 'zu_wenig' ? 'fehlt' : gewaehlt === 'angenommen' ? 'angenommen' : 'zurueckgewiesen';
  }

  /* Menge laut Lieferschein und Mängel: { geliefert, angenommen } oder { fehler }.
   * Nur wirklich angenommene Ware kommt in den Bestand. */
  function annahme(lautLieferschein, maengel) {
    var fehlt = 0, zurueck = 0, alles = 0;
    (maengel || []).forEach(function (m) {
      alles = rund(alles + m.menge);
      if (m.behandlung === 'fehlt') fehlt = rund(fehlt + m.menge);
      else if (m.behandlung === 'zurueckgewiesen') zurueck = rund(zurueck + m.menge);
    });
    if (alles > lautLieferschein) return { fehler: 'Die gemeldeten Mengen sind zusammen größer als die Menge laut Lieferschein.' };
    return { geliefert: rund(lautLieferschein - fehlt), angenommen: rund(lautLieferschein - fehlt - zurueck) };
  }
  function mangelText(m, einheitId) {
    return grundText(m.grund) + ': ' + mengeText(m.menge, einheitId) + (m.behandlung === 'fehlt' ? '' : ', ' + BEHANDLUNG[m.behandlung]);
  }

  // ------------------------------------------------------------ Reklamationen
  var STAENDE = [
    { id: 'offen', label: 'Offen', fertig: false },
    { id: 'gemeldet', label: 'Gemeldet', fertig: false },
    { id: 'erhalten', label: 'Gutschrift oder Ersatz erhalten', fertig: true },
    { id: 'abgelehnt', label: 'Abgelehnt', fertig: true }
  ];
  function stand(id) { return STAENDE.filter(function (s) { return s.id === id; })[0] || STAENDE[0]; }

  function tagNummer(iso) { var t = String(iso).slice(0, 10).split('-'); return Date.UTC(+t[0], t[1] - 1, +t[2]) / 86400000; }
  /* Offene Tage seit der Meldung; heute und r.tag sind lokale Tage JJJJ-MM-TT */
  function offeneTage(r, heute) { return tagNummer(heute) - tagNummer(r.tag); }
  /* Erinnern, wenn nach so vielen Tagen noch nichts abgeschlossen ist */
  function erinnern(reklamationen, heute, tage) {
    return (reklamationen || []).filter(function (r) { return !stand(r.stand).fertig && offeneTage(r, heute) >= tage; });
  }

  function datumDe(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? m[3] + '.' + m[2] + '.' + m[1] : '';
  }
  function angabe(t) { return t && t !== '–' ? t : ''; }

  /* Höflicher Text an den Lieferanten. Ohne Namen aus dem Team. */
  function lieferantenText(r, kueche) {
    var satz = { fehlt: 'Die Ware hat in der Lieferung gefehlt.', zurueckgewiesen: 'Wir haben die Ware nicht angenommen.',
                 angenommen: 'Wir haben die Ware trotz des Mangels angenommen.' }[r.behandlung];
    return ['Guten Tag,', '', 'bei Ihrer Lieferung vom ' + datumDe(r.lieferdatum) + ' ist uns Folgendes aufgefallen:', '',
      'Artikel: ' + r.name, 'Menge: ' + mengeText(r.menge, r.einheit), 'Grund: ' + grundText(r.grund)]
      .concat(r.grund === 'mhd_kurz' && angabe(r.mhd) ? ['Mindesthaltbarkeitsdatum: ' + r.mhd] : [],
        angabe(r.charge) ? ['Charge: ' + r.charge] : [],
        ['', satz, 'Bitte teilen Sie uns mit, ob wir eine Gutschrift oder Ersatz erhalten.', '', 'Vielen Dank und freundliche Grüße', kueche || ''])
      .join('\n').trim();
  }

  // ------------------------------------------------------------ CSV
  var CSV_KOPF = ['Datum', 'Uhrzeit', 'Person', 'Rolle', 'Art', 'Eintrag', 'Menge', 'Einheit', 'Lieferant'];
  /* eintrag.menge: { wert, einheit }; ältere Einträge haben keine */
  function csvMenge(eintrag) {
    var m = eintrag && eintrag.menge, e = m && einheit(m.einheit);
    return [e && istZahl(m.wert) ? zahlText(m.wert) : '', e ? e.label : '', (eintrag && eintrag.lieferant) || ''];
  }

  return {
    EINHEITEN: EINHEITEN, einheit: einheit, mengeLesen: mengeLesen, schritt: schritt,
    zahlText: zahlText, mengeText: mengeText, neueMenge: neueMenge, bekannt: bekannt,
    restText: restText, angenommenText: angenommenText, lieferant: lieferant, summen: summen,
    verbrauchen: verbrauchen, istVerbraucht: istVerbraucht, rueckrufOffen: rueckrufOffen,
    restSetzen: restSetzen, restZuGross: restZuGross, schrittMerken: schrittMerken, ruecknehmbar: ruecknehmbar, zuruecknehmen: zuruecknehmen,
    ablauf: ablauf, zustand: zustand, artikelSchluessel: artikelSchluessel, bestand: bestand, verfuegbarText: verfuegbarText,
    angenommen: angenommen, annahmeEinheit: annahmeEinheit,
    mindestPruefen: mindestPruefen, mindestText: mindestText, zaehlSchritte: zaehlSchritte, einkaufsText: einkaufsText,
    offeneAufgaben: offeneAufgaben, zuerst: zuerst, GRUENDE: GRUENDE, grundText: grundText, BEHANDLUNG: BEHANDLUNG,
    behandlungFuer: behandlungFuer, annahme: annahme, mangelText: mangelText, STAENDE: STAENDE, stand: stand,
    offeneTage: offeneTage, erinnern: erinnern, lieferantenText: lieferantenText, datumDe: datumDe, CSV_KOPF: CSV_KOPF, csvMenge: csvMenge
  };
});
