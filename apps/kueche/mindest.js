/* Angelus Vit Küche – Mindestbestand für wichtige Artikel: festlegen (nur
 * Küchenleitung), "Kurz zählen", Einkaufsliste. Gerechnet wird in lager.js,
 * gespeichert in kueche-daten.js.
 *
 * Ohne festgelegten Mindestbestand gibt es keine Warnung. Die App bestellt nichts.
 */
(function (global) {
  'use strict';

  var h = {};   // produkte(), person(), rolle(), istLeitung(), kueche(), geaendert()

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function heute() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function start(verbindungen) { h = verbindungen; }
  function pruefung() { return Lager.mindestPruefen(KuecheDaten.mindest(), h.produkte(), heute()); }
  function auffaellig() { return h.produkte ? pruefung().filter(function (x) { return x.stand !== 'genug'; }) : []; }
  function zu(schluessel) { return KuecheDaten.mindest().filter(function (m) { return m.schluessel === schluessel; })[0]; }

  // ------------------------------------------------------------ Anzeige
  // Unter "Heute": ruhige Zeilen, ein gemeinsames Knopfpaar
  function heuteHtml(liste) {
    if (!liste.length) return '';
    return '<p class="kue-unter">Mindestbestand</p>' + liste.map(function (x) { return '<p class="mindest-zeile">' + esc(Lager.mindestText(x)) + '</p>'; }).join('') +
      '<div class="posten-knoepfe" data-mindest-knoepfe>' + knopfHtml() + '</div>';
  }
  function knopfHtml() {
    return '<button type="button" class="button-secondary" data-zaehlen>' + (laufend() ? 'Weiter zählen' : 'Kurz zählen') + '</button>' +
      '<button type="button" class="button-secondary" data-einkauf>Einkaufsliste</button>';
  }
  function binden(ziel) {
    ziel.querySelectorAll('[data-zaehlen]').forEach(function (b) { b.onclick = zaehlen; });
    ziel.querySelectorAll('[data-einkauf]').forEach(function (b) { b.onclick = einkaufsliste; });
  }
  // Oben im Bestand, sobald es Mindestbestände gibt
  function knoepfe() {
    var box = $('mindest-knoepfe');
    box.hidden = !KuecheDaten.mindest().length;
    box.innerHTML = knopfHtml();
    binden(box);
  }
  // Im Bestand am Artikel
  function artikelHtml(a) {
    var m = zu(a.schluessel), leitung = h.istLeitung && h.istLeitung();
    return (m ? '<p class="artikel-mindest">Mindestbestand: ' + esc(Lager.mengeText(m.menge, m.einheit)) + '</p>' : '') +
      (leitung ? '<button type="button" class="kue-text-btn mindest-knopf" data-mindest="' + esc(a.schluessel) + '">' + (m ? 'Mindestbestand ändern' : 'Mindestbestand festlegen') + '</button>' : '');
  }
  // Unter "Mehr", nur Küchenleitung: auch für Artikel, von denen nichts da ist
  function mehrHtml() {
    var l = KuecheDaten.mindest();
    var frei = Lager.bestand(h.produkte(), heute()).filter(function (a) { return !zu(a.schluessel) && a.schluessel.slice(0, 2) !== 'i:'; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'de'); });
    return '<h2 class="group-title">Mindestbestand</h2><div class="card kue-karte"><p class="kue-leer">Für wichtige Artikel. Wird es vermutlich knapp, steht das unter „Heute“.</p>' +
      (l.length ? '<ul class="kue-liste">' + l.map(function (m) {
        return '<li><span class="kue-liste-text"><strong>' + esc(m.name) + '</strong><small>mindestens ' + esc(Lager.mengeText(m.menge, m.einheit)) + '</small></span>' +
          '<button type="button" class="kue-text-btn" data-mindest="' + esc(m.schluessel) + '">Ändern</button></li>';
      }).join('') + '</ul>' : '') +
      (frei.length ? '<label for="mindest-neu">Artikel hinzufügen</label><select id="mindest-neu"><option value="">Bitte wählen</option>' + frei.map(function (a) {
        return '<option value="' + esc(a.schluessel) + '">' + esc(a.name) + '</option>';
      }).join('') + '</select>' : l.length ? '' : '<p class="kue-leer">Artikel stehen hier zur Auswahl, sobald sie einmal erfasst sind.</p>') + '</div>';
  }
  function bindeMehr(ziel) {
    ziel.querySelectorAll('[data-mindest]').forEach(function (b) { b.onclick = function () { festlegen(b.dataset.mindest); }; });
    var s = $('mindest-neu');
    if (s) s.onchange = function () { if (s.value) festlegen(s.value); s.value = ''; };
  }

  // ------------------------------------------------------------ Festlegen
  function sichern(neu, text, m) {
    var wer = h.person();
    if (!wer || !h.istLeitung()) return 'Das kann nur die Küchenleitung. Es wurde nichts geändert.';
    return KuecheDaten.mindestSichern(neu, { person: wer.name, rolle: h.rolle(), typ: 'einstellung', text: text, menge: { wert: m.menge, einheit: m.einheit } }) ? '' : Ablage.FEHLER;
  }
  function fertig(fehler) {
    if (fehler) { $('mindest-meldung').textContent = fehler; return; }
    Fenster.schliessen();
    geaendert();
  }
  function geaendert() { h.geaendert(); knoepfe(); Bestand.neu(); }

  function festlegen(schluessel) {
    if (!h.istLeitung()) return;
    var m = zu(schluessel), a = Lager.bestand(h.produkte(), heute()).filter(function (x) { return x.schluessel === schluessel; })[0];
    if (!m && !a) return;
    var name = a ? a.name : m.name;
    Fenster.zeigen('<h1 id="mindest-titel">' + esc(name) + '</h1><p class="onb-lead">Wie viel soll mindestens da sein?' +
      (a ? ' Verfügbar, geschätzt: ' + esc(Lager.verfuegbarText(a.verfuegbar)) + '.' : '') + '</p><div id="mindest-menge"></div>' +
      '<p class="kue-leer">Bitte die Einheit nehmen, in der auch gezählt wird. Umgerechnet wird nicht.</p><p class="kue-fehler" id="mindest-meldung" role="alert"></p>' +
      '<button class="primary" id="mindest-ok">Speichern</button>' + (m ? '<button type="button" class="kue-text-btn" id="mindest-weg">Mindestbestand entfernen</button>' : '') +
      '<button type="button" class="kue-text-btn" id="mindest-zu">Abbrechen</button>', 'mindest-titel');
    var feld = MengenFeld.neu($('mindest-menge'), { praefix: 'mindestmenge', titel: 'Mindestbestand' });
    feld.vorgeben(schluessel.slice(0, 2) === 'b:' ? schluessel.slice(2) : '');
    if (m) { feld.waehlen(m.einheit); feld.setzen(m.menge); } else if (a && a.verfuegbar.je[0]) feld.waehlen(a.verfuegbar.je[0].einheit);
    $('mindest-zu').onclick = Fenster.schliessen;
    $('mindest-ok').onclick = function () {
      if (feld.pruefen()) { feld.zumFeld(); return; }
      var g = feld.lesen(), neu = { schluessel: schluessel, name: name, menge: g.wert, einheit: g.einheit };
      var l = KuecheDaten.mindest().filter(function (x) { return x.schluessel !== schluessel; }).concat(neu);
      l.sort(function (x, y) { return x.name.localeCompare(y.name, 'de'); });
      fertig(sichern(l, 'Mindestbestand festgelegt: ' + name + ', ' + Lager.mengeText(g.wert, g.einheit), neu));
    };
    if (m) $('mindest-weg').onclick = function () {
      fertig(sichern(KuecheDaten.mindest().filter(function (x) { return x.schluessel !== schluessel; }), 'Mindestbestand entfernt: ' + name, m));
    };
  }

  // ------------------------------------------------------------ Kurz zählen
  function offeneSchritte(z) {
    return Lager.zaehlSchritte(KuecheDaten.mindest(), h.produkte(), heute()).filter(function (s) { return z.fertig.indexOf(s.id) === -1; });
  }
  function laufend() {
    var z = KuecheDaten.zaehlung();
    // Nach einem Tag stimmt das Gezählte nicht mehr: dann von vorn
    if (!z || !z.fertig.length || !h.produkte || !(Date.now() - new Date(z.begonnen) < 24 * 3600 * 1000)) return null;
    return offeneSchritte(z).length ? z : null;
  }
  var wartend = [];      // in diesem Durchgang übersprungen: kommen am Ende noch einmal

  /* Jeder Schritt wird sofort gespeichert; aufhören geht jederzeit. */
  function zaehlen() {
    if (!h.person()) return;
    wartend = [];
    zeige(laufend() || { begonnen: new Date().toISOString(), fertig: [] });
  }
  function zeige(z) {
    var offen = offeneSchritte(z);
    if (!offen.length) return abschluss();
    var s = offen.filter(function (x) { return wartend.indexOf(x.id) === -1; })[0];
    if (!s) return abschluss(offen.length);
    var p = s.p, bekannt = p && Lager.bekannt(p), mhd = p && p.mhd && p.mhd !== '–' ? 'MHD ' + p.mhd : 'Ohne MHD';
    Fenster.zeigen('<p class="kue-schritt">Kurz zählen · noch ' + offen.length + '</p><h1 id="zaehl-titel">' + esc(s.m.name) + '</h1>' +
      '<p class="onb-lead">' + esc(p ? [mhd, Lager.lieferant(p), bekannt ? 'laut Liste etwa ' + Lager.restText(p) : 'Menge bisher unbekannt'].filter(Boolean).join(' · ')
        : 'Laut Liste ist nichts mehr da. Steht doch noch etwas im Regal, bitte unter „Annahme“ erfassen.') + '</p>' +
      (p ? '<div id="zaehl-menge"></div><p class="kue-leer">0 heißt aufgebraucht.</p>' : '') + '<p class="kue-fehler" id="zaehl-meldung" role="alert"></p>' +
      '<button class="primary" id="zaehl-ok">' + (p ? 'Speichern und weiter' : 'Stimmt, nichts da') + '</button>' +
      '<button type="button" class="button-secondary" id="zaehl-spaeter">Überspringen</button>' +
      '<button type="button" class="kue-text-btn" id="zaehl-zu">Später weiterzählen</button>', 'zaehl-titel');
    var feld = null, knopf = $('zaehl-ok');
    if (p) {
      feld = MengenFeld.neu($('zaehl-menge'), { praefix: 'zaehl', mitNull: true, titel: 'Wie viel steht im Regal?', geaendert: beschriften });
      feld.waehlen(bekannt ? p.menge.einheit : s.m.einheit);
      // Unbekannt: nichts vorgeben, sonst wäre schnell eine falsche 1 bestätigt
      if (bekannt) feld.setzen(p.menge.rest); else feld.leeren();
      // Andere Einheit heißt neu zählen: die alte Zahl gilt dort nicht
      $('zaehl-menge').addEventListener('change', function (ev) { if (ev.target.type === 'radio') feld.leeren(); });
    }
    function beschriften() {
      var g = feld && feld.lesen();
      knopf.textContent = bekannt && g && g.wert === p.menge.rest && g.einheit === p.menge.einheit ? 'Stimmt' : 'Speichern und weiter';
    }
    knopf.onclick = function () {
      if (p && !Bestand.restUebernehmen(p, feld, $('zaehl-meldung'), true)) return;
      z.fertig.push(s.id);
      // Mit 0 gezählt: nicht noch einmal fragen, ob wirklich nichts da ist
      if (p) z.fertig.push('m:' + s.m.schluessel);
      // Die Menge ist gespeichert; nur der Merker fürs Fortsetzen kann fehlen
      var ok = KuecheDaten.zaehlungSichern(z);
      zeige(z);
      if (!ok && $('zaehl-meldung')) $('zaehl-meldung').textContent = 'Die Menge ist gespeichert. Die Stelle zum Fortsetzen ließ sich nicht merken, der Speicher ist vermutlich voll.';
    };
    $('zaehl-spaeter').onclick = function () { wartend.push(s.id); zeige(z); };
    $('zaehl-zu').onclick = beenden;
  }
  function abschluss(uebersprungen) {
    if (!uebersprungen) KuecheDaten.zaehlungSichern(null);
    var l = auffaellig();
    Fenster.zeigen('<h1 id="zaehl-titel">' + (uebersprungen ? 'Noch nicht alles gezählt' : 'Alles gezählt') + '</h1><p class="onb-lead">' +
      (uebersprungen ? (uebersprungen === 1 ? 'Ein Schritt wurde' : uebersprungen + ' Schritte wurden') + ' übersprungen.' : l.length ? 'Diese Artikel sind vermutlich knapp oder unklar:' : 'Von allen wichtigen Artikeln ist genug da.') + '</p>' +
      (uebersprungen ? '' : l.map(function (x) { return '<p class="mindest-zeile">' + esc(Lager.mindestText(x)) + '</p>'; }).join('')) +
      (uebersprungen ? '<button class="primary" id="zaehl-rest">Übersprungene zählen</button>' : l.length ? '<button class="primary" id="zaehl-einkauf">Einkaufsliste</button>' : '') +
      '<button type="button" class="kue-text-btn" id="zaehl-zu">Schließen</button>', 'zaehl-titel');
    if ($('zaehl-einkauf')) $('zaehl-einkauf').onclick = einkaufsliste;
    if ($('zaehl-rest')) $('zaehl-rest').onclick = function () { wartend = []; zeige(KuecheDaten.zaehlung() || { begonnen: new Date().toISOString(), fertig: [] }); };
    $('zaehl-zu').onclick = beenden;
  }
  function beenden() { Fenster.schliessen(); geaendert(); }

  // ------------------------------------------------------------ Einkaufsliste
  function einkaufsliste() {
    var l = auffaellig();
    Fenster.zeigen('<h1 id="einkauf-titel">Einkaufsliste</h1><p class="onb-lead">' +
      (l.length ? 'Geschätzt aus dem Bestand. Du kannst den Text noch ändern.' : 'Von allen wichtigen Artikeln ist genug da.') + '</p>' +
      (l.length ? '<label class="sr-only" for="einkauf-text">Einkaufsliste</label><textarea id="einkauf-text" rows="' + Math.min(18, l.length + 5) + '">' +
        esc(Lager.einkaufsText(l, h.kueche(), Lager.datumDe(heute()))) + '</textarea>' + Fenster.textKnoepfe() +
        '<p class="kue-leer" id="einkauf-ok" role="status">Die App bestellt nichts.</p>' : '') +
      '<button type="button" class="kue-text-btn" id="einkauf-zu">Schließen</button>', 'einkauf-titel');
    if (l.length) Fenster.textVerbinden('einkauf-text', 'einkauf-ok');
    $('einkauf-zu').onclick = beenden;
  }

  global.Mindest = {
    start: start, auffaellig: auffaellig, heuteHtml: heuteHtml, binden: binden, knoepfe: knoepfe, artikelHtml: artikelHtml,
    mehrHtml: mehrHtml, bindeMehr: bindeMehr, festlegen: festlegen
  };
})(window);
