/* Angelus Vit Küche – Bestand: eine kurze Zeile je Artikel, nach Antippen die
 * Lieferungen mit "Ist weg" und "Rest angeben". Dazu Suche und Filter. Gerechnet
 * wird in lager.js, gespeichert und protokolliert in kueche.js.
 *
 * Der Bestand ist eine Schätzung: niemand muss jede Entnahme buchen.
 */
(function (global) {
  'use strict';

  var ziel = null, produkte = [];
  var suche = '', filter = 'alle';
  var offen = {};          // Aufgeklapptes bleibt beim Neuzeichnen offen; Artikel: "a:" + Schlüssel
  var ERLEDIGT_MAX = 50;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function tagIso(plus) {
    var d = new Date();
    d.setDate(d.getDate() + (plus || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function zeitDe(iso) { return new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }); }
  function wert(t) { return t && t !== '–' ? t : ''; }

  // ------------------------------------------------------------ Suche, Filter
  function bewertung(p) {
    var k = global.Haltbarkeit && Haltbarkeit.konfig();
    return k ? Haltbarkeit.bewerten(p, k) : null;
  }
  function bald(x) {
    if (x.zustand !== 'da') return false;
    var b = bewertung(x.p);
    return !!(b && b.zeigen) || !!(x.ablauf && x.ablauf <= tagIso(1));
  }
  function passt(a) {
    if (suche && a.name.toLowerCase().indexOf(suche) === -1 && !a.posten.some(function (x) { return String(x.p.name).toLowerCase().indexOf(suche) !== -1; })) return false;
    if (filter === 'bald') return a.posten.some(bald);
    if (filter === 'unklar') return a.posten.some(function (x) { return x.p.status === 'unklar'; });
    if (filter === 'unbekannt') return a.posten.some(function (x) { return x.zustand === 'da' && !Lager.bekannt(x.p); });
    return true;
  }

  // ------------------------------------------------------------ Eine Lieferung
  function rueckrufText(p) {
    if (Lager.istVerbraucht(p)) return 'Bereits verbraucht oder entsorgt. Bitte Küchenleitung informieren, klären, ob die Ware ausgegeben wurde, und unter „Heute“ bestätigen.';
    return 'Ware sperren, nicht verwenden und unter „Heute“ bestätigen. Wurde davon schon ausgegeben, Pflege- oder Heimleitung informieren.';
  }
  function mengeZeile(p) {
    if (!Lager.bekannt(p)) return 'Menge unbekannt';
    if (Lager.istVerbraucht(p)) return 'Ist weg, angenommen: ' + Lager.angenommenText(p);
    return 'Noch etwa ' + (p.menge.angenommen != null ? Lager.zahlText(p.menge.rest) + ' von ' + Lager.angenommenText(p) : Lager.restText(p));
  }
  // Wie Haltbarkeit.text, in den Worten der Küche
  function fristText(b) {
    if (b.art === 'ueberschritten') return 'Zu lange geöffnet. Im Zweifel wegwerfen.';
    return (b.art === 'geoeffnet' ? 'Geöffnet. ' : b.gruppe === 'kuehl' ? 'Leicht verderblich. ' : '') +
      (b.tage <= 0 ? 'Heute verbrauchen.' : b.tage === 1 ? 'Bis morgen verbrauchen.' : 'In den nächsten ' + b.tage + ' Tagen verbrauchen.');
  }
  function posten(x) {
    var p = x.p, b = bewertung(p), warn = x.zustand === 'rueckruf', alt = x.zustand === 'abgelaufen';
    var hinweise = [];
    if (warn) hinweise.push((p.grund ? 'Grund: ' + p.grund + '. ' : '') + rueckrufText(p));
    if (p.testfall) hinweise.push('Testrückruf – kein echter Rückruf.');
    if (alt) hinweise.push('Nicht mehr verwenden. Zählt nicht als verfügbar.');
    if (!warn && p.ampel === 'red') hinweise.push('Schutzcheck: Rot – nicht ausgeben');
    // Fehlen die Daten für alle, steht der Hinweis einmal über der Liste
    if (p.status === 'ungeprueft') { if (datenAktuell()) hinweise.push(RueckrufStand.TEXT); }
    else if (!warn && p.status !== 'safe') hinweise.push('Rückruf möglich, bitte Angaben prüfen.');
    if (b && b.zeigen) hinweise.push(fristText(b));
    var label = warn ? '<span class="kue-label warn">Rückruf</span>' : alt ? '<span class="kue-label">Datum abgelaufen</span>' : '';
    var mehr = [wert(p.charge) ? 'Charge ' + p.charge : '', wert(p.barcode) ? 'Barcode ' + p.barcode : '', 'Erfasst am ' + p.date + (p.erfasstVon ? ' von ' + p.erfasstVon : ''),
      !warn && p.ampel === 'yellow' ? 'Schutzcheck: Gelb – bitte prüfen' : ''].filter(Boolean).join(' · ');
    var maengel = (p.maengel || []).map(function (m) { return Lager.mangelText(m, Lager.annahmeEinheit(p)); }).join('; ');
    var knoepfe = warn
      ? '<button type="button" class="button-secondary" data-heute>Unter „Heute“ bestätigen</button>' + (Lager.istVerbraucht(p) ? '' : '<button type="button" class="kue-text-btn" data-auf="' + p.id + '">War schon weg</button>')
      : '<button type="button" class="button-secondary" data-auf="' + p.id + '">' + (alt ? 'Wegwerfen' : 'Ist weg') + '</button>' +
        '<button type="button" class="button-secondary" data-rest="' + p.id + '">Rest angeben</button>';
    return '<div class="posten' + (warn ? ' rueckruf' : '') + '">' + label +
      '<p class="posten-kopf"><strong>' + esc(wert(p.mhd) ? 'MHD ' + p.mhd : 'Ohne MHD') + '</strong><span>' + esc(mengeZeile(p)) + '</span></p>' +
      '<p class="karten-info">' + esc([Lager.lieferant(p) || 'Lieferant nicht eingetragen',
        p.menge && p.menge.bestaetigt ? 'Menge bestätigt ' + zeitDe(p.menge.bestaetigt.zeit) + (p.menge.bestaetigt.von ? ' von ' + p.menge.bestaetigt.von : '') : 'Menge noch nie bestätigt'].join(' · ')) + '</p>' +
      hinweise.map(function (t) { return '<p class="posten-hinweis">' + esc(t) + '</p>'; }).join('') +
      '<div class="posten-knoepfe">' + knoepfe + '</div>' +
      (b && b.fragen ? haltbarkeitKarte(p) : '') +
      '<details class="karte-mehr" data-details="' + p.id + '"' + (offen[p.id] ? ' open' : '') + '><summary>Details</summary>' +
      '<p class="karten-info">' + esc(mehr) + '</p>' + (maengel ? '<p class="karten-info">Gemeldet: ' + esc(maengel) + '</p>' : '') +
      (b && !b.fragen && b.gruppe === 'kuehl' ? geoeffnet(p, b) : '') +
      '<div class="product-actions">' +
      (!warn && p.serverId ? '<button type="button" class="chip-btn" data-test="' + esc(p.serverId) + '">Testfall: Rückruf in ' + TEST_VERZOEGERUNG_SEK + ' Sek.</button>' : '') +
      '<button type="button" class="chip-btn loeschen" data-weg="' + p.id + '">Falsch erfasst, entfernen</button></div></details></div>';
  }
  function geoeffnet(p, b) {
    if (b.ausgeschlossen) return '';
    return '<div class="product-actions">' + (p.geoeffnet
      ? '<span class="karten-info">Geöffnet am ' + esc(p.geoeffnet.split('-').reverse().join('.')) + '</span><button type="button" class="chip-btn" data-zu="' + p.id + '">Doch nicht geöffnet</button>'
      : '<button type="button" class="chip-btn" data-offen="' + p.id + '">Heute geöffnet</button>') + '</div>';
  }

  // ------------------------------------------------------------ Liste
  // "bis 04.01.": das Jahr nur, wenn es nicht das laufende ist
  function bisText(x) {
    var t = wert(x.p.mhd);
    if (!t) return 'ohne MHD';
    if (x.ablauf === tagIso()) return 'bis heute';
    if (x.ablauf === tagIso(1)) return 'bis morgen';
    var jahr = new RegExp('^(\\d\\d\\.\\d\\d\\.)' + new Date().getFullYear() + '$').exec(t);
    return 'bis ' + (jahr ? jahr[1] : t);
  }
  function zeile(a) {
    var x = a.posten.filter(function (y) { return y.zustand === (a.rang === 0 ? 'rueckruf' : a.rang === 1 ? 'abgelaufen' : 'da'); });
    var menge = a.rang === 2 ? a.verfuegbar : Lager.summen(x.map(function (y) { return y.p; }));
    var ps = a.posten.map(function (y) { return y.p; }), k = 'a:' + a.schluessel;
    var unten = a.rang === 0 ? '<small class="warn">Rückruf: nicht ausgeben</small>' : '<small>' + [
      a.rang === 1 ? 'abgelaufen' : bisText(x[0]),
      ps.some(function (p) { return p.status === 'unklar' || p.status === 'unbekannt'; }) ? 'Rückruf möglich' : '',
      datenAktuell() && ps.some(function (p) { return p.status === 'ungeprueft'; }) ? 'nicht geprüft' : '',
      ps.some(function (p) { return p.ampel === 'red'; }) ? 'Schutzcheck Rot' : ''].filter(Boolean).map(esc).join(' · ') + '</small>';
    return '<section class="artikel' + (a.rang === 0 ? ' rueckruf' : '') + '"><button type="button" class="artikel-zeile" data-artikel="' + esc(k) + '" aria-expanded="' + !!offen[k] + '">' +
      '<span class="artikel-name"><strong>' + esc(a.name) + '</strong>' + unten + '</span><span class="artikel-menge">' + esc(Lager.verfuegbarText(menge)) + '</span></button>' +
      (offen[k] ? '<div class="artikel-mehr">' + (a.posten.length > 1 ? '<p class="artikel-summe">Verfügbar, geschätzt: <strong>' + esc(Lager.verfuegbarText(a.verfuegbar)) + '</strong></p>' : '') +
        a.posten.map(posten).join('') + Mindest.artikelHtml(a) + '</div>' : '') + '</section>';
  }

  /* Aus renderProducts(): gibt true zurück, die Liste gehört dieser Ansicht.
   * Gezeichnet wird nur, wenn der Bestand zu sehen ist. */
  function zeichnen(box, liste) {
    ziel = box; produkte = liste;
    if (!$('view-products').classList.contains('active')) return true;
    var alle = Lager.bestand(produkte, tagIso());
    var da = alle.filter(function (a) { return a.posten.length; });
    var treffer = da.filter(passt);
    var verborgen = da.filter(function (a) { return a.rang === 0 && treffer.indexOf(a) === -1; }).length;
    // Rückruf und Abgelaufenes oben, dann was zuerst abläuft
    treffer.sort(function (a, b) { var x = a.ablauf || '9', y = b.ablauf || '9'; return a.rang - b.rang || (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name, 'de')); });
    box.innerHTML = (da.length && !datenAktuell() ? '<p class="posten-hinweis">' + RueckrufStand.TEXT + ' Die App holt das nach, sobald aktuelle Daten da sind.</p>' : '') +
      (verborgen ? '<p class="posten-hinweis">' + (verborgen === 1 ? 'Ein Artikel mit Rückruf ist' : verborgen + ' Artikel mit Rückruf sind') + ' gerade ausgeblendet. Siehe „Heute“.</p>' : '') +
      (treffer.length ? treffer.map(zeile).join('') : '<div class="empty-state">' + (da.length ? 'Nichts gefunden.' : 'Noch keine Ware erfasst.') + '</div>') +
      erledigtHtml(alle);
    binden(box);
    return true;
  }

  // Was nicht mehr da ist: eingeklappt, neueste zuerst
  function erledigtHtml(alle) {
    if (filter !== 'alle' && filter !== 'unklar') return '';
    var l = [];
    alle.forEach(function (a) { a.erledigt.forEach(function (p) { if (filter === 'unklar' && p.status !== 'unklar') return; if (!suche || String(p.name).toLowerCase().indexOf(suche) !== -1) l.push(p); }); });
    if (!l.length) return '';
    function wann(p) { return (p.rueckrufGeklaert || p.ausgesondert || p.erledigt || {}).zeit || (typeof p.verbraucht === 'string' ? p.verbraucht : '') || ''; }
    l.sort(function (a, b) { return wann(a) < wann(b) ? 1 : -1; });
    return '<details class="more erledigtes" data-details="erledigt"' + (offen.erledigt ? ' open' : '') + '><summary>Nicht mehr da (' + l.length + ')</summary>' +
      '<p class="kue-leer">Bleibt gespeichert, damit ein späterer Rückruf weiter warnt.</p>' + l.slice(0, ERLEDIGT_MAX).map(function (p) {
        var b = p.rueckrufGeklaert || p.ausgesondert || p.erledigt;
        var was = p.rueckrufGeklaert ? 'Rückruf geklärt' : p.ausgesondert ? 'Wegen Rückruf ausgesondert' : 'Ist weg';
        return '<p class="erledigt-zeile"><strong>' + esc(p.name) + '</strong><small>' + esc([wert(p.mhd) ? 'MHD ' + p.mhd : '', was + (b ? ' ' + zeitDe(b.zeit) + ' von ' + b.von : ''), p.status === 'unklar' ? 'Rückruf möglich, bitte prüfen' : ''].filter(Boolean).join(' · ')) + '</small></p>';
      }).join('') + (l.length > ERLEDIGT_MAX ? '<p class="kue-leer">Gezeigt werden die letzten ' + ERLEDIGT_MAX + '.</p>' : '') + '</details>';
  }

  function binden(box) {
    function je(name, tun) {
      box.querySelectorAll('[data-' + name + ']').forEach(function (k) { k.onclick = function () { tun(k.dataset[name]); }; });
    }
    je('auf', function (id) { Kueche.aufgebraucht(id); });
    je('rest', restFenster);
    je('weg', function (id) { Kueche.entfernen(id); });
    je('mindest', function (k) { Mindest.festlegen(k); });
    je('heute', function () { switchTab('kueche'); });
    je('test', function (id) { simulateRecall(+id); });
    je('offen', function (id) { haltbarSetzen(+id, 'geoeffnet', true); });
    je('zu', function (id) { haltbarSetzen(+id, 'geoeffnet', false); });
    je('artikel', function (k) {
      offen[k] = !offen[k];
      neu();
      box.querySelectorAll('[data-artikel]').forEach(function (b) { if (b.dataset.artikel === k) b.focus({ preventScroll: true }); });
    });
    box.querySelectorAll('[data-details]').forEach(function (d) { d.ontoggle = function () { offen[d.dataset.details] = d.open; }; });
  }

  // ------------------------------------------------------------ Rest angeben
  /* Aus einem Mengenfeld speichern, auch für "Kurz zählen" (mindest.js). Fragt
   * nach, wenn mehr da sein soll als angenommen. Gibt zurück, ob gespeichert. */
  function restUebernehmen(p, feld, meldung, gezaehlt) {
    meldung.textContent = '';
    if (feld.pruefen()) { feld.zumFeld(); return false; }
    var g = feld.lesen();
    if (g.einheit === (p.menge || {}).einheit && Lager.restZuGross(p, g.wert) && g.wert !== p.menge.rest &&
      !global.confirm('Angenommen wurden nur ' + Lager.angenommenText(p) + '. Trotzdem ' + Lager.mengeText(g.wert, g.einheit) + ' speichern?')) return false;
    var war = Lager.bekannt(p);
    if (!Kueche.restSetzen(p.id, g.wert, g.einheit, gezaehlt)) { meldung.textContent = Ablage.FEHLER; return false; }
    if (!war) KuecheDaten.einheitMerken(p.barcode, g.einheit);
    return true;
  }

  function restFenster(id) {
    var p = produkte.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!p) return;
    var bekannt = Lager.bekannt(p);
    Fenster.zeigen('<h1 id="rest-titel">' + esc(p.name) + '</h1><p class="onb-lead">' +
      esc([wert(p.mhd) ? 'MHD ' + p.mhd : 'Ohne MHD', Lager.lieferant(p), bekannt ? 'bisher etwa ' + Lager.restText(p) : 'Menge bisher unbekannt'].filter(Boolean).join(' · ')) + '</p>' +
      '<div id="rest-menge"></div><p class="kue-leer">0 heißt: ist weg.</p><p class="kue-fehler" id="rest-meldung" role="alert"></p>' +
      '<button class="primary" id="rest-ok">Speichern</button><button type="button" class="kue-text-btn" id="rest-zu" data-zurueck>Abbrechen</button>', 'rest-titel');
    var feld = MengenFeld.neu($('rest-menge'), { praefix: 'rest', mitNull: true,
      titel: 'Wie viel ist noch da?' + (bekannt ? ' (' + Lager.einheit(p.menge.einheit).label + ')' : ''),
      einheit: bekannt ? function () { return p.menge.einheit; } : null });
    if (bekannt) feld.setzen(p.menge.rest); else feld.vorgeben(p.barcode);
    $('rest-zu').onclick = Fenster.schliessen;
    $('rest-ok').onclick = function () {
      if (restUebernehmen(p, feld, $('rest-meldung'))) Fenster.schliessen();
    };
  }

  // ------------------------------------------------------------ Ansicht
  // Beim Öffnen ohne Suche und Filter: ein Rückruf soll nie verborgen sein
  function oeffnen() {
    suche = ''; offen = {};
    $('bestand-suche').value = '';
    filterSetzen('alle', false);
    neu();
    Kueche.schrittZeigen();
  }
  function filterSetzen(wert, sichtbar) {
    filter = wert;
    document.querySelector('input[name="bestand-filter"][value="' + wert + '"]').checked = true;
    filterZeigen(sichtbar);
  }
  function filterZeigen(sichtbar) {
    $('bestand-filter').hidden = !sichtbar;
    $('bestand-filter-knopf').setAttribute('aria-expanded', String(sichtbar));
  }
  // Von "Heute" aus: Bestand mit diesem Filter öffnen
  function zeigen(wert) { switchTab('products'); filterSetzen(wert, true); neu(); }
  function neu() { if (ziel) zeichnen(ziel, produkte); }

  // Zuklappen hebt den Filter auf, damit nichts unbemerkt fehlt
  $('bestand-filter-knopf').addEventListener('click', function () {
    if ($('bestand-filter').hidden) filterZeigen(true); else { filterSetzen('alle', false); neu(); }
  });
  $('bestand-suche').addEventListener('input', function (ev) { suche = ev.target.value.trim().toLowerCase(); neu(); });
  document.querySelectorAll('input[name="bestand-filter"]').forEach(function (r) {
    r.addEventListener('change', function () { filter = r.value; neu(); });
  });

  global.Bestand = { zeichnen: zeichnen, oeffnen: oeffnen, zeigen: zeigen, neu: neu, restFenster: restFenster, restUebernehmen: restUebernehmen };
})(window);
