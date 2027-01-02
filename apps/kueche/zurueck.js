/* Angelus Vit Küche – Zurückwischen: vom linken Bildschirmrand nach rechts
 * wischen ist dasselbe wie der Zurück-Knopf, der gerade zu sehen ist
 * ("‹ Mehr", "Schließen", "Abbrechen"). Die Seite folgt dem Finger; wer zu kurz
 * wischt, bleibt. Die Zurück-Geste des Geräts (Android) tut dasselbe.
 * Ohne sichtbaren Zurück-Knopf passiert nichts; die Anmeldung und Rückfragen
 * lassen sich nicht wegwischen.
 */
(function (global) {
  'use strict';

  var RAND = 28;         // so nah am Rand muss der Finger aufsetzen (px)
  var DAUER = 200;       // Rest des Weges nach dem Loslassen (ms)
  var d = document;

  function sichtbar(el) { return !!el && el.getClientRects().length > 0; }
  function eins(auswahl) { return Array.prototype.filter.call(d.querySelectorAll(auswahl), sichtbar)[0]; }

  /* Was liegt oben, und welcher Knopf führt zurück?
   * { flaeche, knopf, frage?: Rückfrage vor dem Verwerfen, unten?: Ansicht darunter } */
  function ziel() {
    if (eins('.kueche-overlay, .modal-overlay, .av-best')) return null;
    var oben = eins('.ls-betrachter') || eins('.scanner-overlay') || eins('.ls-fenster');
    if (oben) {
      var k = oben.querySelector('#ls-b-zu, .scanner-close, [data-zurueck]');
      return k && { flaeche: oben, knopf: k };
    }
    var p = d.getElementById('pruef-bereich');
    if (sichtbar(p)) {
      var offen = !p.classList.contains('nur-ergebnis') && (d.getElementById('input-barcode').value || d.getElementById('input-name').value);
      return { flaeche: p, knopf: p.querySelector('.kue-zurueck'), frage: offen ? 'Das Produkt ist noch nicht gespeichert. Trotzdem zurück?' : '' };
    }
    var seite = d.querySelector('.view.active'), zurueck = seite && seite.querySelector(':scope > .kue-zurueck');
    if (zurueck) return { flaeche: seite, knopf: zurueck, unten: d.getElementById('view-mehr') };
    var link = d.querySelector('body.herein > header a');
    return link && { flaeche: d.querySelector('main'), knopf: link,
      frage: sichtbar(d.getElementById('pruefen')) ? 'Das aktuelle Produkt ist noch nicht übernommen. Trotzdem zurück?' : '' };
  }
  // true, wenn es wirklich zurückging
  function zurueck(z) {
    if (z.frage && !global.confirm(z.frage)) return false;
    z.knopf.click();
    return !sichtbar(z.knopf) || z.knopf.tagName === 'A';
  }

  // ------------------------------------------------------------ Wischen
  var zug = null;        // laufende Geste

  function zoom() { return parseFloat(getComputedStyle(d.body).zoom) || 1; }
  function schieben(x) {
    zug.x = Math.max(0, x);
    zug.z.flaeche.style.transform = 'translateX(' + zug.x / zug.zoom + 'px)';
    if (zug.z.unten) zug.z.unten.style.transform = 'translateX(' + -20 * (1 - Math.min(1, zug.x / global.innerWidth)) + '%)';
  }
  function greifen() {
    zug.zieht = true;
    // Läuft das Hereinschieben noch, sofort abschließen; und nicht noch einmal
    // beginnen, wenn die Seite doch stehen bleibt
    if (zug.z.unten && Seitenwechsel.raeumen) Seitenwechsel.raeumen();
    zug.z.flaeche.style.animation = 'none';
    zug.z.flaeche.classList.add('gezogen');
    if (zug.z.unten) {
      d.querySelector('main').classList.add('wechsel');
      zug.z.unten.classList.add('darunter');
      zug.z.unten.style.top = global.scrollY / zug.zoom + 'px';
    }
  }
  function loslassen() {
    var z = zug.z;
    [z.flaeche, z.unten].forEach(function (el) {
      if (!el) return;
      el.classList.remove('gezogen', 'darunter', 'gleitet');
      el.style.transform = el.style.top = '';
    });
    if (z.unten) d.querySelector('main').classList.remove('wechsel');
    zug = null;
  }
  function beenden(weiter) {
    var z = zug.z, ruhig = global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    zug.fertig = true;
    [z.flaeche, z.unten].forEach(function (el) { if (el) el.classList.add('gleitet'); });
    void z.flaeche.offsetWidth;
    schieben(weiter ? global.innerWidth + 60 : 0);
    setTimeout(function () {
      if (!weiter) return loslassen();
      // Eine andere Seite wird geladen: bis dahin draußen bleiben
      if (z.knopf.tagName === 'A') { if (!zurueck(z)) loslassen(); else zug = null; return; }
      api.gewischt = true;
      try { zurueck(z); } finally { api.gewischt = false; loslassen(); }
    }, ruhig ? 0 : DAUER);
  }

  d.addEventListener('touchstart', function (ev) {
    if (zug) { if (!zug.fertig && ev.touches.length > 1) { if (zug.zieht) beenden(false); else zug = null; } return; }
    var t = ev.touches[0];
    if (ev.touches.length !== 1 || t.clientX > RAND || (ev.target.closest && ev.target.closest('nav.tabbar'))) return;
    var z = ziel();
    if (!z) return;
    // Sonst blättert das iPhone selbst im Verlauf. Der Tipp wird unten nachgeholt.
    if (ev.cancelable) ev.preventDefault();
    zug = { z: z, x0: t.clientX, y0: t.clientY, y: t.clientY, x: 0, zoom: zoom(), tipp: ev.target, spur: [] };
  }, { passive: false });

  d.addEventListener('touchmove', function (ev) {
    if (!zug || zug.fertig) return;
    var t = ev.touches[0], dx = t.clientX - zug.x0, dy = t.clientY - zug.y0;
    if (!zug.zieht && !zug.rollt) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (dx > Math.abs(dy)) greifen(); else zug.rollt = true;
    }
    if (ev.cancelable) ev.preventDefault();
    if (zug.zieht) {
      schieben(dx);
      zug.spur = zug.spur.filter(function (s) { return ev.timeStamp - s.t < 100; }).concat({ t: ev.timeStamp, x: dx });
    } else {
      // Senkrecht am Rand: normal scrollen
      var f = zug.z.flaeche, roller = getComputedStyle(f).position === 'fixed' ? f : global;
      roller.scrollBy(0, zug.y - t.clientY);
      zug.y = t.clientY;
    }
  }, { passive: false });

  d.addEventListener('touchend', function (ev) {
    if (!zug || zug.fertig) return;
    if (zug.zieht) {
      var a = zug.spur[0], e = zug.spur[zug.spur.length - 1];
      var tempo = a && ev.timeStamp - e.t < 100 && e.t > a.t ? (e.x - a.x) / (e.t - a.t) : 0;   // px je ms
      return beenden(tempo > -0.1 && (zug.x > global.innerWidth * 0.35 || (tempo > 0.4 && zug.x > 30)));
    }
    var tipp = !zug.rollt && ev.cancelable && zug.tipp;
    zug = null;
    if (!tipp) return;
    ev.preventDefault();
    var feld = tipp.closest('input, textarea, select');
    if (feld) feld.focus();
    tipp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: global }));
  }, { passive: false });
  d.addEventListener('touchcancel', function () {
    if (!zug || zug.fertig) return;
    if (zug.zieht) beenden(false); else zug = null;
  });

  // ------------------------------------------------------------ Zurück-Geste des Geräts
  /* Solange es ein Zurück gibt, liegt ein Merker im Verlauf. Nimmt das Gerät ihn
   * weg, gilt das als Zurück, statt die App zu verlassen. */
  var merker = !!(history.state && history.state.zurueck);
  function merken() {
    if (merker || d.body.classList.contains('herein') || !ziel()) return;
    history.pushState({ zurueck: true }, '');
    merker = true;
  }
  d.addEventListener('click', function () { setTimeout(merken, 0); setTimeout(merken, 500); });
  global.addEventListener('popstate', function (ev) {
    merker = !!(ev.state && ev.state.zurueck);
    if (merker || zug) return;
    var z = ziel();
    if (z) { zurueck(z); setTimeout(merken, 0); }
  });

  var api = { gewischt: false };
  global.Zurueck = api;
})(window);
