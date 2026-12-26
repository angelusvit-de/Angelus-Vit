/* Angelus Vit – gemeinsame Grundlage aller App-Seiten.
 *
 * 1. Zoom sperren: Native Apps lassen sich nicht mit zwei Fingern zoomen,
 *    eine installierte Web-App soll sich genauso verhalten. iOS ignoriert
 *    "user-scalable=no" im Viewport teilweise, deshalb werden die Gesten
 *    zusätzlich hier abgefangen. Doppeltipp-Zoom verhindert das CSS
 *    (touch-action: manipulation).
 *
 * 2. Textgröße: Wer nicht zoomen kann, braucht größere Schrift auf Wunsch –
 *    wie "Dynamische Schrift" bei iOS. Die Wahl bleibt auf dem Gerät und
 *    gilt für alle Seiten der App.
 */
(function (global) {
  'use strict';

  var SCHLUESSEL = 'angelus-textgroesse';
  var STUFEN = ['normal', 'gross', 'sehr-gross'];

  function lies() {
    try {
      var wert = global.localStorage.getItem(SCHLUESSEL);
      return STUFEN.indexOf(wert) >= 0 ? wert : 'normal';
    } catch (e) { return 'normal'; }
  }

  function anwenden(wert) {
    global.document.documentElement.setAttribute('data-textgroesse', wert);
  }

  anwenden(lies());

  function sperre(e) { e.preventDefault(); }
  global.document.addEventListener('gesturestart', sperre, { passive: false });
  global.document.addEventListener('gesturechange', sperre, { passive: false });
  global.document.addEventListener('gestureend', sperre, { passive: false });
  global.document.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  global.AngelusBasis = {
    STUFEN: STUFEN,
    getTextgroesse: lies,
    setTextgroesse: function (wert) {
      if (STUFEN.indexOf(wert) < 0) return;
      try { global.localStorage.setItem(SCHLUESSEL, wert); } catch (e) {}
      anwenden(wert);
    }
  };
})(window);
