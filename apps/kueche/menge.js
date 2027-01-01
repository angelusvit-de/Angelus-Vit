/* Angelus Vit Küche – Eingabefeld für die Menge: große Tasten für minus und
 * plus, direkte Eingabe, Einheit. Genutzt von der einzelnen Prüfung und der
 * geführten Erfassung. Rechnen und Prüfen: lager.js. */
(function (global) {
  'use strict';

  var ziel = null;

  function el(id) { return document.getElementById(id); }
  function einheit() { return (ziel.querySelector('input[name="menge-einheit"]:checked') || {}).value || 'stueck'; }

  function aufbauen(behaelter) {
    ziel = behaelter;
    ziel.innerHTML = '<fieldset class="menge"><legend>Menge</legend>' +
      '<div class="menge-zeile">' +
      '<button type="button" class="menge-taste" id="menge-minus" aria-label="Eins weniger">−</button>' +
      '<input type="text" id="menge-wert" autocomplete="off" aria-label="Menge" aria-describedby="menge-fehler">' +
      '<button type="button" class="menge-taste" id="menge-plus" aria-label="Eins mehr">+</button></div>' +
      '<div class="menge-einheiten" role="radiogroup" aria-label="Einheit">' + Lager.EINHEITEN.map(function (e) {
        return '<label><input type="radio" name="menge-einheit" value="' + e.id + '"><span>' + e.label + '</span></label>';
      }).join('') + '</div><p class="menge-fehler" id="menge-fehler" role="alert"></p></fieldset>';
    var feld = el('menge-wert');
    el('menge-minus').onclick = function () { schritt(-1); };
    el('menge-plus').onclick = function () { schritt(1); };
    // Beim Antippen alles markieren: die 1 muss nicht erst gelöscht werden
    feld.addEventListener('focus', function () { setTimeout(function () { feld.select(); }, 0); });
    feld.addEventListener('input', function () { el('menge-fehler').textContent = ''; });
    ziel.querySelectorAll('input[name="menge-einheit"]').forEach(function (r) {
      r.onchange = function () { tastatur(); pruefen(); };
    });
    vorgeben('');
  }

  function schritt(richtung) {
    el('menge-wert').value = Lager.zahlText(Lager.schritt(el('menge-wert').value, einheit(), richtung));
    el('menge-fehler').textContent = '';
  }
  function tastatur() {
    el('menge-wert').setAttribute('inputmode', Lager.einheit(einheit()).komma ? 'decimal' : 'numeric');
  }

  function einheitVorschlagen(barcode) {
    var id = KuecheDaten.einheitFuer(barcode) || 'stueck';
    ziel.querySelector('input[value="' + id + '"]').checked = true;
    tastatur();
  }
  /* Neues Produkt: Menge 1 und die zuletzt benutzte Einheit dieses Barcodes */
  function vorgeben(barcode) {
    el('menge-wert').value = '1';
    el('menge-fehler').textContent = '';
    einheitVorschlagen(barcode);
  }

  /* Fehlertext oder ''. Ein Fehler wird auch am Feld gezeigt. */
  function pruefen() {
    var f = Lager.mengeLesen(el('menge-wert').value, einheit()).fehler || '';
    el('menge-fehler').textContent = f;
    return f;
  }
  function zumFeld() {
    el('menge-wert').scrollIntoView({ block: 'center', behavior: 'smooth' });
    try { el('menge-wert').focus({ preventScroll: true }); } catch (e) {}
  }
  /* { wert, einheit } oder null */
  function lesen() {
    var g = Lager.mengeLesen(el('menge-wert').value, einheit());
    return g.fehler ? null : { wert: g.wert, einheit: einheit() };
  }

  global.MengenFeld = { aufbauen: aufbauen, vorgeben: vorgeben, einheitVorschlagen: einheitVorschlagen,
                        pruefen: pruefen, zumFeld: zumFeld, lesen: lesen };
})(window);
