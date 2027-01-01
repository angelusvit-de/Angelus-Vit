/* Angelus Vit Küche – Anmeldung, Lieferant, Menge und Protokoll für die
 * geführte Erfassung. Der Ablauf steht in kern/web/erfassung.js. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  // Nur mit gültiger Anmeldung (sonst zur Anmeldung in der App)
  function kuechenPerson() {
    var d = KuecheDaten.kueche();
    if (!d || KuecheDaten.sitzungAbgelaufen(d)) return null;
    var id = KuecheDaten.sitzung().personId;
    var p = d.team.filter(function (t) { return t.id === id; })[0];
    return p ? p.name : null;
  }
  if (!kuechenPerson()) location.replace('index.html');

  // Bedienung hier zählt als Aktivität, damit die Anmeldung nicht abläuft
  document.addEventListener('pointerdown', KuecheDaten.aktivitaet, { passive: true });

  MengenFeld.aufbauen($('menge-feld'));

  // Lieferant: einmal wählen, gilt für die ganze Lieferung
  KuecheDaten.lieferanten().forEach(function (l) {
    var o = document.createElement('option');
    o.value = l;
    $('lieferanten').appendChild(o);
  });
  function lieferant() { return $('feld-lieferant').value.trim(); }

  var weiterer = null;
  $('btn-weiterer').addEventListener('click', function () { if (weiterer) weiterer(); });

  window.ErfassungApp = {
    aufgenommenText: 'In die Digi-Küche aufgenommen',
    fertigText: 'Lieferung erfasst',
    texte: {
      bereit: 'Bereit für die Lieferung',
      bereitHilfe: 'Die App führt dich Artikel für Artikel: erst der Barcode, dann das Haltbarkeitsdatum, dann die Menge. Tippe auf „Kamera starten“.',
      vollstaendig: 'Lieferung vollständig erfasst',
      wirdGeprueft: 'Einen Moment, die Lieferung wird geprüft …'
    },
    schrittGewechselt: function () { $('btn-weiterer').hidden = true; weiterer = null; },
    // Gleicher Artikel mit anderem Datum: nur auf ausdrücklichen Tipp, sonst
    // würde die Kamera dieselbe Packung sofort noch einmal aufnehmen
    schonErfasst: function (weiter) { weiterer = weiter; $('btn-weiterer').hidden = false; },
    felderZeigen: function (barcode) { MengenFeld.vorgeben(barcode); },
    eingabenPruefen: function () {
      if (!MengenFeld.pruefen()) return true;
      MengenFeld.zumFeld();
      return false;
    },
    ergaenzen: function (eintrag) {
      var wer = kuechenPerson() || '';
      var m = MengenFeld.lesen();
      if (wer) eintrag.erfasstVon = wer;
      if (m) eintrag.menge = Lager.neueMenge(m.wert, m.einheit, wer, new Date().toISOString());
      if (lieferant()) eintrag.wareneingang = { lieferant: lieferant() };
    },
    // Ins Küchenprotokoll (bleibt auf dem Gerät)
    gespeichert: function (eintrag) {
      if (eintrag.menge) KuecheDaten.einheitMerken(eintrag.barcode, eintrag.menge.einheit);
      KuecheDaten.lieferantMerken(lieferant());
      var ok = KuecheDaten.protokollieren({
        person: eintrag.erfasstVon || '–', rolle: '', typ: 'wareneingang',
        text: eintrag.name + (eintrag.mhd && eintrag.mhd !== '–' ? ', MHD ' + eintrag.mhd : '') + ' – ' + Lager.geliefertText(eintrag) +
          (lieferant() ? ' · Lieferant ' + lieferant() : '') + ' · bei „Lieferung erfassen“ aufgenommen',
        menge: eintrag.menge ? { wert: eintrag.menge.geliefert, einheit: eintrag.menge.einheit } : null, lieferant: lieferant()
      });
      return ok ? '' : 'Der Artikel ist gespeichert, aber der Eintrag im Protokoll nicht. Der Speicher auf diesem Gerät ist vermutlich voll.';
    },
    zusatz: function (eintrag) { return Lager.geliefertText(eintrag); }
  };
})();
