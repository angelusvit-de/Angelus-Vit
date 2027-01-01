/* Angelus Vit Küche – Rechenlogik für Mengen und offene Aufgaben.
 *
 * Reine Logik: keine Oberfläche, kein Speicher, kein Netz. Auch Mängel bei der
 * Annahme und Reklamationen werden hier berechnet.
 *
 * Datenform am Produkt:
 *   menge: { geliefert, angenommen, rest, einheit, bestaetigt: { von, zeit } }
 *   Mit Mängeln zusätzlich lautLieferschein. Beispiel: 12 laut Lieferschein,
 *   2 fehlen, 1 zurückgewiesen: geliefert 10, angenommen 9, rest 9.
 * Fehlt sie (ältere Einträge), ist die Menge UNBEKANNT, nicht 0.
 * Einheiten werden nie umgerechnet und nie zusammengezählt.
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

  /* Eingabe lesen: { wert } oder { fehler }. */
  function mengeLesen(text, einheitId) {
    var e = einheit(einheitId);
    if (!e) return { fehler: 'Bitte eine Einheit wählen.' };
    var t = String(text == null ? '' : text).trim();
    if (!t) return { fehler: 'Bitte eine Menge eintragen.' };
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) && !/^0\./.test(t)) return { fehler: 'Bitte die Menge ohne Tausenderpunkt eintragen.' };
    if (!/^\d+([.,]\d+)?$/.test(t)) return { fehler: 'Bitte die Menge als Zahl eintragen.' };
    var n = Number(t.replace(',', '.'));
    if (!e.komma && n !== Math.floor(n)) return { fehler: 'Komma-Werte gibt es nur bei kg und Liter.' };
    if (e.komma && !/^\d+([.,]\d{1,3})?$/.test(t)) return { fehler: 'Bitte höchstens drei Stellen nach dem Komma.' };
    if (n <= 0) return { fehler: 'Die Menge muss größer als 0 sein.' };
    if (n > HOECHSTENS) return { fehler: 'Die Menge ist zu groß. Bitte prüfen.' };
    return { wert: rund(n) };
  }

  /* Plus und Minus: in ganzen Schritten, nie auf 0 oder darunter. */
  function schritt(text, einheitId, richtung) {
    var g = mengeLesen(text, einheitId);
    if (g.fehler) return 1;
    var n = rund(g.wert + richtung);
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
    return p && p.menge && einheit(p.menge.einheit) && istZahl(p.menge.angenommen)
      ? mengeText(p.menge.angenommen, p.menge.einheit) : 'Menge unbekannt';
  }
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
  function istVerbraucht(p) { return !!(p && (p.erledigt || p.verbraucht)); }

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
      if (p.ausgesondert || p.erledigt) return;
      var iso = p.mhdIso || '';
      if (iso.length === 7) iso += '-31';   // nur Monat: gilt bis Monatsende
      if (iso && iso <= morgen) datum.push({ p: p, art: iso < heute ? 'abgelaufen' : iso === heute ? 'heute' : 'morgen' });
    });
    return { rueckrufe: rueckrufe, datum: datum };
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
    offeneAufgaben: offeneAufgaben, GRUENDE: GRUENDE, grundText: grundText, BEHANDLUNG: BEHANDLUNG,
    behandlungFuer: behandlungFuer, annahme: annahme, mangelText: mangelText, STAENDE: STAENDE, stand: stand,
    offeneTage: offeneTage, erinnern: erinnern, lieferantenText: lieferantenText, datumDe: datumDe, CSV_KOPF: CSV_KOPF, csvMenge: csvMenge
  };
});
