/* Angelus Vit – die eine Stelle, über die auf dem Gerät gespeichert wird.
 *
 * Schreiben meldet immer, ob es geklappt hat. Schlägt es fehl (meist ist der
 * Speicher voll), muss die Oberfläche das sagen und darf nie so tun, als
 * wäre gespeichert. Später kann hier eine Datenbank dahinterliegen.
 *
 * Läuft im Browser (window.Ablage) und in Tests.
 */
(function (root) {
  'use strict';

  var PRODUKTE = 'angelus-products';

  function lesen(schluessel, standard) {
    try {
      var wert = JSON.parse(root.localStorage.getItem(schluessel));
      return wert == null ? standard : wert;
    } catch (e) { return standard; }
  }
  // true nur, wenn der Wert wirklich gespeichert ist
  function schreiben(schluessel, wert) {
    try {
      var text = JSON.stringify(wert);
      root.localStorage.setItem(schluessel, text);
      return root.localStorage.getItem(schluessel) === text;
    } catch (e) { return false; }
  }
  function entfernen(schluessel) {
    try { root.localStorage.removeItem(schluessel); return true; } catch (e) { return false; }
  }

  // Produktliste (gemeinsam für Startseite und geführte Erfassung)
  function produkte() {
    var liste = lesen(PRODUKTE, []);
    return Array.isArray(liste) ? liste : [];
  }
  function produkteSichern(liste) { return schreiben(PRODUKTE, liste); }

  root.Ablage = {
    lesen: lesen, schreiben: schreiben, entfernen: entfernen,
    produkte: produkte, produkteSichern: produkteSichern,
    FEHLER: 'Nicht gespeichert. Der Speicher auf diesem Gerät ist vermutlich voll. Bitte Platz schaffen und noch einmal versuchen.'
  };
})(typeof window !== 'undefined' ? window : this);
