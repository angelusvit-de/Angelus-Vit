/* GS1-Codes entziffern.
 *
 * Ein klassischer Strichcode trägt nur eine Produktnummer. Die neuen
 * zweidimensionalen Codes tragen beschriftete Felder: Produkt, Charge,
 * Mindesthaltbarkeitsdatum. Dieses Modul holt sie heraus.
 *
 * Zwei Schreibweisen kommen vor:
 *
 *   1. Elementkette   0104012345678901 17261114 10L2456A
 *   2. Digital Link   https://id.gs1.org/01/04012345678901/10/L2456A?17=261114
 *
 * GS1.lies(text) liefert { gtin, ean, mhd, charge, seriennummer } oder null,
 * wenn der Code keiner ist — dann bleibt es beim gewohnten Ablauf.
 */
(function (global) {
  'use strict';

  // Kennungen mit fester Länge. Alles andere ist variabel lang und endet
  // am Trennzeichen FNC1 (ASCII 29) oder am Ende der Kette.
  var FESTE_LAENGE = {
    '00': 18, '01': 14, '02': 14,
    '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6,
    '20': 2
  };

  var TRENNER = '\u001d';   // FNC1

  function zweiStellen(n) { return n < 10 ? '0' + n : String(n); }

  /* JJMMTT in ein deutsches Datum übersetzen.
   * Tag 00 bedeutet nach GS1 "Ende des Monats" – daraus wird der Letzte. */
  function datum(roh) {
    if (!/^\d{6}$/.test(roh)) return '';
    var jj = +roh.slice(0, 2), mm = +roh.slice(2, 4), tt = +roh.slice(4, 6);
    if (mm < 1 || mm > 12) return '';

    // Zweistellige Jahre: Fenster um das laufende Jahr, wie es GS1 vorsieht.
    var jetzt = new Date().getFullYear();
    var jahr = Math.floor(jetzt / 100) * 100 + jj;
    if (jahr - jetzt > 50) jahr -= 100;
    if (jetzt - jahr > 49) jahr += 100;

    if (tt === 0) tt = new Date(jahr, mm, 0).getDate();   // letzter Tag
    if (tt > new Date(jahr, mm, 0).getDate()) return '';

    return zweiStellen(tt) + '.' + zweiStellen(mm) + '.' + jahr;
  }

  /* Ein GTIN-14 ist ein mit Nullen aufgefüllter EAN. Für die Produktsuche
   * wird die gewohnte 13- oder 8-stellige Form gebraucht. */
  function zuEan(gtin) {
    var g = String(gtin || '').replace(/\D/g, '');
    if (!g) return '';
    var kurz = g.replace(/^0+/, '');
    if (kurz.length <= 8)  return kurz.padStart(8, '0');
    if (kurz.length <= 13) return kurz.padStart(13, '0');
    return g;
  }

  /* --------------------------------------------------- Elementkette */
  function ausKette(text) {
    var rest = String(text || '');
    // Manche Lesegeräte stellen eine Symbolkennung voran (]d2, ]Q3, ]C1).
    rest = rest.replace(/^\][A-Za-z]\d/, '');
    if (!/^\d{2}/.test(rest)) return null;

    var felder = {};
    var schutz = 0;

    while (rest.length >= 2 && schutz++ < 40) {
      var ai = rest.slice(0, 2);
      rest = rest.slice(2);

      if (FESTE_LAENGE[ai] !== undefined) {
        var n = FESTE_LAENGE[ai];
        if (rest.length < n) return null;
        felder[ai] = rest.slice(0, n);
        rest = rest.slice(n);
        // Ein Trennzeichen direkt danach ist zulässig und wird übersprungen.
        if (rest[0] === TRENNER) rest = rest.slice(1);
      } else {
        var ende = rest.indexOf(TRENNER);
        if (ende === -1) { felder[ai] = rest; rest = ''; }
        else { felder[ai] = rest.slice(0, ende); rest = rest.slice(ende + 1); }
      }
    }

    return felder['01'] ? felder : null;
  }

  /* --------------------------------------------------- Digital Link */
  function ausLink(text) {
    var url;
    try { url = new URL(String(text)); } catch (e) { return null; }
    if (!/^https?:$/.test(url.protocol)) return null;

    var felder = {};
    var teile = url.pathname.split('/').filter(Boolean);

    // Pfad ist paarweise aufgebaut: /01/<gtin>/10/<charge>
    for (var i = 0; i + 1 < teile.length; i += 2) {
      if (/^\d{2,4}$/.test(teile[i])) {
        felder[teile[i]] = decodeURIComponent(teile[i + 1]);
      }
    }
    url.searchParams.forEach(function (wert, schluessel) {
      if (/^\d{2,4}$/.test(schluessel)) felder[schluessel] = wert;
    });

    return felder['01'] ? felder : null;
  }

  /* --------------------------------------------------- Zugang */
  function lies(text) {
    if (!text) return null;
    var felder = ausLink(text) || ausKette(text);
    if (!felder) return null;

    var gtin = String(felder['01']).replace(/\D/g, '');
    if (gtin.length < 8 || gtin.length > 14) return null;
    gtin = gtin.padStart(14, '0');

    return {
      gtin: gtin,
      ean: zuEan(gtin),
      mhd: datum(felder['17'] || ''),          // Mindesthaltbarkeitsdatum
      verbrauch: datum(felder['15'] || ''),    // Verbrauchsdatum, falls statt MHD
      charge: (felder['10'] || '').trim(),
      seriennummer: (felder['21'] || '').trim()
    };
  }

  var GS1 = { lies: lies, datum: datum, zuEan: zuEan };

  if (typeof module !== 'undefined' && module.exports) module.exports = GS1;
  global.GS1 = GS1;
})(typeof window !== 'undefined' ? window : globalThis);
