/* Angelus Vit Küche – ein Fenster über der ganzen Ansicht (Lieferscheine,
 * Reklamationen, Bestand). Es ist immer nur eines offen. Dazu Teilen und
 * Kopieren eines Textes; verschickt wird nie etwas von selbst. */
(function (global) {
  'use strict';

  var fenster = null, geradeZu = false;
  // titelId: Kennung der Überschrift im Inhalt
  function zeigen(html, titelId) {
    aufraeumen();
    if (!fenster) {
      fenster = document.createElement('div');
      fenster.className = 'onboarding ls-fenster';
      fenster.setAttribute('role', 'dialog');
      fenster.setAttribute('aria-modal', 'true');
      document.body.appendChild(fenster);
    }
    // Von rechts herein nur beim Öffnen, nicht bei jedem neuen Inhalt
    // und nicht, wenn darunter das vorige Fenster wieder erscheint
    if (fenster.hidden || !fenster.innerHTML) {
      fenster.classList.remove('herein');
      fenster.style.animation = '';   // von zurueck.js angehalten
      void fenster.offsetWidth;
      if (!geradeZu) fenster.classList.add('herein');
    }
    fenster.setAttribute('aria-labelledby', titelId);
    fenster.innerHTML = '<div class="onboarding-box">' + html + '</div>';
    fenster.hidden = false;
    fenster.scrollTop = 0;
    return fenster;
  }
  // Adressen gespeicherter Bilder freigeben (img mit data-url)
  function aufraeumen() {
    if (fenster) fenster.querySelectorAll('img[data-url]').forEach(function (i) { URL.revokeObjectURL(i.src); });
  }
  function schliessen() {
    aufraeumen();
    geradeZu = true;
    setTimeout(function () { geradeZu = false; }, 0);
    if (fenster) { fenster.hidden = true; fenster.innerHTML = ''; }
  }

  /* Knöpfe für ein Textfeld: "Text teilen" nur, wo das Gerät es kann.
   * weitere: zusätzliches HTML in derselben Reihe */
  function textKnoepfe(weitere) {
    return '<div class="ls-aufnahme">' + (navigator.share ? '<button type="button" class="button-secondary" data-text-teilen>Text teilen</button>' : '') +
      '<button type="button" class="button-secondary" data-text-kopieren>Text kopieren</button>' + (weitere || '') + '</div>';
  }
  function textVerbinden(feldId, meldungId) {
    var feld = document.getElementById(feldId), meldung = document.getElementById(meldungId);
    var teilen = fenster.querySelector('[data-text-teilen]');
    if (teilen) teilen.onclick = function () {
      navigator.share({ text: feld.value }).catch(function (err) {
        if (err && err.name !== 'AbortError') meldung.textContent = 'Teilen hat nicht geklappt. Bitte den Text kopieren.';
      });
    };
    function fertig(ok) { meldung.textContent = ok ? 'Text kopiert.' : 'Kopieren hat nicht geklappt. Bitte den Text markieren und von Hand kopieren.'; }
    function alt() {
      feld.focus(); feld.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      fertig(ok);
    }
    fenster.querySelector('[data-text-kopieren]').onclick = function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(feld.value).then(function () { fertig(true); }, alt);
      else alt();
    };
  }

  global.Fenster = { zeigen: zeigen, schliessen: schliessen, textKnoepfe: textKnoepfe, textVerbinden: textVerbinden };
})(window);
