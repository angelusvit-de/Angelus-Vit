/* Angelus Vit Küche – Reklamationen: Liste, Stand, Text für den Lieferanten,
 * verknüpfter Lieferschein. Gemeldet wird in annahme.js, gerechnet in lager.js,
 * gespeichert in kueche-daten.js, Fotos in fotos.js.
 *
 * Die App verschickt nie selbst etwas: Teilen und Kopieren nur nach Tippen.
 */
(function (global) {
  'use strict';

  var h = {};   // person(), rolle(), kueche(), geaendert()

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function zeitDe(iso) { return new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }); }
  function kurz(r) { return Lager.mangelText(r, r.einheit); }

  // ------------------------------------------------------------ Liste
  function zeile(r) {
    return '<button type="button" class="ls-zeile" data-rk="' + esc(r.id) + '"><span class="zuletzt-text"><span class="zuletzt-name">' + esc(r.name) +
      '</span><span class="zuletzt-meta">' + esc(kurz(r)) + '</span><span class="zuletzt-meta">' +
      esc([Lager.stand(r.stand).label, r.lieferant, 'Lieferung ' + Lager.datumDe(r.lieferdatum)].filter(Boolean).join(' · ')) +
      '</span></span><span class="ls-pfeil" aria-hidden="true"></span></button>';
  }
  function render(ziel, verbindungen) {
    if (verbindungen) h = verbindungen;
    if (!ziel) return;
    ziel.innerHTML = '<h2 class="group-title">Reklamationen</h2><div class="card kue-karte"><div id="rk-liste" class="ls-liste"></div>' +
      '<div id="rk-fehlt"></div></div>';
    Annahme.fehltFeld($('rk-fehlt'), { person: function () { var p = h.person(); return p ? p.name : ''; }, rolle: h.rolle, gemeldet: geaendert });
    liste();
  }
  function liste() {
    var box = $('rk-liste');
    if (!box) return;
    var alle = KuecheDaten.reklamationen();
    var offen = alle.filter(function (r) { return !Lager.stand(r.stand).fertig; });
    var fertig = alle.filter(function (r) { return Lager.stand(r.stand).fertig; });
    box.innerHTML = (offen.length ? offen.map(zeile).join('') : '<p class="kue-leer">Keine offenen Reklamationen. Mängel meldest du beim Erfassen mit „Stimmt nicht“.</p>') +
      (fertig.length ? '<details class="more"><summary>Abgeschlossen (' + fertig.length + ')</summary>' + fertig.map(zeile).join('') + '</details>' : '');
    box.querySelectorAll('[data-rk]').forEach(function (b) { b.onclick = function () { ansehen(b.dataset.rk); }; });
  }
  function geaendert() { liste(); if (h.geaendert) h.geaendert(); }

  // ------------------------------------------------------------ Ändern
  /* Speichert die Änderung mit Person und Uhrzeit im Protokoll. */
  function aendern(id, felder, text) {
    var wer = h.person(), r = null;
    if (!wer) return 'Bitte erst anmelden. Es wurde nichts geändert.';
    var neu = KuecheDaten.reklamationen().map(function (x) {
      if (x.id !== id) return x;
      r = Object.assign({}, x, felder);
      if (felder.stand) r.verlauf = (x.verlauf || []).concat({ stand: felder.stand, von: wer.name, zeit: new Date().toISOString() });
      return r;
    });
    if (!r) return 'Diese Reklamation gibt es nicht mehr.';
    var ok = KuecheDaten.reklamationenSichern(neu, { person: wer.name, rolle: h.rolle(), typ: 'reklamation',
      text: r.name + ' – ' + kurz(r) + ' – ' + text, menge: { wert: r.menge, einheit: r.einheit }, lieferant: r.lieferant });
    return ok ? '' : Ablage.FEHLER;
  }

  // ------------------------------------------------------------ Einzelne Reklamation
  var offenId = null;   // gerade gezeigt; verhindert, dass spät geladene Bilder ins falsche Fenster kommen
  function zu() { offenId = null; Fenster.schliessen(); }

  function ansehen(id, meldung) {
    var r = KuecheDaten.reklamationen().filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    offenId = id;
    var angaben = [['Lieferant', r.lieferant || 'nicht eingetragen'], ['Lieferdatum', Lager.datumDe(r.lieferdatum)], ['MHD', r.mhd], ['Charge', r.charge],
      ['Notiz', r.notiz], ['Gemeldet', r.person + ', ' + zeitDe(r.zeit)]].filter(function (a) { return a[1]; });
    var f = Fenster.zeigen('<h1 id="rk-titel">' + esc(r.name) + '</h1><p class="onb-lead">' + esc(kurz(r)) + '</p>' +
      '<dl class="rk-angaben">' + angaben.map(function (a) { return '<dt>' + a[0] + '</dt><dd>' + esc(a[1]) + '</dd>'; }).join('') + '</dl>' +
      '<div id="rk-fotos"></div>' +
      '<h2 class="group-title">Stand</h2><div class="rk-staende" role="group" aria-label="Stand ändern">' + Lager.STAENDE.map(function (s) {
        return '<button type="button" data-stand="' + s.id + '" aria-pressed="' + (s.id === r.stand) + '">' + esc(s.label) + '</button>';
      }).join('') + '</div><p class="kue-leer">' + esc(verlauf(r)) + '</p>' +
      '<p class="kue-fehler" id="rk-fehler" role="alert">' + esc(meldung || '') + '</p>' +
      '<h2 class="group-title">Text für den Lieferanten</h2><label class="sr-only" for="rk-text">Text für den Lieferanten</label>' +
      '<textarea id="rk-text" rows="13">' + esc(Lager.lieferantenText(r, h.kueche())) + '</textarea>' +
      '<div class="ls-aufnahme">' + (navigator.share ? '<button type="button" class="button-secondary" id="rk-teilen">Text teilen</button>' : '') +
      '<button type="button" class="button-secondary" id="rk-kopieren">Text kopieren</button>' +
      (r.fotos.length ? '<button type="button" class="button-secondary" id="rk-fotos-teilen" disabled>Fotos teilen</button>' : '') + '</div>' +
      '<p class="kue-leer" id="rk-ok" role="status">Die App verschickt nichts selbst. Danach den Stand auf „Gemeldet“ setzen.</p>' +
      '<h2 class="group-title">Lieferschein</h2><div id="rk-ls"><p class="kue-leer">Wird geladen …</p></div>' +
      '<button type="button" class="kue-text-btn" id="rk-zu">Schließen</button>', 'rk-titel');

    $('rk-zu').onclick = zu;
    f.querySelectorAll('[data-stand]').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.stand === r.stand) return;
        var fehler = aendern(id, { stand: b.dataset.stand }, 'Stand „' + Lager.stand(b.dataset.stand).label + '“');
        if (fehler) { $('rk-fehler').textContent = fehler; return; }
        var oben = f.scrollTop;
        ansehen(id);
        f.scrollTop = oben;
        geaendert();
      };
    });
    if ($('rk-teilen')) $('rk-teilen').onclick = function () {
      navigator.share({ text: $('rk-text').value }).catch(function (err) {
        if (err && err.name !== 'AbortError') $('rk-ok').textContent = 'Teilen hat nicht geklappt. Bitte den Text kopieren.';
      });
    };
    $('rk-kopieren').onclick = kopieren;
    fotosLaden(r);
    lieferscheinLaden(r);
  }

  function verlauf(r) {
    return (r.verlauf || []).slice(-4).map(function (v) { return Lager.stand(v.stand).label + ': ' + v.von + ', ' + zeitDe(v.zeit); }).join(' · ');
  }

  function kopieren() {
    var feld = $('rk-text');
    function fertig(ok) { if ($('rk-ok')) $('rk-ok').textContent = ok ? 'Text kopiert.' : 'Kopieren hat nicht geklappt. Bitte den Text markieren und von Hand kopieren.'; }
    function alt() {
      feld.focus(); feld.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      fertig(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(feld.value).then(function () { fertig(true); }, alt);
    else alt();
  }

  function fotosLaden(r) {
    if (!r.fotos.length) return;
    Promise.all(r.fotos.map(function (id) { return Fotos.holen(id); })).then(function (l) {
      var box = $('rk-fotos');
      if (offenId !== r.id || !box) return;
      l = l.filter(Boolean);
      var urls = l.map(function (x) { return URL.createObjectURL(x.blob); });
      box.innerHTML = (urls.length ? '<div class="ls-seiten">' + urls.map(function (u, i) {
        return '<button type="button" class="ls-gross ls-seite" data-gross="' + i + '" aria-label="Foto ' + (i + 1) + ' groß ansehen"><img src="' + u + '" data-url="1" alt="Foto ' + (i + 1) + '"></button>';
      }).join('') + '</div>' : '') + (l.length < r.fotos.length ? '<p class="kue-leer">Ein Teil der Fotos ist auf diesem Gerät nicht mehr vorhanden.</p>' : '');
      box.querySelectorAll('[data-gross]').forEach(function (b) { b.onclick = function () { Bilder.betrachter(urls, +b.dataset.gross, 'Foto groß'); }; });
      var t = $('rk-fotos-teilen');
      if (!l.length) { t.hidden = true; return; }
      t.disabled = false;
      t.onclick = function () {
        Bilder.teilen(l.map(function (x, i) { return new File([x.blob], 'Reklamation-' + r.lieferdatum + '-Foto' + (i + 1) + '.jpg', { type: 'image/jpeg' }); }), 'Fotos zur Reklamation')
          .catch(function (err) { if (err && err.name !== 'AbortError') $('rk-ok').textContent = 'Teilen hat nicht geklappt.'; });
      };
    }).catch(function () {
      if (offenId === r.id && $('rk-fotos')) $('rk-fotos').innerHTML = '<p class="kue-leer">Die Fotos konnten nicht geladen werden.</p>';
    });
  }

  // Passende zuerst: gleicher Lieferant, dann gleiches Datum, dann neueste
  function sortieren(scheine, r) {
    function punkte(l) {
      return (r.lieferant && String(l.lieferant).toLowerCase() === r.lieferant.toLowerCase() ? 2 : 0) + (l.lieferdatum === r.lieferdatum ? 1 : 0);
    }
    return scheine.slice().sort(function (a, b) { return punkte(b) - punkte(a) || (a.zeit < b.zeit ? 1 : -1); });
  }

  function lieferscheinLaden(r) {
    Lieferschein.alle().then(function (alle) {
      var box = $('rk-ls');
      if (offenId !== r.id || !box) return;
      var da = alle.filter(function (l) { return l.id === r.lieferscheinId; })[0];
      if (!alle.length) { box.innerHTML = '<p class="kue-leer">' + (r.lieferscheinId ? 'Der verknüpfte Lieferschein wurde gelöscht.' : 'Noch kein Lieferschein gespeichert.') + '</p>'; return; }
      box.innerHTML = (r.lieferscheinId && !da ? '<p class="kue-leer">Der verknüpfte Lieferschein wurde gelöscht.</p>' : '') +
        '<label for="rk-ls-wahl">Passender Lieferschein</label><select id="rk-ls-wahl"><option value="">Keiner</option>' +
        sortieren(alle, r).map(function (l) {
          return '<option value="' + esc(l.id) + '"' + (da === l ? ' selected' : '') + '>' + esc((l.lieferant || 'Ohne Lieferant') + ', ' + Lager.datumDe(l.lieferdatum)) + '</option>';
        }).join('') + '</select>' + (da ? '<button type="button" class="button-secondary" id="rk-ls-zeigen">Lieferschein ansehen</button>' : '');
      if (da) $('rk-ls-zeigen').onclick = function () { Lieferschein.ansehen(da.id, function () { ansehen(r.id); }); };
      $('rk-ls-wahl').onchange = function () {
        var l = alle.filter(function (x) { return x.id === $('rk-ls-wahl').value; })[0];
        // Der Lieferschein kennt Lieferant und Datum genauer als die Meldung
        var felder = l ? { lieferscheinId: l.id, lieferdatum: l.lieferdatum || r.lieferdatum, lieferant: r.lieferant || l.lieferant || '' } : { lieferscheinId: null };
        var fehler = aendern(r.id, felder, l ? 'Lieferschein ' + (l.lieferant || '') + ' vom ' + Lager.datumDe(l.lieferdatum) + ' verknüpft' : 'Lieferschein nicht mehr verknüpft');
        var f = document.querySelector('.ls-fenster'), oben = f.scrollTop;
        ansehen(r.id, fehler);
        f.scrollTop = oben;
        geaendert();
      };
    }).catch(function () {
      if (offenId === r.id && $('rk-ls')) $('rk-ls').innerHTML = '<p class="kue-leer">Die Lieferscheine konnten nicht geladen werden.</p>';
    });
  }

  global.Reklamation = { render: render, ansehen: ansehen };
})(window);
