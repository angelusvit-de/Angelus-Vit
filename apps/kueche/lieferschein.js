/* Angelus Vit – Lieferscheine fotografieren und speichern
 *
 * Nur in der Küchen-App und nur für angemeldete Personen. Fotos werden vor
 * dem Speichern verkleinert (lange Seite höchstens 2000 px, JPEG). Dabei
 * wird das Bild neu gezeichnet, so dass keine Standortdaten (EXIF) im Bild
 * bleiben. Gespeichert wird in IndexedDB dieses Geräts – kein Upload, keine
 * KI, keine Texterkennung.
 *
 * Datenablage (für eine spätere Texterkennung und den Schutzcheck):
 *   Datenbank "angelusvit-lieferscheine", Ablage "lieferscheine", Schlüssel id
 *   { id, version: 1, zeit (ISO), person, lieferant, lieferdatum (JJJJ-MM-TT),
 *     notiz, seiten: [{ blob (image/jpeg), breite, hoehe, text: null }] }
 *   Lieferschein.alle() liefert alle Einträge, neueste zuerst.
 *
 * Speichern gilt erst als gelungen, wenn der Eintrag zurückgelesen werden
 * konnte. Schlägt etwas fehl (z. B. Speicher voll), sagt die App das klar.
 */
(function (global) {
  'use strict';

  // Verkleinern, Ablage, große Ansicht und Teilen: bilder.js
  var ablage = Bilder.ablage('angelusvit-lieferscheine', 'lieferscheine');
  var alle = ablage.alle, holen = ablage.holen;
  var HINWEIS = 'Bleibt nur auf diesem Gerät. Original bitte weiter aufbewahren.';

  var h = {};             // Verbindungen: person(), istLeitung(), protokoll(), banner()
  var suche = '';
  var entwurf = null;     // { seiten: [{ blob, breite, hoehe, url }] }

  // ------------------------------------------------------------ Grundlagen
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function heuteIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function datumDe(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? m[3] + '.' + m[2] + '.' + m[1] : '';
  }
  function zeitDe(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString('de-DE') + ', ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }
  function lieferanten() { return KuecheDaten.lieferanten(); }
  function erlaubt() { return !!(h.person && h.person()); }

  function fehlerText(err) {
    var name = err && err.name;
    if (name === 'QuotaExceededError' || /quota/i.test(String(err && err.message))) {
      return 'Der Speicher dieses Geräts ist voll. Der Lieferschein wurde nicht gespeichert. Bitte Platz schaffen (z. B. alte Lieferscheine nach Rücksprache löschen) und erneut versuchen.';
    }
    return 'Der Lieferschein wurde nicht gespeichert. ' + ((err && err.message) || 'Unbekannter Fehler.') + ' Bitte erneut versuchen.';
  }

  // ------------------------------------------------------------ Liste
  function render(ziel, verbindungen) {
    if (verbindungen) h = verbindungen;
    if (!ziel) return;
    if (!erlaubt()) { ziel.innerHTML = ''; return; }
    ziel.innerHTML = '<div class="card kue-karte ls-karte">' +
      '<p class="kue-leer">' + esc(HINWEIS) + '</p>' +
      '<button type="button" class="button-secondary" id="ls-neu">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>' +
      'Lieferschein fotografieren</button>' +
      '<label class="sr-only" for="ls-suche">Lieferscheine suchen</label>' +
      '<input type="text" enterkeyhint="search" id="ls-suche" autocomplete="off" placeholder="Suchen: Lieferant oder Datum" value="' + esc(suche) + '">' +
      '<div id="ls-liste" class="ls-liste" aria-live="polite"><p class="kue-leer">Wird geladen …</p></div></div>';
    $('ls-neu').onclick = function () { erfassen(); };
    $('ls-suche').oninput = function (e) { suche = e.target.value; listeZeichnen(); };
    listeZeichnen();
  }

  function passt(l, q) {
    if (!q) return true;
    q = q.toLowerCase().trim();
    return String(l.lieferant || '').toLowerCase().indexOf(q) !== -1 ||
      datumDe(l.lieferdatum).indexOf(q) !== -1 || String(l.lieferdatum || '').indexOf(q) !== -1;
  }

  function listeZeichnen() {
    var box = $('ls-liste');
    if (!box) return;
    alle().then(function (liste) {
      var treffer = liste.filter(function (l) { return passt(l, suche); });
      if (!liste.length) { box.innerHTML = '<p class="kue-leer">Noch keine Lieferscheine gespeichert.</p>'; return; }
      if (!treffer.length) { box.innerHTML = '<p class="kue-leer">Kein Lieferschein passt zur Suche.</p>'; return; }
      box.innerHTML = treffer.map(function (l) {
        return '<button type="button" class="ls-zeile" data-ls="' + esc(l.id) + '"><span class="zuletzt-text">' +
          '<span class="zuletzt-name">' + esc(l.lieferant || 'Ohne Lieferant') + '</span>' +
          '<span class="zuletzt-meta">Lieferung ' + esc(datumDe(l.lieferdatum)) + ' · ' + l.seiten.length + (l.seiten.length === 1 ? ' Seite' : ' Seiten') +
          ' · ' + esc(l.person) + '</span></span><span class="ls-pfeil" aria-hidden="true"></span></button>';
      }).join('');
      box.querySelectorAll('[data-ls]').forEach(function (b) { b.onclick = function () { ansehen(b.dataset.ls); }; });
    }).catch(function (err) {
      box.innerHTML = '<p class="kue-leer">Lieferscheine konnten nicht geladen werden: ' + esc((err && err.message) || 'unbekannter Fehler') + '</p>';
    });
  }

  // ------------------------------------------------------------ Fenster
  var nachher = null;    // nach dem Schließen, z. B. zurück zur Reklamation
  function fensterSchliessen() {
    if (entwurf) entwurf.seiten.forEach(function (s) { URL.revokeObjectURL(s.url); });
    entwurf = null;
    Fenster.schliessen();
    var n = nachher; nachher = null;
    if (n) n();
  }

  // ------------------------------------------------------------ Erfassen
  function erfassen() {
    if (!erlaubt()) return;
    entwurf = { seiten: [], lieferant: '', lieferdatum: heuteIso(), notiz: '' };
    erfassenZeichnen();
  }

  function erfassenZeichnen(meldung) {
    var e = entwurf;
    var html = '<h1 id="ls-titel">Lieferschein</h1>' +
      '<p class="onb-lead">' + esc(HINWEIS) + '</p>' +
      '<input type="file" id="ls-kamera" accept="image/*" capture="environment" hidden>' +
      '<input type="file" id="ls-datei" accept="image/*" hidden>' +
      (e.seiten.length ? '<div class="ls-seiten">' + e.seiten.map(function (s, i) {
        return '<figure class="ls-seite"><img src="' + s.url + '" alt="Seite ' + (i + 1) + '">' +
          '<figcaption>Seite ' + (i + 1) + '</figcaption>' +
          '<div class="ls-seite-knoepfe"><button type="button" class="kue-text-btn" data-neu="' + i + '">Neu aufnehmen</button>' +
          '<button type="button" class="kue-text-btn" data-weg="' + i + '">Entfernen</button></div></figure>';
      }).join('') + '</div>' : '') +
      '<div class="ls-aufnahme">' +
      '<button type="button" class="button-secondary" id="ls-foto">' + (e.seiten.length ? 'Weitere Seite fotografieren' : 'Foto aufnehmen') + '</button>' +
      '<button type="button" class="button-secondary" id="ls-bild">Bild wählen</button></div>' +
      '<p class="ls-arbeitet" id="ls-arbeitet" aria-live="polite"></p>' +
      '<label for="ls-lieferant">Lieferant</label>' +
      '<input type="text" id="ls-lieferant" list="ls-lieferanten" autocomplete="off" placeholder="z. B. Frischedienst Müller" value="' + esc(e.lieferant) + '">' +
      '<datalist id="ls-lieferanten">' + lieferanten().map(function (l) { return '<option value="' + esc(l) + '">'; }).join('') + '</datalist>' +
      '<label for="ls-datum">Lieferdatum</label>' +
      '<input type="date" id="ls-datum" value="' + esc(e.lieferdatum) + '">' +
      '<label for="ls-notiz">Notiz <span class="opt">– optional</span></label>' +
      '<textarea id="ls-notiz" rows="2" placeholder="z. B. Kiste Joghurt fehlt">' + esc(e.notiz) + '</textarea>' +
      '<p class="kue-fehler" id="ls-fehler" role="alert">' + esc(meldung || '') + '</p>' +
      '<button class="primary" id="ls-speichern">Speichern</button>' +
      '<button type="button" class="kue-text-btn" id="ls-abbrechen" data-zurueck>Abbrechen</button>';
    var f = Fenster.zeigen(html, 'ls-titel');
    var ersetzen = null;   // Index der Seite, die neu aufgenommen wird

    function merken() {
      e.lieferant = $('ls-lieferant').value.trim();
      e.lieferdatum = $('ls-datum').value || heuteIso();
      e.notiz = $('ls-notiz').value.trim();
    }
    function dateiGewaehlt(ev) {
      var datei = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!datei) return;
      merken();
      $('ls-arbeitet').textContent = 'Bild wird vorbereitet …';
      Bilder.verkleinern(datei).then(function (s) {
        s.url = URL.createObjectURL(s.blob);
        if (ersetzen != null && e.seiten[ersetzen]) { URL.revokeObjectURL(e.seiten[ersetzen].url); e.seiten[ersetzen] = s; }
        else e.seiten.push(s);
        erfassenZeichnen();
      }).catch(function (err) {
        $('ls-arbeitet').textContent = '';
        $('ls-fehler').textContent = (err && err.message) || 'Das Bild ließ sich nicht verwenden.';
      });
    }
    // Kamera und Auswahl öffnen sich nur nach ausdrücklichem Tippen
    $('ls-kamera').onchange = dateiGewaehlt;
    $('ls-datei').onchange = dateiGewaehlt;
    $('ls-foto').onclick = function () { ersetzen = null; $('ls-kamera').click(); };
    $('ls-bild').onclick = function () { ersetzen = null; $('ls-datei').click(); };
    f.querySelectorAll('[data-neu]').forEach(function (b) {
      b.onclick = function () { ersetzen = +b.dataset.neu; $('ls-kamera').click(); };
    });
    f.querySelectorAll('[data-weg]').forEach(function (b) {
      b.onclick = function () {
        merken();
        var s = e.seiten.splice(+b.dataset.weg, 1)[0];
        if (s) URL.revokeObjectURL(s.url);
        erfassenZeichnen();
      };
    });
    $('ls-abbrechen').onclick = function () {
      if (e.seiten.length && !global.confirm('Lieferschein verwerfen? Die Fotos werden nicht gespeichert.')) return;
      fensterSchliessen();
    };
    $('ls-speichern').onclick = function () { merken(); speichern(); };
  }

  function speichern() {
    var e = entwurf;
    var fehler = $('ls-fehler');
    var wer = h.person && h.person();
    if (!wer) { fehler.textContent = 'Bitte erst anmelden. Der Lieferschein wurde nicht gespeichert.'; return; }
    if (!e.seiten.length) { fehler.textContent = 'Bitte mindestens ein Foto aufnehmen.'; return; }
    if (!e.lieferant) { fehler.textContent = 'Bitte den Lieferanten eintragen.'; $('ls-lieferant').focus(); return; }
    var knopf = $('ls-speichern');
    knopf.disabled = true; knopf.textContent = 'Wird gespeichert …';
    var eintrag = {
      id: uid(), version: 1, zeit: new Date().toISOString(), person: wer.name,
      lieferant: e.lieferant, lieferdatum: e.lieferdatum, notiz: e.notiz,
      seiten: e.seiten.map(function (s) { return { blob: s.blob, breite: s.breite, hoehe: s.hoehe, text: null }; })
    };
    ablage.ablegen(eintrag)
      .then(function () { return holen(eintrag.id); })
      .then(function (zurueck) {
        if (!zurueck || !zurueck.seiten || zurueck.seiten.length !== eintrag.seiten.length) {
          throw new Error('Der Eintrag ließ sich nach dem Speichern nicht wiederfinden.');
        }
        KuecheDaten.lieferantMerken(e.lieferant);
        if (h.protokoll) h.protokoll('lieferschein', 'Lieferschein gespeichert: ' + e.lieferant + ', Lieferung ' + datumDe(e.lieferdatum) +
          ', ' + eintrag.seiten.length + (eintrag.seiten.length === 1 ? ' Seite' : ' Seiten'));
        fensterSchliessen();
        if (h.banner) h.banner('Lieferschein gespeichert.', true);
        if (h.nachAenderung) h.nachAenderung(); else listeZeichnen();
      })
      .catch(function (err) {
        knopf.disabled = false; knopf.textContent = 'Speichern';
        fehler.textContent = fehlerText(err);
      });
  }

  // ------------------------------------------------------------ Ansehen
  function ansehen(id, danach) {
    holen(id).then(function (l) {
      if (!l) return;
      nachher = danach || null;
      var leitung = h.istLeitung && h.istLeitung();
      var urls = l.seiten.map(function (s) { return URL.createObjectURL(s.blob); });
      var html = '<h1 id="ls-titel">' + esc(l.lieferant || 'Ohne Lieferant') + '</h1>' +
        '<p class="onb-lead">Lieferung ' + esc(datumDe(l.lieferdatum)) + ' · gespeichert ' + esc(zeitDe(l.zeit)) + ' von ' + esc(l.person) + '</p>' +
        (l.notiz ? '<p class="ls-notiz">' + esc(l.notiz) + '</p>' : '') +
        '<div class="ls-seiten">' + urls.map(function (u, i) {
          return '<figure class="ls-seite"><button type="button" class="ls-gross" data-gross="' + i + '" aria-label="Seite ' + (i + 1) + ' groß ansehen">' +
            '<img src="' + u + '" data-url="1" alt="Seite ' + (i + 1) + '"></button><figcaption>Seite ' + (i + 1) + ' · zum Vergrößern antippen</figcaption></figure>';
        }).join('') + '</div>' +
        '<button type="button" class="button-secondary" id="ls-teilen">Teilen oder herunterladen</button>' +
        '<p class="kue-fehler" id="ls-fehler" role="alert"></p>' +
        (leitung ? '<button type="button" class="kue-text-btn kue-gefahr" id="ls-loeschen">Lieferschein löschen</button>' : '') +
        '<button type="button" class="kue-text-btn" id="ls-zu" data-zurueck>Schließen</button>';
      var f = Fenster.zeigen(html, 'ls-titel');
      f.querySelectorAll('[data-gross]').forEach(function (b) {
        b.onclick = function () { Bilder.betrachter(urls, +b.dataset.gross, 'Lieferschein groß'); };
      });
      $('ls-zu').onclick = fensterSchliessen;
      $('ls-teilen').onclick = function () { teilen(l).catch(function (err) { if (err && err.name !== 'AbortError') $('ls-fehler').textContent = 'Teilen hat nicht geklappt: ' + (err.message || err); }); };
      var weg = $('ls-loeschen');
      if (weg) weg.onclick = function () {
        if (!(h.istLeitung && h.istLeitung())) return;
        if (!global.confirm('Lieferschein von ' + (l.lieferant || 'unbekanntem Lieferanten') + ' vom ' + datumDe(l.lieferdatum) +
          ' löschen? Das lässt sich nicht rückgängig machen.')) return;
        ablage.entfernen(l.id).then(function () {
          if (h.protokoll) h.protokoll('lieferschein', 'Lieferschein gelöscht: ' + l.lieferant + ', Lieferung ' + datumDe(l.lieferdatum));
          fensterSchliessen();
          if (h.banner) h.banner('Lieferschein gelöscht.', true);
          if (h.nachAenderung) h.nachAenderung(); else listeZeichnen();
        }).catch(function (err) { $('ls-fehler').textContent = 'Löschen hat nicht geklappt: ' + ((err && err.message) || 'unbekannter Fehler'); });
      };
    });
  }

  function dateiname(l, i) {
    var name = String(l.lieferant || 'Lieferschein').replace(/[^\wäöüÄÖÜß-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return 'Lieferschein-' + name + '-' + l.lieferdatum + (l.seiten.length > 1 ? '-Seite' + (i + 1) : '') + '.jpg';
  }
  function teilen(l) {
    return Bilder.teilen(l.seiten.map(function (s, i) { return new File([s.blob], dateiname(l, i), { type: 'image/jpeg' }); }),
      'Lieferschein ' + (l.lieferant || ''));
  }

  global.Lieferschein = {
    render: render,
    alle: alle,
    ansehen: ansehen,
    erfassen: erfassen,
    allesLoeschen: ablage.allesLoeschen,
    HINWEIS: HINWEIS,
    _intern: { passt: passt }
  };
})(window);
