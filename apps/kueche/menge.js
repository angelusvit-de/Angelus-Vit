/* Angelus Vit Küche – Eingabefeld für eine Menge: große Tasten für minus und
 * plus, direkte Eingabe, Einheit. Rechnen und Prüfen: lager.js.
 *
 * MengenFeld.neu(behaelter, {
 *   praefix    Kennung der Felder, z. B. 'menge'
 *   titel      Beschriftung
 *   einheit    Funktion: feste Einheit von woanders (dann keine Auswahl)
 *   geaendert  Funktion nach jeder Änderung
 *   mitNull    true: 0 ist erlaubt (Rest)
 * })
 */
(function (global) {
  'use strict';

  function neu(ziel, o) {
    var p = o.praefix;
    function el(teil) { return document.getElementById(p + '-' + teil); }
    function einheit() {
      if (o.einheit) return o.einheit();
      return (ziel.querySelector('input[name="' + p + '-einheit"]:checked') || {}).value || 'stueck';
    }
    function geaendert() { if (o.geaendert) o.geaendert(); }

    ziel.innerHTML = '<fieldset class="menge"><legend id="' + p + '-titel">' + o.titel + '</legend>' +
      '<div class="menge-zeile">' +
      '<button type="button" class="menge-taste" id="' + p + '-minus" aria-label="Eins weniger">−</button>' +
      '<input type="text" class="menge-wert" id="' + p + '-wert" autocomplete="off" aria-labelledby="' + p + '-titel" aria-describedby="' + p + '-fehler">' +
      '<button type="button" class="menge-taste" id="' + p + '-plus" aria-label="Eins mehr">+</button></div>' +
      (o.einheit ? '' : '<div class="menge-einheiten" role="radiogroup" aria-label="Einheit">' + Lager.EINHEITEN.map(function (e) {
        return '<label><input type="radio" name="' + p + '-einheit" value="' + e.id + '"><span>' + e.label + '</span></label>';
      }).join('') + '</div>') + '<p class="menge-fehler" id="' + p + '-fehler" role="alert"></p></fieldset>';

    var feld = el('wert');
    el('minus').onclick = function () { schritt(-1); };
    el('plus').onclick = function () { schritt(1); };
    // Beim Antippen alles markieren: die 1 muss nicht erst gelöscht werden
    feld.addEventListener('focus', function () { setTimeout(function () { feld.select(); }, 0); });
    feld.addEventListener('input', function () { el('fehler').textContent = ''; geaendert(); });
    ziel.querySelectorAll('input[type="radio"]').forEach(function (r) {
      r.onchange = function () { tastatur(); pruefen(); geaendert(); };
    });

    function schritt(richtung) {
      feld.value = Lager.zahlText(Lager.schritt(feld.value, einheit(), richtung, o.mitNull));
      el('fehler').textContent = '';
      geaendert();
    }
    function tastatur() {
      feld.setAttribute('inputmode', Lager.einheit(einheit()).komma ? 'decimal' : 'numeric');
    }
    function einheitVorschlagen(barcode) {
      if (o.einheit) return tastatur();
      var id = KuecheDaten.einheitFuer(barcode) || 'stueck';
      ziel.querySelector('input[value="' + id + '"]').checked = true;
      tastatur();
      geaendert();
    }
    /* Neues Produkt: Menge 1 und die zuletzt benutzte Einheit dieses Barcodes */
    function vorgeben(barcode) {
      feld.value = '1';
      el('fehler').textContent = '';
      einheitVorschlagen(barcode);
    }
    /* Fehlertext oder ''. Ein Fehler wird auch am Feld gezeigt. */
    function pruefen() {
      var f = Lager.mengeLesen(feld.value, einheit(), o.mitNull).fehler || '';
      el('fehler').textContent = f;
      return f;
    }
    function zumFeld() {
      feld.scrollIntoView({ block: 'center', behavior: 'smooth' });
      try { feld.focus({ preventScroll: true }); } catch (e) {}
    }
    /* { wert, einheit } oder null */
    function lesen() {
      var g = Lager.mengeLesen(feld.value, einheit(), o.mitNull);
      return g.fehler ? null : { wert: g.wert, einheit: einheit() };
    }
    function setzen(wert) { feld.value = Lager.zahlText(wert); el('fehler').textContent = ''; geaendert(); }
    function waehlen(id) { if (!o.einheit) { ziel.querySelector('input[value="' + id + '"]').checked = true; tastatur(); } }
    function leeren() { feld.value = ''; el('fehler').textContent = ''; geaendert(); }
    function titel(text) { el('titel').textContent = text; }

    vorgeben('');
    return { vorgeben: vorgeben, einheitVorschlagen: einheitVorschlagen, tastatur: tastatur, einheit: einheit,
             pruefen: pruefen, zumFeld: zumFeld, lesen: lesen, setzen: setzen, waehlen: waehlen, leeren: leeren, titel: titel };
  }

  global.MengenFeld = { neu: neu };
})(window);
