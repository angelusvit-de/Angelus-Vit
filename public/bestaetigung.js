/* Angelus Vit – große, ruhige Bestätigung nach jedem erfassten Produkt
 *
 * Zwei Formen:
 *  - kurz (Einkauf erfassen): Haken, Produktname, schließt sich selbst.
 *  - mit Kurzübersicht (einzelnes Produkt): Rückruf-Ergebnis, Schutzcheck-
 *    Ampel und ggf. Zubereitungshinweis. Bleibt stehen, bis man weitertippt,
 *    damit man es in Ruhe lesen kann.
 * Signale nur als Akzentstreifen plus Text-Label, keine farbigen Flächen.
 */
(function (global) {
  'use strict';

  var CSS = '' +
    '.av-best{position:fixed;inset:0;z-index:150;display:flex;align-items:center;justify-content:center;' +
    'padding:20px;background:rgba(0,0,0,.35);animation:av-best-ein .2s ease-out;overflow-y:auto;' +
    'overscroll-behavior:contain;-webkit-overflow-scrolling:touch}' +
    '.av-best[hidden]{display:none}' +
    '.av-best-box{width:100%;max-width:380px;text-align:center;padding:26px 20px 20px;border-radius:24px;margin:auto;' +
    'background:var(--surface,var(--karte));color:var(--text,var(--tinte));' +
    'box-shadow:0 4px 16px rgba(0,0,0,.18);animation:av-best-hoch .22s ease-out}' +
    '.av-best-icon{width:64px;height:64px;margin:0 auto 12px;border-radius:50%;display:grid;place-items:center;' +
    'background:var(--primary,var(--gruen));color:var(--on-primary,white)}' +
    '.av-best.warn .av-best-icon{background:var(--warn-fill,var(--signal))}' +
    '.av-best-icon svg{width:36px;height:36px}' +
    '.av-best-titel{margin:0 0 4px;font-size:15px;font-weight:600;color:var(--text-2,var(--leise))}' +
    '.av-best-name{margin:0 0 4px;font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-.01em;overflow-wrap:anywhere}' +
    '.av-best-zeile{margin:0 0 12px;font-size:16px;color:var(--text-2,var(--leise))}' +
    '.av-best-ziel{margin:0 0 18px;font-size:17px;font-weight:600}' +
    '.av-best.warn .av-best-ziel{color:var(--warn,var(--signal))}' +
    '.av-sum{list-style:none;margin:4px 0 16px;padding:0;text-align:left;display:grid;gap:8px}' +
    '.av-sum li{padding:10px 12px;border-left:4px solid var(--line-strong,var(--linie-stark));border-radius:6px;' +
    'background:var(--surface-2,var(--flaeche))}' +
    '.av-sum li.ok{border-left-color:var(--safe-border,var(--gruen))}' +
    '.av-sum li.ask{border-left-color:var(--ask-border)}' +
    '.av-sum li.warn{border-left-color:var(--warn-border,var(--signal))}' +
    '.av-sum span{display:block;font-size:13px;font-weight:600;color:var(--text-2,var(--leise));text-transform:uppercase;letter-spacing:.03em}' +
    '.av-sum strong{display:block;font-size:17px;line-height:1.3;margin-top:2px}' +
    '.av-sum li.warn strong{color:var(--warn,var(--signal))}' +
    '.av-sum small{display:block;font-size:15px;line-height:1.4;margin-top:3px;color:var(--text,var(--tinte))}' +
    '.av-best-fuss{margin:0 0 14px;font-size:13px;line-height:1.4;color:var(--text-2,var(--leise))}' +
    '.av-best-knoepfe{display:grid;gap:10px}' +
    '.av-best-ok,.av-best-haupt{width:100%;min-height:52px;border-radius:14px;font:inherit;font-size:17px;font-weight:600;cursor:pointer}' +
    '.av-best-ok{background:transparent;color:var(--link);border:1.5px solid var(--line-strong,var(--linie-stark))}' +
    '.av-best-haupt{background:var(--primary);color:var(--on-primary,white);border:0}' +
    '@keyframes av-best-ein{from{opacity:0}to{opacity:1}}' +
    '@keyframes av-best-hoch{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
    '@media (prefers-reduced-motion:reduce){.av-best,.av-best-box{animation:none}}';

  var HAKEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var ACHTUNG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7v6M12 17v.01"/></svg>';

  // Rückruf-Ergebnis in einfachen Worten
  var RUECKRUF = {
    safe:      ['ok',   'Nicht vom Rückruf betroffen', 'Keine aktuelle Meldung passt zu diesem Produkt.'],
    warn:      ['warn', 'Rückruf – nicht verwenden', 'Das Produkt passt zu einer aktiven Meldung.'],
    unklar:    ['ask',  'Bitte Angaben vergleichen', 'Es gibt eine Meldung zu einem ähnlichen Produkt.'],
    unbekannt: ['ask',  'Nicht geprüft', 'Das Produkt ist in der Datenbank nicht bekannt. Bitte den Namen eintragen.']
  };
  var AMPEL = {
    green:  ['ok',   'Grün – Keine Warnzeichen erkannt'],
    yellow: ['ask',  'Gelb – Vorsicht, bitte prüfen'],
    red:    ['warn', 'Rot – Nicht essen']
  };

  var el = null, timer = null, aktuell = null;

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
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-live', 'polite');
    el.addEventListener('click', function (e) {
      var knopf = e.target.closest && e.target.closest('button');
      if (knopf && knopf.dataset.aktion === 'weiter' && aktuell && aktuell.weiter) {
        var f = aktuell.weiter; schliessen(); f(); return;
      }
      // Übersicht ist ein Dialog: nur über die Knöpfe schließen, damit sie
      // nicht versehentlich weggetippt wird
      if (aktuell && aktuell.uebersicht && !knopf) return;
      // Kurzform: Tippen irgendwo schließt. Übersicht: nur der Knopf oder der Rand.
      if (knopf || !aktuell || !aktuell.uebersicht || e.target === el) schliessen();
    });
    document.body.appendChild(el);
    return el;
  }

  // Solange das Fenster offen ist, steht die Seite dahinter still. Auf dem
  // iPhone genügt overflow:hidden allein nicht – deshalb wird der Körper
  // fixiert und die Scrollposition danach wiederhergestellt.
  var gesperrt = null;
  function sperren() {
    if (gesperrt) return;
    var b = document.body;
    gesperrt = { y: global.scrollY, pos: b.style.position, top: b.style.top, w: b.style.width,
                 ov: document.documentElement.style.overflow };
    document.documentElement.style.overflow = 'hidden';
    b.style.position = 'fixed';
    b.style.top = -gesperrt.y + 'px';
    b.style.width = '100%';
  }
  function freigeben() {
    if (!gesperrt) return;
    var b = document.body, g = gesperrt;
    gesperrt = null;
    b.style.position = g.pos; b.style.top = g.top; b.style.width = g.w;
    document.documentElement.style.overflow = g.ov;
    global.scrollTo(0, g.y);
  }

  function schliessen() {
    clearTimeout(timer);
    if (el) el.hidden = true;
    freigeben();
    var nachher = aktuell && aktuell.beimSchliessen;
    aktuell = null;
    if (nachher) nachher();
  }

  // Zubereitungshinweis: nur, wenn vollständiges Durcherhitzen die Stufe
  // tatsächlich senkt – also jedes Warnzeichen der höchsten Stufe eine
  // mildere Stufe für "durcherhitzt" hat (Regel mit heatedLevel). Steckt
  // etwas anderes dahinter (Rückruf, Datum, Verpackung), hilft Erhitzen nicht.
  function zubereitung(bericht) {
    if (bericht.preparation === 'heated') {
      return (bericht.signals || []).some(function (x) { return x.downgradedBy; })
        ? ['ask', 'Nur vollständig durcherhitzt essen, wie angegeben.'] : null;
    }
    var oben = (bericht.signals || []).filter(function (x) { return x.level === bericht.ampel; });
    // Auch ein Rückruf- oder Datumssignal (nicht erhitzbar) verhindert den Hinweis
    if (!oben.length || !oben.every(function (x) { return x.heatable; })) return null;
    return ['ask', 'Roh oder kalt nicht essen. Vollständig durcherhitzt gilt eine mildere Stufe – unter „Details ansehen“ „Durcherhitzt“ wählen.'];
  }

  function zeichnen() {
    var o = aktuell, e = el;
    var warn = o.rueckruf === 'warn' || o.rueckruf === true;
    var ziel = o.ziel === 'kueche' ? 'In die Digi-Küche aufgenommen' : 'Zu deinen Produkten hinzugefügt';
    var html = '<div class="av-best-box">' +
      '<div class="av-best-icon">' + (warn ? ACHTUNG : HAKEN) + '</div>' +
      '<p class="av-best-titel">' + esc(o.uebersicht ? ziel : (warn ? 'Erfasst – mit Rückruf' : 'Erfasst')) + '</p>' +
      '<p class="av-best-name">' + esc(o.name || 'Produkt') + '</p>' +
      (o.zeile ? '<p class="av-best-zeile">' + esc(o.zeile) + '</p>' : '');

    if (o.uebersicht) {
      var r = RUECKRUF[o.rueckruf] || RUECKRUF.unbekannt;
      html += '<ul class="av-sum">' +
        '<li class="' + r[0] + '"><span>Rückruf</span><strong>' + esc(r[1]) + '</strong><small>' + esc(r[2]) + '</small></li>';
      if (o.bericht) {
        var a = AMPEL[o.bericht.ampel] || AMPEL.yellow;
        html += '<li class="' + a[0] + '"><span>Schutzcheck</span><strong>' + esc(a[1]) + '</strong>' +
          (o.bericht.ampel !== 'green' ? '<small>' + esc(o.bericht.actionDe) + '</small>' : '') + '</li>';
        var z = zubereitung(o.bericht);
        if (z) html += '<li class="' + z[0] + '"><span>Zubereitung</span><strong>' + esc(z[1]) + '</strong></li>';
      } else {
        html += '<li><span>Schutzcheck</span><strong>Wird berechnet …</strong></li>';
      }
      html += '</ul><p class="av-best-fuss">Einschätzung nach Regelkatalog, keine Diagnose. Bei Fragen sprich mit deinem Behandlungsteam.</p>' +
        '<div class="av-best-knoepfe">' +
        (o.weiter ? '<button type="button" class="av-best-haupt" data-aktion="weiter">Nächstes Produkt scannen</button>' : '') +
        '<button type="button" class="av-best-ok">Details ansehen</button></div>';
    } else {
      html += '<p class="av-best-ziel">' + esc(warn ? 'Nicht verwenden. Details stehen unter dem Ergebnis.' : ziel) + '</p>' +
        '<button type="button" class="av-best-ok">' + (warn ? 'Details ansehen' : 'Weiter') + '</button>';
    }
    e.className = 'av-best' + (warn ? ' warn' : '');
    e.innerHTML = html + '</div>';
  }

  /* opt: { name, zeile, ziel: 'kueche'|'privat', dauer,
   *        rueckruf: 'safe'|'warn'|'unklar'|'unbekannt' (oder true/false),
   *        uebersicht: true → mit Kurzübersicht, bleibt stehen,
   *        weiter: Funktion für "Nächstes Produkt scannen" } */
  function zeigen(opt) {
    aufbauen();
    aktuell = Object.assign({}, opt || {});
    zeichnen();
    el.hidden = false;
    if (aktuell.uebersicht) sperren();
    clearTimeout(timer);
    var warn = aktuell.rueckruf === 'warn' || aktuell.rueckruf === true;
    if (!aktuell.uebersicht && !warn) timer = setTimeout(schliessen, aktuell.dauer || 3500);
    var k = el.querySelector('.av-best-haupt') || el.querySelector('.av-best-ok');
    if (k) try { k.focus({ preventScroll: true }); } catch (x) {}
  }

  /* Schutzcheck-Ergebnis nachreichen (es kommt kurz nach dem Rückruf-Ergebnis) */
  function ampel(bericht) {
    if (!aktuell || !aktuell.uebersicht || el.hidden) return;
    aktuell.bericht = bericht;
    zeichnen();
  }

  global.Bestaetigung = {
    zeigen: zeigen, ampel: ampel, schliessen: schliessen,
    // für die Zusammenfassung in "Einkauf erfassen": [Art, Text] oder null
    zubereitungsHinweis: zubereitung
  };
})(window);
