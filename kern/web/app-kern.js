/* Angelus Vit – gemeinsamer Ablauf beider Apps: Produkte, Prüfen,
 * Rückrufliste, Mitteilungen, Verbindung zum Server.
 *
 * Was sich zwischen den Apps unterscheidet, steht nicht hier, sondern im
 * Objekt "App", das jede App selbst anlegt (apps/patient/patient.js,
 * apps/kueche/kueche-app.js). Dieses Skript fragt nie, welche App läuft:
 *
 *   ansichten            Namen der Ansichten (view-…, tab-…)
 *   aufgenommenText      Titel der Bestätigung nach dem Prüfen
 *   start()              eigener Start (Einrichtung, Anmeldung)
 *   begruessungsName()   Name für die Begrüßung oder ''
 *   startZeichnen()      eigene Startseite zeichnen; false: die Statuskarte hier
 *   statusErgaenzen()    Zusätze auf der Startseite mit Statuskarte
 *   nachAbgleich()       nach jedem Abgleich mit dem Server
 *   neuesProdukt(code)   ein neues Produkt beginnt (Barcode oder '')
 *   eingabenPruefen()    eigene Felder der App gültig? false hält das Prüfen an
 *   verpackungBeschaedigt()  true: geht als Angabe in den Schutzcheck ein
 *   nachPruefung(e, s)   Eintrag ergänzen, bevor er gespeichert wird; false
 *                        nimmt ihn nicht in die Produktliste auf
 *   gespeichert(e, s)    der Eintrag ist gespeichert; gibt '' zurück oder eine
 *                        Meldung, dann wird er wieder herausgenommen
 *   rueckrufOffen(p)     ist der Rückruf zu diesem Produkt noch offen?
 *   produkteGeaendert()  Haltbarkeits-Angaben haben sich geändert
 *   ansichtGewechselt(n) eine Ansicht wurde geöffnet
 *   listeZeichnen(ziel)  eigene Produktliste zeichnen; false: die Liste hier,
 *                        mit den folgenden Teilen
 *   verbrauchtKnopf(p), karteHerkunft(p), rueckrufKarte(p),
 *   rueckrufDetails(p)   HTML-Teile der Produktkarte
 */
// Backend-Adresse finden. Wird die Seite vom Server selbst ausgeliefert,
// ist dessen Adresse die richtige. Wird die Datei dagegen einzeln geöffnet
// (Vorschau, lokale Datei), zeigt die Herkunft ins Leere – dann greift die
// fest hinterlegte Adresse.
const BACKEND_FALLBACK = 'https://angelus-vit-backend.onrender.com';

function backendKandidaten() {
  const liste = [];
  if (window.location.protocol !== 'file:' && window.location.origin) {
    liste.push(window.location.origin.replace(/\/$/, ''));
  }
  if (!liste.includes(BACKEND_FALLBACK)) liste.push(BACKEND_FALLBACK);
  return liste;
}

// ---- App-Zustand ----
let apiBase = backendKandidaten()[0];
document.getElementById('input-backend').value = apiBase;
// Produktliste bleibt auf dem Gerät (localStorage), damit sie ein Neuladen
// oder Neustart der App übersteht. Die geführte Erfassung schreibt in
// denselben Speicher.
// Gibt zurück, ob gespeichert wurde, und meldet es, wenn nicht (ablage.js).
function sichereProdukte() {
  const ok = Ablage.produkteSichern(products);
  if (!ok) showBanner(Ablage.FEHLER, true);
  return ok;
}
let products = Ablage.produkte(); // { id, barcode, name, charge, mhd, status, date, serverId }
products.forEach(RueckrufStand.ohneNachweis);

// Texte aus fremden Quellen (Rückrufmeldungen, Produktdatenbank, Eingaben)
// nie ungeprüft als HTML einsetzen.
function esc(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Früher gespeicherte Klinik-Nummer entfernen (Funktion gibt es nicht mehr)
try { localStorage.removeItem('angelus-klinik-tel'); } catch (e) {}

// ---- Textgröße ----
function textgroesseWaehlen(wert) {
  if (window.AngelusBasis) AngelusBasis.setTextgroesse(wert);
  textgroesseAnzeigen();
}
function textgroesseAnzeigen() {
  const aktuell = window.AngelusBasis ? AngelusBasis.getTextgroesse() : 'normal';
  document.querySelectorAll('.segmented [data-groesse]').forEach(b => {
    b.setAttribute('aria-checked', b.dataset.groesse === aktuell ? 'true' : 'false');
  });
}

// ---- Statuskarte auf der Startseite ----
// Zeitpunkt der letzten Rückruf-Aktualisierung, zuletzt vom Server genannt.
// Bleibt auf dem Gerät: So gilt er auch ohne Verbindung, bis er 24 Stunden alt ist.
const STAND_SPEICHER = 'angelusvit.rueckrufstand';
let datenStand = Ablage.lesen(STAND_SPEICHER, null);
let datenBekannt = false;  // hat der Server seit dem Öffnen geantwortet?
let datenFehler = false;   // Backend nicht erreichbar

/* Nur mit aktuellen Rückrufdaten darf irgendwo "kein Rückruf" stehen. */
// Nennt der Server sie veraltet, gilt das, auch wenn die Uhr des Geräts falsch geht.
let serverVeraltet = false;
function datenAktuell() { return !serverVeraltet && RueckrufStand.aktuell(datenStand); }
let warAktuell = datenAktuell();

/* Sind alle Produkte mit aktuellen Daten geprüft? */
function rueckrufeGeprueft() { return datenAktuell() && !products.some(p => p.status === 'ungeprueft'); }

// Gespeicherter Status, wie er gezeigt werden darf
function anzeigeStatus(p) { return p.status === 'safe' && !datenAktuell() ? 'ungeprueft' : p.status; }

function datenStandMerken(stand, aktuell) {
  serverVeraltet = aktuell === false;
  datenStand = typeof stand === 'string' ? stand : null;
  datenBekannt = true;
  datenFehler = false;
  Ablage.schreiben(STAND_SPEICHER, datenStand);
  datenWechsel();
}

/* Daten sind aktuell geworden oder veraltet: Anzeigen nachziehen und, sobald
 * Daten da sind, alles Ungeprüfte nachholen. */
function datenWechsel() {
  const jetzt = datenAktuell();
  if (jetzt !== warAktuell) {
    warAktuell = jetzt;
    renderProducts();
    loadRecalls();
  }
  if (jetzt) ungepruefteNachholen();
}

// ---------------------------------------------------------------------
// Warnton bei einem Rückruf, solange die App offen ist. Erzeugt im Browser
// (kein Audiodatei-Download): drei tiefe Doppeltöne, deutlich anders als
// ein normaler Hinweiston. Nur für Rückrufe, nie für andere Hinweise.
// iPhone gibt Ton erst nach einer Berührung frei – daher das Entsperren.
// ---------------------------------------------------------------------
let audioKontext = null;
function audioEntsperren() {
  try {
    if (!audioKontext) audioKontext = new (window.AudioContext || window.webkitAudioContext)();
    if (audioKontext.state === 'suspended') audioKontext.resume();
  } catch (e) {}
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, audioEntsperren, { passive: true }));

function warnton() {
  if (navigator.vibrate) navigator.vibrate([500, 200, 500, 200, 900]);
  try {
    audioEntsperren();
    const ctx = audioKontext;
    if (!ctx) return;
    const start = ctx.currentTime + 0.05;
    for (let i = 0; i < 3; i++) {
      [[622, 0], [466, 0.22]].forEach(([hz, versatz]) => {
        const t = start + i * 0.62 + versatz;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(hz, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
        gain.gain.setValueAtTime(0.22, t + 0.17);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.21);
      });
    }
  } catch (e) {}
}

function pushAktiv() {
  try {
    return localStorage.getItem('angelus-push-aktiv') === '1'
      && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  } catch (e) { return false; }
}

function begruessung() {
  const h = new Date().getHours();
  return h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
}

// Status-Wörter: "Kein Rückruf" statt "unbedenklich" – die App beurteilt
// nur den Rückrufabgleich, nicht die Eignung (siehe Schutzcheck)
var STATUS_LABEL = { safe: 'Kein Rückruf', warn: 'Rückruf', unbekannt: 'Unbekannt', ungeprueft: 'Noch nicht geprüft', unklar: 'Bitte prüfen' };

function renderStatus() {
  // Wann ein Rückruf erledigt ist, legt die App fest
  const rueckrufe = products.filter(p => p.status === 'warn' && App.rueckrufOffen(p));
  const badge = document.getElementById('nav-badge');
  badge.hidden = !rueckrufe.length;
  badge.textContent = rueckrufe.length;

  const knopf = document.getElementById('btn-push');
  if (knopf && pushAktiv()) knopf.lastChild.textContent = ' Warnungen sind aktiv';

  if (App.startZeichnen()) return;
  const karte = document.getElementById('status-card');
  const wer = App.begruessungsName();
  document.getElementById('gruss').textContent = begruessung() + (wer ? ', ' + wer : '');

  const unklar = products.filter(p => p.status === 'unklar');
  const titel = document.getElementById('status-title');
  const text = document.getElementById('status-text');

  karte.classList.remove('warn', 'hinweis');
  if (rueckrufe.length) {
    karte.classList.add('warn');
    titel.textContent = rueckrufe.length === 1 ? '1 Produkt zurückgerufen' : `${rueckrufe.length} Produkte zurückgerufen`;
    text.textContent = 'Nicht mehr essen. Tippe hier für Details und was jetzt zu tun ist.' +
      (rueckrufeGeprueft() ? '' : ' Weitere Rückrufe konnten noch nicht geprüft werden.');
  } else if (datenFehler) {
    karte.classList.add('hinweis');
    titel.textContent = 'Keine Verbindung';
    text.textContent = 'Rückrufdaten konnten gerade nicht geladen werden. Wir versuchen es erneut.';
  } else if (!datenBekannt && !datenAktuell()) {
    karte.classList.add('hinweis');
    titel.textContent = 'Rückrufe werden geprüft';
    text.textContent = 'Einen Moment bitte.';
  } else if (!rueckrufeGeprueft()) {
    karte.classList.add('hinweis');
    titel.textContent = 'Rückrufe noch nicht geprüft';
    text.textContent = RueckrufStand.TEXT + ' Die App versucht es weiter.' +
      (unklar.length ? (unklar.length === 1 ? ' Bei 1 Produkt' : ` Bei ${unklar.length} Produkten`) + ' gibt es eine mögliche Meldung, bitte prüfen.' : '');
  } else if (unklar.length) {
    karte.classList.add('hinweis');
    titel.textContent = unklar.length === 1 ? '1 Produkt bitte prüfen' : `${unklar.length} Produkte bitte prüfen`;
    text.textContent = 'Es fehlen Angaben, um sicher zu entscheiden. Tippe hier.';
  } else if (products.length) {
    titel.textContent = 'Alles in Ordnung';
    text.textContent = 'Zu deinen Produkten gibt es keinen Rückruf.';
  } else {
    titel.textContent = 'Bereit zum Prüfen';
    text.textContent = 'Scanne dein erstes Produkt – es dauert nur Sekunden.';
  }

  document.getElementById('fact-produkte').textContent = products.length;
  // Risiko im Sinne der Ampel: Schutzcheck Rot oder Gelb, ohne Rückrufe
  // (die zählen extra) und ohne Erledigtes
  const risiko = products.filter(p => (p.ampel === 'red' || p.ampel === 'yellow')
    && p.status !== 'warn' && !p.erledigt && !p.ausgesondert).length;
  const fr = document.getElementById('fact-risiko');
  fr.textContent = risiko;
  fr.className = 'fact-zahl';
  const frr = document.getElementById('fact-rueckruf');
  frr.textContent = rueckrufe.length;
  frr.className = 'fact-zahl' + (rueckrufe.length ? ' warn' : '');

  App.statusErgaenzen();

  // Zuletzt geprüft (neueste zuerst – neue Produkte stehen vorn)
  const zuletzt = products.slice(0, 3);
  document.getElementById('zuletzt').hidden = !zuletzt.length;
  document.getElementById('zuletzt-liste').innerHTML = zuletzt.map(p => {
    const ampel = p.status !== 'warn' && p.ampel === 'red' ? 'Schutzcheck Rot'
      : p.status !== 'warn' && p.ampel === 'yellow' ? 'Schutzcheck Gelb' : '';
    return `<button type="button" class="zuletzt-zeile ${p.status === 'warn' && App.rueckrufOffen(p) ? 'warn' : ''}" onclick="switchTab('products')">
      <span class="zuletzt-text">
        <span class="zuletzt-name">${esc(p.name)}</span>
        <span class="zuletzt-meta">${esc([p.mhd && p.mhd !== '–' ? 'MHD ' + p.mhd : '', ampel].filter(Boolean).join(' · ') || 'Geprüft am ' + p.date)}</span>
      </span>
      <span class="zuletzt-status">${esc(STATUS_LABEL[anzeigeStatus(p)] || 'Bitte prüfen')}</span>
    </button>`;
  }).join('');
}

function statusKarteTippen() {
  const karte = document.getElementById('status-card');
  if ((datenFehler || !datenAktuell()) && !karte.classList.contains('warn')) {
    checkBackend();
  } else if (karte.classList.contains('warn') || karte.classList.contains('hinweis')) {
    switchTab('products');
  } else if (!products.length) {
    openScanner();
  } else {
    switchTab('products');
  }
}

// Produkte, die auf dem Server liegen (z. B. aus einer älteren Sitzung),
// in die Liste übernehmen, falls sie hier fehlen.
async function produkteVomServerAbgleichen() {
  try {
    const res = await fetch(`${apiBase}/api/purchases?deviceId=${encodeURIComponent(deviceId)}`);
    if (!res.ok) return;
    const data = await res.json();
    let geaendert = false;
    (data.purchases || []).forEach(sp => {
      let p = products.find(x => x.serverId === sp.id);
      if (!p) {
        p = {
          id: nextId++,
          barcode: sp.barcode || '–',
          name: sp.name || 'Unbekanntes Produkt',
          charge: sp.charge || '–',
          mhd: sp.mhd || '–',
          status: sp.status || 'unklar',
          date: sp.date ? new Date(sp.date).toLocaleDateString('de-DE') : '–',
          serverId: sp.id
        };
        RueckrufStand.ohneNachweis(p);
        products.push(p);
        geaendert = true;
      }
      // Der Server hat einen (neuen) Rückruf zu diesem Produkt festgestellt.
      const serverStatus = sp.status === 'warn' ? 'warn' : sp.status === 'verdacht' ? 'unklar' : null;
      if (serverStatus === 'warn' && p.status !== 'warn') {
        p.status = 'warn';
        geaendert = true;
        warnton();
      } else if (serverStatus === 'unklar' && p.status === 'safe') {
        p.status = 'unklar';
        geaendert = true;
      }
      if (sp.testfall && !p.testfall) { p.testfall = true; geaendert = true; }
      if (sp.rueckrufGrund && p.grund !== sp.rueckrufGrund) { p.grund = sp.rueckrufGrund; geaendert = true; }
      if (sp.rueckrufTitel && p.rueckrufTitel !== sp.rueckrufTitel) { p.rueckrufTitel = sp.rueckrufTitel; geaendert = true; }
      if (typeof sp.verzehrt === 'boolean' && p.verzehrt === undefined) {
        p.verzehrt = sp.verzehrt; p.verzehrtWann = sp.verzehrtWann || null; geaendert = true;
      }
    });
    if (geaendert) renderProducts();
    App.nachAbgleich();
  } catch (e) { /* offline – lokale Liste genügt */ }
}

async function produktEntfernen(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  products = products.filter(x => x.id !== id);
  renderProducts();
  if (p.serverId) {
    try {
      await fetch(`${apiBase}/api/purchases/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, id: p.serverId })
      });
    } catch (e) {}
  }
}

// ---------------------------------------------------------------------
// Geräte-ID: identifiziert dieses Gerät gegenüber dem Server, damit er
// weiß, wem eine Warnung geschickt werden muss.
// ---------------------------------------------------------------------
function getDeviceId() {
  let id = null;
  try { id = localStorage.getItem('angelus-device-id'); } catch (e) {}
  if (!id) {
    id = 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { localStorage.setItem('angelus-device-id', id); } catch (e) {}
  }
  return id;
}
const deviceId = getDeviceId();

// ---------------------------------------------------------------------
// Push-Benachrichtigungen
// ---------------------------------------------------------------------
function urlBase64ToUint8Array(base64String) {
  const clean = String(base64String).trim().replace(/\s/g, '');
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function enablePush() {
  const statusEl = document.getElementById('push-status');
  const istInstalliert = window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    statusEl.className = 'backend-status error';
    statusEl.textContent = istInstalliert
      ? 'Push wird von diesem Browser nicht unterstützt.'
      : 'Auf dem iPhone nur möglich, wenn die App über „Teilen → Zum Home-Bildschirm“ installiert ist.';
    return false;
  }

  statusEl.className = 'backend-status pending';
  let schritt = 'Start';

  try {
    schritt = 'Service Worker registrieren';
    statusEl.textContent = 'Schritt 1/5: ' + schritt + ' …';
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    schritt = 'Berechtigung anfragen';
    statusEl.textContent = 'Schritt 2/5: ' + schritt + ' …';
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      statusEl.className = 'backend-status error';
      statusEl.textContent = 'Benachrichtigungen wurden abgelehnt.';
      return false;
    }

    schritt = 'Schlüssel vom Server holen';
    statusEl.textContent = 'Schritt 3/5: ' + schritt + ' …';
    const keyRes = await fetch(`${apiBase}/api/push/key`);
    if (!keyRes.ok) throw new Error('Server antwortete mit Status ' + keyRes.status);
    const keyData = await keyRes.json();
    const publicKey = keyData && keyData.publicKey ? String(keyData.publicKey).trim() : '';
    if (!publicKey) throw new Error('Kein Schlüssel vom Server erhalten – läuft die neue server.js?');

    schritt = 'Abo anlegen';
    statusEl.textContent = 'Schritt 4/5: ' + schritt + ' …';

    // Altes Abo verwerfen: Der Server erzeugt bei jedem Neustart neue
    // Schlüssel, ein altes Abo passt dann nicht mehr dazu.
    const vorhandenes = await reg.pushManager.getSubscription();
    if (vorhandenes) {
      try { await vorhandenes.unsubscribe(); } catch (e) {}
    }

    const applicationServerKey = urlBase64ToUint8Array(publicKey);
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey
    });

    schritt = 'Abo an Server senden';
    statusEl.textContent = 'Schritt 5/5: ' + schritt + ' …';
    const saveRes = await fetch(`${apiBase}/api/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, subscription: sub })
    });
    if (!saveRes.ok) throw new Error('Server lehnte das Abo ab (Status ' + saveRes.status + ')');

    statusEl.className = 'backend-status ok';
    statusEl.textContent = 'Warnungen aktiv – du wirst bei Rückrufen benachrichtigt.';
    try { localStorage.setItem('angelus-push-aktiv', '1'); } catch (e) {}
    renderStatus();
    return true;
  } catch (err) {
    console.error('Push-Einrichtung fehlgeschlagen bei „' + schritt + '“:', err);
    statusEl.className = 'backend-status error';
    statusEl.textContent =
      'Fehlgeschlagen bei „' + schritt + '“: ' + (err?.name || '') + ' ' + (err?.message || 'unbekannter Fehler');
    return false;
  }
}

// Einkauf serverseitig speichern, damit er auch bei geschlossener App
// gegen neue Rückrufe geprüft werden kann.
async function savePurchaseToServer(entry) {
  try {
    const res = await fetch(`${apiBase}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Nur, was der Server für den Rückruf-Abgleich braucht – keine Namen
      // von Mitarbeitenden, kein Wareneingang, keine Verzehrangaben.
      body: JSON.stringify({ deviceId, barcode: entry.barcode, name: entry.name,
                             charge: entry.charge, mhd: entry.mhd, status: entry.status })
    });
    const data = await res.json();
    return data.purchase ? data.purchase.id : null;
  } catch (e) {
    return null;
  }
}

// Alles löschen, was der Server über dieses Gerät gespeichert hat.
// Zwei Schritte statt eines Dialogfensters: Ein versehentlicher Tipper
// soll nicht genügen, und ein Browserdialog ist in einer installierten
// App nicht überall verlässlich.
let loeschBereit = false;
let loeschTimer = null;

function loeschKnopfZuruecksetzen() {
  loeschBereit = false;
  const knopf = document.getElementById('btn-daten-loeschen');
  if (knopf) knopf.textContent = 'Alle meine Daten löschen';
}

// Der Server vergisst alles zu diesem Gerät, danach ist die Liste hier leer.
// Wirft einen Fehler, wenn der Server es nicht bestätigt; dann bleibt alles.
async function produkteVergessen() {
  const res = await fetch(`${apiBase}/api/purchases/forget`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId })
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'Server lehnte ab');

  products = [];
  try { localStorage.removeItem('angelus-push-aktiv'); } catch (e) {}
  renderProducts();
  return data;
}

async function datenLoeschen() {
  const knopf  = document.getElementById('btn-daten-loeschen');
  const status = document.getElementById('loesch-status');
  status.hidden = false;

  if (!loeschBereit) {
    loeschBereit = true;
    knopf.textContent = 'Wirklich löschen – noch einmal tippen';
    status.className = 'backend-status pending';
    status.textContent = 'Entfernt alle erfassten Produkte und die Anmeldung für Warnungen. Das lässt sich nicht rückgängig machen.';
    clearTimeout(loeschTimer);
    loeschTimer = setTimeout(() => {
      loeschKnopfZuruecksetzen();
      status.hidden = true;
    }, 10000);
    return;
  }

  clearTimeout(loeschTimer);
  loeschKnopfZuruecksetzen();
  status.className = 'backend-status pending';
  status.textContent = 'Wird gelöscht …';

  try {
    const data = await produkteVergessen();

    status.className = 'backend-status ok';
    status.textContent = data.geloescht === 1
      ? 'Gelöscht: 1 Eintrag. Die Anmeldung für Warnungen wurde ebenfalls entfernt.'
      : `Gelöscht: ${data.geloescht} Einträge. Die Anmeldung für Warnungen wurde ebenfalls entfernt.`;
  } catch (err) {
    status.className = 'backend-status error';
    status.textContent = 'Löschen fehlgeschlagen: ' + (err?.message || 'Fehler') + '. Bitte später erneut versuchen.';
  }
}

// Test: gespeichertes Produkt zum Rückruf erklären und Push auslösen
const TEST_VERZOEGERUNG_SEK = 10;

/* Testfall: Sind Mitteilungen noch nicht erlaubt, fragt die App selbst –
 * statt auf die Einstellungen zu verweisen. Der Tipp auf "Erlauben" löst
 * die Systemabfrage aus (die braucht eine Berührung). */
function simulateRecall(serverId) {
  if (!serverId) {
    showBanner('Dieser Eintrag ist nicht auf dem Server gespeichert.', true);
    return;
  }
  if (pushAktiv() || !window.Bestaetigung) return testRueckrufStarten(serverId);

  const istInstalliert = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const unterstuetzt = 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
  const abgelehnt = unterstuetzt && Notification.permission === 'denied';
  const ohne = { text: 'Ohne Mitteilung testen', aktion: () => testRueckrufStarten(serverId) };
  const abbrechen = { text: 'Abbrechen', leise: true, aktion: () => {} };

  if (!unterstuetzt) {
    Bestaetigung.frage({
      titel: 'Mitteilungen sind hier nicht möglich',
      text: istInstalliert ? 'Dieser Browser unterstützt keine Mitteilungen. Die Testwarnung erscheint nur, solange die App offen ist.'
        : 'Auf dem iPhone gehen Mitteilungen nur, wenn die App über „Teilen → Zum Home-Bildschirm“ installiert ist. Die Testwarnung erscheint sonst nur, solange die App offen ist.',
      knoepfe: [ohne, abbrechen]
    });
  } else if (abgelehnt) {
    Bestaetigung.frage({
      titel: 'Mitteilungen sind ausgeschaltet',
      text: 'Du hast Mitteilungen für Angelus Vit abgelehnt. Einschalten geht nur in den Einstellungen deines Telefons unter „Mitteilungen“. Ohne sie erscheint die Testwarnung nur, solange die App offen ist.',
      knoepfe: [ohne, abbrechen]
    });
  } else {
    Bestaetigung.frage({
      titel: 'Mitteilungen erlauben?',
      text: 'Damit dich eine Rückrufwarnung auch bei geschlossener App erreicht, braucht Angelus Vit deine Erlaubnis. Dein Telefon fragt gleich einmal nach.',
      knoepfe: [
        { text: 'Erlauben', haupt: true, aktion: async () => {
            const ok = await enablePush();
            if (!ok) showBanner('Mitteilungen ließen sich nicht einschalten. Die Testwarnung erscheint in der App.', true);
            testRueckrufStarten(serverId);
          } },
        ohne, abbrechen
      ]
    });
  }
}

async function testRueckrufStarten(serverId) {
  showBanner(`Testrückruf wird gestartet …`, true);
  try {
    const res = await fetch(`${apiBase}/api/test/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        purchaseId: serverId,
        verzoegerungSekunden: TEST_VERZOEGERUNG_SEK
      })
    });
    const data = await res.json();
    if (data.ok) {
      showBanner(
        `Testrückruf läuft. In ${TEST_VERZOEGERUNG_SEK} Sekunden kommt die Warnung – als Mitteilung, wenn du die App schließt, sonst direkt hier.`,
        true
      );
      // Bleibt die App offen, fragt sie selbst nach – unabhängig von Push.
      [TEST_VERZOEGERUNG_SEK + 2, TEST_VERZOEGERUNG_SEK + 6, TEST_VERZOEGERUNG_SEK + 15]
        .forEach(s => setTimeout(produkteVomServerAbgleichen, s * 1000));
    } else {
      showBanner('Simulation fehlgeschlagen: ' + (data.error || 'Fehler'), true);
    }
  } catch (err) {
    showBanner('Simulation fehlgeschlagen.', true);
  }
}
let nextId = products.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;

// ---------------------------------------------------------------------
// Backend-Verbindung
// ---------------------------------------------------------------------
// still: im Hintergrund, ohne "Verbindung wird geprüft" zu zeigen
async function checkBackend(still) {
  const statusEl = document.getElementById('backend-status');
  if (still !== true) {
    statusEl.className = 'backend-status pending';
    statusEl.textContent = 'Verbindung wird geprüft …';
  }

  // Der Reihe nach probieren: erst die Herkunft der Seite, dann die
  // hinterlegte Adresse. Die erste, die antwortet, wird übernommen.
  for (const kandidat of backendKandidaten()) {
    try {
      const res = await fetch(`${kandidat}/api/status`);
      if (!res.ok) continue;
      const data = await res.json();

      apiBase = kandidat;
      document.getElementById('input-backend').value = kandidat;
      datenStandMerken(data.letzteAktualisierung, data.datenAktuell);
      renderStatus();

      statusEl.className = datenAktuell() ? 'backend-status ok' : 'backend-status pending';
      statusEl.textContent = data.letzteAktualisierung
        ? `Verbunden · ${data.anzahlRueckrufe} Rückrufe geladen (Stand ${new Date(data.letzteAktualisierung).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}${datenAktuell() ? '' : ', nicht mehr aktuell'})`
        : 'Verbunden · Rückrufe werden noch geladen …';
      return true;
    } catch (err) {
      // nächste Adresse versuchen
    }
  }

  statusEl.className = 'backend-status error';
  statusEl.textContent = 'Backend nicht erreichbar. Schläft der Server gerade? Nach dem ersten Aufruf dauert der Start bis zu einer Minute.';
  datenFehler = true;
  renderStatus();
  return false;
}

function onBackendChange() {
  apiBase = document.getElementById('input-backend').value.replace(/\/$/, '');
  checkBackend();
  loadRecalls();
}

// ---------------------------------------------------------------------
// Produkt prüfen (POST /api/check)
// ---------------------------------------------------------------------
// Kandidatenliste – bewusst neutral dargestellt, ohne Hervorhebung,
// damit niemand zu einem Treffer hingelenkt wird.
// Zeigt zu jeder Meldung die Merkmale, mit denen sich die betroffene Ware
// eingrenzen lässt. Die Bundesländer dienen ausdrücklich NICHT zum
// Wegfiltern: Wer an einer Landesgrenze einkauft oder etwas mitgebracht
// bekommt, wäre sonst ungewarnt. Sie stehen da, damit der Mensch selbst
// einordnen kann.
function kandidatenListe(kandidaten) {
  if (!kandidaten || !kandidaten.length) return '';
  return kandidaten.map(k => {
    const zeilen = [];
    if (k.hersteller) zeilen.push('Hersteller: ' + k.hersteller);
    if (k.packung)    zeilen.push('Packung: ' + k.packung);
    if (k.mhd)        zeilen.push('MHD: ' + String(k.mhd).replace(/\s*\n\s*/g, ' / '));
    if (k.chargen)    zeilen.push('Charge: ' + String(k.chargen).replace(/\s*\n\s*/g, ' / '));
    if (k.laender && k.laender.length) {
      zeilen.push(k.laender.length >= 16
        ? 'Ausgeliefert: bundesweit'
        : 'Ausgeliefert: ' + k.laender.join(', '));
    }
    if (k.grenztEin === false) {
      zeilen.push('Keine Charge und kein MHD genannt – die gesamte Produktion ist betroffen.');
    }
    return `
    <div class="kandidat">
      <div class="kandidat-titel">${k.titel}</div>
      <div class="kandidat-meta">${k.grund || 'Grund nicht angegeben'}</div>
      ${zeilen.map(z => `<div class="kandidat-meta">${z}</div>`).join('')}
    </div>`;
  }).join('');
}

async function checkProduct() {
  const barcode = document.getElementById('input-barcode').value.trim();
  const charge = document.getElementById('input-charge').value.trim();
  const mhd = mhdAusFeldern();
  // Angefangenes, aber ungültiges Datum nicht stillschweigend weglassen
  if (!mhd && ['mhd-tag', 'mhd-monat', 'mhd-jahr'].some(id => mhdFeld(id).value)) {
    mhdSchrittZeigen('Das Datum ist noch nicht vollständig. Bitte ergänzen oder die Felder leeren.');
    mhdFeld('mhd-monat').focus();
    return;
  }
  if (!App.eingabenPruefen()) return;
  const bezeichnung = document.getElementById('input-name').value.trim();
  const slot = document.getElementById('result-slot');

  if (!barcode && !charge && !mhd && !bezeichnung) {
    slot.innerHTML = '';
    return;
  }

  slot.innerHTML = '<div class="loading-hint">Wird geprüft …</div>';

  let data;
  try {
    const res = await fetch(`${apiBase}/api/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // deviceId nur, damit eigene Testrückrufe greifen – sie gelten nie für andere Geräte
      body: JSON.stringify({ barcode, charge, mhd, bezeichnung, deviceId })
    });
    if (!res.ok) throw new Error('Status ' + res.status);
    data = await res.json();
  } catch (err) {
    slot.innerHTML = `<div class="result">
      <div class="result-head">Backend nicht erreichbar</div>
      <p>Bitte prüfe deine Internetverbindung und versuche es in einem Moment erneut.</p>
    </div>`;
    return;
  }

  const name = data.name || 'Unbekanntes Produkt';
  // Namen aus der Datenbank ins Feld übernehmen, damit er sichtbar und
  // korrigierbar ist.
  if (data.name && !bezeichnung) {
    document.getElementById('input-name').value = data.name;
  }

  let html;
  // Ob entwarnt werden darf, entscheidet allein rueckrufStand.js
  const ergebnis = RueckrufStand.auswerten(data);
  const listenStatus = ergebnis.status;
  if ('datenStand' in data) datenStandMerken(data.datenStand, data.datenAktuell);

  const merkmal = [mhd && 'MHD ' + mhd, charge && 'Charge ' + charge]
    .filter(Boolean).join(', ');

  if (data.status === 'treffer_bestaetigt') {
    const r = data.treffer;
    warnton();
    // Nennt die Meldung weder Charge noch MHD, ist die ganze Produktion
    // betroffen – dann gibt es nichts zu vergleichen und der Produktname
    // allein ist bereits die Warnung.
    // Begründen, worauf die Warnung beruht, damit man sie an der Packung
    // nachprüfen kann (Hersteller, betroffene Daten oder Chargen)
    const gruende = data.gruende || [];
    const warum = data.pauschal ? 'Produktname'
      : ['Produktname', gruende.includes('mhd') && 'MHD ' + mhd, gruende.includes('charge') && 'Charge ' + charge]
          .filter(Boolean).join(' und ');
    const betroffen = String(r.bestBefore || r.lotNumbers || '').trim();
    const herst = String(r.manufacturer || '').split('\n').map(z => z.trim())
      .filter(z => z && !/^(hersteller|inverkehrbringer)\s*:?$/i.test(z))[0] || '';
    html = `<div class="result warn">
      <div class="result-head">Rückruf bestätigt</div>
      <p><strong>${esc(name)}</strong>${merkmal ? ', ' + esc(merkmal) : ''}</p>
      <p>${data.pauschal
        ? 'Diese Meldung nennt weder Charge noch Mindesthaltbarkeitsdatum – betroffen ist die gesamte Produktion. Das Produkt ist damit unabhängig von der Packung betroffen.'
        : 'Produktname und Angabe von der Verpackung stimmen mit einer aktiven Meldung überein.'}</p>
      <p>Gemeldeter Grund: ${esc(r.reason || 'keine Angabe')}</p>
      <div class="treffer-warum">
        <p><strong>Übereinstimmung:</strong> ${esc(warum)}</p>
        <p><strong>Meldung:</strong> ${esc(r.title || '')}</p>
        ${herst ? `<p><strong>Hersteller:</strong> ${esc(herst.replace(/^(hersteller|inverkehrbringer)\s*:\s*/i, ''))}</p>` : ''}
        ${betroffen ? `<p><strong>Laut Meldung betroffen:</strong> ${esc(betroffen).replace(/\n/g, '<br>')}</p>` : ''}
        <p class="treffer-hinweis">Passt etwas davon nicht zu deiner Packung, etwa der Hersteller, dann ist es vermutlich ein anderes Produkt. Korrigiere oben Namen, MHD oder Charge und prüfe erneut.</p>
      </div>
      <div class="meta">Gemeldet am ${r.published ? new Date(r.published).toLocaleDateString('de-DE') : '–'} · Quelle: lebensmittelwarnung.de</div>
    </div>`;

  } else if (listenStatus === 'ungeprueft') {
    html = `<div class="result ask">
      <div class="result-head ask-head">Noch nicht geprüft</div>
      <p>${data.name ? '<strong>' + esc(name) + '</strong>' : 'Diese Chargennummer'}${merkmal ? ', ' + esc(merkmal) : ''}</p>
      <p>${RueckrufStand.TEXT} Das ist keine Entwarnung. Die App holt die Prüfung automatisch nach, sobald aktuelle Daten da sind.</p>
      ${(data.kandidaten || []).length ? `<div class="kandidaten-block">
        <div class="kandidaten-label">Ähnliche Meldungen aus älteren Daten:</div>
        ${kandidatenListe(data.kandidaten)}
      </div>` : ''}
    </div>`;

  } else if (data.status === 'charge_weicht_ab') {
    html = `<div class="result safe">
      <div class="result-head">Keine passende Meldung gefunden</div>
      <p><strong>${name}</strong>${merkmal ? ', ' + merkmal : ''}</p>
      <p>Es gibt Meldungen zu einem ähnlichen Produkt, aber keine nennt dieses Datum oder diese Charge. Vergleiche die Angaben unten noch einmal mit deiner Verpackung, wenn du unsicher bist.</p>
      <div class="kandidaten-block">
        <div class="kandidaten-label">Gemeldet sind:</div>
        ${kandidatenListe(data.kandidaten)}
      </div>
    </div>`;

  } else if (data.status === 'rueckfrage') {
    html = `<div class="result ask">
      <div class="result-head ask-head">Könnte eines dieser Produkte sein</div>
      <p><strong>${name}</strong></p>
      <p>Um das zu entscheiden, wird das Mindesthaltbarkeitsdatum von der Verpackung gebraucht. Es steht meist auf dem Deckel oder der Unterseite.</p>
      <div class="kandidaten-block">
        ${kandidatenListe(data.kandidaten)}
      </div>
      <p style="margin-top:10px;">Trag das MHD oben ein und prüfe erneut. Eine Chargennummer hilft zusätzlich, fehlt aber auf vielen Packungen.</p>
    </div>`;

  } else if (data.status === 'nur_charge_hinweis') {
    html = `<div class="result ask">
      <div class="result-head ask-head">Hinweis, noch keine Warnung</div>
      <p>Diese Chargennummer taucht in einer Meldung auf. Chargennummern sind aber nicht herstellerübergreifend eindeutig, deshalb ist das allein kein Nachweis.</p>
      <div class="kandidaten-block">
        ${kandidatenListe(data.kandidaten)}
      </div>
      <p style="margin-top:10px;">Trag oben den Produktnamen von der Packung ein, damit sich das klären lässt.</p>
    </div>`;

  } else if (data.status === 'name_noetig') {
    html = `<div class="result ask">
      <div class="result-head ask-head">Produkt noch nicht bekannt</div>
      <p>Zu diesem Barcode ist in den Produktdatenbanken nichts hinterlegt. Trag oben den Produktnamen von der Packung ein und tippe noch einmal auf „Jetzt prüfen“.</p>
      <p style="font-size:12px; color:var(--muted);">Damit ist das Produkt auch für den späteren Abgleich erfasst.</p>
    </div>`;

  } else {
    html = `<div class="result safe">
      <div class="result-head">Kein Rückruf</div>
      <p>${data.name ? '<strong>' + name + '</strong>' : 'Diese Chargennummer'}${charge ? ', Charge ' + charge : ''}</p>
      <p>Es liegt aktuell keine passende Meldung vor.</p>
    </div>`;
  }

  // Treffer aus älteren Daten gelten, sagen aber nichts über neuere Meldungen
  if (!ergebnis.recallCurrent && (listenStatus === 'warn' || listenStatus === 'unklar')) {
    html += `<div class="result ask"><p>Die Rückrufdaten sind nicht aktuell${data.datenStand ? ' (Stand ' + new Date(data.datenStand).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) + ')' : ''}. Neuere Meldungen sind noch nicht berücksichtigt.</p></div>`;
  }

  slot.innerHTML = html;
  if (data.status === 'name_noetig' && !bezeichnung) {
    // Kein Name zum Barcode: Feld rot markieren und dorthin
    nameFehltSetzen(true);
    const feld = document.getElementById('input-name');
    document.getElementById('name-feld').scrollIntoView({ behavior: 'smooth', block: 'center' });
    try { feld.focus({ preventScroll: true }); } catch (e) {}
  } else {
    // Zum Korrigieren sichtbar machen, wenn das Ergebnis darum bittet
    if (listenStatus !== 'safe' || bezeichnung) document.getElementById('name-feld').hidden = false;
    const ergebnis = slot.querySelector('.result');
    if (ergebnis) ergebnis.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const ampelZiel = { ampel: null, bericht: null, eintrag: null };
  // Schutzcheck unter das Rückrufergebnis hängen. Die Ampel berechnet die
  // Sicherheitsengine im Browser – der Server liefert nur Produktfakten und
  // den Rückrufabgleich und erfährt die Personengruppe nicht.
  if (window.Schutzcheck) {
    // Auch ohne Datenbankeintrag: ein eingetippter Name wird mitbewertet
    // (z. B. "Weichkäse aus Rohmilch"). Fehlende Zutaten machen die Ampel
    // dabei strenger, nie milder.
    const fuerSchutzcheck = data.produkt
      ? Object.assign({}, data.produkt, bezeichnung ? { name: bezeichnung } : {})
      : (data.name ? { name: data.name } : null);
    Schutzcheck.anzeigen(fuerSchutzcheck, slot, apiBase, {
      recallStatus: ergebnis.recallStatus, recallCurrent: ergebnis.recallCurrent, expiryText: mhd,
      packagingDamage: App.verpackungBeschaedigt(),
      // Ampel am gespeicherten Produkt merken (für "Produkte mit Risiko")
      beiErgebnis: bericht => {
        ampelZiel.ampel = bericht.ampel;
        ampelZiel.bericht = bericht;
        if (ampelZiel.eintrag) { ampelMerken(ampelZiel.eintrag, bericht); renderProducts(); }
        if (window.Bestaetigung) Bestaetigung.ampel(bericht);
      }
    });
  }

  // Ohne verwertbare Angaben nichts speichern.
  if (data.status === 'name_noetig') return;

  const eintrag = {
    id: nextId++,
    barcode: barcode || '–',
    name,
    charge: charge || '–',
    mhd: mhd || '–',
    // Zusätzlich maschinenlesbar (ISO 8601). "mhd" bleibt im bisherigen
    // Format, weil Server-Abgleich und Aufräumen darauf aufbauen.
    mhdIso: (window.MHDScan && MHDScan.alsIso(mhd)) || '',
    status: listenStatus,
    date: new Date().toLocaleDateString('de-DE'),
    serverId: null
  };
  if (listenStatus === 'safe') eintrag.geprueftMit = data.datenStand;
  // Bei bestätigtem Rückruf die amtliche Bezeichnung und den Grund mitspeichern
  if (data.status === 'treffer_bestaetigt' && data.treffer) {
    eintrag.rueckrufTitel = data.treffer.title || '';
    eintrag.grund = data.treffer.reason || '';
  }
  // Ergänzungen der jeweiligen App (bleiben lokal)
  const aufnehmen = App.nachPruefung(eintrag, listenStatus) !== false;
  // Haltbarkeit: kühl, haltbar oder unklar (dann wird am Produkt gefragt)
  if (window.Haltbarkeit) {
    eintrag.gruppe = Haltbarkeit.ermitteln({
      name: bezeichnung || data.name || '',
      kategorien: (data.produkt && data.produkt.kategorien) || [],
      warenart: eintrag.warenart || null
    }, Haltbarkeit.konfig());
  }
  if (ampelZiel.bericht) ampelMerken(eintrag, ampelZiel.bericht);
  if (aufnehmen) products.unshift(eintrag);
  const fehlt = aufnehmen && !renderProducts() ? Ablage.FEHLER : App.gespeichert(eintrag, listenStatus);
  if (fehlt) {
    // Nicht gespeichert: wieder herausnehmen, die Angaben bleiben stehen
    products = products.filter(x => x !== eintrag);
    renderProducts();
    const meldung = document.createElement('div');
    meldung.className = 'result ask';
    meldung.innerHTML = `<div class="result-head ask-head">Produkt nicht gespeichert</div><p>${esc(fehlt)}</p>`;
    slot.prepend(meldung);
    meldung.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  ampelZiel.eintrag = eintrag;
  // Das Produkt steht jetzt unter "Produkte" – nicht mehr in den Angaben
  angabenNachHinzufuegen();
  if (window.Bestaetigung) {
    // Kurzübersicht: Rückruf, Ampel (kommt gleich nach), Zubereitung
    Bestaetigung.zeigen({
      name: eintrag.name,
      zeile: eintrag.mhd && eintrag.mhd !== '–' ? 'MHD ' + eintrag.mhd : '',
      zielText: App.aufgenommenText,
      rueckruf: listenStatus,
      uebersicht: true,
      bericht: ampelZiel.bericht || null,
      weiter: () => { neuesProduktVorbereiten(); openScanner(); },
      // "Details ansehen" klappt das Ergebnis im Fenster auf;
      // erst "Fertig" führt zurück zur Startseite
      detailsElement: document.getElementById('result-slot'),
      fertig: () => { neuesProduktVorbereiten(); switchTab('scan'); }
    });
  }

  if (!aufnehmen) return;
  // Serverseitig sichern (für Push-Abgleich im Hintergrund)
  savePurchaseToServer({
    barcode,
    name,
    charge,
    mhd,
    status: eintrag.status
  }).then(serverId => {
    if (serverId) {
      eintrag.serverId = serverId;
      renderProducts();
    }
  });
}

// ---------------------------------------------------------------------
// Alle gespeicherten Produkte erneut prüfen (nachträgliche Warnung)
// ---------------------------------------------------------------------
// Ampel am Produkt. Fehlte nur der Rückrufabgleich, steht daneben, was danach
// gilt (RueckrufStand.uebernehmen setzt es ein).
function ampelMerken(p, bericht) {
  p.ampel = bericht.ampel;
  delete p.ampelNachAbgleich;
  if (!bericht.ampelNachAbgleich) return;
  if (p.status === 'ungeprueft') p.ampelNachAbgleich = bericht.ampelNachAbgleich;
  else if (p.status === 'safe') p.ampel = bericht.ampelNachAbgleich;
}

// Ein gespeichertes Produkt gegen den aktuellen Stand prüfen und das Ergebnis
// eintragen. Gibt zurück, ob ein neuer Rückruf dazugekommen ist. Wirft bei
// Verbindungs- und Serverfehlern; das Produkt bleibt dann, wie es ist.
async function produktPruefen(p) {
  const angaben = {
    barcode: p.barcode === '–' ? '' : p.barcode,
    charge: p.charge === '–' ? '' : p.charge,
    mhd: (p.mhd && p.mhd !== '–') ? p.mhd : '',
    bezeichnung: p.name && p.name !== 'Unbekanntes Produkt' ? p.name : ''
  };
  // Nichts zum Vergleichen: Das ändert auch ein neuer Versuch nicht
  if (!Object.values(angaben).some(Boolean)) return RueckrufStand.uebernehmen(p, { status: 'name_noetig' });
  const res = await fetch(`${apiBase}/api/check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...angaben, deviceId })
  });
  if (!res.ok) throw new Error('Status ' + res.status);
  return RueckrufStand.uebernehmen(p, await res.json());
}

// Ungeprüfte Produkte (geführte Erfassung, fehlende Rückrufdaten) holt die App
// still nach, sobald aktuelle Daten da sind.
let nachholenLaeuft = false;
async function ungepruefteNachholen() {
  if (nachholenLaeuft || !datenAktuell()) return;
  const offen = products.filter(p => p.status === 'ungeprueft');
  if (!offen.length) return;
  nachholenLaeuft = true;
  let warnungen = 0, geaendert = false;
  for (const p of offen) {
    try {
      if (await produktPruefen(p)) warnungen++;
      if (p.status !== 'ungeprueft') geaendert = true;
    } catch (e) { break; /* bleibt ungeprüft, die App versucht es weiter */ }
  }
  nachholenLaeuft = false;
  if (geaendert) renderProducts();
  if (warnungen) {
    warnton();
    showBanner(`${warnungen} deiner erfassten Produkte ${warnungen === 1 ? 'ist' : 'sind'} zurückgerufen.`);
  }
}

async function recheckAllProducts() {
  if (!products.length) {
    showBanner('Noch keine Produkte gespeichert – zuerst unter „Prüfen“ ein Produkt scannen.', true);
    return;
  }
  showBanner('Prüfe gespeicherte Produkte gegen den aktuellen Rückruf-Stand …', true);
  await checkBackend(true);

  let neueWarnungen = 0, offen = 0;
  for (const p of products) {
    // Testrückruf: bleibt als Test stehen, der echte Abgleich kennt ihn nicht
    if (p.testfall) continue;
    try {
      if (await produktPruefen(p)) neueWarnungen++;
      if (p.status === 'ungeprueft') offen++;
    } catch (err) {
      offen++;   // nicht erreichbar: bleibt, wie es war, gilt aber nicht als geprüft
    }
  }
  renderProducts();
  const rest = !datenAktuell() ? ' ' + RueckrufStand.TEXT + ' Die App versucht es weiter.'
    : offen ? ` Bei ${offen} ${offen === 1 ? 'Produkt' : 'Produkten'} konnten Rückrufe noch nicht geprüft werden.` : '';
  if (neueWarnungen > 0) {
    showBanner(`Nachträgliche Warnung: ${neueWarnungen} Produkt(e) sind jetzt als zurückgerufen markiert.${rest}`);
  } else {
    showBanner(rest.trim() || 'Alle gespeicherten Produkte erneut geprüft – keine neuen Rückrufe gefunden.', true);
  }
}

// ---------------------------------------------------------------------
// Frühe MHD-Warnung am Produkt (Logik: safety/haltbarkeit.js)
// ---------------------------------------------------------------------
function haltbarkeitKarte(p) {
  const hk = window.Haltbarkeit && Haltbarkeit.konfig();
  if (!hk) return '';
  const b = Haltbarkeit.bewerten(p, hk);
  let html = '';
  if (b.fragen) {
    html += `<div class="bald-hinweis frage"><p>Muss das gekühlt werden?</p>
      <div class="product-actions">
        <button class="chip-btn" onclick="haltbarSetzen(${p.id}, 'gruppe', 'kuehl')">Ja</button>
        <button class="chip-btn" onclick="haltbarSetzen(${p.id}, 'gruppe', 'haltbar')">Nein</button>
      </div></div>`;
  } else if (b.zeigen) {
    html += `<div class="bald-hinweis"><p>${esc(Haltbarkeit.text(b))}</p>
      ${App.verbrauchtKnopf(p)}
    </div>`;
  }
  // "Heute geöffnet" nur bei leicht verderblicher Ware, rückgängig machbar
  if (b.gruppe === 'kuehl' && !b.ausgeschlossen) {
    html += p.geoeffnet
      ? `<div class="product-actions haltbar-zeile"><span class="karten-info">Geöffnet am ${esc(p.geoeffnet.split('-').reverse().join('.'))}</span><button class="chip-btn loeschen" onclick="haltbarSetzen(${p.id}, 'geoeffnet', false)">Rückgängig</button></div>`
      : `<div class="product-actions"><button class="chip-btn" onclick="haltbarSetzen(${p.id}, 'geoeffnet', true)">Heute geöffnet</button></div>`;
  }
  if (p.verbraucht && p.status !== 'warn') {
    html += `<div class="product-actions haltbar-zeile"><span class="karten-info">Aufgegessen oder entsorgt</span><button class="chip-btn loeschen" onclick="haltbarSetzen(${p.id}, 'verbraucht', false)">Rückgängig</button></div>`;
  }
  return html;
}

/* Merkmale am Produkt setzen. Das Produkt bleibt gespeichert, damit ein
 * späterer Rückruf weiter warnt. */
function haltbarSetzen(id, feld, wert) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  if (feld === 'gruppe') p.gruppe = wert;
  else if (feld === 'geoeffnet') { if (wert) p.geoeffnet = Haltbarkeit._intern.iso(new Date()); else delete p.geoeffnet; }
  else if (feld === 'verbraucht') { if (wert) p.verbraucht = new Date().toISOString(); else delete p.verbraucht; }
  renderProducts();
  App.produkteGeaendert();
}

/* Speichern und neu zeichnen. Gibt zurück, ob gespeichert wurde. */
function renderProducts() {
  const gesichert = sichereProdukte();
  renderStatus();
  const list = document.getElementById('products-list');
  if (App.listeZeichnen(list)) return gesichert;
  if (!products.length) {
    list.innerHTML = '<div class="empty-state">Noch keine Produkte geprüft.<br>Scanne auf der Startseite dein erstes Produkt.</div>';
    return gesichert;
  }
  // Rückrufe zuerst, dann Unklares, dann der Rest – das Wichtige oben.
  const rang = { warn: 0, unklar: 1, unbekannt: 2, ungeprueft: 2, safe: 3 };
  const sortiert = products.slice().sort((a, b) => (rang[anzeigeStatus(a)] ?? 2) - (rang[anzeigeStatus(b)] ?? 2));
  list.innerHTML = sortiert.map(p => {
    const status = anzeigeStatus(p);
    // Auf der Karte nur das Nötige; der Rest steckt unter "Details"
    const meta = p.mhd && p.mhd !== '–' ? 'MHD ' + p.mhd : 'Ohne MHD';
    const mehr = [
      p.charge && p.charge !== '–' ? 'Charge ' + p.charge : '',
      p.barcode && p.barcode !== '–' ? 'Barcode ' + p.barcode : '',
      'Geprüft am ' + p.date
    ].filter(Boolean).join(' · ');
    return `
    <div class="product-card ${p.status === 'warn' ? 'warn' : p.ampel === 'red' ? 'ampel-rot' : p.ampel === 'yellow' ? 'ampel-gelb' : status === 'safe' ? 'safe' : ''}">
      <div class="product-top">
        <div>
          <div class="product-name">${esc(p.name)}</div>
          <div class="product-meta">${esc(meta)}</div>
        </div>
        <span class="badge ${status === 'safe' || status === 'warn' ? status : 'neutral'}">
          ${STATUS_LABEL[status] || 'Bitte prüfen'}
        </span>
      </div>
      ${status === 'ungeprueft' ? `<p class="karten-info">${RueckrufStand.TEXT}</p>` : ''}
      ${p.ampel && p.ampel !== 'green' && p.status !== 'warn' ? `<p class="karten-info">Schutzcheck: ${p.ampel === 'red' ? 'Rot – nicht essen' : 'Gelb – bitte prüfen'}</p>` : ''}
      ${haltbarkeitKarte(p)}
      ${p.testfall ? '<p class="karten-info">Testrückruf – kein echter Rückruf.</p>' : ''}
      ${App.karteHerkunft(p)}
      ${p.status === 'warn' ? App.rueckrufKarte(p) : ''}
      <details class="karte-mehr">
        <summary>Details</summary>
        ${p.status === 'warn' ? App.rueckrufDetails(p) : ''}
        <p class="karten-info">${esc(mehr)}</p>
        <div class="product-actions">
          ${p.status !== 'warn' && p.serverId ? `<button class="chip-btn" onclick="simulateRecall(${p.serverId})">Testfall: Rückruf in ${TEST_VERZOEGERUNG_SEK} Sek.</button>` : ''}
          <button class="chip-btn loeschen" onclick="produktEntfernen(${p.id})" aria-label="${esc(p.name)} entfernen">Entfernen</button>
        </div>
      </details>
    </div>`;
  }).join('');
  return gesichert;
}

// ---------------------------------------------------------------------
// Alle Rückrufe (GET /api/recalls) – Seitenprinzip, 10 pro Seite
// ---------------------------------------------------------------------
const RECALLS_PAGE_SIZE = 10;
let allRecalls = [];
let currentRecallsPage = 1;
let recallsFrisch = false;   // gehört die gezeigte Liste zu aktuellen Daten?

async function loadRecalls() {
  const list = document.getElementById('recalls-list');
  const updatedEl = document.getElementById('recalls-updated');
  const pagination = document.getElementById('recalls-pagination');
  list.innerHTML = '<div class="loading-hint">Lade aktuelle Rückrufe …</div>';
  pagination.style.display = 'none';

  try {
    const res = await fetch(`${apiBase}/api/recalls`);
    const data = await res.json();

    // Der Endpunkt hat zwei Formen: früher eine nackte Liste, heute ein
    // Objekt { updated, count, recalls }. Beide werden akzeptiert, damit ein
    // älteres Backend die Liste nicht stillschweigend leer erscheinen lässt.
    const istListe = Array.isArray(data);
    allRecalls = istListe ? data : (Array.isArray(data.recalls) ? data.recalls : []);
    const stand = istListe ? null : data.updated;

    const frisch = RueckrufStand.aktuell(stand) && data.datenAktuell !== false;
    recallsFrisch = frisch;
    updatedEl.className = frisch ? 'backend-status ok' : 'backend-status pending';
    updatedEl.textContent = !frisch && !stand ? 'Noch keine aktuellen Daten' : stand
      ? `${frisch ? '' : 'Nicht mehr aktuell · '}Stand ${new Date(stand).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} · ${allRecalls.length} Meldungen`
      : `${allRecalls.length} Meldungen`;

    if (!allRecalls.length) {
      // Leer kann zwei Dinge heißen: wirklich keine Rückrufe, oder eine
      // Antwort in einem Format, das hier nicht gelesen werden konnte.
      const unerwartet = !istListe && !Array.isArray(data.recalls);
      if (unerwartet) updatedEl.className = 'backend-status error';
      list.innerHTML = unerwartet
        ? `<div class="empty-state">Das Backend hat geantwortet, aber in einem unerwarteten Format.
             Prüfe, ob die aktuelle <code>server.js</code> auf Render liegt.</div>`
        : `<div class="empty-state">${frisch ? 'Aktuell keine laufenden Lebensmittel-Rückrufe.' : RueckrufStand.TEXT}</div>`;
      return;
    }
    renderRecallsPage(1);
    if (!frisch) list.insertAdjacentHTML('afterbegin', `<p class="karten-info recalls-alt">${RueckrufStand.TEXT} Unten stehen ältere Meldungen, neuere können fehlen.</p>`);
  } catch (err) {
    updatedEl.className = 'backend-status error';
    updatedEl.textContent = 'Backend nicht erreichbar.';
    list.innerHTML = `<div class="empty-state">Keine Verbindung zum Backend (${err.message}).</div>`;
  }
}

function renderRecallsPage(page) {
  const list = document.getElementById('recalls-list');
  const pagination = document.getElementById('recalls-pagination');
  const suche = (document.getElementById('recalls-suche').value || '').trim().toLowerCase();
  const treffer = suche
    ? allRecalls.filter(r => [r.title, r.reason, r.lotNumbers, r.manufacturer]
        .some(f => f && String(f).toLowerCase().includes(suche)))
    : allRecalls;
  const totalPages = Math.max(1, Math.ceil(treffer.length / RECALLS_PAGE_SIZE));

  currentRecallsPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentRecallsPage - 1) * RECALLS_PAGE_SIZE;
  const items = treffer.slice(start, start + RECALLS_PAGE_SIZE);

  if (!items.length) {
    list.innerHTML = `<div class="empty-state">Keine Rückrufe zu dieser Suche.${recallsFrisch ? '' : ' Die Daten sind nicht aktuell, neuere Meldungen können fehlen.'}</div>`;
    pagination.style.display = 'none';
    return;
  }

  list.innerHTML = items.map(r => `
    <div class="product-card rueckruf">
      <div class="product-top">
        <div>
          <div class="product-name">${esc(r.title)}</div>
          <div class="product-meta">${r.published ? new Date(r.published).toLocaleDateString('de-DE') : ''}${r.lotNumbers ? ' · ' + esc(r.lotNumbers) : ''}</div>
        </div>
        <span class="badge warn">Rückruf</span>
      </div>
      <p style="margin:10px 0 0;">${esc(r.reason || '')}</p>
    </div>
  `).join('');

  document.getElementById('recalls-page-indicator').textContent = `Seite ${currentRecallsPage} von ${totalPages}`;
  document.getElementById('recalls-prev').disabled = currentRecallsPage <= 1;
  document.getElementById('recalls-next').disabled = currentRecallsPage >= totalPages;
  pagination.style.display = totalPages > 1 ? 'flex' : 'none';
}

function goToRecallsPage(page) {
  renderRecallsPage(page);
}

function showBanner(text, muted) {
  const banner = document.getElementById('banner');
  banner.className = muted ? 'info' : '';
  banner.innerHTML = `<strong>${muted ? 'Hinweis' : 'Neue Warnung'}</strong>${text}`;
  banner.style.display = 'block';
  clearTimeout(window._bannerTimeout);
  window._bannerTimeout = setTimeout(() => banner.style.display = 'none', 6000);
}

function switchTab(name) {
  App.ansichten.forEach(v => {
    const aktiv = v === name;
    document.getElementById('view-' + v).classList.toggle('active', aktiv);
    const tab = document.getElementById('tab-' + v);
    if (tab) {
      tab.classList.toggle('active', aktiv);
      if (aktiv) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    }
  });
  const zahnrad = document.getElementById('tab-settings-mobil');
  if (zahnrad) zahnrad.classList.toggle('active', name === 'settings');
  if (name === 'recalls' && !allRecalls.length) loadRecalls();
  if (name === 'scan') renderStatus();
  App.ansichtGewechselt(name);
  closeScanner();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------
// Start: ruft die jeweilige App auf, sobald ihr "App"-Objekt bereitsteht
// ---------------------------------------------------------------------
function appStarten() {
  renderProducts();
  // Haltbarkeits-Werte laden, dann neu zeichnen (Hinweise erscheinen danach)
  if (window.Haltbarkeit) Haltbarkeit.laden().then(() => {
    renderProducts();
    App.produkteGeaendert();
  });
  textgroesseAnzeigen();
  mhdFelderVerbinden();
  App.start();
  pruefeWarnungAusUrl();
  // Rückkehr aus "Einkauf erfassen" über "Fertig": gleich die Produktliste zeigen
  if (location.hash === '#produkte') {
    history.replaceState(null, '', location.pathname + location.search);
    switchTab('products');
  }
  document.getElementById('scanner-overlay').style.display = 'none';

  window.addEventListener('offline', () => {
    datenFehler = true; renderStatus();
    showBanner('Keine Internetverbindung. Prüfungen sind erst wieder möglich, wenn du online bist.', true);
  });
  window.addEventListener('online', () => { checkBackend(); });
  // Beim Zurückkehren in die App Status und Daten auffrischen
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { checkBackend(); renderStatus(); produkteVomServerAbgleichen(); }
  });
  // Fehlen aktuelle Daten oder ist etwas ungeprüft: alle 10 Sekunden nachsehen
  setInterval(() => {
    if (document.hidden || navigator.onLine === false) return;
    if (!datenAktuell() || datenFehler) { datenWechsel(); checkBackend(true); }
    else ungepruefteNachholen();
  }, 10000);
  // Solange die App offen ist, alle 20 Sekunden nach neuen Rückrufen sehen.
  setInterval(() => { if (!document.hidden) produkteVomServerAbgleichen(); }, 20000);

  // Erst die Backend-Adresse festlegen, dann Daten laden – sonst würden die
  // Rückrufe noch von der falschen Adresse angefragt.
  (async function datenLaden() {
    // Auswahl der Personengruppen für den Schutzcheck aufbauen.
    if (window.Schutzcheck) {
      Schutzcheck.renderEinstellung(document.getElementById('schutzcheck-einstellung'));
    }
    await checkBackend();
    await produkteVomServerAbgleichen();
    ungepruefteNachholen();
    loadRecalls();
  })();
}
