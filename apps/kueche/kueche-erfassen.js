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

  // Zurück führt dorthin, wo "Lieferung erfassen" geöffnet wurde
  if (location.search === '?von=annahme') document.querySelector('header a').href = 'index.html#annahme';

  Annahme.aufbauen();

  // Lieferant: einmal wählen, gilt für die ganze Lieferung
  KuecheDaten.lieferanten().forEach(function (l) {
    var o = document.createElement('option');
    o.value = l;
    $('lieferanten').appendChild(o);
  });
  function lieferant() { return $('feld-lieferant').value.trim(); }

  Annahme.fehltFeld($('fehlt-feld'), { person: function () { return kuechenPerson() || ''; }, rolle: function () { return ''; }, lieferant: lieferant });

  var weiterer = null;
  $('btn-weiterer').addEventListener('click', function () { if (weiterer) weiterer(); });

  window.ErfassungApp = {
    get aufgenommenText() { return Annahme.aufgenommenText(); },
    fertigText: 'Lieferung erfasst',
    texte: {
      bereit: 'Bereit für die Lieferung',
      bereitHilfe: 'Erst Barcode, dann Datum, dann Menge.',
      vollstaendig: 'Lieferung vollständig erfasst',
      wirdGeprueft: 'Einen Moment, die Lieferung wird geprüft …'
    },
    schrittGewechselt: function () { $('btn-weiterer').hidden = true; weiterer = null; },
    // Gleicher Artikel mit anderem Datum: nur auf ausdrücklichen Tipp, sonst
    // würde die Kamera dieselbe Packung sofort noch einmal aufnehmen
    schonErfasst: function (weiter) { weiterer = weiter; $('btn-weiterer').hidden = false; },
    felderZeigen: function (barcode) { Annahme.neu(barcode); },
    eingabenPruefen: Annahme.pruefen,
    ergaenzen: function (eintrag) { return Annahme.ergaenzen(eintrag, kuechenPerson() || '', lieferant()); },
    // Küchenprotokoll und Reklamationen (bleiben auf dem Gerät)
    gespeichert: function (eintrag) {
      return Annahme.speichern(eintrag, { person: eintrag.erfasstVon || '', zusatz: 'bei „Lieferung erfassen“ aufgenommen', lieferung: true });
    },
    zusatz: Annahme.kurz
  };
})();
