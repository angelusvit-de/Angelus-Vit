/* Angelus Vit Küche – Team, Aufgaben und Protokoll für die
 * Gemeinschaftsverpflegung
 * (z. B. Küche eines Senioren- oder Pflegeheims)
 *
 * - Ersteinrichtung: Einrichtung, Schutzstufe, Küchenleitung, Team
 * - Anmeldung: Person wählen, 4-stellige PIN; automatische Abmeldung
 * - Heute: offene Aufgaben (Rückrufe, Datum, Zuerst verbrauchen)
 * - Annahme: Wareneingang mit Menge und Mängeln, Reklamationen, Lieferscheine
 * - Mehr: Protokoll mit Export, Team, Einstellungen der Küche
 * Rechnen: lager.js. Speichern: kueche-daten.js.
 *
 * Die tägliche Temperaturkontrolle (Kühlgeräte, Temperatur bei Anlieferung)
 * wurde entfernt. Alte Temperatur-Einträge bleiben im Protokoll lesbar und
 * im Export; ein altes Feld "geraete" in den Küchendaten wird ignoriert.
 *
 * Alles bleibt auf diesem Gerät (localStorage). Namen, PINs und Protokoll
 * gehen nie an den Server. Die PIN ist eine Sperre gegen versehentliche
 * Bedienung unter falschem Namen, kein Schutz gegen Angriffe: Wer das Gerät
 * entsperrt in der Hand hat, kommt an die Daten.
 */
(function (global) {
  'use strict';

  var D = global.KuecheDaten;   // die eine Stelle für gespeicherte Küchendaten

  var ROLLEN = { leitung: 'Küchenleitung', koch: 'Koch / Köchin', hilfe: 'Küchenhilfe' };
  var ARTEN = {
    altenheim: 'Senioren- oder Pflegeheim',
    klinik: 'Krankenhaus oder Klinik',
    kita: 'Kita oder Schule',
    kantine: 'Kantine oder Sonstiges'
  };
  var WARENARTEN = {
    kuehl: { label: 'Kühlware' },
    tk: { label: 'Tiefkühlware' },
    trocken: { label: 'Ungekühlt' }
  };

  var h = {};               // Verbindungen zur App (index.html)
  var daten = null;         // Einrichtung, Team, Einstellungen (geladen unten, vor der App)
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
  // Nie so tun, als wäre gespeichert: false, wenn es nicht geklappt hat
  function meldeFehler(ok) { if (!ok && h.banner) h.banner(Ablage.FEHLER, true); return ok; }
  function sichereKueche() { return meldeFehler(D.kuecheSichern(daten)); }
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
  function heuteIso(plusTage) {
    var d = new Date();
    d.setDate(d.getDate() + (plusTage || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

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

  // ------------------------------------------------------------ Sitzung
  var sitzung = D.sitzung;
  function person() {
    var s = sitzung();
    if (!s || !daten) return null;
    return daten.team.filter(function (p) { return p.id === s.personId; })[0] || null;
  }
  function istLeitung() { var p = person(); return !!p && p.rolle === 'leitung'; }

  function abgelaufen() { return D.sitzungAbgelaufen(daten); }
  function pruefeAbmeldung() {
    if (daten && sitzung() && abgelaufen()) abmelden('automatisch');
  }

  // ------------------------------------------------------------ Protokoll
  /* extra: { menge: { wert, einheit }, lieferant }. Gibt zurück, ob gespeichert. */
  function protokoll(typ, text, extra) {
    var p = person();
    return meldeFehler(D.protokollieren(Object.assign({ person: p ? p.name : '–', rolle: p ? ROLLEN[p.rolle] : '', typ: typ, text: text }, extra)));
  }
  var TYPEN = { anmeldung: 'Anmeldung', abmeldung: 'Abmeldung', pruefung: 'Produkt geprüft', wareneingang: 'Wareneingang',
                temperatur: 'Temperatur', lieferschein: 'Lieferschein', reklamation: 'Reklamation', aussonderung: 'Ware ausgesondert', rueckruf: 'Rückruf geklärt', erledigt: 'Erledigt', bestand: 'Bestand', team: 'Team', einstellung: 'Einstellung' };

  function csvExport() {
    var liste = D.protokoll();
    var zeilen = [Lager.CSV_KOPF];
    liste.forEach(function (e) {
      var d = new Date(e.zeit);
      zeilen.push([d.toLocaleDateString('de-DE'), d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
                   e.person, e.rolle, TYPEN[e.typ] || e.typ, e.text].concat(Lager.csvMenge(e)));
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
    e = { schritt: 1, name: '', art: 'altenheim', immun: 'unklar', team: [] };
    assistent();
  }

  function kopf(nr, titel, text) {
    return '<p class="kue-schritt">Schritt ' + nr + ' von 4</p><h1 id="kue-titel">' + esc(titel) + '</h1>' +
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
      html = kopf(3, 'Küchenleitung', 'Die Küchenleitung verwaltet Team und Einstellungen.') +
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
    var pDazu = $('kue-p-dazu');
    if (pDazu) pDazu.onclick = async function () {
      var name = $('kue-p-name').value.trim();
      if (!name) return fehler('Bitte einen Namen eintragen.');
      var pin = pinLesen('kue-p');
      if (pin.fehler) return fehler(pin.fehler);
      try { e.team.push(await personMitPin(name, $('kue-p-rolle').value, pin.pin)); } catch (err) { return fehler(err.message); }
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
      return abschliessen();
    }
    e.schritt++;
    assistent();
  }

  function abschliessen() {
    daten = {
      name: e.name, art: e.art, immun: e.immun, team: e.team,
      abmeldenNachMin: 10, eingerichtet: new Date().toISOString()
    };
    // Schutzcheck: Senioren nur, wenn ausdrücklich niemand stark immungeschwächt ist
    if (!D.kuecheSichern(daten) || !D.kohortenSichern(e.art === 'altenheim' && e.immun === 'nein' ? ['elderly_frail'] : [])) {
      daten = null;
      return fehler(Ablage.FEHLER);
    }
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
      '<p class="onb-fuss">PIN vergessen? Die Küchenleitung kann unter „Mehr“ eine neue vergeben.</p>';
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
    D.sitzungSichern({ personId: wahl.id, zuletzt: Date.now() });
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
    D.sitzungBeenden();
    oberflaeche();
    sperren(grund === 'automatisch' ? 'Aus Sicherheitsgründen automatisch abgemeldet.' : '');
  }

  // ------------------------------------------------------------ Oberfläche
  function oberflaeche() {
    var p = person();
    var chip = $('kueche-person');
    if (!chip) {
      chip = document.createElement('button');
      chip.id = 'kueche-person';
      chip.type = 'button';
      chip.className = 'kueche-person';
      chip.onclick = function () { abmelden(); };
      var bar = document.querySelector('.appbar');
      if (bar) bar.appendChild(chip);
    }
    chip.hidden = !p;
    if (p) {
      chip.innerHTML = '<span class="kue-avatar klein" aria-hidden="true">' + esc(initialen(p.name)) + '</span><span>Wechseln</span>';
      chip.setAttribute('aria-label', 'Angemeldet als ' + p.name + '. Tippen zum Abmelden oder Person wechseln.');
    }
    renderAnsicht();
  }

  // ------------------------------------------------------------ Heute
  function offeneAufgaben() {
    var produkte = (h.produkte && h.produkte()) || [];
    var a = Lager.offeneAufgaben(produkte, heuteIso(), heuteIso(1));
    var hk = global.Haltbarkeit && Haltbarkeit.konfig();
    a.zuerst = Lager.zuerst(a.datum, hk ? Haltbarkeit.baldVerbrauchen(produkte, hk) : []);
    a.unklar = produkte.filter(function (p) { return p.status === 'unklar' && !p.ausgesondert; });
    a.leer = !produkte.length;
    a.reklamationen = Lager.erinnern(D.reklamationen(), heuteIso(), erinnerungTage());
    a.mindest = Mindest.auffaellig();
    return a;
  }
  // Nach so vielen Tagen an offene Reklamationen erinnern
  function erinnerungTage() { return daten.reklamationTage || 7; }

  // Betroffene Menge zu einem Rückruf
  function rueckrufMenge(p, verbraucht) {
    return !Lager.bekannt(p) ? 'Menge unbekannt' : verbraucht ? Lager.angenommenText(p) + ' angenommen' : 'bis zu ' + Lager.restText(p);
  }

  var heuteHtml = '';   // zuletzt gezeichnet: nur bei Änderungen neu aufbauen
  var ZUERST_MAX = 3, alleZeigen = false, offen = null;   // offen: aufgeklappte Zeile
  function mhd(p) { return p.mhd && p.mhd !== '–' ? 'MHD ' + p.mhd : ''; }
  function zeile(teile) { return esc(teile.filter(Boolean).join(' · ')); }

  function rueckrufKarte(r, einzeln) {
    var x = r.p;
    return '<section class="rueckruf-karte' + (einzeln ? ' einzeln' : '') + '"><h2>' + (r.verbraucht ? 'Rückruf: schon verbraucht' : 'Rückruf: nicht ausgeben') + '</h2>' +
      '<strong>' + esc(x.name) + '</strong><p>' + zeile([rueckrufMenge(x, r.verbraucht), mhd(x)]) + '</p>' +
      '<p>' + zeile([x.grund, Lager.lieferant(x) || 'Lieferant nicht eingetragen']) + '</p>' +
      (x.testfall ? '<p>Testrückruf – kein echter Rückruf.</p>' : '') +
      (r.verbraucht ? '<button type="button" class="button-secondary" data-geklaert="' + x.id + '">Klärung bestätigen</button>'
        : '<button type="button" class="button-secondary" data-aussondern="' + x.id + '">Ware aussondern</button>') + '</section>';
  }

  function aufgabe(x) {
    var p = x.p, id = String(p.id), auf = offen === id, weg = x.art !== 'tage';
    var tag = x.art === 'abgelaufen' ? 'Abge&shy;laufen' : x.art === 'offen' ? 'Zu lange offen' : x.tage <= 0 ? 'Heute' : x.tage === 1 ? 'Morgen' : x.tage + ' Tage';
    return '<li class="aufgabe"><div class="aufgabe-zeile"><span class="tag' + (x.tage <= 0 ? ' jetzt' : '') + '">' + tag + '</span>' +
      '<button type="button" class="aufgabe-text" data-auf="' + id + '" aria-expanded="' + auf + '"><strong>' + esc(p.name) + '</strong><small>' + esc(Lager.restText(p)) + '</small></button>' +
      '<button type="button" class="aufgabe-knopf" data-erledigt="' + id + '">' + (weg ? 'Wegwerfen' : 'Ist weg') + '</button></div>' +
      (auf ? '<div class="aufgabe-mehr"><p>' + zeile([mhd(p) || 'Ohne MHD', Lager.lieferant(p), p.geoeffnet ? 'geöffnet' : '']) + '</p>' +
        (x.art === 'offen' ? '<p>Zu lange geöffnet. Im Zweifel wegwerfen.</p>' : '') +
        (x.art === 'abgelaufen' ? '' : '<button type="button" class="button-secondary" data-rest="' + id + '">Rest angeben</button>') + '</div>' : '') + '</li>';
  }

  // Stand der Rückrufprüfung: nur sichtbar, wenn etwas fehlt
  function pruefHinweis() {
    if (!datenFehler && !datenBekannt && !datenAktuell()) return '<p class="kue-hinweiskarte">Rückrufe werden geprüft.</p>';
    if (rueckrufeGeprueft() && !datenFehler) return '';
    return '<div class="kue-hinweiskarte"><p>' + (rueckrufeGeprueft() ? 'Keine Verbindung. Neue Rückrufe kommen gerade nicht an.' : RueckrufStand.TEXT) +
      '</p><button type="button" class="button-secondary" data-nochmal>Erneut prüfen</button></div>';
  }

  function renderHeute() {
    var ziel = $('kueche-inhalt');
    if (!ziel || !daten) return;
    var a = offeneAufgaben(), anzahl = a.rueckrufe.length + a.zuerst.length;
    // "Alles erledigt" nur mit aktuellen Rückrufdaten und ohne offene Frage
    var fertig = !anzahl && !a.leer && !a.unklar.length && rueckrufeGeprueft() && !datenFehler;
    var titel = anzahl ? 'Heute: ' + anzahl + ' offen' : fertig ? 'Alles erledigt' : 'Heute';
    if ($('heute-titel').textContent !== titel) $('heute-titel').textContent = titel;
    var sichtbar = alleZeigen ? a.zuerst : a.zuerst.slice(0, ZUERST_MAX);
    var html = a.rueckrufe.map(function (r) { return rueckrufKarte(r, a.rueckrufe.length === 1); }).join('') + pruefHinweis() +
      (a.unklar.length ? '<div class="kue-hinweiskarte"><p>' + (a.unklar.length === 1 ? 'Bei 1 Artikel' : 'Bei ' + a.unklar.length + ' Artikeln') +
        ' ist ein Rückruf möglich.</p><button type="button" class="button-secondary" data-unklar>Ansehen</button></div>' : '') +
      (a.leer ? '<p class="kue-leer">Noch keine Ware erfasst.</p>' : '') +
      (a.zuerst.length ? '<h2 class="heute-gruppe">Zuerst verbrauchen</h2><ul class="aufgaben">' + sichtbar.map(aufgabe).join('') + '</ul>' +
        (a.zuerst.length > ZUERST_MAX ? '<button type="button" class="kue-text-btn alle-zeigen" data-alle>' + (alleZeigen ? 'Weniger anzeigen' : 'Alle ' + a.zuerst.length + ' anzeigen') + '</button>' : '') : '');
    zahlenZeigen(a);
    if (html === heuteHtml) return;
    heuteHtml = html;
    ziel.innerHTML = html;
    bindeHeute(ziel);
  }

  // Was unter "Mehr" wartet: knappe Artikel, lange offene Reklamationen
  function zahlenZeigen(a) {
    function zahl(id, n, was) {
      var z = $(id);
      z.hidden = !n; z.textContent = n || '';
      z.setAttribute('aria-label', n + ' ' + was);
    }
    zahl('zahl-nachbestellen', a.mindest.length, 'knapp oder nachzuzählen');
    zahl('zahl-reklamationen', a.reklamationen.length, 'seit Tagen offen');
    zahl('nav-badge-mehr', a.mindest.length + a.reklamationen.length, 'offen');
  }

  // ------------------------------------------------------------ Reklamationen, Lieferscheine
  function renderAnnahme() {
    var ziel = $('ls-bereich');
    if (!ziel) return;
    if (!person()) { ziel.innerHTML = $('rk-bereich').innerHTML = ''; return; }
    Reklamation.render($('rk-bereich'), {
      person: person, rolle: function () { var p = person(); return p ? ROLLEN[p.rolle] : ''; },
      kueche: function () { return daten.name; }, erinnern: erinnerungTage, geaendert: function () { renderHeute(); renderMehr(); }
    });
    Lieferschein.render(ziel, {
      person: person, istLeitung: istLeitung, protokoll: protokoll,
      banner: h.banner, nachAenderung: renderAnnahme
    });
  }

  // ------------------------------------------------------------ Mehr
  function renderAnsicht() { renderHeute(); renderAnnahme(); renderMehr(); schrittZeigen(); }

  function renderMehr() {
    if (!$('protokoll-inhalt') || !daten) return;
    var p = person(), leitung = istLeitung();
    $('mehr-person').textContent = (p ? p.name + ' · ' + ROLLEN[p.rolle] + ' · ' : '') + daten.name;
    $('zu-team').hidden = !leitung;

    var prot = D.protokoll();
    $('protokoll-inhalt').innerHTML = '<p class="lead">Bleibt nur auf diesem Gerät</p>' +
      '<button type="button" class="button-secondary" id="kue-export"' + (prot.length ? '' : ' disabled') + '>Als Tabelle speichern (CSV)</button>' +
      '<div class="card kue-karte kue-prot-karte">' + (prot.length ? '<ol class="kue-prot">' + prot.slice(0, 25).map(function (x) {
        return '<li><span class="kue-prot-zeit">' + esc(zeitText(x.zeit)) + '</span><span><strong>' + esc(TYPEN[x.typ] || x.typ) + '</strong> ' +
          esc(x.text) + '<small>' + esc(x.person) + '</small></span></li>';
      }).join('') + '</ol>' : '<p class="kue-leer">Noch keine Einträge.</p>') + '</div>';

    $('nachbestellen-inhalt').innerHTML = Mindest.seiteHtml();

    // Nur Küchenleitung: Team, Einstellungen der Küche
    $('team-inhalt').innerHTML = !leitung ? '<p class="kue-leer">Das Team verwaltet die Küchenleitung.</p>' :
      '<div class="card kue-karte"><ul class="kue-liste">' + daten.team.map(function (t) {
        var selbst = p && p.id === t.id;
        return '<li><span class="kue-avatar" aria-hidden="true">' + esc(initialen(t.name)) + '</span><span class="kue-liste-text"><strong>' + esc(t.name) +
          '</strong><small>' + esc(ROLLEN[t.rolle]) + '</small></span>' +
          '<button type="button" class="kue-text-btn" data-neue-pin="' + esc(t.id) + '">PIN ändern</button>' +
          (selbst ? '' : '<button type="button" class="kue-text-btn" data-person-weg="' + esc(t.id) + '">Entfernen</button>') + '</li>';
      }).join('') + '</ul><div id="kue-pin-neu"></div>' +
        '<details class="more kue-neu"><summary>Person hinzufügen</summary>' +
        '<label for="kue-p-name">Name</label><input type="text" id="kue-p-name" autocomplete="off">' +
        '<label for="kue-p-rolle">Aufgabe</label><select id="kue-p-rolle"><option value="koch">Koch / Köchin</option><option value="hilfe">Küchenhilfe</option><option value="leitung">Küchenleitung</option></select>' +
        pinFelder('kue-p') + '<p class="kue-fehler" id="kue-team-fehler" role="alert"></p>' +
        '<button type="button" class="button-secondary" id="kue-p-dazu">Person hinzufügen</button></details></div>';

    $('kue-einstellungen').innerHTML = !leitung ? '' : '<h2 class="group-title">Küche</h2><div class="card kue-karte">' +
        '<label for="kue-abmelden">Automatisch abmelden nach</label><select id="kue-abmelden">' +
        [5, 10, 30, 60].map(function (m) { return '<option value="' + m + '"' + (daten.abmeldenNachMin === m ? ' selected' : '') + '>' + m + ' Minuten ohne Bedienung</option>'; }).join('') +
        '</select><label for="kue-erinnern">An offene Reklamationen erinnern nach</label><select id="kue-erinnern">' +
        [3, 5, 7, 10, 14, 21, 30].map(function (t) { return '<option value="' + t + '"' + (erinnerungTage() === t ? ' selected' : '') + '>' + t + ' Tagen</option>'; }).join('') +
        '</select><p class="kue-leer">Schutzstufe: ' + esc(daten.art === 'altenheim' && daten.immun === 'nein' ? 'ältere, gebrechliche Menschen' : 'strengste Bewertung für alle Risikogruppen') +
        '. Ändern oben unter Schutzcheck.</p>' +
        '<button type="button" class="kue-text-btn kue-gefahr" id="kue-zuruecksetzen">Küche zurücksetzen und alle Küchendaten löschen</button></div>';
    bindeMehr($('view-team'));
  }

  function kopieren(p) { return JSON.parse(JSON.stringify(p)); }

  /* Bestätigung am Produkt mit Person und Uhrzeit, dazu das Protokoll.
   * Lässt sich eines von beiden nicht speichern, gilt nichts davon.
   * o: { schritt: Text, macht es rücknehmbar; neuerRest: true protokolliert
   *      den neuen Rest }. Gibt zurück, ob gespeichert. */
  function bestaetigen(id, aendern, typ, text, o) {
    o = o || {};
    var liste = (h.produkte && h.produkte()) || [];
    var p = liste.filter(function (x) { return String(x.id) === String(id); })[0];
    var wer = person();
    if (!p || !wer || !h.speichern) return false;
    var vorher = kopieren(p);
    // Betroffene Menge: der Rest, bei schon verbrauchter Ware die angenommene
    var menge = Lager.bekannt(p) ? Lager.istVerbraucht(p) ? Lager.angenommen(p) : { wert: p.menge.rest, einheit: p.menge.einheit } : null;
    var zeit = new Date().toISOString(), neu = aendern(p, wer.name, zeit);
    if (!neu) return false;
    // Zurücknehmen entfernt Angaben: dann gilt genau das neue Objekt
    if (o.ersetzen) Object.keys(p).forEach(function (k) { if (!(k in neu)) delete p[k]; });
    Object.assign(p, neu);
    var davor = Lager.bekannt(vorher) ? Lager.restText(vorher) : 'unbekannt';
    if (o.neuerRest) menge = Lager.bekannt(p) ? { wert: p.menge.rest, einheit: p.menge.einheit } : null;
    var ok = h.speichern() && protokoll(typ, text + ': ' + p.name + (p.mhd && p.mhd !== '–' ? ' (MHD ' + p.mhd + ')' : '') +
      ', ' + (menge ? Lager.mengeText(menge.wert, menge.einheit) : 'Menge unbekannt') +
      (o.neuerRest ? ' (vorher ' + davor + ')' : ''), { menge: menge, lieferant: Lager.lieferant(p) });
    if (!ok) {
      Object.keys(p).forEach(function (k) { delete p[k]; });
      Object.assign(p, vorher);
      h.speichern();
      meldeFehler(false);
    } else if (o.schritt) {
      D.schrittSichern(Lager.schrittMerken(vorher, kopieren(p), o.schritt + ': ' + p.name, zeit));
    }
    renderHeute();
    schrittZeigen();
    return ok;
  }

  // ------------------------------------------------------------ Entnahme
  /* "Ist weg" und "Wegwerfen", unter "Heute" wie im Bestand, sind derselbe
   * Schritt; im Protokoll heißt er "Verbraucht oder entsorgt". */
  function aufgebraucht(id) { return bestaetigen(id, Lager.verbrauchen, 'erledigt', 'Verbraucht oder entsorgt', { schritt: 'Ist weg' }); }
  // gezaehlt: aus "Kurz zählen", so steht es dann im Protokoll
  function restSetzen(id, wert, einheit, gezaehlt) {
    if (wert === 0) return aufgebraucht(id);
    var text = gezaehlt ? 'Gezählt' : 'Rest angegeben';
    return bestaetigen(id, function (p, von, zeit) { return Lager.restSetzen(p, wert, einheit, von, zeit); }, 'bestand', text,
      { schritt: text, neuerRest: true });
  }

  function produkt(id) { return ((h.produkte && h.produkte()) || []).filter(function (x) { return String(x.id) === String(id); })[0]; }
  // Der letzte Schritt, wenn er von heute ist und noch zurückgenommen werden kann
  function offenerSchritt() {
    var s = D.letzterSchritt();
    if (!s || !person() || new Date(s.zeit).toDateString() !== new Date().toDateString()) return null;
    return Lager.ruecknehmbar(s, produkt(s.id)) ? s : null;
  }
  function rueckgaengig() {
    var s = offenerSchritt();
    if (s && bestaetigen(s.id, function (p) { return Lager.zuruecknehmen(s, p); }, 'bestand', 'Rückgängig gemacht', { ersetzen: true, neuerRest: true })) D.schrittSichern(null);
    schrittZeigen();
  }
  // Rückmeldung nach jedem Schritt, unten in "Heute" und "Bestand"
  function schrittZeigen() {
    var s = offenerSchritt();
    document.querySelectorAll('.letzter-schritt').forEach(function (l) {
      l.hidden = !s;
      l.innerHTML = s ? '<span>' + esc(s.text) + '</span><button type="button" class="kue-text-btn">Rückgängig</button>' : '';
      if (s) l.querySelector('button').onclick = rueckgaengig;
    });
  }

  /* Falsch erfasst: ganz entfernen. Danach kann die App dazu nicht mehr warnen. */
  function entfernen(id) {
    var p = produkt(id);
    if (!p || !person() || !global.confirm('„' + p.name + '“ ganz entfernen? Nur sinnvoll, wenn der Artikel falsch erfasst wurde. Bei einem späteren Rückruf warnt die App dann nicht mehr. Ist die Ware nur verbraucht, bitte „Ist weg“ tippen.')) return;
    if (!protokoll('bestand', 'Eintrag entfernt: ' + p.name + (p.mhd && p.mhd !== '–' ? ' (MHD ' + p.mhd + ')' : '') + ', ' + Lager.restText(p),
      { menge: Lager.bekannt(p) ? { wert: p.menge.rest, einheit: p.menge.einheit } : null, lieferant: Lager.lieferant(p) })) return;
    produktEntfernen(p.id);
    schrittZeigen();
  }

  function bindeHeute(ziel) {
    function je(name, tun) {
      ziel.querySelectorAll('[data-' + name + ']').forEach(function (b) { b.onclick = function () { tun(b.dataset[name]); }; });
    }
    je('aussondern', function (id) {
      var p = produkt(id);
      if (!p || !global.confirm('„' + p.name + '“ aus dem Regal genommen und gesperrt? Bitte auch den Lieferanten informieren. Wurde davon schon ausgegeben, Pflege- oder Heimleitung informieren.')) return;
      if (bestaetigen(id, function (p, von, zeit) { return { ausgesondert: { von: von, zeit: zeit } }; }, 'aussonderung', 'Ware wegen Rückruf ausgesondert')) h.banner('Ausgesondert: ' + esc(p.name), true);
    });
    je('geklaert', function (id) {
      var p = produkt(id);
      if (!p || !global.confirm('„' + p.name + '“: Küchenleitung informiert und geklärt, ob die Ware ausgegeben wurde?')) return;
      if (bestaetigen(id, function (p, von, zeit) { return { rueckrufGeklaert: { von: von, zeit: zeit } }; }, 'rueckruf',
        'Rückruf nach Verbrauch: Küchenleitung informiert und Ausgabe geklärt')) h.banner('Rückruf geklärt: ' + esc(p.name), true);
    });
    je('erledigt', aufgebraucht);
    je('rest', function (id) { Bestand.restFenster(id); });
    je('unklar', function () { Bestand.zeigen('unklar'); });
    je('nochmal', function () { checkBackend(); });
    je('alle', function () { alleZeigen = !alleZeigen; renderHeute(); });
    je('auf', function (id) {
      offen = offen === id ? null : id;
      renderHeute();
      var b = ziel.querySelector('[data-auf="' + id + '"]');
      if (b) b.focus({ preventScroll: true });
    });
  }

  function bindeMehr(ziel) {
    var ex = $('kue-export'); if (ex) ex.onclick = csvExport;
    Mindest.bindeSeite($('nachbestellen-inhalt'));
    ziel.querySelectorAll('[data-person-weg]').forEach(function (b) {
      b.onclick = function () {
        var t = daten.team.filter(function (x) { return x.id === b.dataset.personWeg; })[0];
        if (!t || !global.confirm(t.name + ' aus dem Team entfernen? Einträge im Protokoll bleiben erhalten.')) return;
        var vorher = daten.team;
        daten.team = vorher.filter(function (x) { return x.id !== t.id; });
        if (!sichereKueche()) { daten.team = vorher; return; }
        protokoll('team', t.name + ' entfernt');
        renderMehr();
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
          var alt = { salz: t.salz, pin: t.pin };
          var salz = uid();
          Object.assign(t, { salz: salz, pin: await pinHash(pin.pin, salz) });
          if (!sichereKueche()) { Object.assign(t, alt); return; }
          protokoll('team', 'Neue PIN für ' + t.name);
          renderMehr();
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
      if (!sichereKueche()) { daten.team.pop(); return; }
      protokoll('team', name + ' hinzugefügt (' + ROLLEN[$('kue-p-rolle').value] + ')');
      renderMehr();
    };
    var ab = $('kue-abmelden');
    if (ab) ab.onchange = function () {
      var vorher = daten.abmeldenNachMin;
      daten.abmeldenNachMin = +ab.value;
      if (!sichereKueche()) { daten.abmeldenNachMin = vorher; renderMehr(); return; }
      protokoll('einstellung', 'Automatische Abmeldung nach ' + ab.value + ' Minuten');
    };
    var er = $('kue-erinnern');
    if (er) er.onchange = function () {
      var vorher = daten.reklamationTage;
      daten.reklamationTage = +er.value;
      if (!sichereKueche()) { daten.reklamationTage = vorher; renderMehr(); return; }
      protokoll('einstellung', 'Erinnerung an offene Reklamationen nach ' + er.value + ' Tagen');
    };
    var ende = $('kue-zuruecksetzen');
    if (ende) ende.onclick = function () {
      if (!global.confirm('Küche zurücksetzen? Gelöscht werden Team und PINs, das Küchenprotokoll, der ganze Bestand mit Mindestbeständen, alle Lieferscheine, alle Reklamationen mit Fotos und die Namen der Lieferanten. Zu den Artikeln warnt die App dann nicht mehr vor Rückrufen. Das lässt sich nicht rückgängig machen. Vorher das Protokoll als Tabelle speichern und Lieferscheine bei Bedarf teilen.')) return;
      var fertig = function () {
        D.zuruecksetzen();
        location.reload();
      };
      // Erst der Server: sonst kämen die Artikel beim nächsten Abgleich zurück
      ende.disabled = true;
      produkteVergessen().then(function () {
        return Promise.all([Lieferschein.allesLoeschen(), Fotos.allesLoeschen()]).then(fertig);
      }, function () {
        ende.disabled = false;
        h.banner('Zurücksetzen hat nicht geklappt, der Server ist nicht erreichbar. Es wurde nichts gelöscht. Bitte mit Internetverbindung noch einmal versuchen.', true);
      });
    };
  }

  // ------------------------------------------------------------ Wareneingang
  function warenart() {
    return (document.querySelector('input[name="we-art"]:checked') || {}).value || 'kuehl';
  }

  /* Aus checkProduct, vor dem Speichern: Person, Menge, Mängel, Wareneingang.
   * false: nichts angenommen, kommt nicht in den Bestand. */
  function nachPruefung(eintrag) {
    var p = person(), lieferant = $('we-lieferant').value.trim();
    // Art der Ware merken (auch ohne Lieferant): hilft bei der Haltbarkeit
    eintrag.warenart = warenart();
    if (lieferant) eintrag.wareneingang = { lieferant: lieferant, art: warenart() };
    return Annahme.ergaenzen(eintrag, p ? p.name : '', lieferant);
  }

  /* Protokoll und Reklamationen. Gibt '' zurück oder eine Meldung. */
  function gespeichert(eintrag, status) {
    var p = person(), we = eintrag.wareneingang;
    var ergebnis = { warn: 'Rückruf', unklar: 'unklar', unbekannt: 'unbekannt', safe: 'kein Rückruf', ungeprueft: 'Rückruf noch nicht geprüft' }[status] || status;
    var meldung = Annahme.speichern(eintrag, { person: p ? p.name : '', rolle: p ? ROLLEN[p.rolle] : '',
      zusatz: [ergebnis, we ? WARENARTEN[we.art].label : ''].filter(Boolean).join(' · ') });
    if (!meldung) { lieferantenListe(); renderAnnahme(); }
    return meldung;
  }

  function lieferantenListe() {
    var dl = $('we-lieferanten');
    if (!dl) return;
    dl.innerHTML = D.lieferanten().map(function (l) { return '<option value="' + esc(l) + '">'; }).join('');
  }

  // ------------------------------------------------------------ Start
  function start(verbindungen) {
    h = verbindungen || {};
    daten = D.kueche();
    Mindest.start({ produkte: h.produkte, person: person, rolle: function () { var p = person(); return p ? ROLLEN[p.rolle] : ''; },
      istLeitung: istLeitung, kueche: function () { return daten.name; }, geaendert: function () { renderHeute(); renderMehr(); } });
    lieferantenListe();
    Annahme.aufbauen();
    Fotos.aufraeumen([].concat.apply([], D.reklamationen().map(function (r) { return r.fotos || []; })));
    $('input-barcode').addEventListener('change', function () { Annahme.einheitVorschlagen($('input-barcode').value.trim()); });
    oberflaeche();
    if (!daten) return einrichten();
    if (!sitzung() || abgelaufen()) {
      D.sitzungBeenden();
      sperren();
    }
    ueberwachen();
  }

  // Bedienung mitzählen und nach Leerlauf abmelden (einmal einrichten)
  var ueberwacht = false;
  function ueberwachen() {
    if (ueberwacht) return;
    ueberwacht = true;
    ['pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, D.aktivitaet, { passive: true }); });
    aktivitaetTimer = setInterval(pruefeAbmeldung, 30000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pruefeAbmeldung(); });
  }

  // Zurückgewischt aus "Lieferung erfassen": Der Browser zeigt dann die alte
  // Seite mit alter Liste. Neu laden, damit sie nichts Neues überschreibt.
  global.addEventListener('pageshow', function (ev) { if (ev.persisted) location.reload(); });

  // Sofort laden, damit die App schon beim ersten Zeichnen die Küche kennt
  daten = D.kueche();

  global.Kueche = {
    start: start,
    person: person,
    istLeitung: istLeitung,
    abmelden: abmelden,
    nachPruefung: nachPruefung,
    gespeichert: gespeichert,
    renderHeute: renderHeute,
    aufgebraucht: aufgebraucht,
    restSetzen: restSetzen,
    entfernen: entfernen,
    schrittZeigen: schrittZeigen,
    renderAnnahme: renderAnnahme,
    renderMehr: renderMehr,
    erinnerungTage: erinnerungTage,
    protokoll: protokoll
  };
})(window);
