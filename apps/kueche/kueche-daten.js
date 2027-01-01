/* Angelus Vit Küche – alle gespeicherten Küchendaten an einer Stelle.
 *
 * Nur hier stehen die Speichernamen der Küche. Alles bleibt auf dem Gerät.
 * Jedes Speichern gibt zurück, ob es geklappt hat (siehe ablage.js).
 * Bilder liegen in IndexedDB (lieferschein.js, fotos.js).
 */
(function (root) {
  'use strict';

  var A = root.Ablage;
  var K = {
    kueche: 'angelusvit.kueche',
    protokoll: 'angelusvit.kueche.protokoll',
    lieferanten: 'angelusvit.kueche.lieferanten',
    einheiten: 'angelusvit.kueche.einheiten',
    reklamationen: 'angelusvit.kueche.reklamationen',
    schritt: 'angelusvit.kueche.letzterschritt',
    mindest: 'angelusvit.kueche.mindest',
    zaehlung: 'angelusvit.kueche.zaehlung',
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
  /* e: { person, rolle, typ, text, menge?: { wert, einheit }, lieferant? }
   * oder eine Liste davon (älteste zuerst) */
  function protokollieren(e) {
    var l = protokoll();
    [].concat(e).forEach(function (x) { l.unshift(Object.assign({ zeit: new Date().toISOString() }, x)); });
    if (l.length > PROT_MAX) l.length = PROT_MAX;
    return A.schreiben(K.protokoll, l);
  }

  // ------------------------------------------------------------ Reklamationen
  /* { id, version: 1, zeit, tag (lokal JJJJ-MM-TT), person, name, barcode, mhd,
   *   charge, lieferant, lieferdatum, grund, menge, einheit, behandlung, notiz,
   *   fotos: [id], lieferscheinId, stand, verlauf: [{ stand, von, zeit }] }
   * Die Fotos liegen in IndexedDB (fotos.js). */
  function reklamationen() { return liste(K.reklamationen); }

  /* Reklamationen und Protokoll gehören zusammen: klappt eines nicht, gilt
   * nichts davon. Gibt zurück, ob beides gespeichert ist. */
  function reklamationenSichern(neu, protokollEintraege) {
    var vorher = reklamationen();
    if (A.schreiben(K.reklamationen, neu) && protokollieren(protokollEintraege)) return true;
    if (vorher.length) A.schreiben(K.reklamationen, vorher); else A.entfernen(K.reklamationen);
    return false;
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

  // ------------------------------------------------------------ Mindestbestand
  /* [{ schluessel (Lager.artikelSchluessel), name, menge, einheit }] */
  function mindest() { return liste(K.mindest); }
  // Wie bei Reklamationen: gilt nur zusammen mit dem Protokoll
  function mindestSichern(neu, protokollEintrag) {
    var vorher = mindest();
    if (A.schreiben(K.mindest, neu) && protokollieren(protokollEintrag)) return true;
    if (vorher.length) A.schreiben(K.mindest, vorher); else A.entfernen(K.mindest);
    return false;
  }
  /* Angefangenes "Kurz zählen": { begonnen, fertig: [Kennung] } oder null */
  function zaehlung() { var z = A.lesen(K.zaehlung, null); return z && Array.isArray(z.fertig) ? z : null; }
  function zaehlungSichern(z) { if (z) return A.schreiben(K.zaehlung, z); A.entfernen(K.zaehlung); return true; }

  // ------------------------------------------------------------ Letzter Schritt im Bestand
  function letzterSchritt() { return A.lesen(K.schritt, null); }
  /* Ohne gespeicherten Schritt gibt es nur kein "Rückgängig"; der Bestand selbst
   * ist da schon gesichert. Ein älterer Schritt darf dann nicht stehen bleiben. */
  function schrittSichern(s) { if (!s || !A.schreiben(K.schritt, s)) A.entfernen(K.schritt); }

  /* "Küche zurücksetzen". Die Produkte löscht vorher produkteVergessen(). */
  function zuruecksetzen() {
    [K.kueche, K.protokoll, K.einheiten, K.reklamationen, K.schritt, K.mindest, K.zaehlung, K.lieferanten].forEach(A.entfernen);
    sitzungBeenden();
  }

  root.KuecheDaten = {
    kueche: kueche, kuecheSichern: kuecheSichern, kohortenSichern: kohortenSichern,
    sitzung: sitzung, sitzungSichern: sitzungSichern, sitzungBeenden: sitzungBeenden,
    aktivitaet: aktivitaet, sitzungAbgelaufen: sitzungAbgelaufen,
    reklamationen: reklamationen, reklamationenSichern: reklamationenSichern,
    mindest: mindest, mindestSichern: mindestSichern, zaehlung: zaehlung, zaehlungSichern: zaehlungSichern,
    letzterSchritt: letzterSchritt, schrittSichern: schrittSichern,
    protokoll: protokoll, protokollieren: protokollieren,
    lieferanten: lieferanten, lieferantMerken: lieferantMerken,
    einheitFuer: einheitFuer, einheitMerken: einheitMerken, zuruecksetzen: zuruecksetzen
  };
})(typeof window !== 'undefined' ? window : this);
