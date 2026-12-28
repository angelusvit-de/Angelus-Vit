/* Angelus Vit – Küchen-Modus für Gemeinschaftsverpflegung
 * (z. B. Küche eines Senioren- oder Pflegeheims)
 *
 * - Ersteinrichtung: Einrichtung, Schutzstufe, Küchenleitung, Team, Kühlgeräte
 * - Anmeldung: Person wählen, 4-stellige PIN; automatische Abmeldung
 * - Küche: offene Aufgaben (Rückrufe, Datum), Temperaturkontrolle,
 *   Wareneingang, Protokoll mit Export
 *
 * Alles bleibt auf diesem Gerät (localStorage). Namen, PINs und Protokoll
 * gehen nie an den Server. Die PIN ist eine Sperre gegen versehentliche
 * Bedienung unter falschem Namen, kein Schutz gegen Angriffe: Wer das Gerät
 * entsperrt in der Hand hat, kommt an die Daten.
 */
(function (global) {
  'use strict';

  var K_MODUS = 'angelusvit.modus';                 // 'privat' | 'kueche'
  var K_DATEN = 'angelusvit.kueche';
  var K_PROT = 'angelusvit.kueche.protokoll';
  var K_SITZUNG = 'angelusvit.kueche.sitzung';      // sessionStorage
  var K_KOHORTEN = 'angelusvit.schutz.kohorten';    // gemeinsam mit schutzcheck.js
  var PROT_MAX = 3000;

  var ROLLEN = { leitung: 'Küchenleitung', koch: 'Koch / Köchin', hilfe: 'Küchenhilfe' };
  var ARTEN = {
    altenheim: 'Senioren- oder Pflegeheim',
    klinik: 'Krankenhaus oder Klinik',
    kita: 'Kita oder Schule',
    kantine: 'Kantine oder Sonstiges'
  };
  var GERAETE = {
    kuehl: { label: 'Kühlung', grenze: 7, text: 'höchstens 7 °C' },
    tk: { label: 'Tiefkühlung', grenze: -18, text: 'höchstens −18 °C' }
  };
  var WARENARTEN = {
    kuehl: { label: 'Kühlware', grenze: 7, hinweis: 'Kühlware höchstens 7 °C, Fisch und Hackfleisch höchstens 2 °C, Geflügel höchstens 4 °C.' },
    tk: { label: 'Tiefkühlware', grenze: -15, ideal: -18, hinweis: 'Tiefkühlware −18 °C, bei Anlieferung kurzzeitig bis −15 °C.' },
    trocken: { label: 'Ungekühlt', grenze: null, hinweis: '' }
  };

  var h = {};               // Verbindungen zur App (index.html)
  var daten = null;         // Einrichtung, Team, Geräte, Einstellungen (geladen unten, vor der App)
  var fehlversuche = {};    // PIN-Fehlversuche je Person (nur im Speicher)
  var sperreBis = {};
  var wahl = null;          // Person auf dem Sperrbildschirm
  var pinEingabe = '';
  var aktivitaetTimer = null;

  // ------------------------------------------------------------ Grundlagen
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function lade(k, std) {
    try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? std : v; } catch (e) { return std; }
  }
  function sichere(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function $(id) { return document.getElementById(id); }
  function initialen(name) {
    return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function (t) { return t[0]; }).join('').toUpperCase();
  }
  function zeitText(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ', ' +
      d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }
  function heuteIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function zahl(text) {
    var t = String(text || '').trim().replace(',', '.').replace(/[−–]/g, '-');
    if (!/^-?\d{1,2}(\.\d)?$/.test(t)) return null;
    return parseFloat(t);
  }
  function gradText(w) { return (w < 0 ? '−' + String(-w) : String(w)).replace('.', ',') + ' °C'; }

  async function pinHash(pin, salz) {
    if (!global.crypto || !crypto.subtle) throw new Error('Dieses Gerät kann die PIN nicht sicher ablegen (nur über https möglich).');
    var bytes = new TextEncoder().encode(salz + ':' + pin);
    var hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  async function personMitPin(name, rolle, pin) {
    var salz = uid();
    return { id: uid(), name: name, rolle: rolle, salz: salz, pin: await pinHash(pin, salz) };
  }

  function modus() { try { return localStorage.getItem(K_MODUS); } catch (e) { return null; } }
  function setzeModus(m) { try { localStorage.setItem(K_MODUS, m); } catch (e) {} }
  function aktiv() { return modus() === 'kueche' && !!daten; }

  // ------------------------------------------------------------ Sitzung
  function sitzung() {
    try { return JSON.parse(sessionStorage.getItem(K_SITZUNG)); } catch (e) { return null; }
  }
  function person() {
    var s = sitzung();
    if (!s || !daten) return null;
    return daten.team.filter(function (p) { return p.id === s.personId; })[0] || null;
  }
  function istLeitung() { var p = person(); return !!p && p.rolle === 'leitung'; }

  function aktivitaet() {
    var s = sitzung();
    if (!s) return;
    s.zuletzt = Date.now();
    try { sessionStorage.setItem(K_SITZUNG, JSON.stringify(s)); } catch (e) {}
  }
  function abgelaufen() {
    var s = sitzung();
    if (!s) return true;
    var min = (daten && daten.abmeldenNachMin) || 10;
    return Date.now() - (s.zuletzt || 0) > min * 60000;
  }
  function pruefeAbmeldung() {
    if (aktiv() && sitzung() && abgelaufen()) abmelden('automatisch');
  }

  // ------------------------------------------------------------ Protokoll
  function protokoll(typ, text) {
    var p = person();
    var liste = lade(K_PROT, []);
    liste.unshift({ zeit: new Date().toISOString(), person: p ? p.name : '–', rolle: p ? ROLLEN[p.rolle] : '', typ: typ, text: text });
    if (liste.length > PROT_MAX) liste.length = PROT_MAX;
    sichere(K_PROT, liste);
  }
  var TYPEN = { anmeldung: 'Anmeldung', abmeldung: 'Abmeldung', pruefung: 'Produkt geprüft', wareneingang: 'Wareneingang',
                temperatur: 'Temperatur', aussonderung: 'Ware ausgesondert', erledigt: 'Erledigt', team: 'Team', einstellung: 'Einstellung' };

  function csvExport() {
    var liste = lade(K_PROT, []);
    var zeilen = [['Datum', 'Uhrzeit', 'Person', 'Rolle', 'Art', 'Eintrag']];
    liste.forEach(function (e) {
      var d = new Date(e.zeit);
      zeilen.push([d.toLocaleDateString('de-DE'), d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
                   e.person, e.rolle, TYPEN[e.typ] || e.typ, e.text]);
    });
    var csv = '\ufeff' + zeilen.map(function (z) {
      return z.map(function (f) { return '"' + String(f == null ? '' : f).replace(/"/g, '""') + '"'; }).join(';');
    }).join('\r\n');
    var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'Angelus-Vit-Kuechenprotokoll-' + heuteIso() + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  // ------------------------------------------------------------ Überlagerung
  function overlay() {
    var o = $('kueche-overlay');
    if (!o) {
      o = document.createElement('div');
      o.id = 'kueche-overlay';
      o.className = 'onboarding kueche-overlay';
      o.setAttribute('role', 'dialog');
      o.setAttribute('aria-modal', 'true');
      o.hidden = true;
      document.body.appendChild(o);
    }
    return o;
  }
  function zeigeOverlay(html, fokus) {
    var o = overlay();
    o.innerHTML = '<div class="onboarding-box">' + html + '</div>';
    o.hidden = false;
    o.scrollTop = 0;
    var f = fokus && o.querySelector(fokus);
    if (f) setTimeout(function () { f.focus(); }, 50);
    return o;
  }
  function schliesseOverlay() { overlay().hidden = true; overlay().innerHTML = ''; }

  // ------------------------------------------------------------ Einrichtung
  var e = null;   // Zustand des Einrichtungs-Assistenten

  function einrichten() {
    e = { schritt: 1, name: '', art: 'altenheim', immun: 'unklar', team: [], geraete: [
      { id: uid(), name: 'Kühlraum', typ: 'kuehl' }, { id: uid(), name: 'Tiefkühlraum', typ: 'tk' }] };
    assistent();
  }

  function kopf(nr, titel, text) {
    return '<p class="kue-schritt">Schritt ' + nr + ' von 5</p><h1 id="kue-titel">' + esc(titel) + '</h1>' +
      (text ? '<p class="onb-lead">' + esc(text) + '</p>' : '');
  }
  function fuss(weiter, zurueck) {
    return '<p class="kue-fehler" id="kue-fehler" role="alert"></p>' +
      '<button class="primary" id="kue-weiter">' + esc(weiter || 'Weiter') + '</button>' +
      (zurueck ? '<button type="button" class="kue-text-btn" id="kue-zurueck">Zurück</button>' : '');
  }
  function fehler(text) { var f = $('kue-fehler'); if (f) f.textContent = text; }
  function radio(name, wert, aktuell, label, hilfe) {
    return '<label class="kue-wahl"><input type="radio" name="' + name + '" value="' + wert + '"' + (aktuell === wert ? ' checked' : '') + '>' +
      '<span><strong>' + esc(label) + '</strong>' + (hilfe ? '<small>' + esc(hilfe) + '</small>' : '') + '</span></label>';
  }
  function pinFelder(prefix) {
    return '<div class="kue-zwei">' +
      '<div><label for="' + prefix + '-pin">PIN (4 Ziffern)</label><input type="password" id="' + prefix + '-pin" inputmode="numeric" maxlength="4" autocomplete="new-password"></div>' +
      '<div><label for="' + prefix + '-pin2">PIN wiederholen</label><input type="password" id="' + prefix + '-pin2" inputmode="numeric" maxlength="4" autocomplete="new-password"></div></div>';
  }
  function pinLesen(prefix) {
    var a = $(prefix + '-pin').value.trim(), b = $(prefix + '-pin2').value.trim();
    if (!/^\d{4}$/.test(a)) return { fehler: 'Die PIN muss aus genau 4 Ziffern bestehen.' };
    if (/^(\d)\1{3}$/.test(a) || a === '1234' || a === '4321') return { fehler: 'Bitte keine zu einfache PIN wie 1111 oder 1234.' };
    if (a !== b) return { fehler: 'Die beiden PINs stimmen nicht überein.' };
    return { pin: a };
  }

  function assistent() {
    var html = '';
    if (e.schritt === 1) {
      html = kopf(1, 'Deine Küche', 'Für welche Einrichtung wird hier gekocht?') +
        '<label for="kue-name">Name der Küche oder Einrichtung</label>' +
        '<input type="text" id="kue-name" autocomplete="organization" placeholder="z. B. Haus Lindenhof – Küche" value="' + esc(e.name) + '">' +
        '<fieldset class="kue-gruppe"><legend>Art der Einrichtung</legend>' +
        Object.keys(ARTEN).map(function (k) { return radio('kue-art', k, e.art, ARTEN[k]); }).join('') + '</fieldset>' +
        fuss('Weiter');
    } else if (e.schritt === 2) {
      html = kopf(2, 'Wie streng soll geprüft werden?', 'Davon hängt ab, wie der Schutzcheck Lebensmittel bewertet.') +
        '<fieldset class="kue-gruppe"><legend>Gibt es Menschen mit stark geschwächtem Abwehrsystem, z. B. nach Chemotherapie oder Transplantation?</legend>' +
        radio('kue-immun', 'nein', e.immun, 'Nein', e.art === 'altenheim' ? 'Bewertung für ältere, gebrechliche Menschen' : 'Trotzdem strengste Bewertung, da Gemeinschaftsverpflegung') +
        radio('kue-immun', 'ja', e.immun, 'Ja', 'Strengste Bewertung für alle Risikogruppen') +
        radio('kue-immun', 'unklar', e.immun, 'Weiß ich nicht', 'Strengste Bewertung für alle Risikogruppen') +
        '</fieldset><p class="field-hint kue-hinweis">Die Einstufung bitte mit Heimleitung oder Pflegedienstleitung abstimmen. Sie lässt sich später ändern.</p>' +
        fuss('Weiter', true);
    } else if (e.schritt === 3) {
      html = kopf(3, 'Küchenleitung', 'Die Küchenleitung verwaltet Team, Kühlgeräte und Einstellungen.') +
        '<label for="kue-leitung">Name</label><input type="text" id="kue-leitung" autocomplete="name" placeholder="z. B. Maria Schulz" value="' +
        esc(e.team[0] ? e.team[0].name : '') + '">' + pinFelder('kue-l') +
        '<p class="field-hint kue-hinweis">Mit der PIN meldest du dich an. Die PIN bleibt nur auf diesem Gerät.</p>' +
        fuss('Weiter', true);
    } else if (e.schritt === 4) {
      html = kopf(4, 'Team', 'Wer arbeitet noch an diesem Gerät? Jede Person meldet sich mit eigener PIN an, damit im Protokoll steht, wer was geprüft hat.') +
        '<ul class="kue-liste">' + e.team.map(function (p, i) {
          return '<li><span class="kue-avatar" aria-hidden="true">' + esc(initialen(p.name)) + '</span><span class="kue-liste-text"><strong>' +
            esc(p.name) + '</strong><small>' + esc(ROLLEN[p.rolle]) + '</small></span>' +
            (i > 0 ? '<button type="button" class="kue-text-btn" data-entfernen="' + i + '">Entfernen</button>' : '') + '</li>';
        }).join('') + '</ul>' +
        '<details class="more kue-neu"' + (e.team.length < 2 ? ' open' : '') + '><summary>Person hinzufügen</summary>' +
        '<label for="kue-p-name">Name</label><input type="text" id="kue-p-name" autocomplete="off" placeholder="z. B. Jonas Becker">' +
        '<label for="kue-p-rolle">Aufgabe</label><select id="kue-p-rolle">' +
        '<option value="koch">Koch / Köchin</option><option value="hilfe">Küchenhilfe</option><option value="leitung">Küchenleitung (Stellvertretung)</option></select>' +
        pinFelder('kue-p') +
        '<button type="button" class="button-secondary" id="kue-p-dazu">Person hinzufügen</button></details>' +
        fuss('Weiter', true);
    } else if (e.schritt === 5) {
      html = kopf(5, 'Kühlgeräte', 'Für die tägliche Temperaturkontrolle. Namen so, wie sie in der Küche heißen.') +
        '<ul class="kue-liste">' + e.geraete.map(function (g, i) {
          return '<li><span class="kue-liste-text"><strong>' + esc(g.name) + '</strong><small>' + esc(GERAETE[g.typ].label + ', ' + GERAETE[g.typ].text) +
            '</small></span><button type="button" class="kue-text-btn" data-geraet-weg="' + i + '">Entfernen</button></li>';
        }).join('') + '</ul>' +
        '<div class="kue-zwei"><div><label for="kue-g-name">Neues Gerät</label><input type="text" id="kue-g-name" autocomplete="off" placeholder="z. B. Kühlschrank Ausgabe"></div>' +
        '<div><label for="kue-g-typ">Art</label><select id="kue-g-typ"><option value="kuehl">Kühlung</option><option value="tk">Tiefkühlung</option></select></div></div>' +
        '<button type="button" class="button-secondary" id="kue-g-dazu">Gerät hinzufügen</button>' +
        fuss('Einrichtung abschließen', true);
    }
    zeigeOverlay(html, 'input[type="text"]');
    overlay().setAttribute('aria-labelledby', 'kue-titel');
    binde();
  }

  function binde() {
    var weiter = $('kue-weiter'), zurueck = $('kue-zurueck');
    if (zurueck) zurueck.onclick = function () { merke(); e.schritt--; assistent(); };
    if (weiter) weiter.onclick = function () { schrittWeiter(); };
    overlay().querySelectorAll('[data-entfernen]').forEach(function (b) {
      b.onclick = function () { e.team.splice(+b.dataset.entfernen, 1); assistent(); };
    });
    overlay().querySelectorAll('[data-geraet-weg]').forEach(function (b) {
      b.onclick = function () { e.geraete.splice(+b.dataset.geraetWeg, 1); assistent(); };
    });
    var pDazu = $('kue-p-dazu');
    if (pDazu) pDazu.onclick = async function () {
      var name = $('kue-p-name').value.trim();
      if (!name) return fehler('Bitte einen Namen eintragen.');
      var pin = pinLesen('kue-p');
      if (pin.fehler) return fehler(pin.fehler);
      try { e.team.push(await personMitPin(name, $('kue-p-rolle').value, pin.pin)); } catch (err) { return fehler(err.message); }
      assistent();
    };
    var gDazu = $('kue-g-dazu');
    if (gDazu) gDazu.onclick = function () {
      var name = $('kue-g-name').value.trim();
      if (!name) return fehler('Bitte einen Namen für das Gerät eintragen.');
      e.geraete.push({ id: uid(), name: name, typ: $('kue-g-typ').value });
      assistent();
    };
  }

  function merke() {
    if (e.schritt === 1) {
      e.name = $('kue-name').value.trim();
      var a = overlay().querySelector('input[name="kue-art"]:checked'); if (a) e.art = a.value;
    } else if (e.schritt === 2) {
      var i = overlay().querySelector('input[name="kue-immun"]:checked'); if (i) e.immun = i.value;
    }
  }

  async function schrittWeiter() {
    merke();
    if (e.schritt === 1 && !e.name) return fehler('Bitte einen Namen für die Küche eintragen.');
    if (e.schritt === 3) {
      var name = $('kue-leitung').value.trim();
      if (!name) return fehler('Bitte den Namen der Küchenleitung eintragen.');
      var pin = pinLesen('kue-l');
      if (pin.fehler && e.team[0] && !$('kue-l-pin').value) {
        e.team[0].name = name;   // zurückgeblättert, PIN bleibt
      } else if (pin.fehler) {
        return fehler(pin.fehler);
      } else {
        try { e.team[0] = await personMitPin(name, 'leitung', pin.pin); } catch (err) { return fehler(err.message); }
      }
    }
    if (e.schritt === 4) {
      // Angefangene Eingabe nicht stillschweigend verlieren
      var offen = $('kue-p-name') && $('kue-p-name').value.trim();
      if (offen) return fehler('„' + offen + '“ ist noch nicht hinzugefügt. Bitte „Person hinzufügen“ tippen oder das Feld leeren.');
    }
    if (e.schritt === 5) return abschliessen();
    e.schritt++;
    assistent();
  }

  function abschliessen() {
    daten = {
      name: e.name, art: e.art, immun: e.immun, team: e.team, geraete: e.geraete,
      abmeldenNachMin: 10, eingerichtet: new Date().toISOString()
    };
    sichere(K_DATEN, daten);
    setzeModus('kueche');
    // Schutzcheck: Senioren nur, wenn ausdrücklich niemand stark immungeschwächt ist
    sichere(K_KOHORTEN, e.art === 'altenheim' && e.immun === 'nein' ? ['elderly_frail'] : []);
    try { localStorage.setItem('angelus-onboarding-fertig', '1'); } catch (err) {}
    e = null;
    protokoll('einstellung', 'Küche eingerichtet: ' + daten.name);
    oberflaeche();
    ueberwachen();
    sperren('Eingerichtet. Melde dich jetzt an.');
  }

  // ------------------------------------------------------------ Anmeldung
  function sperren(hinweis) {
    wahl = null; pinEingabe = '';
    if (!daten) return;
    var html = '<span class="onb-logo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg></span>' +
      '<p class="kue-schritt">' + esc(daten.name) + '</p><h1 id="kue-titel">Wer arbeitet gerade?</h1>' +
      (hinweis ? '<p class="onb-lead">' + esc(hinweis) + '</p>' : '') +
      '<div class="kue-personen">' + daten.team.map(function (p) {
        return '<button type="button" class="kue-person" data-person="' + esc(p.id) + '"><span class="kue-avatar" aria-hidden="true">' + esc(initialen(p.name)) +
          '</span><span class="kue-liste-text"><strong>' + esc(p.name) + '</strong><small>' + esc(ROLLEN[p.rolle]) + '</small></span></button>';
      }).join('') + '</div>' +
      '<p class="onb-fuss">PIN vergessen? Die Küchenleitung kann unter „Küche“ eine neue vergeben.</p>';
    zeigeOverlay(html);
    overlay().setAttribute('aria-labelledby', 'kue-titel');
    overlay().querySelectorAll('[data-person]').forEach(function (b) {
      b.onclick = function () { pinBildschirm(b.dataset.person); };
    });
  }

  function pinBildschirm(id) {
    wahl = daten.team.filter(function (p) { return p.id === id; })[0];
    if (!wahl) return sperren();
    pinEingabe = '';
    var tasten = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'weg'];
    var html = '<span class="kue-avatar gross" aria-hidden="true">' + esc(initialen(wahl.name)) + '</span>' +
      '<h1 id="kue-titel" class="kue-pin-titel">' + esc(wahl.name) + '</h1>' +
      '<p class="onb-lead kue-mitte">PIN eingeben</p>' +
      '<div class="kue-punkte" id="kue-punkte" aria-hidden="true"><span></span><span></span><span></span><span></span></div>' +
      '<p class="kue-fehler kue-mitte" id="kue-fehler" role="alert"></p>' +
      '<div class="kue-pad" role="group" aria-label="Ziffern">' + tasten.map(function (t) {
        if (!t) return '<span></span>';
        if (t === 'weg') return '<button type="button" class="kue-taste" data-taste="weg" aria-label="Letzte Ziffer löschen">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/></svg></button>';
        return '<button type="button" class="kue-taste" data-taste="' + t + '">' + t + '</button>';
      }).join('') + '</div>' +
      '<button type="button" class="kue-text-btn kue-mitte-btn" id="kue-andere">Andere Person</button>';
    zeigeOverlay(html, '.kue-taste');
    overlay().setAttribute('aria-labelledby', 'kue-titel');
    overlay().querySelectorAll('[data-taste]').forEach(function (b) {
      b.onclick = function () { taste(b.dataset.taste); };
    });
    $('kue-andere').onclick = function () { sperren(); };
    punkteZeigen();
  }

  function punkteZeigen() {
    var p = $('kue-punkte');
    if (!p) return;
    Array.prototype.forEach.call(p.children, function (s, i) { s.classList.toggle('voll', i < pinEingabe.length); });
  }

  async function taste(t) {
    if (!wahl) return;
    var bis = sperreBis[wahl.id] || 0;
    if (Date.now() < bis) {
      fehler('Zu viele Versuche. Bitte ' + Math.ceil((bis - Date.now()) / 1000) + ' Sekunden warten.');
      return;
    }
    if (t === 'weg') pinEingabe = pinEingabe.slice(0, -1);
    else if (pinEingabe.length < 4) pinEingabe += t;
    punkteZeigen();
    if (pinEingabe.length < 4) return;
    var ok = false;
    try { ok = (await pinHash(pinEingabe, wahl.salz)) === wahl.pin; } catch (err) { fehler(err.message); }
    if (!ok) {
      fehlversuche[wahl.id] = (fehlversuche[wahl.id] || 0) + 1;
      pinEingabe = ''; punkteZeigen();
      if (fehlversuche[wahl.id] >= 5) {
        sperreBis[wahl.id] = Date.now() + 30000; fehlversuche[wahl.id] = 0;
        fehler('Zu viele Versuche. Bitte 30 Sekunden warten.');
      } else {
        fehler('Die PIN stimmt nicht. Bitte noch einmal.');
      }
      return;
    }
    fehlversuche[wahl.id] = 0;
    try { sessionStorage.setItem(K_SITZUNG, JSON.stringify({ personId: wahl.id, zuletzt: Date.now() })); } catch (err) {}
    protokoll('anmeldung', wahl.name + ' angemeldet');
    wahl = null;
    schliesseOverlay();
    oberflaeche();
    if (h.nachAnmeldung) h.nachAnmeldung();
  }

  // Tastatur am Tablet/Computer: Ziffern direkt tippen
  document.addEventListener('keydown', function (ev) {
    if (!wahl || overlay().hidden) return;
    if (/^\d$/.test(ev.key)) { ev.preventDefault(); taste(ev.key); }
    else if (ev.key === 'Backspace') { ev.preventDefault(); taste('weg'); }
  });

  function abmelden(grund) {
    var p = person();
    if (p) protokoll('abmeldung', p.name + (grund === 'automatisch' ? ' automatisch abgemeldet (keine Bedienung)' : ' abgemeldet'));
    try { sessionStorage.removeItem(K_SITZUNG); } catch (err) {}
    oberflaeche();
    sperren(grund === 'automatisch' ? 'Aus Sicherheitsgründen automatisch abgemeldet.' : '');
  }

  // ------------------------------------------------------------ Oberfläche
  function oberflaeche() {
    var an = aktiv();
    var p = person();
    var tab = $('tab-kueche'); if (tab) tab.hidden = !an;
    var ratgeber = $('tab-guide'); if (ratgeber) ratgeber.hidden = an;
    var we = $('wareneingang'); if (we) we.hidden = !an;
    var nk = $('nutzung-karte'); if (nk) nk.hidden = an;
    var chip = $('kueche-person');
    if (an && !chip) {
      chip = document.createElement('button');
      chip.id = 'kueche-person';
      chip.type = 'button';
      chip.className = 'kueche-person';
      chip.onclick = function () { abmelden(); };
      var bar = document.querySelector('.appbar');
      if (bar) bar.insertBefore(chip, $('tab-settings-mobil'));
    }
    if (chip) {
      chip.hidden = !an || !p;
      if (p) {
        chip.innerHTML = '<span class="kue-avatar klein" aria-hidden="true">' + esc(initialen(p.name)) + '</span><span>Wechseln</span>';
        chip.setAttribute('aria-label', 'Angemeldet als ' + p.name + '. Tippen zum Abmelden oder Person wechseln.');
      }
    }
    if (an) renderAnsicht();
  }

  // ------------------------------------------------------------ Küche-Ansicht
  function offeneAufgaben() {
    var produkte = (h.produkte && h.produkte()) || [];
    var heute = heuteIso();
    var morgen = (function () { var d = new Date(); d.setDate(d.getDate() + 1);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
    var rueckrufe = [], datum = [];
    produkte.forEach(function (p) {
      if (p.ausgesondert || p.erledigt) return;
      if (p.status === 'warn') { rueckrufe.push(p); return; }
      var iso = p.mhdIso || '';
      if (iso.length === 7) iso = iso + '-31';   // nur Monat: gilt bis Monatsende
      if (iso && iso <= morgen) datum.push({ p: p, art: iso < heute ? 'abgelaufen' : iso === heute ? 'heute' : 'morgen' });
    });
    var offenGeraete = daten.geraete.filter(function (g) { return !letzteTemperatur(g.id, true); });
    return { rueckrufe: rueckrufe, datum: datum, offenGeraete: offenGeraete };
  }

  function letzteTemperatur(geraetId, nurHeute) {
    var liste = lade(K_PROT, []);
    for (var i = 0; i < liste.length; i++) {
      var x = liste[i];
      if (x.typ === 'temperatur' && x.geraetId === geraetId) {
        if (nurHeute && new Date(x.zeit).toDateString() !== new Date().toDateString()) return null;
        return x;
      }
    }
    return null;
  }

  function renderAnsicht() {
    var ziel = $('kueche-inhalt');
    if (!ziel || !daten) return;
    var p = person();
    var a = offeneAufgaben();
    var html = '<h1 class="large-title">' + esc(daten.name) + '</h1>' +
      '<p class="lead">' + (p ? 'Angemeldet: ' + esc(p.name) + ' · ' + esc(ROLLEN[p.rolle]) : 'Nicht angemeldet') + '</p>';

    // Heute zu erledigen
    var anzahl = a.rueckrufe.length + a.datum.length + a.offenGeraete.length;
    html += '<h2 class="group-title">Heute zu erledigen</h2><div class="card kue-karte">';
    if (!anzahl) {
      html += '<p class="kue-leer">Nichts offen. Rückrufe, Haltbarkeit und Temperaturen sind erledigt.</p>';
    }
    a.rueckrufe.forEach(function (x) {
      html += '<div class="kue-aufgabe rueckruf"><span class="kue-aufgabe-text"><span class="kue-label warn">Rückruf</span><strong>' + esc(x.name) +
        '</strong><small>' + esc([x.mhd && x.mhd !== '–' ? 'MHD ' + x.mhd : '', x.grund ? 'Grund: ' + x.grund : ''].filter(Boolean).join(' · ')) +
        '</small><small>Ware sperren, nicht verwenden, Lieferant informieren.</small></span>' +
        '<button type="button" class="button-secondary" data-aussondern="' + x.id + '">Ware ausgesondert</button></div>';
    });
    a.datum.forEach(function (x) {
      var text = x.art === 'abgelaufen' ? 'Datum abgelaufen' : x.art === 'heute' ? 'Datum läuft heute ab' : 'Datum läuft morgen ab';
      html += '<div class="kue-aufgabe"><span class="kue-aufgabe-text"><span class="kue-label">' + esc(text) + '</span><strong>' + esc(x.p.name) +
        '</strong><small>MHD ' + esc(x.p.mhd) + '</small></span>' +
        '<button type="button" class="button-secondary" data-erledigt="' + x.p.id + '">Verbraucht oder entsorgt</button></div>';
    });
    if (a.offenGeraete.length) {
      html += '<div class="kue-aufgabe"><span class="kue-aufgabe-text"><span class="kue-label">Temperatur</span><strong>Noch nicht eingetragen: ' +
        esc(a.offenGeraete.map(function (g) { return g.name; }).join(', ')) + '</strong></span></div>';
    }
    html += '</div>';

    // Temperaturkontrolle
    html += '<h2 class="group-title">Temperaturkontrolle</h2><div class="card kue-karte">';
    if (!daten.geraete.length) html += '<p class="kue-leer">Noch keine Kühlgeräte angelegt.</p>';
    daten.geraete.forEach(function (g) {
      var l = letzteTemperatur(g.id);
      html += '<form class="kue-temp" data-geraet="' + esc(g.id) + '"><div class="kue-temp-kopf"><strong>' + esc(g.name) + '</strong><small>' +
        esc(GERAETE[g.typ].label + ', ' + GERAETE[g.typ].text) + '</small>' +
        (l ? '<small>Zuletzt: ' + esc(gradText(l.wert)) + ' · ' + esc(zeitText(l.zeit)) + ' · ' + esc(l.person) + '</small>' : '<small>Noch kein Eintrag</small>') +
        '</div><div class="kue-temp-zeile"><label class="sr-only" for="t-' + esc(g.id) + '">Temperatur ' + esc(g.name) + ' in °C</label>' +
        '<input type="text" id="t-' + esc(g.id) + '" inputmode="decimal" autocomplete="off" placeholder="°C">' +
        '<button type="submit" class="button-secondary">Eintragen</button></div><p class="kue-temp-hinweis" aria-live="polite"></p></form>';
    });
    html += '</div>';

    // Protokoll
    var prot = lade(K_PROT, []);
    html += '<h2 class="group-title">Protokoll</h2><div class="card kue-karte">' +
      '<p class="kue-leer">Wer hat wann was geprüft, eingetragen oder ausgesondert. Bleibt nur auf diesem Gerät.</p><ol class="kue-prot">' +
      prot.slice(0, 25).map(function (x) {
        return '<li><span class="kue-prot-zeit">' + esc(zeitText(x.zeit)) + '</span><span><strong>' + esc(TYPEN[x.typ] || x.typ) + '</strong> ' +
          esc(x.text) + '<small>' + esc(x.person) + '</small></span></li>';
      }).join('') + '</ol>' +
      '<button type="button" class="button-secondary" id="kue-export"' + (prot.length ? '' : ' disabled') + '>Protokoll als Tabelle speichern (CSV)</button></div>';

    // Nur Küchenleitung: Team, Geräte, Einstellungen
    if (istLeitung()) {
      html += '<h2 class="group-title">Team</h2><div class="card kue-karte"><ul class="kue-liste">' + daten.team.map(function (t) {
        var selbst = p && p.id === t.id;
        return '<li><span class="kue-avatar" aria-hidden="true">' + esc(initialen(t.name)) + '</span><span class="kue-liste-text"><strong>' + esc(t.name) +
          '</strong><small>' + esc(ROLLEN[t.rolle]) + '</small></span>' +
          '<button type="button" class="kue-text-btn" data-neue-pin="' + esc(t.id) + '">Neue PIN</button>' +
          (selbst ? '' : '<button type="button" class="kue-text-btn" data-person-weg="' + esc(t.id) + '">Entfernen</button>') + '</li>';
      }).join('') + '</ul><div id="kue-pin-neu"></div>' +
        '<details class="more kue-neu"><summary>Person hinzufügen</summary>' +
        '<label for="kue-p-name">Name</label><input type="text" id="kue-p-name" autocomplete="off">' +
        '<label for="kue-p-rolle">Aufgabe</label><select id="kue-p-rolle"><option value="koch">Koch / Köchin</option><option value="hilfe">Küchenhilfe</option><option value="leitung">Küchenleitung</option></select>' +
        pinFelder('kue-p') + '<p class="kue-fehler" id="kue-team-fehler" role="alert"></p>' +
        '<button type="button" class="button-secondary" id="kue-p-dazu">Person hinzufügen</button></details></div>';

      html += '<h2 class="group-title">Kühlgeräte</h2><div class="card kue-karte"><ul class="kue-liste">' + daten.geraete.map(function (g) {
        return '<li><span class="kue-liste-text"><strong>' + esc(g.name) + '</strong><small>' + esc(GERAETE[g.typ].label) + '</small></span>' +
          '<button type="button" class="kue-text-btn" data-geraet-entf="' + esc(g.id) + '">Entfernen</button></li>';
      }).join('') + '</ul><div class="kue-zwei"><div><label for="kue-g-name">Neues Gerät</label><input type="text" id="kue-g-name" autocomplete="off"></div>' +
        '<div><label for="kue-g-typ">Art</label><select id="kue-g-typ"><option value="kuehl">Kühlung</option><option value="tk">Tiefkühlung</option></select></div></div>' +
        '<button type="button" class="button-secondary" id="kue-g-dazu">Gerät hinzufügen</button></div>';

      html += '<h2 class="group-title">Einstellungen der Küche</h2><div class="card kue-karte">' +
        '<label for="kue-abmelden">Automatisch abmelden nach</label><select id="kue-abmelden">' +
        [5, 10, 30, 60].map(function (m) { return '<option value="' + m + '"' + (daten.abmeldenNachMin === m ? ' selected' : '') + '>' + m + ' Minuten ohne Bedienung</option>'; }).join('') +
        '</select><p class="kue-leer">Schutzstufe: ' + esc(daten.art === 'altenheim' && daten.immun === 'nein' ? 'ältere, gebrechliche Menschen' : 'strengste Bewertung für alle Risikogruppen') +
        '. Ändern unter Einstellungen → Schutzcheck.</p>' +
        '<button type="button" class="kue-text-btn kue-gefahr" id="kue-beenden">Küchen-Modus beenden und alle Küchendaten löschen</button></div>';
    }
    ziel.innerHTML = html;
    bindeAnsicht(ziel);
  }

  function produktMarkieren(id, feld, typ, text) {
    var liste = (h.produkte && h.produkte()) || [];
    var p = liste.filter(function (x) { return String(x.id) === String(id); })[0];
    var wer = person();
    if (!p || !wer) return;
    p[feld] = { von: wer.name, zeit: new Date().toISOString() };
    protokoll(typ, text + ': ' + p.name + (p.mhd && p.mhd !== '–' ? ' (MHD ' + p.mhd + ')' : ''));
    if (h.speichern) h.speichern();
    renderAnsicht();
  }

  function bindeAnsicht(ziel) {
    ziel.querySelectorAll('[data-aussondern]').forEach(function (b) {
      b.onclick = function () { produktMarkieren(b.dataset.aussondern, 'ausgesondert', 'aussonderung', 'Ware wegen Rückruf ausgesondert'); };
    });
    ziel.querySelectorAll('[data-erledigt]').forEach(function (b) {
      b.onclick = function () { produktMarkieren(b.dataset.erledigt, 'erledigt', 'erledigt', 'Verbraucht oder entsorgt'); };
    });
    ziel.querySelectorAll('form.kue-temp').forEach(function (f) {
      f.onsubmit = function (ev) {
        ev.preventDefault();
        var g = daten.geraete.filter(function (x) { return x.id === f.dataset.geraet; })[0];
        var feld = f.querySelector('input'), hinweis = f.querySelector('.kue-temp-hinweis');
        var w = zahl(feld.value);
        if (w === null) { hinweis.textContent = 'Bitte eine Zahl eintragen, z. B. 4 oder −19.'; hinweis.className = 'kue-temp-hinweis'; return; }
        var zuWarm = w > GERAETE[g.typ].grenze;
        var liste = lade(K_PROT, []);
        var wer = person();
        liste.unshift({ zeit: new Date().toISOString(), person: wer ? wer.name : '–', rolle: wer ? ROLLEN[wer.rolle] : '', typ: 'temperatur',
                        geraetId: g.id, wert: w, text: g.name + ': ' + gradText(w) + (zuWarm ? ' – zu warm' : ' – in Ordnung') });
        sichere(K_PROT, liste);
        renderAnsicht();
        var neu = $('kueche-inhalt').querySelector('form[data-geraet="' + g.id + '"] .kue-temp-hinweis');
        if (neu) {
          neu.textContent = zuWarm
            ? 'Zu warm (Grenze ' + GERAETE[g.typ].text + '). Gerät prüfen, empfindliche Ware kontrollieren, Küchenleitung informieren. Nach 30 Minuten erneut messen.'
            : 'Eingetragen: ' + gradText(w) + ' – in Ordnung.';
          neu.className = 'kue-temp-hinweis ' + (zuWarm ? 'achtung' : 'ok');
        }
      };
    });
    var ex = $('kue-export'); if (ex) ex.onclick = csvExport;
    ziel.querySelectorAll('[data-person-weg]').forEach(function (b) {
      b.onclick = function () {
        var t = daten.team.filter(function (x) { return x.id === b.dataset.personWeg; })[0];
        if (!t || !global.confirm(t.name + ' aus dem Team entfernen? Einträge im Protokoll bleiben erhalten.')) return;
        daten.team = daten.team.filter(function (x) { return x.id !== t.id; });
        sichere(K_DATEN, daten);
        protokoll('team', t.name + ' entfernt');
        renderAnsicht();
      };
    });
    ziel.querySelectorAll('[data-neue-pin]').forEach(function (b) {
      b.onclick = function () {
        var t = daten.team.filter(function (x) { return x.id === b.dataset.neuePin; })[0];
        var box = $('kue-pin-neu');
        box.innerHTML = '<p class="kue-leer"><strong>Neue PIN für ' + esc(t.name) + '</strong></p>' + pinFelder('kue-np') +
          '<p class="kue-fehler" id="kue-np-fehler" role="alert"></p><button type="button" class="button-secondary" id="kue-np-ok">PIN speichern</button>';
        $('kue-np-pin').focus();
        $('kue-np-ok').onclick = async function () {
          var pin = pinLesen('kue-np');
          if (pin.fehler) { $('kue-np-fehler').textContent = pin.fehler; return; }
          t.salz = uid(); t.pin = await pinHash(pin.pin, t.salz);
          sichere(K_DATEN, daten);
          protokoll('team', 'Neue PIN für ' + t.name);
          renderAnsicht();
          if (h.banner) h.banner('Neue PIN für ' + t.name + ' gespeichert.', true);
        };
      };
    });
    var pDazu = $('kue-p-dazu');
    if (pDazu) pDazu.onclick = async function () {
      var name = $('kue-p-name').value.trim();
      var f = $('kue-team-fehler');
      if (!name) { f.textContent = 'Bitte einen Namen eintragen.'; return; }
      var pin = pinLesen('kue-p');
      if (pin.fehler) { f.textContent = pin.fehler; return; }
      daten.team.push(await personMitPin(name, $('kue-p-rolle').value, pin.pin));
      sichere(K_DATEN, daten);
      protokoll('team', name + ' hinzugefügt (' + ROLLEN[$('kue-p-rolle').value] + ')');
      renderAnsicht();
    };
    ziel.querySelectorAll('[data-geraet-entf]').forEach(function (b) {
      b.onclick = function () {
        var g = daten.geraete.filter(function (x) { return x.id === b.dataset.geraetEntf; })[0];
        if (!g || !global.confirm(g.name + ' entfernen?')) return;
        daten.geraete = daten.geraete.filter(function (x) { return x.id !== g.id; });
        sichere(K_DATEN, daten);
        protokoll('einstellung', 'Kühlgerät entfernt: ' + g.name);
        renderAnsicht();
      };
    });
    var gDazu = $('kue-g-dazu');
    if (gDazu) gDazu.onclick = function () {
      var name = $('kue-g-name').value.trim();
      if (!name) return;
      daten.geraete.push({ id: uid(), name: name, typ: $('kue-g-typ').value });
      sichere(K_DATEN, daten);
      protokoll('einstellung', 'Kühlgerät angelegt: ' + name);
      renderAnsicht();
    };
    var ab = $('kue-abmelden');
    if (ab) ab.onchange = function () {
      daten.abmeldenNachMin = +ab.value;
      sichere(K_DATEN, daten);
      protokoll('einstellung', 'Automatische Abmeldung nach ' + ab.value + ' Minuten');
    };
    var ende = $('kue-beenden');
    if (ende) ende.onclick = function () {
      if (!global.confirm('Küchen-Modus beenden? Team, PINs, Kühlgeräte und das Küchenprotokoll werden auf diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen. Vorher das Protokoll als Tabelle speichern.')) return;
      [K_DATEN, K_PROT, K_MODUS].forEach(function (k) { try { localStorage.removeItem(k); } catch (err) {} });
      try { sessionStorage.removeItem(K_SITZUNG); } catch (err) {}
      location.reload();
    };
  }

  // ------------------------------------------------------------ Wareneingang
  function wareneingangHinweis() {
    var art = document.querySelector('input[name="we-art"]:checked');
    var feld = $('we-temp'), hinweis = $('we-hinweis');
    if (!art || !feld || !hinweis) return null;
    var wa = WARENARTEN[art.value];
    feld.disabled = art.value === 'trocken';
    var w = zahl(feld.value);
    if (art.value === 'trocken' || !feld.value.trim()) { hinweis.textContent = wa.hinweis; hinweis.className = 'mhd-hinweis'; return null; }
    if (w === null) { hinweis.textContent = 'Bitte eine Zahl eintragen, z. B. 4 oder −19.'; hinweis.className = 'mhd-hinweis'; return null; }
    var zuWarm = w > wa.grenze;
    hinweis.textContent = zuWarm
      ? 'Zu warm für ' + wa.label + '. Ware nicht annehmen oder sofort mit der Küchenleitung klären.'
      : gradText(w) + ' – in Ordnung. ' + wa.hinweis;
    hinweis.className = 'mhd-hinweis ' + (zuWarm ? 'kue-achtung' : '');
    return { wert: w, zuWarm: zuWarm };
  }

  function wareneingangLesen() {
    if (!aktiv() || !$('wareneingang')) return null;
    var lieferant = $('we-lieferant').value.trim();
    var art = (document.querySelector('input[name="we-art"]:checked') || {}).value || 'kuehl';
    var t = wareneingangHinweis();
    var verpackung = $('we-verpackung').checked;
    if (!lieferant && !t && verpackung) return null;
    return { lieferant: lieferant, art: art, temperatur: t ? t.wert : null, zuWarm: t ? t.zuWarm : false, verpackungOk: verpackung };
  }

  function wareneingangLeeren() {
    if (!$('wareneingang')) return;
    $('we-temp').value = '';
    $('we-verpackung').checked = true;
    wareneingangHinweis();
  }

  /* Aus checkProduct: Eintrag um Person und Wareneingang ergänzen, protokollieren. */
  function nachPruefung(eintrag, status) {
    if (!aktiv()) return;
    var p = person();
    if (p) eintrag.erfasstVon = p.name;
    var we = wareneingangLesen();
    var ergebnis = { warn: 'Rückruf', unklar: 'unklar', unbekannt: 'unbekannt', safe: 'kein Rückruf' }[status] || status;
    var text = eintrag.name + (eintrag.mhd && eintrag.mhd !== '–' ? ', MHD ' + eintrag.mhd : '') + ' – ' + ergebnis;
    if (we) {
      eintrag.wareneingang = we;
      var teile = [we.lieferant ? 'Lieferant ' + we.lieferant : '', WARENARTEN[we.art].label,
        we.temperatur != null ? gradText(we.temperatur) + (we.zuWarm ? ' (zu warm)' : '') : '',
        we.verpackungOk ? '' : 'Verpackung beschädigt'].filter(Boolean);
      protokoll('wareneingang', text + ' · ' + teile.join(', '));
      var liste = lade('angelusvit.kueche.lieferanten', []);
      if (we.lieferant && liste.indexOf(we.lieferant) === -1) { liste.unshift(we.lieferant); sichere('angelusvit.kueche.lieferanten', liste.slice(0, 30)); }
      lieferantenListe();
      wareneingangLeeren();
    } else {
      protokoll('pruefung', text);
    }
  }

  function lieferantenListe() {
    var dl = $('we-lieferanten');
    if (!dl) return;
    dl.innerHTML = lade('angelusvit.kueche.lieferanten', []).map(function (l) { return '<option value="' + esc(l) + '">'; }).join('');
  }

  // ------------------------------------------------------------ Start
  function start(verbindungen) {
    h = verbindungen || {};
    daten = lade(K_DATEN, null);
    if (modus() === 'kueche' && !daten) setzeModus('privat');
    var we = $('wareneingang');
    if (we) {
      we.addEventListener('input', wareneingangHinweis);
      we.addEventListener('change', wareneingangHinweis);
      lieferantenListe();
      wareneingangHinweis();
    }
    oberflaeche();
    if (aktiv()) {
      if (!sitzung() || abgelaufen()) {
        try { sessionStorage.removeItem(K_SITZUNG); } catch (err) {}
        sperren();
      }
      ueberwachen();
    }
  }

  // Bedienung mitzählen und nach Leerlauf abmelden (einmal einrichten)
  var ueberwacht = false;
  function ueberwachen() {
    if (ueberwacht) return;
    ueberwacht = true;
    ['pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, aktivitaet, { passive: true }); });
    aktivitaetTimer = setInterval(pruefeAbmeldung, 30000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pruefeAbmeldung(); });
  }

  // Sofort laden, damit die App schon beim ersten Zeichnen den Modus kennt
  daten = lade(K_DATEN, null);

  global.Kueche = {
    start: start,
    modus: modus,
    setzeModus: setzeModus,
    aktiv: aktiv,
    einrichten: einrichten,
    person: person,
    abmelden: abmelden,
    nachPruefung: nachPruefung,
    renderAnsicht: renderAnsicht,
    protokoll: protokoll
  };
})(window);
