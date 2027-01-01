/* Angelus Vit – Kamera-Scanner und Angaben zum Produkt (beide Apps).
 *
 * Barcode und Haltbarkeitsdatum scannen, Angaben prüfen und zum nächsten
 * fehlenden Feld führen. Erkennung: mhd-scan.js, gs1.js. Das Markup
 * (#scanner-overlay, #pruef-bereich) liefert die index.html jeder App.
 */
// ---------------------------------------------------------------------
// Kamera-Scanner
// Kamera-Stream wird bewusst selbst verwaltet und das <video>-Element bei
// jedem Öffnen neu erzeugt – sonst blockiert iOS nach ein paar Durchläufen.
// ---------------------------------------------------------------------
// Strichcodes wie bisher, dazu die zweidimensionalen Codes: darin koennen
// Charge und Haltbarkeitsdatum direkt mitgeliefert werden.
const BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf',
                         'qr_code', 'data_matrix'];

let currentStream = null;
let scanning = false;
let scannerStarting = false;
// 'barcode' oder 'mhd'. Nach einem Barcode ohne Datum im Code bleibt die
// Kamera offen und sucht gleich das Datum – wie in der geführten Erfassung.
let scanModus = 'barcode';
let mhdAbstimmung = null;
let mhdLaeuft = false;
// Datum: Fehlversuche je Produkt. Nach zwei Anläufen ohne Ergebnis wird
// die Eingabe von Hand nach vorn geholt statt endlos neu zu scannen.
const MHD_VERSUCHE_PRO_ANLAUF = 30;   // etwa 10–15 Sekunden Kamerabild
const MHD_MAX_FEHLVERSUCHE = 2;
let mhdFehlversuche = 0;
const scannerLicht = window.KameraLicht
  ? KameraLicht.knopfVerbinden(document.getElementById('scanner-licht'), () => currentStream) : null;

function scannerModusSetzen(modus) {
  scanModus = modus;
  const datum = modus === 'mhd';
  document.getElementById('viewfinder').classList.toggle('datum', datum);
  document.getElementById('scanner-titel').textContent = datum ? 'Haltbarkeitsdatum lesen' : 'Barcode scannen';
  document.getElementById('scanner-hint').textContent = datum
    ? 'Das Mindesthaltbarkeitsdatum in den Rahmen halten. Nah ran, gerade halten, gutes Licht.'
    : 'Barcode in den Rahmen halten – er wird automatisch erkannt.';
  document.getElementById('scanner-manuell').textContent = datum ? 'Datum selbst eintippen' : 'Barcode selbst eintippen';
  kameraZoom(datum ? 2 : 1);
  if (datum) {
    mhdAbstimmung = window.MHDScan ? new MHDScan.Abstimmung() : null;
    if (window.MHDScan) {
      const fehlerEl = document.getElementById('scanner-error');
      if (MHDScan.zustand() !== 'bereit') fehlerEl.textContent = 'Datumserkennung wird vorbereitet …';
      MHDScan.bereit().then(ok => {
        if (scanModus !== 'mhd') return;
        fehlerEl.textContent = ok ? ''
          : 'Datumserkennung konnte nicht geladen werden (Internet?). Tippe es bitte selbst ein.';
      });
    }
  }
}

// Digitaler Zoom, wo die Kamera ihn anbietet (v. a. Android): Das Handy
// kann weiter weg bleiben und trotzdem scharf stellen, die kleinen
// Ziffern werden trotzdem groß genug.
function kameraZoom(stufe) {
  try {
    const spur = currentStream && currentStream.getVideoTracks()[0];
    const kann = spur && spur.getCapabilities && spur.getCapabilities();
    if (!kann || !kann.zoom) return;
    const wert = Math.min(kann.zoom.max, Math.max(kann.zoom.min, stufe));
    spur.applyConstraints({ advanced: [{ zoom: wert }] }).catch(() => {});
  } catch (e) {}
}

function scannerManuell() {
  const datum = scanModus === 'mhd';
  closeScanner();
  if (datum) {
    mhdFeld('mhd-scan-btn').hidden = false;
    mhdSchrittZeigen('');
  }
  zuFeld(datum ? 'mhd-tag' : 'input-barcode');
}

/* Angaben-Bereich zeigen und das Feld ohne eigenes Scrollen in die Mitte
 * holen. preventScroll, weil iOS sonst beim Fokussieren selbst springt. */
function pruefBereichZeigen() {
  const b = document.getElementById('pruef-bereich');
  // Ein neues Produkt beginnt: das Ergebnis des letzten verschwindet
  if (b.classList.contains('nur-ergebnis')) {
    b.classList.remove('nur-ergebnis');
    document.getElementById('result-slot').innerHTML = '';
  }
  b.hidden = false;
}

// Nach dem Hinzufügen: Eingabefelder leeren und ausblenden. Stehen bleibt
// nur das Ergebnis (mit Schutzcheck), falls man es sich ansehen möchte.
function angabenNachHinzufuegen() {
  ['input-barcode', 'input-name', 'input-charge'].forEach(id => { document.getElementById(id).value = ''; });
  mhdSetzen('');
  mhdFeld('mhd-schritt').classList.remove('aktiv');
  fehlmarkenZuruecksetzen();
  document.getElementById('pruef-bereich').classList.add('nur-ergebnis');
  App.neuesProdukt('');
}
// Für "Nächstes Produkt scannen": Angaben des letzten Produkts leeren
function neuesProduktVorbereiten() {
  ['input-barcode', 'input-name', 'input-charge'].forEach(id => { document.getElementById(id).value = ''; });
  mhdSetzen('');
  mhdFeld('mhd-schritt').classList.remove('aktiv');
  document.getElementById('result-slot').innerHTML = '';
  fehlmarkenZuruecksetzen();
  document.getElementById('pruef-bereich').classList.remove('nur-ergebnis');
  document.getElementById('pruef-bereich').hidden = true;
  App.neuesProdukt('');
  window.scrollTo({ top: 0 });
}
// ---------------------------------------------------------------------
// Nach dem Scan: Fehlt der Name oder das Datum, wird das Feld rot
// umrandet und angesteuert. Sonst geht es direkt zu "Jetzt prüfen".
// ---------------------------------------------------------------------
let namensSuche = null;   // Promise: Name zum Barcode oder null
function nameNachschlagen(barcode) {
  namensSuche = fetch(`${apiBase}/api/check`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ barcode })
  }).then(r => r.json()).then(d => ({ name: d.name || '', fehlt: d.status === 'name_noetig' }))
    .catch(() => ({ name: '', fehlt: false }));
}
function nameFehltSetzen(an) {
  const f = document.getElementById('name-feld');
  f.classList.toggle('fehlt', an);
  if (an) f.hidden = false;
  document.getElementById('input-name').setAttribute('aria-invalid', an ? 'true' : 'false');
}
function mhdFehltSetzen(an) {
  mhdFeld('mhd-schritt').classList.toggle('fehlt', an);
}
function fehlmarkenZuruecksetzen() {
  nameFehltSetzen(false);
  mhdFehltSetzen(false);
  document.getElementById('name-feld').hidden = true;
  namensSuche = null;
}
async function nachDemScan() {
  pruefBereichZeigen();
  const mhdFehlt = !mhdFeld('input-mhd').value;
  mhdFehltSetzen(mhdFehlt);
  let nameFehlt = false;
  if (namensSuche && !document.getElementById('input-name').value.trim()) {
    const zeit = new Promise(r => setTimeout(() => r({ fehlt: false }), 5000));
    nameFehlt = (await Promise.race([namensSuche, zeit])).fehlt;
  }
  if (nameFehlt) nameFehltSetzen(true);
  requestAnimationFrame(() => {
    const ziel = mhdFehlt ? mhdFeld('mhd-schritt')
      : nameFehlt ? document.getElementById('name-feld') : null;
    if (ziel) {
      ziel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const feld = mhdFehlt ? mhdFeld('mhd-tag') : document.getElementById('input-name');
      try { feld.focus({ preventScroll: true }); } catch (e) {}
    } else {
      document.getElementById('btn-jetzt-pruefen').scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  });
}

function zuFeld(id) {
  pruefBereichZeigen();
  const f = document.getElementById(id);
  requestAnimationFrame(() => {
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); }
  });
}

async function datumLesen(video) {
  if (mhdLaeuft || !mhdAbstimmung || !window.MHDScan) return;
  mhdLaeuft = true;
  try {
    // Solange die Erkennung noch lädt, nicht mitzählen
    if (MHDScan.zustand() !== 'bereit') return;
    const funde = await MHDScan.lesen(video, document.getElementById('viewfinder'));
    if (scanModus !== 'mhd' || !mhdAbstimmung) return;
    const datum = mhdAbstimmung.hinzu(funde);
    // Rückmeldung, dass gelesen wird – und was. So sieht man, ob näher
    // ran, gerader oder heller nötig ist.
    if (!datum && funde.text) {
      document.getElementById('scanner-error').textContent = 'Gelesen: ' + funde.text.slice(0, 40);
    }
    if (datum) {
      if (navigator.vibrate) navigator.vibrate(45);
      closeScanner();
      mhdErkannt(datum);
    } else if (mhdAbstimmung.versuche >= MHD_VERSUCHE_PRO_ANLAUF) {
      // Ein Anlauf ohne Ergebnis zählt als Fehlversuch
      mhdFehlversuch();
    } else if (mhdAbstimmung.versuche >= 14 && !funde.text) {
      document.getElementById('scanner-error').textContent =
        'Noch nichts erkannt. Etwa 15 cm Abstand, Packung gerade halten, gutes Licht – oder selbst eintippen.';
    }
  } finally {
    mhdLaeuft = false;
  }
}

function getDetectorClass() {
  return window.BarcodeDetector || window.__BarcodeDetector || null;
}

async function waitForEngine(timeoutMs = 8000) {
  if (getDetectorClass()) return true;
  return new Promise(resolve => {
    const done = () => resolve(!!getDetectorClass());
    window.addEventListener('barcode-engine-ready', done, { once: true });
    setTimeout(done, timeoutMs);
  });
}

async function openScanner(modus) {
  if (scannerStarting || currentStream) return;
  scannerStarting = true;
  scannerModusSetzen(modus === 'mhd' ? 'mhd' : 'barcode');
  // Datumserkennung schon im Hintergrund laden – sie wird gleich nach dem Barcode gebraucht
  if (window.MHDScan) MHDScan.bereit();

  const overlay = document.getElementById('scanner-overlay');
  const errorEl = document.getElementById('scanner-error');
  const container = document.getElementById('video-container');
  overlay.style.display = 'flex';
  errorEl.textContent = 'Kamera wird gestartet …';

  try {
    const ready = await waitForEngine();
    if (!ready) throw new Error('Erkennungs-Engine konnte nicht geladen werden');

    // Wichtig für iOS: bei JEDEM Öffnen ein frisches <video>-Element erzeugen.
    container.innerHTML = '';
    const video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.muted = true;
    container.appendChild(video);

    currentStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },
      audio: false
    });

    video.srcObject = currentStream;
    await video.play();
    if (scanModus === 'mhd') kameraZoom(2);
    if (scannerLicht) scannerLicht.pruefen();

    errorEl.textContent = '';
    scanning = true;
    runDetectionLoop(video);
  } catch (err) {
    console.error('Kamera-Start fehlgeschlagen:', err);
    const name = err && err.name;
    errorEl.textContent = (name === 'NotAllowedError' || name === 'SecurityError')
      ? 'Die App darf die Kamera gerade nicht benutzen. Du kannst alles auch selbst eintippen – oder den Kamerazugriff in den Einstellungen deines Telefons erlauben.'
      : name === 'NotFoundError' || name === 'OverconstrainedError'
        ? 'Auf diesem Gerät wurde keine passende Kamera gefunden. Du kannst alles auch selbst eintippen.'
        : 'Die Kamera ließ sich gerade nicht starten. Du kannst alles auch selbst eintippen.';
    releaseCamera();
  } finally {
    scannerStarting = false;
  }
}

async function runDetectionLoop(video) {
  const Detector = getDetectorClass();
  const detector = new Detector({ formats: BARCODE_FORMATS });

  while (scanning && currentStream) {
    try {
      if (video.readyState >= 2) {
        if (scanModus === 'barcode') {
          const codes = await detector.detect(video);
          if (codes && codes.length && codes[0].rawValue) {
            onScanSuccess(codes[0].rawValue);
            if (!currentStream) return;   // fertig, Scanner geschlossen
          }
        } else if (!mhdLaeuft) {
          datumLesen(video);              // ohne await: Schleife läuft weiter
        }
      }
    } catch (e) {
      // Einzelbild nicht auswertbar – weiter versuchen
    }
    await new Promise(r => setTimeout(r, scanModus === 'mhd' ? 250 : 120));
  }
}

// Fallback: Foto mit der nativen Kamera aufnehmen und daraus dekodieren.
async function decodeFromPhoto(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const errorEl = document.getElementById('scanner-error');
  errorEl.textContent = 'Foto wird ausgewertet …';

  if (scanModus === 'mhd' && window.MHDScan) {
    try {
      errorEl.textContent = 'Datum wird im Foto gesucht …';
      const datum = await MHDScan.lesenFoto(file);
      if (datum) {
        closeScanner();
        mhdErkannt(datum);
      } else if (!mhdFehlversuch()) {
        errorEl.textContent = 'Kein Datum im Foto gefunden. Näher ran, sodass das Datum groß und scharf ist – oder eintippen.';
      }
    } finally {
      event.target.value = '';
    }
    return;
  }

  try {
    const ready = await waitForEngine();
    if (!ready) throw new Error('Engine nicht geladen');

    const bitmap = await createImageBitmap(file);
    const Detector = getDetectorClass();
    const detector = new Detector({ formats: BARCODE_FORMATS });
    const codes = await detector.detect(bitmap);
    if (bitmap.close) bitmap.close();

    if (codes && codes.length && codes[0].rawValue) {
      onScanSuccess(codes[0].rawValue);
    } else {
      errorEl.textContent = 'Kein Barcode im Foto erkannt – Barcode formatfüllend und scharf fotografieren.';
    }
  } catch (err) {
    console.error('Foto-Auswertung fehlgeschlagen:', err);
    errorEl.textContent = 'Foto konnte nicht ausgewertet werden (' + (err?.message || 'Fehler') + ').';
  } finally {
    event.target.value = '';
  }
}

function onScanSuccess(decodedText) {
  const roh = String(decodedText || '');
  const gs1 = (window.GS1 && window.GS1.lies) ? window.GS1.lies(roh) : null;

  const fBarcode = document.getElementById('input-barcode');
  const fName    = document.getElementById('input-name');
  const fCharge  = document.getElementById('input-charge');

  // Ergebnis des letzten Produkts weg, sobald ein neues beginnt
  const bereich = document.getElementById('pruef-bereich');
  if (bereich.classList.contains('nur-ergebnis')) {
    bereich.classList.remove('nur-ergebnis');
    document.getElementById('result-slot').innerHTML = '';
    bereich.hidden = true;
  }

  // Nichts vom vorherigen Produkt stehen lassen – es wuerde sonst
  // faelschlich auf den neuen Barcode angewendet.
  fName.value = '';
  fCharge.value = '';

  fBarcode.value = gs1 ? gs1.ean : roh;
  App.neuesProdukt(fBarcode.value);
  if (navigator.vibrate) navigator.vibrate(45);
  // Name schon jetzt nachschlagen, während das Datum gescannt wird
  fehlmarkenZuruecksetzen();
  nameNachschlagen(fBarcode.value);

  mhdFehlversuche = 0;
  mhdFeld('mhd-scan-btn').hidden = false;
  mhdSetzen('');
  const datumImCode = gs1 && (gs1.mhd || gs1.verbrauch);

  if (gs1) {
    // Ein GS1-Code traegt Haltbarkeit und Charge in sich: beides ist
    // damit erfasst, ohne dass jemand die Packung absuchen muss.
    const datum = gs1.mhd || gs1.verbrauch || '';
    if (datum) mhdSetzen(datum, 'code');
    if (gs1.charge) {
      fCharge.value = gs1.charge;
      document.getElementById('more-charge').open = true;
    }

    if (datum) {
      // Datum steht schon im Code: nichts mehr zu scannen
      closeScanner();
      pruefBereichZeigen();
      mhdFeld('mhd-scan-btn').hidden = false;
      const was = [datum && 'Haltbarkeit', gs1.charge && 'Charge'].filter(Boolean).join(' und ');
      showBanner(was + ' kamen direkt aus dem Code auf der Packung.', true);
      nachDemScan();
      return;
    }
  }

  // Die Kamera ist schon offen: gleich weiter mit dem Datum, wie bei
  // "Ganzen Einkauf erfassen". Wer es nicht scannen kann, tippt unten auf
  // "Datum selbst eintippen" oder schließt den Scanner.
  scannerModusSetzen('mhd');
  document.getElementById('scanner-titel').textContent = 'Barcode erfasst';
  document.getElementById('scanner-hint').textContent =
    'Jetzt das Mindesthaltbarkeitsdatum in den Rahmen halten. Nah ran, gerade halten, gutes Licht.';
}

// Schließen-Knopf: Im Datumsschritt ist der Barcode schon erfasst – dann
// geht es mit den Angaben weiter, das Datum lässt sich dort eintippen.
function scannerSchliessen() {
  const barcodeDa = scanModus === 'mhd' && document.getElementById('input-barcode').value.trim();
  closeScanner();
  if (barcodeDa) {
    pruefBereichZeigen();
    mhdFeld('mhd-scan-btn').hidden = false;
    mhdFeld('mhd-schritt').classList.add('aktiv');
    mhdFeld('mhd-status').textContent = '';
    nachDemScan();
  }
}

function releaseCamera() {
  scanning = false;
  if (scannerLicht) scannerLicht.aus();

  if (currentStream) {
    currentStream.getTracks().forEach(t => {
      try { t.stop(); } catch (e) {}
    });
  }
  currentStream = null;

  // Video-Element vollständig abbauen (iOS gibt die Kamera sonst nicht frei)
  const container = document.getElementById('video-container');
  if (container) {
    container.querySelectorAll('video').forEach(v => {
      try {
        const s = v.srcObject;
        if (s && s.getTracks) s.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
        v.pause();
        v.srcObject = null;
        v.removeAttribute('src');
        v.load();
      } catch (e) {}
    });
    container.innerHTML = '';
  }
}

// Sicherheitsnetz: Kamera freigeben, wenn die App in den Hintergrund geht
// oder die Seite verlassen wird.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && currentStream) closeScanner();
});
window.addEventListener('pagehide', () => {
  if (currentStream) releaseCamera();
});

function closeScanner() {
  document.getElementById('scanner-overlay').style.display = 'none';
  mhdAbstimmung = null;
  releaseCamera();
}

// ---------------------------------------------------------------------
// Haltbarkeitsdatum: drei Felder (Tag optional, Monat, Jahr). Gültige
// Eingaben landen als TT.MM.JJJJ bzw. MM.JJJJ im versteckten #input-mhd.
// ---------------------------------------------------------------------
const mhdFeld = id => document.getElementById(id);

function mhdAusFeldern() {
  const t = mhdFeld('mhd-tag').value.replace(/\D/g, '');
  const m = mhdFeld('mhd-monat').value.replace(/\D/g, '');
  let j = mhdFeld('mhd-jahr').value.replace(/\D/g, '');
  const hinweis = mhdFeld('mhd-hinweis');
  const zwei = n => String(n).padStart(2, '0');
  let wert = '', fehler = '';
  if (j.length === 2) j = '20' + j;
  if (!t && !m && !j) {
    // leer: kein Datum, Prüfung wie bisher auf Produktebene
  } else if (!m || j.length !== 4) {
    fehler = 'Bitte Monat und Jahr angeben.';
  } else if (+m < 1 || +m > 12) {
    fehler = 'Den Monat gibt es nicht. Bitte mit der Packung vergleichen.';
  } else if (t) {
    const d = new Date(+j, +m - 1, +t);
    if (d.getDate() !== +t || d.getMonth() !== +m - 1) fehler = 'Den Tag gibt es in diesem Monat nicht.';
    else wert = zwei(t) + '.' + zwei(m) + '.' + j;
  } else {
    wert = zwei(m) + '.' + j;
  }
  mhdFeld('input-mhd').value = wert;
  ['mhd-tag', 'mhd-monat', 'mhd-jahr'].forEach(id => mhdFeld(id).setAttribute('aria-invalid', fehler ? 'true' : 'false'));
  if (fehler) {
    hinweis.textContent = fehler;
    hinweis.classList.remove('erkannt');
  } else if (!hinweis.classList.contains('erkannt')) {
    // Ungewöhnliches Datum von Hand: annehmen, aber zum Nachsehen bitten
    const jahr = +j, heute = new Date().getFullYear();
    hinweis.textContent = wert && (jahr < heute - 1 || jahr > heute + 4)
      ? 'Ungewöhnliches Datum – bitte kurz mit der Packung vergleichen.' : '';
  }
  return wert;
}

/* Wert in die Felder schreiben. quelle: 'ocr' | 'code' | undefined */
function mhdSetzen(text, quelle) {
  const s = String(text || '').trim();
  let m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
  const [t, mo, j] = m ? [m[1], m[2], m[3]] : ((m = /^(\d{2})\.(\d{4})$/.exec(s)) ? ['', m[1], m[2]] : ['', '', '']);
  mhdFeld('mhd-tag').value = t;
  mhdFeld('mhd-monat').value = mo;
  mhdFeld('mhd-jahr').value = j;
  const hinweis = mhdFeld('mhd-hinweis');
  hinweis.classList.toggle('erkannt', !!quelle && !!s);
  hinweis.textContent = !s ? ''
    : quelle === 'ocr' ? 'Von der Kamera gelesen: ' + s + '. '
        + (window.MHDScan && MHDScan.jahrErgaenzt(s) ? 'Auf der Packung stand kein Jahr – es wurde ergänzt. ' : '')
        + 'Bitte mit der Packung vergleichen und bei Bedarf korrigieren. Erst mit „Jetzt prüfen“ wird es verwendet.'
    : quelle === 'code' ? 'Aus dem Code auf der Packung übernommen. Bitte kurz vergleichen.'
    : '';
  mhdAusFeldern();
}

function mhdErkannt(datum) {
  pruefBereichZeigen();
  mhdFeld('mhd-scan-btn').hidden = false;
  mhdSetzen(datum, 'ocr');
  mhdSchrittZeigen('');
  // Barcode und MHD da: fehlt der Name, dorthin – sonst zu "Jetzt prüfen"
  nachDemScan();
}

/* Zählt einen gescheiterten Leseanlauf. Gibt true zurück, wenn jetzt auf
 * die Eingabe von Hand umgestellt wurde. */
function mhdFehlversuch() {
  mhdFehlversuche++;
  if (mhdAbstimmung && window.MHDScan) mhdAbstimmung = new MHDScan.Abstimmung();
  if (mhdFehlversuche < MHD_MAX_FEHLVERSUCHE) {
    document.getElementById('scanner-error').textContent =
      'Das Datum ließ sich noch nicht lesen. Noch ein Versuch: näher ran, gerade halten, gutes Licht.';
    return false;
  }
  closeScanner();
  mhdFeld('mhd-schritt').classList.add('aktiv');
  mhdFeld('mhd-status').textContent = '';
  mhdFeld('mhd-scan-btn').hidden = true;
  nachDemScan();
  return true;
}

function mhdSchrittZeigen(text) {
  const schritt = mhdFeld('mhd-schritt');
  schritt.classList.add('aktiv');
  mhdFeld('mhd-status').textContent = text;
  if (text) schritt.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function mhdFelderVerbinden() {
  const felder = ['mhd-tag', 'mhd-monat', 'mhd-jahr'].map(mhdFeld);
  felder.forEach((f, i) => {
    f.addEventListener('input', () => {
      f.value = f.value.replace(/\D/g, '');
      // Von Hand geändert: kein Kamera-Vorschlag mehr
      mhdFeld('mhd-hinweis').classList.remove('erkannt');
      if (mhdAusFeldern()) mhdFehltSetzen(false);
      if (i < 2 && f.value.length === 2) felder[i + 1].focus();
    });
    f.addEventListener('keydown', e => {
      if (e.key === 'Backspace' && !f.value && i > 0) felder[i - 1].focus();
    });
  });
  // Name eingetragen: rote Markierung weg, Feld bleibt zum Korrigieren
  document.getElementById('input-name').addEventListener('input', e => {
    if (e.target.value.trim()) nameFehltSetzen(false);
  });
  // Neues Produkt im Barcodefeld: Datum-Schritt zurücksetzen
  document.getElementById('input-barcode').addEventListener('input', () => {
    mhdFehlversuche = 0;
    mhdFeld('mhd-scan-btn').hidden = false;
  });
}

// Kamera hart neu starten (falls sie doch mal klemmt)
async function restartScanner() {
  const errorEl = document.getElementById('scanner-error');
  errorEl.textContent = 'Kamera wird neu gestartet …';
  releaseCamera();
  await new Promise(r => setTimeout(r, 400));
  scannerStarting = false;
  await openScanner();
}
