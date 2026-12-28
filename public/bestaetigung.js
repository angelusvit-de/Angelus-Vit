/* Angelus Vit – große, ruhige Bestätigung nach jedem erfassten Produkt
 *
 * Erscheint mittig, blendet sanft ein (ohne Federn), schließt sich nach
 * wenigen Sekunden selbst oder per Tippen. Bei einem Rückruf in der
 * Warnfarbe und mit dem Hinweis, das Produkt nicht zu verwenden.
 * Gemeinsam für die App (index.html) und "Einkauf erfassen".
 */
(function (global) {
  'use strict';

  var CSS = '' +
    '.av-best{position:fixed;inset:0;z-index:150;display:flex;align-items:center;justify-content:center;' +
    'padding:24px;background:rgba(0,0,0,.35);animation:av-best-ein .2s ease-out}' +
    '.av-best[hidden]{display:none}' +
    '.av-best-box{width:100%;max-width:360px;text-align:center;padding:28px 22px 22px;border-radius:24px;' +
    'background:var(--surface,var(--karte));color:var(--text,var(--tinte));' +
    'box-shadow:0 4px 16px rgba(0,0,0,.18);animation:av-best-hoch .22s ease-out}' +
    '.av-best-icon{width:72px;height:72px;margin:0 auto 14px;border-radius:50%;display:grid;place-items:center;' +
    'background:var(--primary,var(--gruen));color:var(--on-primary,white)}' +
    '.av-best.warn .av-best-icon{background:var(--warn-fill,var(--signal))}' +
    '.av-best-icon svg{width:40px;height:40px}' +
    '.av-best-titel{margin:0 0 6px;font-size:15px;font-weight:600;color:var(--text-2,var(--leise))}' +
    '.av-best-name{margin:0 0 6px;font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-.01em;overflow-wrap:anywhere}' +
    '.av-best-zeile{margin:0 0 12px;font-size:16px;color:var(--text-2,var(--leise))}' +
    '.av-best-ziel{margin:0 0 18px;font-size:17px;font-weight:600}' +
    '.av-best.warn .av-best-ziel{color:var(--warn,var(--signal))}' +
    '.av-best-ok{width:100%;min-height:52px;border-radius:14px;font:inherit;font-size:17px;font-weight:600;cursor:pointer;' +
    'background:transparent;color:var(--link);border:1.5px solid var(--line-strong,var(--linie-stark))}' +
    '@keyframes av-best-ein{from{opacity:0}to{opacity:1}}' +
    '@keyframes av-best-hoch{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
    '@media (prefers-reduced-motion:reduce){.av-best,.av-best-box{animation:none}}';

  var HAKEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var ACHTUNG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7v6M12 17v.01"/></svg>';

  var el = null, timer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function aufbauen() {
    if (el) return el;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    el = document.createElement('div');
    el.className = 'av-best';
    el.hidden = true;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.addEventListener('click', schliessen);
    document.body.appendChild(el);
    return el;
  }

  function schliessen() {
    clearTimeout(timer);
    if (el) el.hidden = true;
  }

  /* opt: { name, zeile, ziel: 'kueche' | 'privat', rueckruf, dauer } */
  function zeigen(opt) {
    opt = opt || {};
    var e = aufbauen();
    var rueckruf = !!opt.rueckruf;
    var ziel = opt.ziel === 'kueche' ? 'In die Digi-Küche aufgenommen' : 'Zu deinen Produkten hinzugefügt';
    e.className = 'av-best' + (rueckruf ? ' warn' : '');
    e.innerHTML = '<div class="av-best-box">' +
      '<div class="av-best-icon">' + (rueckruf ? ACHTUNG : HAKEN) + '</div>' +
      '<p class="av-best-titel">' + (rueckruf ? 'Erfasst – mit Rückruf' : 'Erfasst') + '</p>' +
      '<p class="av-best-name">' + esc(opt.name || 'Produkt') + '</p>' +
      (opt.zeile ? '<p class="av-best-zeile">' + esc(opt.zeile) + '</p>' : '') +
      '<p class="av-best-ziel">' + esc(rueckruf ? 'Nicht verwenden. Details stehen unter dem Ergebnis.' : ziel) + '</p>' +
      '<button type="button" class="av-best-ok">' + (rueckruf ? 'Details ansehen' : 'Weiter') + '</button></div>';
    e.hidden = false;
    clearTimeout(timer);
    // Ein Rückruf bleibt stehen, bis er bewusst weggetippt wird
    if (!rueckruf) timer = setTimeout(schliessen, opt.dauer || 3500);
  }

  global.Bestaetigung = { zeigen: zeigen, schliessen: schliessen };
})(window);
