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
    '.av-best-text{margin:0 0 18px;font-size:17px;line-height:1.45;text-align:left}' +
    '.av-best-details{text-align:left;margin:0 0 14px}' +
    '.av-best-details[hidden]{display:none}' +
    '.av-best-details .result{margin:0 0 12px}' +
    '.av-best-leise{width:100%;min-height:48px;border:0;background:transparent;color:var(--link);font:inherit;font-size:17px;font-weight:600;cursor:pointer}' +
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
    unbekannt: ['ask',  'Nicht geprüft', 'Das Produkt ist in der Datenbank nicht bekannt. Bitte den Namen eintragen.'],
    ungeprueft: ['ask', 'Noch nicht geprüft', 'Rückrufe konnten noch nicht geprüft werden. Die App holt das automatisch nach.']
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
      // Nur die eigenen Knöpfe des Fensters – nicht die Bedienelemente in den
      // Details (z. B. "Durcherhitzt" im Schutzcheck)
      var knopf = e.target.closest && e.target.closest('.av-best-knoepfe button, .av-best-box > .av-best-ok');
      var aktion = knopf && knopf.dataset.aktion;
      if (aktion === 'details') { detailsUmschalten(); return; }
      if (aktion && aktuell) {
        // weiter / fertig / frei gewählte Knöpfe einer Frage
        var f = aktion === 'weiter' ? aktuell.weiter
          : aktion === 'fertig' ? aktuell.fertig
          : (aktuell.knoepfe && aktuell.knoepfe[+aktion] && aktuell.knoepfe[+aktion].aktion);
        schliessen();
        if (typeof f === 'function') f();
        return;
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

  // "Details ansehen": das vorhandene Ergebnis (mit Schutzcheck und seinen
  // Bedienelementen) wird ins Fenster geholt und beim Schließen zurückgelegt.
  var platzhalter = null;
  function detailsUmschalten(ohneScroll) {
    var box = el.querySelector('.av-best-details');
    var knopf = el.querySelector('[data-aktion="details"]');
    if (!box || !aktuell || !aktuell.detailsElement) return;
    if (box.hidden) {
      if (!platzhalter) {
        platzhalter = document.createComment('details');
        aktuell.detailsElement.parentNode.insertBefore(platzhalter, aktuell.detailsElement);
        box.appendChild(aktuell.detailsElement);
      }
      box.hidden = false;
      knopf.textContent = 'Details ausblenden';
      if (!ohneScroll) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else {
      box.hidden = true;
      knopf.textContent = 'Details ansehen';
    }
  }
  function detailsZurueck() {
    if (platzhalter && aktuell && aktuell.detailsElement) {
      platzhalter.parentNode.insertBefore(aktuell.detailsElement, platzhalter);
      platzhalter.remove();
    }
    platzhalter = null;
  }

  function schliessen() {
    clearTimeout(timer);
    detailsZurueck();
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
    var ziel = o.zielText || 'Aufgenommen';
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
        '<div class="av-best-details" hidden></div>' +
        '<div class="av-best-knoepfe">' +
        (o.weiter ? '<button type="button" class="av-best-haupt" data-aktion="weiter">Nächstes Produkt scannen</button>' : '') +
        (o.detailsElement ? '<button type="button" class="av-best-ok" data-aktion="details">Details ansehen</button>' : '') +
        '<button type="button" class="av-best-leise" data-aktion="fertig">Fertig</button></div>';
    } else {
      html += '<p class="av-best-ziel">' + esc(warn ? 'Nicht verwenden. Details stehen unter dem Ergebnis.' : ziel) + '</p>' +
        '<button type="button" class="av-best-ok">' + (warn ? 'Details ansehen' : 'Weiter') + '</button>';
    }
    e.className = 'av-best' + (warn ? ' warn' : '');
    e.innerHTML = html + '</div>';
  }

  /* opt: { name, zeile, zielText: Text der jeweiligen App, dauer,
   *        rueckruf: 'safe'|'warn'|'unklar'|'unbekannt'|'ungeprueft' (oder true/false),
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

  /* Frage mit eigenen Knöpfen, z. B. "Mitteilungen erlauben?".
   * opt: { titel, text, knoepfe: [{ text, haupt, aktion }] } – höchstens
   * ein Knopf mit haupt:true (eine gefüllte Hauptaktion pro Screen). */
  function frage(opt) {
    aufbauen();
    detailsZurueck();
    aktuell = { uebersicht: true, knoepfe: opt.knoepfe || [] };
    el.className = 'av-best';
    el.innerHTML = '<div class="av-best-box"><p class="av-best-name">' + esc(opt.titel || '') + '</p>' +
      '<p class="av-best-text">' + esc(opt.text || '') + '</p><div class="av-best-knoepfe">' +
      aktuell.knoepfe.map(function (k, i) {
        return '<button type="button" class="' + (k.haupt ? 'av-best-haupt' : (k.leise ? 'av-best-leise' : 'av-best-ok')) +
          '" data-aktion="' + i + '">' + esc(k.text) + '</button>';
      }).join('') + '</div></div>';
    el.hidden = false;
    sperren();
    var k = el.querySelector('button');
    if (k) try { k.focus({ preventScroll: true }); } catch (x) {}
  }

  /* Schutzcheck-Ergebnis nachreichen (es kommt kurz nach dem Rückruf-Ergebnis) */
  function ampel(bericht) {
    if (!aktuell || !aktuell.uebersicht || el.hidden || aktuell.knoepfe) return;
    aktuell.bericht = bericht;
    var offen = !!platzhalter && !el.querySelector('.av-best-details').hidden;
    detailsZurueck();
    zeichnen();
    if (offen) detailsUmschalten(true);
  }

  global.Bestaetigung = {
    zeigen: zeigen, ampel: ampel, schliessen: schliessen, frage: frage,
    // für die Zusammenfassung in "Einkauf erfassen": [Art, Text] oder null
    zubereitungsHinweis: zubereitung
  };
})(window);
