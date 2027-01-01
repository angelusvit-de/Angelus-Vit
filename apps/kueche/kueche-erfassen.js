/* Angelus Vit Küche – Anmeldung und Protokoll für die geführte Erfassung.
 * Der Ablauf steht in kern/web/erfassung.js. */
(function () {
  'use strict';

  // Nur mit gültiger Anmeldung (sonst zur Anmeldung in der App)
  function kuechenPerson() {
    try {
      var d = JSON.parse(localStorage.getItem('angelusvit.kueche'));
      var s = JSON.parse(sessionStorage.getItem('angelusvit.kueche.sitzung'));
      if (!d || !s) return null;
      if (Date.now() - (s.zuletzt || 0) > (d.abmeldenNachMin || 10) * 60000) return null;
      var p = d.team.filter(function (t) { return t.id === s.personId; })[0];
      return p ? p.name : null;
    } catch (e) { return null; }
  }
  if (!kuechenPerson()) location.replace('index.html');

  // Bedienung hier zählt als Aktivität, damit die Anmeldung nicht abläuft
  document.addEventListener('pointerdown', function () {
    try {
      var s = JSON.parse(sessionStorage.getItem('angelusvit.kueche.sitzung'));
      if (s) { s.zuletzt = Date.now(); sessionStorage.setItem('angelusvit.kueche.sitzung', JSON.stringify(s)); }
    } catch (e) {}
  }, { passive: true });

  window.ErfassungApp = {
    aufgenommenText: 'In die Digi-Küche aufgenommen',
    fertigText: 'Wareneingang erfasst',
    ergaenzen: function (eintrag, mhd) {
      var wer = kuechenPerson();
      if (!wer) return;
      eintrag.erfasstVon = wer;
      // Ins Küchenprotokoll (bleibt auf dem Gerät)
      try {
        var prot = JSON.parse(localStorage.getItem('angelusvit.kueche.protokoll')) || [];
        prot.unshift({ zeit: new Date().toISOString(), person: wer, rolle: '', typ: 'pruefung',
                       text: eintrag.name + (mhd ? ', MHD ' + mhd : '') + ' – beim Einkauf erfassen aufgenommen' });
        if (prot.length > 3000) prot.length = 3000;
        localStorage.setItem('angelusvit.kueche.protokoll', JSON.stringify(prot));
      } catch (e) {}
    }
  };
})();
