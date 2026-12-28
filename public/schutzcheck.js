/* Angelus Vit – Schutzcheck (Oberfläche)
 *
 * Zeigt die Ampel der Sicherheitsengine (safety/safetyEngine.js) und die
 * Auswahl der Personengruppen. Die Bewertung selbst passiert in der Engine,
 * deterministisch nach dem Regelkatalog (safety/rulesCatalog.json).
 *
 * Datenschutz: Personengruppen und Wirkstoffgruppen liegen nur in
 * localStorage dieses Geräts und werden nie an den Server geschickt. Der
 * Server liefert nur Produktfakten und den Rückrufabgleich.
 */
(function (global) {
  'use strict';

  var SCHLUESSEL_KOHORTEN = 'angelusvit.schutz.kohorten';
  var SCHLUESSEL_WIRKSTOFFE = 'angelusvit.schutz.wirkstoffe';
  var ALTER_SCHLUESSEL = 'angelusvit.empfindlichkeit';

  var KOHORTEN = [
    { id: 'chemo_neutropenia', label: 'Chemotherapie oder Krebsbehandlung', hinweis: 'auch bei wenigen Abwehrzellen (Neutropenie)' },
    { id: 'transplant_immunosupp', label: 'Organ- oder Stammzelltransplantation', hinweis: 'mit Medikamenten gegen Abstoßung' },
    { id: 'biologics_autoimmune', label: 'Autoimmunerkrankung mit Biologika, JAK-Hemmern, MTX oder Kortison', hinweis: 'z. B. Rheuma, Morbus Crohn, Colitis' },
    { id: 'hiv_primary_immunodef', label: 'Angeborener oder erworbener Immundefekt', hinweis: 'z. B. HIV, fehlende Milz' },
    { id: 'pregnancy_lactation', label: 'Schwangerschaft oder Stillzeit', hinweis: '' },
    { id: 'elderly_frail', label: 'Hohes Alter oder viele Medikamente', hinweis: '' },
    { id: 'infant_household', label: 'Säugling unter 12 Monaten im Haushalt', hinweis: 'zusätzlich Honig' }
  ];
  var WIRKSTOFFE = [
    { id: 'med_cyp3a4_immunosupp', label: 'Tacrolimus, Ciclosporin, Sirolimus, Everolimus', hinweis: 'auch bestimmte Statine, Blutdruck- und Krebsmedikamente' },
    { id: 'med_warfarin_vka', label: 'Marcumar oder Warfarin', hinweis: '' },
    { id: 'med_mtx_liver', label: 'Methotrexat oder leberbelastende Therapie', hinweis: '' },
    { id: 'med_maoi', label: 'MAO-Hemmer', hinweis: '' },
    { id: 'med_nephro_kalium', label: 'Nierenschwäche oder kaliumsparende Medikamente', hinweis: '' }
  ];

  var STUFE_TEXT = { red: 'Rot', yellow: 'Gelb', info: 'Hinweis' };
  var ICON = {
    red: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/></svg>',
    yellow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.5M12 17.5v.01"/></svg>',
    green: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    fehlt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>'
  };

  var katalogCache = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ------------------------------------------------------------ Auswahl (lokal)
  function lesenListe(schluessel) {
    try {
      var v = JSON.parse(global.localStorage.getItem(schluessel));
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function speichernListe(schluessel, liste) {
    try { global.localStorage.setItem(schluessel, JSON.stringify(liste)); } catch (e) {}
  }
  // Frühere Einstellung "Empfindlichkeit" einmalig übernehmen
  (function umziehen() {
    try {
      var alt = global.localStorage.getItem(ALTER_SCHLUESSEL);
      if (!alt) return;
      if (!global.localStorage.getItem(SCHLUESSEL_KOHORTEN)) {
        var neu = alt === 'schwangerschaft' ? ['pregnancy_lactation'] : alt === 'saeugling' ? ['infant_household'] : [];
        speichernListe(SCHLUESSEL_KOHORTEN, neu);
      }
      global.localStorage.removeItem(ALTER_SCHLUESSEL);
    } catch (e) {}
  })();

  function getKohorten() { return lesenListe(SCHLUESSEL_KOHORTEN); }
  function getWirkstoffe() { return lesenListe(SCHLUESSEL_WIRKSTOFFE); }

  function auswahlText() {
    var k = getKohorten();
    if (!k.length) return 'Alle Risikogruppen (strengste Stufe)';
    return KOHORTEN.filter(function (x) { return k.indexOf(x.id) !== -1; })
      .map(function (x) { return x.label; }).join(', ');
  }

  async function ladeKatalog(basis) {
    if (katalogCache) return katalogCache;
    var res = await fetch((basis || '') + '/safety/rulesCatalog.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Regelkatalog nicht ladbar (' + res.status + ')');
    katalogCache = await res.json();
    return katalogCache;
  }

  function ausAntwort(produkt) {
    if (!produkt) return null;
    return {
      name: produkt.name || produkt.product_name || '',
      kategorien: produkt.kategorien || produkt.categories_tags || [],
      labels: produkt.labels || produkt.labels_tags || [],
      zutaten: produkt.zutaten || produkt.ingredients_text_de || produkt.ingredients_text || ''
    };
  }

  // ------------------------------------------------------------ Ergebnis
  function signalHtml(s) {
    var html = '<li class="sig sig-' + s.level + '">' +
      '<span class="sig-stufe">' + STUFE_TEXT[s.level] + '</span>' +
      '<strong class="sig-titel">' + esc(s.titleDe) + '</strong>';
    if (s.matchedText) {
      html += '<span class="sig-fund">' + (s.source === 'kategorie' ? 'Produktkategorie: ' : s.source === 'datum' ? 'Datum: ' :
        s.source === 'angabe' ? '' : 'Auf der Packung: ') + '„' + esc(s.matchedText) + '“</span>';
    }
    if (s.downgradedBy) html += '<span class="sig-text">Abgestuft, weil vollständiges Durcherhitzen angegeben ist.</span>';
    html += '<span class="sig-text">' + esc(s.reasonDe) + '</span>';
    html += '<span class="sig-tun">' + esc(s.actionDe) + '</span>';
    if (s.hygieneTipDe) html += '<span class="sig-text">' + esc(s.hygieneTipDe) + '</span>';
    return html + '</li>';
  }

  function render(bericht, zustand, katalog) {
    var a = bericht.audit;
    var geprueft = [
      ['Rückrufe', a.recallChecked], ['Zutaten', a.ingredientsChecked], ['Alkohol', a.alcoholChecked],
      ['Medikamente', a.medInteractionsChecked], ['MHD', a.expiryChecked]
    ];
    var html = '<section class="ampel ampel-' + bericht.ampel + '" aria-live="polite">';
    html += '<div class="ampel-kopf">' + ICON[bericht.ampel] + '<div><span class="ampel-name">Schutzcheck</span>' +
      '<strong class="ampel-titel">' + esc(bericht.headlineDe) + '</strong></div></div>';
    html += '<p class="ampel-aktion">' + esc(bericht.actionDe) + '</p>';

    html += '<ul class="ampel-geprueft" aria-label="Geprüft">' + geprueft.map(function (g) {
      return '<li class="' + (g[1] ? 'ja' : 'nein') + '">' + (g[1] ? ICON.ok : ICON.fehlt) + esc(g[0]) +
        '<span class="sr-only">' + (g[1] ? ' geprüft' : ' nicht geprüft') + '</span></li>';
    }).join('') + '</ul>';

    // Gruppiert nach Bereich, innerhalb sortiert rot – gelb – Hinweis
    bericht.groupOrder.forEach(function (d) {
      var liste = bericht.groups[d];
      if (!liste || !liste.length) return;
      html += '<h4 class="ampel-bereich">' + esc(liste[0].domainDe) + '</h4><ul class="sig-liste">' +
        liste.map(signalHtml).join('') + '</ul>';
    });

    // Angaben, die nur der Mensch machen kann
    html += '<div class="ampel-angaben">';
    html += '<p class="ampel-frage" id="sc-zub-label">Wie wird es gegessen?</p>' +
      '<div class="segmented sc-zub" role="radiogroup" aria-labelledby="sc-zub-label">' +
      [['unknown', 'Unklar'], ['raw', 'Roh / kalt'], ['heated', 'Durcherhitzt']].map(function (z) {
        return '<button type="button" role="radio" data-zub="' + z[0] + '" aria-checked="' + (zustand.preparation === z[0]) + '">' + z[1] + '</button>';
      }).join('') + '</div>';
    html += '<label class="sc-check"><input type="checkbox" id="sc-schaden"' + (zustand.packagingDamage ? ' checked' : '') +
      '> Verpackung verbeult, aufgebläht oder undicht</label>';
    if (!bericht.audit.ingredientsChecked || zustand.labelText) {
      html += '<label for="sc-etikett" class="ampel-frage">Zutaten von der Packung</label>' +
        '<textarea id="sc-etikett" rows="3" placeholder="Zutatenliste abtippen oder fotografieren">' + esc(zustand.labelText) + '</textarea>' +
        '<div class="sc-knoepfe"><button type="button" class="button-secondary" id="sc-foto">Zutaten fotografieren</button>' +
        '<button type="button" class="button-secondary" id="sc-neu">Neu bewerten</button></div>' +
        '<input type="file" id="sc-foto-datei" accept="image/*" capture="environment" hidden>';
    }
    html += '</div>';

    html += '<p class="ampel-fuss">Gruppen: ' + esc(auswahlText()) +
      (bericht.medGroupsApplied.length ? ' · Wirkstoff-Filter aktiv' : '') +
      ' · Regelkatalog ' + esc(katalog.catalogVersion) + ' (fachlich noch nicht freigegeben) · berechnet auf diesem Gerät</p>';
    html += '<p class="ampel-fuss">Unterstützendes Sicherheitstool – ersetzt keine individuelle ärztliche, apothekerische oder ernährungstherapeutische Beratung.</p>';
    return html + '</section>';
  }

  /* Bewertet und hängt die Ampel an. kontext: { recallStatus, recallCurrent, expiryText }
   * Fehler werden geschluckt: Die Rückrufprüfung bleibt sichtbar, auch wenn
   * der Schutzcheck nicht lädt. */
  async function anzeigen(produktRoh, zielElement, basis, kontext) {
    if (!zielElement || !global.SafetyEngine) return null;
    kontext = kontext || {};
    try {
      var katalog = await ladeKatalog(basis);
      var box = global.document.createElement('div');
      zielElement.appendChild(box);
      var zustand = { preparation: 'unknown', packagingDamage: false, labelText: '', ocrConfidence: null };

      function bewerten() {
        var bericht = global.SafetyEngine.evaluate({
          product: ausAntwort(produktRoh),
          recallStatus: kontext.recallStatus || 'unknown',
          recallCurrent: kontext.recallCurrent !== false,
          expiryText: kontext.expiryText || '',
          cohorts: getKohorten(),
          medGroups: getWirkstoffe(),
          preparation: zustand.preparation,
          packagingDamage: zustand.packagingDamage,
          labelText: zustand.labelText,
          ocrConfidence: zustand.ocrConfidence
        }, katalog);
        box.innerHTML = render(bericht, zustand, katalog);
        binden();
        if (typeof kontext.beiErgebnis === 'function') kontext.beiErgebnis(bericht);
        return bericht;
      }

      function binden() {
        box.querySelectorAll('[data-zub]').forEach(function (b) {
          b.addEventListener('click', function () { zustand.preparation = b.dataset.zub; bewerten(); });
        });
        var schaden = box.querySelector('#sc-schaden');
        if (schaden) schaden.addEventListener('change', function () { zustand.packagingDamage = schaden.checked; bewerten(); });
        var feld = box.querySelector('#sc-etikett');
        var neu = box.querySelector('#sc-neu');
        if (neu) neu.addEventListener('click', function () {
          zustand.labelText = feld.value.trim();
          zustand.ocrConfidence = null;   // selbst getippt: keine Texterkennung
          bewerten();
        });
        var foto = box.querySelector('#sc-foto'), datei = box.querySelector('#sc-foto-datei');
        if (foto && datei) {
          foto.addEventListener('click', function () { datei.click(); });
          datei.addEventListener('change', async function () {
            var f = datei.files && datei.files[0];
            if (!f || !global.MHDScan || !global.MHDScan.lesenText) return;
            foto.textContent = 'Text wird gelesen …';
            foto.disabled = true;
            var erg = await global.MHDScan.lesenText(f);
            if (erg && erg.text) {
              zustand.labelText = erg.text;
              zustand.ocrConfidence = erg.mean;
              bewerten();
            } else {
              foto.textContent = 'Nichts erkannt – bitte abtippen';
              foto.disabled = false;
            }
          });
        }
      }

      return bewerten();
    } catch (e) {
      if (global.console) console.warn('[schutzcheck] nicht verfügbar:', e.message);
      return null;
    }
  }

  // ------------------------------------------------------------ Einstellungen
  function renderEinstellung(zielElement) {
    if (!zielElement) return;
    var k = getKohorten(), w = getWirkstoffe();
    function zeile(art, e, an) {
      return '<label class="sc-wahl"><input type="checkbox" data-' + art + '="' + e.id + '"' + (an ? ' checked' : '') + '>' +
        '<span><strong>' + esc(e.label) + '</strong>' + (e.hinweis ? '<small>' + esc(e.hinweis) + '</small>' : '') + '</span></label>';
    }
    zielElement.innerHTML =
      '<fieldset class="sc-gruppe"><legend>Für wen wird geprüft?</legend>' +
      KOHORTEN.map(function (e) { return zeile('k', e, k.indexOf(e.id) !== -1); }).join('') +
      '<p class="sc-erklaerung" id="sc-auswahl-hinweis"></p></fieldset>' +
      '<details class="more sc-wirkstoffe"' + (w.length ? ' open' : '') + '><summary>Medikamente berücksichtigen (optional)</summary>' +
      '<fieldset class="sc-gruppe"><legend class="sr-only">Wirkstoffgruppen</legend>' +
      WIRKSTOFFE.map(function (e) { return zeile('w', e, w.indexOf(e.id) !== -1); }).join('') +
      '</fieldset></details>' +
      '<p class="sc-erklaerung">Mehrfachauswahl möglich, es gilt die strengste Regel. Die Auswahl bleibt nur auf diesem Gerät und wird nie an den Server geschickt.</p>';

    var hinweis = zielElement.querySelector('#sc-auswahl-hinweis');
    function aktualisieren() {
      hinweis.textContent = getKohorten().length ? '' : 'Nichts ausgewählt: Es gilt die strengste Stufe aller Risikogruppen.';
    }
    aktualisieren();
    zielElement.addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset.k !== undefined) {
        var liste = getKohorten().filter(function (x) { return x !== t.dataset.k; });
        if (t.checked) liste.push(t.dataset.k);
        speichernListe(SCHLUESSEL_KOHORTEN, liste);
        aktualisieren();
      } else if (t.dataset.w !== undefined) {
        var lw = getWirkstoffe().filter(function (x) { return x !== t.dataset.w; });
        if (t.checked) lw.push(t.dataset.w);
        speichernListe(SCHLUESSEL_WIRKSTOFFE, lw);
      }
    });
  }

  global.Schutzcheck = {
    KOHORTEN: KOHORTEN,
    WIRKSTOFFE: WIRKSTOFFE,
    getKohorten: getKohorten,
    getWirkstoffe: getWirkstoffe,
    ladeKatalog: ladeKatalog,
    ausAntwort: ausAntwort,
    anzeigen: anzeigen,
    renderEinstellung: renderEinstellung
  };
})(window);
