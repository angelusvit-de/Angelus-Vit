/* Angelus Vit Küche – alle gespeicherten Küchendaten an einer Stelle.
 *
 * Nur hier stehen die Speichernamen der Küche. Alles bleibt auf dem Gerät.
 * Jedes Speichern gibt zurück, ob es geklappt hat (siehe ablage.js).
 * Die Bilder der Lieferscheine verwaltet lieferschein.js (IndexedDB).
 */
(function (root) {
  'use strict';

  var A = root.Ablage;
  var K = {
    kueche: 'angelusvit.kueche',
    protokoll: 'angelusvit.kueche.protokoll',
    lieferanten: 'angelusvit.kueche.lieferanten',
    einheiten: 'angelusvit.kueche.einheiten',
    kohorten: 'angelusvit.schutz.kohorten'      // gemeinsam mit schutzcheck.js
  };
  var SITZUNG = 'angelusvit.kueche.sitzung';    // sessionStorage
  var PROT_MAX = 3000, LIEFERANTEN_MAX = 30, EINHEITEN_MAX = 1000;

  function liste(k) { var l = A.lesen(k, []); return Array.isArray(l) ? l : []; }

  // ------------------------------------------------------------ Küche, Team
  function kueche() { return A.lesen(K.kueche, null); }
  function kuecheSichern(d) { return A.schreiben(K.kueche, d); }
  function kohortenSichern(l) { return A.schreiben(K.kohorten, l); }

  // ------------------------------------------------------------ Sitzung
  function sitzung() {
    try { return JSON.parse(root.sessionStorage.getItem(SITZUNG)); } catch (e) { return null; }
  }
  function sitzungSichern(s) { try { root.sessionStorage.setItem(SITZUNG, JSON.stringify(s)); } catch (e) {} }
  function sitzungBeenden() { try { root.sessionStorage.removeItem(SITZUNG); } catch (e) {} }
  function aktivitaet() {
    var s = sitzung();
    if (s) { s.zuletzt = Date.now(); sitzungSichern(s); }
  }
  function sitzungAbgelaufen(d) {
    var s = sitzung();
    return !s || Date.now() - (s.zuletzt || 0) > ((d && d.abmeldenNachMin) || 10) * 60000;
  }

  // ------------------------------------------------------------ Protokoll
  function protokoll() { return liste(K.protokoll); }
  /* e: { person, rolle, typ, text, menge?: { wert, einheit }, lieferant? } */
  function protokollieren(e) {
    var l = protokoll();
    l.unshift(Object.assign({ zeit: new Date().toISOString() }, e));
    if (l.length > PROT_MAX) l.length = PROT_MAX;
    return A.schreiben(K.protokoll, l);
  }

  // ------------------------------------------------------------ Lieferanten, Einheiten
  function lieferanten() { return liste(K.lieferanten); }
  function lieferantMerken(name) {
    var l = lieferanten();
    if (!name || l.indexOf(name) !== -1) return true;
    l.unshift(name);
    return A.schreiben(K.lieferanten, l.slice(0, LIEFERANTEN_MAX));
  }
  // Zuletzt benutzte Einheit je Barcode, neueste zuerst: [[barcode, einheit], …]
  function einheitFuer(barcode) {
    var t = liste(K.einheiten).filter(function (x) { return x[0] === barcode; })[0];
    return t ? t[1] : '';
  }
  function einheitMerken(barcode, einheit) {
    if (!barcode || barcode === '–' || einheitFuer(barcode) === einheit) return true;
    var l = liste(K.einheiten).filter(function (x) { return x[0] !== barcode; });
    l.unshift([barcode, einheit]);
    return A.schreiben(K.einheiten, l.slice(0, EINHEITEN_MAX));
  }

  /* "Küche zurücksetzen" */
  function zuruecksetzen() {
    [K.kueche, K.protokoll, K.einheiten].forEach(A.entfernen);
    sitzungBeenden();
  }

  root.KuecheDaten = {
    kueche: kueche, kuecheSichern: kuecheSichern, kohortenSichern: kohortenSichern,
    sitzung: sitzung, sitzungSichern: sitzungSichern, sitzungBeenden: sitzungBeenden,
    aktivitaet: aktivitaet, sitzungAbgelaufen: sitzungAbgelaufen,
    protokoll: protokoll, protokollieren: protokollieren,
    lieferanten: lieferanten, lieferantMerken: lieferantMerken,
    einheitFuer: einheitFuer, einheitMerken: einheitMerken, zuruecksetzen: zuruecksetzen
  };
})(typeof window !== 'undefined' ? window : this);
