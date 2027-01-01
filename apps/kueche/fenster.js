/* Angelus Vit Küche – ein Fenster über der ganzen Ansicht (Lieferscheine,
 * Reklamationen). Es ist immer nur eines offen. */
(function (global) {
  'use strict';

  var fenster = null;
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
    if (fenster) { fenster.hidden = true; fenster.innerHTML = ''; }
  }

  global.Fenster = { zeigen: zeigen, schliessen: schliessen };
})(window);
