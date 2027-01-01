/* Angelus Vit Küche – Annahme eines Artikels: Menge und "Stimmt nicht".
 * Genutzt von der einzelnen Prüfung und der geführten Erfassung, damit beide
 * gleich rechnen und speichern. Rechnen: lager.js. Speichern: kueche-daten.js.
 *
 * Ohne Mangel bleibt es bei der Menge. Erst "Stimmt nicht" öffnet weitere
 * Felder; mehrere Mängel je Artikel sind möglich.
 */
(function (global) {
  'use strict';

  var menge = null, ziel = null;
  var maengel = [];      // offene Mangel-Felder
  var zaehler = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function heuteIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // ------------------------------------------------------------ Aufbau
  /* Erwartet #menge-feld und #mangel-feld auf der Seite. */
  function aufbauen() {
    menge = MengenFeld.neu($('menge-feld'), { praefix: 'menge', titel: 'Menge', geaendert: function () {
      maengel.forEach(function (m) { m.menge.tastatur(); });
      bilanz();
    } });
    ziel = $('mangel-feld');
    ziel.innerHTML = '<div id="maengel"></div><p class="mangel-bilanz" id="mangel-bilanz" aria-live="polite"></p>' +
      '<p class="menge-fehler" id="mangel-fehler" role="alert"></p>' +
      '<button type="button" class="mangel-knopf" id="btn-stimmt-nicht">Stimmt nicht</button>';
    $('btn-stimmt-nicht').onclick = mangelDazu;
    beschriften();
  }

  function beschriften() {
    menge.titel(maengel.length ? 'Menge laut Lieferschein' : 'Menge');
    $('btn-stimmt-nicht').textContent = maengel.length ? 'Weiterer Mangel' : 'Stimmt nicht';
    bilanz();
  }

  function mangelDazu() {
    var nr = ++zaehler, box = document.createElement('div');
    box.className = 'mangel';
    box.innerHTML = '<fieldset class="menge"><legend>Was stimmt nicht?</legend><div class="menge-einheiten" role="radiogroup" aria-label="Grund">' +
      Lager.GRUENDE.map(function (g) {
        return '<label><input type="radio" name="grund-' + nr + '" value="' + g.id + '"><span>' + esc(g.label) + '</span></label>';
      }).join('') + '</div></fieldset>' +
      '<div class="mangel-menge"></div>' +
      '<fieldset class="menge mangel-behandlung"><legend>Was passiert mit dieser Ware?</legend><div class="menge-einheiten" role="radiogroup" aria-label="Zurückgewiesen oder angenommen">' +
      '<label><input type="radio" name="behandlung-' + nr + '" value="zurueckgewiesen" checked><span>Zurückgewiesen</span></label>' +
      '<label><input type="radio" name="behandlung-' + nr + '" value="angenommen"><span>Angenommen</span></label></div>' +
      '<p class="mangel-hinweis" hidden>Beschädigte Verpackung gilt im Schutzcheck immer als Rot. Annehmen nur nach Rücksprache mit der Küchenleitung.</p></fieldset>' +
      '<label for="mangel-notiz-' + nr + '">Notiz, falls nötig</label><input type="text" id="mangel-notiz-' + nr + '" maxlength="200" autocomplete="off">' +
      '<div class="mangel-fotos"></div>' +
      '<button type="button" class="mangel-weg">Diesen Mangel entfernen</button>';
    $('maengel').appendChild(box);
    var m = {
      box: box,
      menge: MengenFeld.neu(box.querySelector('.mangel-menge'), { praefix: 'mangel' + nr, titel: 'Betroffene Menge', einheit: function () { return menge.einheit(); }, geaendert: bilanz }),
      fotos: Fotos.feld(box.querySelector('.mangel-fotos')),
      grund: function () { return (box.querySelector('input[name="grund-' + nr + '"]:checked') || {}).value || ''; },
      behandlung: function () {
        return Lager.behandlungFuer(m.grund(), box.querySelector('input[name="behandlung-' + nr + '"]:checked').value);
      },
      notiz: function () { return $('mangel-notiz-' + nr).value.trim(); }
    };
    maengel.push(m);
    box.querySelectorAll('input[type="radio"]').forEach(function (r) {
      r.onchange = function () {
        box.querySelector('.mangel-behandlung').hidden = m.grund() === 'zu_wenig';
        box.querySelector('.mangel-hinweis').hidden = !(m.grund() === 'beschaedigt' && m.behandlung() === 'angenommen');
        bilanz();
      };
    });
    box.querySelector('.mangel-weg').onclick = function () {
      m.fotos.schliessen(false);
      maengel.splice(maengel.indexOf(m), 1);
      box.remove();
      beschriften();
    };
    beschriften();
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ------------------------------------------------------------ Rechnen
  function gelesen() {
    return maengel.map(function (m) {
      var w = m.menge.lesen();
      return { grund: m.grund(), menge: w ? w.wert : 0, behandlung: m.behandlung(), notiz: m.notiz(), fotos: m.fotos.ids() };
    });
  }
  // Laufend zeigen, was in den Bestand kommt
  function bilanz() {
    if (!ziel || !$('mangel-bilanz')) return;
    $('mangel-fehler').textContent = '';
    var g = menge.lesen();
    var a = g && maengel.length ? Lager.annahme(g.wert, gelesen()) : null;
    $('mangel-bilanz').textContent = !a ? '' : a.fehler || (a.angenommen > 0
      ? 'In den Bestand kommen ' + Lager.mengeText(a.angenommen, g.einheit) + '.'
      : 'Nichts davon kommt in den Bestand.');
  }

  /* true, wenn alles ausgefüllt ist; sonst Meldung am Feld */
  function pruefen() {
    if (menge.pruefen()) { menge.zumFeld(); return false; }
    var fehler = '', wo = null;
    maengel.some(function (m) {
      if (!m.grund()) { fehler = 'Bitte einen Grund wählen.'; wo = m.box; }
      else if (m.menge.pruefen()) { fehler = 'Bitte die betroffene Menge prüfen.'; wo = m.box; }
      else if (m.fotos.laeuft()) { fehler = 'Ein Foto wird noch gespeichert. Bitte einen Moment warten.'; wo = m.box; }
      return !!fehler;
    });
    if (!fehler && maengel.length) fehler = Lager.annahme(menge.lesen().wert, gelesen()).fehler || '';
    $('mangel-fehler').textContent = fehler;
    if (fehler) (wo || $('mangel-fehler')).scrollIntoView({ block: 'center', behavior: 'smooth' });
    return !fehler;
  }

  /* Neues Produkt: Menge 1, keine Mängel. Fotos nicht gespeicherter Meldungen
   * werden gelöscht. */
  function neu(barcode, behalten) {
    maengel.forEach(function (m) { m.fotos.schliessen(behalten); });
    maengel = [];
    $('maengel').innerHTML = '';
    menge.vorgeben(barcode);
    beschriften();
  }

  function beschaedigtAngenommen(liste) {
    return liste.some(function (m) { return m.grund === 'beschaedigt' && m.behandlung === 'angenommen'; });
  }

  // ------------------------------------------------------------ Speichern
  var letzte = null;   // { angenommen } für die Bestätigung nach dem Speichern

  /* Vor dem Speichern. Gibt false zurück, wenn nichts angenommen wurde: dann
   * kommt der Artikel nicht in den Bestand, nur in die Reklamationen. */
  function ergaenzen(eintrag, person, lieferant) {
    var g = menge.lesen(), m = gelesen();
    if (person) eintrag.erfasstVon = person;
    if (lieferant) eintrag.wareneingang = Object.assign({ lieferant: lieferant }, eintrag.wareneingang);
    eintrag.menge = Lager.neueMenge(g.wert, g.einheit, person, new Date().toISOString());
    if (m.length) {
      var a = Lager.annahme(g.wert, m);
      Object.assign(eintrag.menge, { lautLieferschein: g.wert, geliefert: a.geliefert, angenommen: a.angenommen, rest: a.angenommen });
      if (beschaedigtAngenommen(m)) eintrag.verpackungBeschaedigt = true;   // Schutzcheck: immer Rot
      eintrag.maengel = m.map(function (x) { return { grund: x.grund, menge: x.menge, behandlung: x.behandlung }; });
    }
    letzte = { angenommen: eintrag.menge.angenommen };
    return eintrag.menge.angenommen > 0;
  }

  function reklamation(e) {
    var zeit = new Date().toISOString();
    return Object.assign({ id: uid(), version: 1, zeit: zeit, tag: heuteIso(), barcode: '', mhd: '', charge: '', lieferant: '', notiz: '', fotos: [],
      lieferdatum: heuteIso(), lieferscheinId: null, stand: 'offen', verlauf: [{ stand: 'offen', von: e.person, zeit: zeit }] }, e);
  }
  function protokollZeile(r, rolle) {
    return { person: r.person, rolle: rolle || '', typ: 'reklamation', text: 'Gemeldet: ' + r.name + ' – ' +
      Lager.mangelText({ menge: r.menge, grund: r.grund, behandlung: r.behandlung }, r.einheit) + (r.lieferant ? ' · Lieferant ' + r.lieferant : ''),
      menge: { wert: r.menge, einheit: r.einheit }, lieferant: r.lieferant };
  }

  function leer(t) { return t && t !== '–' ? t : ''; }
  /* Der Artikel ist im Bestand (oder wurde ganz zurückgewiesen): Protokoll und
   * Reklamationen. Gibt '' zurück oder eine Meldung; dann gilt nichts davon.
   * o: { person, rolle, zusatz, lieferung: true bei "Lieferung erfassen" } */
  function speichern(eintrag, o) {
    var person = o.person, rolle = o.rolle, zusatz = o.zusatz;
    var lieferant = Lager.lieferant(eintrag), e = eintrag.menge;
    var neue = gelesen().map(function (m) {
      return reklamation({ person: person, name: eintrag.name, barcode: leer(eintrag.barcode), mhd: leer(eintrag.mhd), charge: leer(eintrag.charge),
        lieferant: lieferant, grund: m.grund, menge: m.menge, einheit: e.einheit, behandlung: m.behandlung, notiz: m.notiz, fotos: m.fotos });
    });
    var zeile = { person: person || '–', rolle: rolle || '', typ: o.lieferung || lieferant || neue.length ? 'wareneingang' : 'pruefung',
      text: eintrag.name + (leer(eintrag.mhd) ? ', MHD ' + eintrag.mhd : '') + ' – ' +
        (neue.length ? Lager.mengeText(e.lautLieferschein, e.einheit) + ' laut Lieferschein, angenommen: ' : '') + Lager.angenommenText(eintrag) +
        (lieferant ? ' · Lieferant ' + lieferant : '') + (zusatz ? ' · ' + zusatz : ''),
      menge: { wert: e.angenommen, einheit: e.einheit }, lieferant: lieferant };
    var ok = neue.length
      ? KuecheDaten.reklamationenSichern(neue.concat(KuecheDaten.reklamationen()), [zeile].concat(neue.map(function (r) { return protokollZeile(r, rolle); })))
      : KuecheDaten.protokollieren(zeile);
    if (!ok) return Ablage.FEHLER;
    KuecheDaten.einheitMerken(eintrag.barcode, e.einheit);
    KuecheDaten.lieferantMerken(lieferant);
    neu('', true);
    return '';
  }

  /* Kurz für Listen: "12 Kartons" oder "9 von 12 Kartons angenommen" */
  function kurz(eintrag) {
    var e = eintrag.menge;
    if (!e || e.lautLieferschein == null || e.lautLieferschein === e.angenommen) return Lager.angenommenText(eintrag);
    return (e.angenommen ? Lager.zahlText(e.angenommen) : 'nichts') + ' von ' + Lager.mengeText(e.lautLieferschein, e.einheit) + ' angenommen';
  }

  function aufgenommenText() {
    return letzte && !letzte.angenommen ? 'Nicht in den Bestand aufgenommen. Reklamation gespeichert.' : 'In die Digi-Küche aufgenommen';
  }

  // ------------------------------------------------------------ Artikel fehlt ganz
  /* Ohne Scan von Hand melden.
   * o: { person(), rolle(), lieferant() oder null für ein eigenes Feld, gemeldet(r) } */
  function fehltFeld(behaelter, o) {
    behaelter.innerHTML = '<details class="fehlt"><summary>Artikel fehlt ganz</summary>' +
      '<label for="fehlt-name">Artikel laut Lieferschein</label><input type="text" id="fehlt-name" autocomplete="off" placeholder="z. B. Butter 250 g">' +
      '<div id="fehlt-menge"></div>' +
      (o.lieferant ? '' : '<label for="fehlt-lieferant">Lieferant</label><input type="text" id="fehlt-lieferant" autocomplete="off" list="fehlt-lieferanten"><datalist id="fehlt-lieferanten">' +
        KuecheDaten.lieferanten().map(function (l) { return '<option value="' + esc(l) + '">'; }).join('') + '</datalist>') +
      '<label for="fehlt-notiz">Notiz, falls nötig</label><input type="text" id="fehlt-notiz" maxlength="200" autocomplete="off">' +
      '<p class="menge-fehler" id="fehlt-fehler" role="alert"></p>' +
      '<button type="button" class="mangel-knopf" id="fehlt-melden">Als fehlend melden</button></details>' +
      '<p class="fehlt-ok" id="fehlt-ok" role="status"></p>';
    var feld = MengenFeld.neu($('fehlt-menge'), { praefix: 'fehltmenge', titel: 'Fehlende Menge' });
    $('fehlt-melden').onclick = function () {
      var name = $('fehlt-name').value.trim(), person = o.person();
      $('fehlt-fehler').textContent = '';
      $('fehlt-ok').textContent = '';
      if (!person) { $('fehlt-fehler').textContent = 'Bitte erst anmelden. Es wurde nichts gespeichert.'; return; }
      if (!name) { $('fehlt-fehler').textContent = 'Bitte den Artikel eintragen.'; $('fehlt-name').focus(); return; }
      if (feld.pruefen()) { feld.zumFeld(); return; }
      var g = feld.lesen();
      var r = reklamation({ person: person, name: name, lieferant: o.lieferant ? o.lieferant() : $('fehlt-lieferant').value.trim(),
        grund: 'zu_wenig', menge: g.wert, einheit: g.einheit, behandlung: 'fehlt', notiz: $('fehlt-notiz').value.trim() });
      if (!KuecheDaten.reklamationenSichern([r].concat(KuecheDaten.reklamationen()), protokollZeile(r, o.rolle()))) {
        $('fehlt-fehler').textContent = Ablage.FEHLER; return;
      }
      KuecheDaten.lieferantMerken(r.lieferant);
      $('fehlt-name').value = $('fehlt-notiz').value = '';
      feld.vorgeben('');
      behaelter.querySelector('details').open = false;
      $('fehlt-ok').textContent = 'Gemeldet: ' + name + ', ' + Lager.mengeText(r.menge, r.einheit) + '. Steht unter „Reklamationen“.';
      if (o.gemeldet) o.gemeldet(r);
    };
  }

  global.Annahme = {
    aufbauen: aufbauen, neu: neu, einheitVorschlagen: function (b) { menge.einheitVorschlagen(b); }, pruefen: pruefen,
    verpackungBeschaedigt: function () { return beschaedigtAngenommen(gelesen()); }, kurz: kurz,
    ergaenzen: ergaenzen, speichern: speichern, aufgenommenText: aufgenommenText, fehltFeld: fehltFeld
  };
})(window);
