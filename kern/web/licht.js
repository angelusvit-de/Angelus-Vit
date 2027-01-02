/* Angelus Vit – Kameralicht (Taschenlampe) beim Scannen
 *
 * Nur wo der Browser es anbietet (Kamera meldet "torch"). Sonst bleibt der
 * Knopf verborgen, statt eine Funktion vorzutäuschen, die nicht geht.
 */
(function (global) {
  'use strict';

  function spur(stream) {
    return stream && stream.getVideoTracks ? stream.getVideoTracks()[0] : null;
  }

  function verfuegbar(stream) {
    var s = spur(stream);
    try {
      var kann = s && s.getCapabilities ? s.getCapabilities() : null;
      return !!(kann && kann.torch);
    } catch (e) { return false; }
  }

  /* Schaltet das Licht. Ergebnis: true, wenn es jetzt an ist. */
  async function setzen(stream, an) {
    var s = spur(stream);
    if (!s) return false;
    try {
      await s.applyConstraints({ advanced: [{ torch: !!an }] });
      return !!an;
    } catch (e) {
      return false;
    }
  }

  /* Verbindet einen Knopf mit dem laufenden Kamerastrom. Manche Geräte
   * melden "torch" erst kurz nach dem Start, daher ein zweiter Blick. */
  function knopfVerbinden(knopf, holeStream) {
    if (!knopf) return;
    var an = false;
    function zeigen() {
      knopf.setAttribute('aria-pressed', an ? 'true' : 'false');
      knopf.setAttribute('aria-label', an ? 'Licht ausschalten' : 'Licht einschalten');
      var text = knopf.querySelector('[data-licht-text]');
      if (text) text.textContent = an ? 'Licht aus' : 'Licht an';
    }
    knopf.addEventListener('click', async function () {
      an = await setzen(holeStream(), !an);
      zeigen();
    });
    return {
      pruefen: function () {
        an = false; zeigen();
        knopf.hidden = !verfuegbar(holeStream());
        if (knopf.hidden) setTimeout(function () { knopf.hidden = !verfuegbar(holeStream()); }, 700);
      },
      aus: function () { an = false; zeigen(); knopf.hidden = true; }
    };
  }

  global.KameraLicht = { verfuegbar: verfuegbar, setzen: setzen, knopfVerbinden: knopfVerbinden };
})(window);
