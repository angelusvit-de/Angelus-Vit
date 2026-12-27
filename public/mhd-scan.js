/* Angelus Vit – Erkennung des Mindesthaltbarkeitsdatums im Kamerabild.
 *
 * Wird von der App (index.html) und der geführten Erfassung (erfassen.html)
 * gemeinsam genutzt.
 *
 * Erkennung: PaddleOCR (Modell "PP-OCR v6 tiny", Apache-2.0) über
 * onnxruntime-web, direkt im Handy. Anders als Tesseract ist PaddleOCR auf
 * Text in Fotos trainiert – gewölbte Packungen, Punktdruck, Spiegelungen –
 * und findet die Textzeilen selbst (Erkennung in zwei Stufen: wo steht
 * Text, was steht da). Modelle liegen unter /ocr (6,3 MB), werden beim
 * ersten Öffnen des Scanners geladen und danach vom Browser zwischengespeichert.
 * Läuft PaddleOCR auf einem Gerät nicht (sehr alte Browser), wird
 * automatisch die frühere Tesseract-Erkennung genutzt.
 *
 * Frühere Tesseract-Verbesserungen, die als Ersatzweg erhalten bleiben:
 *
 *  - Ausschnitt: Er wurde fest aus der Bildmitte geschnitten. Bei Vollbild-
 *    Video ("object-fit: cover") liegt der sichtbare Rahmen aber woanders im
 *    Kamerabild. Jetzt wird der Rahmen auf dem Bildschirm exakt in
 *    Kamerakoordinaten umgerechnet.
 *  - Bildaufbereitung: Statt eines festen Kontrastfaktors wird der Kontrast
 *    gestreckt und mit Otsu in Schwarz/Weiß getrennt. Helle Schrift auf
 *    dunklem Grund wird umgedreht. Gepunkteter Tintenstrahldruck (sehr
 *    häufig bei MHD-Aufdrucken) wird vorher leicht weichgezeichnet, damit
 *    die Punkte zu Ziffern zusammenlaufen.
 *  - Lesemodus: abwechselnd "eine Zeile" und "verstreuter Text", weil das
 *    Datum oft neben Chargennummer oder Uhrzeit steht.
 *  - Formate: TT.MM.JJ(JJ) mit Punkt, Schrägstrich, Strich, Komma oder
 *    Leerzeichen, ohne Trenner (TTMMJJ), und Monat/Jahr (MM.JJJJ) – letzteres
 *    steht auf vielen lange haltbaren Produkten.
 *  - Abstimmung: Ein Datum gilt erst, wenn es zweimal gelesen wurde. Ein
 *    vierstelliges Jahr in voller Form zählt doppelt, weil es kaum zufällig
 *    entsteht.
 */
(function (global) {
  'use strict';

  var TESSERACT_URL = 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.0/tesseract.min.js';
  // Schnelles Sprachpaket: 2 MB statt 11 MB. Für Ziffern genauso gut, und
  // auf dem Handy über Mobilfunk in Sekunden statt in einer Minute geladen.
  // Danach liegt es im Browser-Speicher und wird nicht erneut geladen.
  var SPRACHDATEN = 'https://tessdata.projectnaptha.com/4.0.0_fast';
  var worker = null, ladend = null, fehlt = false, laeuft = false, modusZaehler = 0;
  var zustand = 'aus';   // aus | laedt | bereit | fehlt
  var motor = null;      // 'paddle' | 'tesseract'

  // PaddleOCR: Laufzeit und Bibliothek vom CDN, Modelle von hier
  var ORT_VERSION = '1.22.0';
  var ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@' + ORT_VERSION + '/dist/ort.wasm.min.mjs';
  var ORT_WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@' + ORT_VERSION + '/dist/';
  var ESEARCH_URL = 'https://cdn.jsdelivr.net/npm/esearch-ocr@8.5.2/dist/esearch-ocr.js';
  var MODELLE = new URL('ocr/', (document.currentScript && document.currentScript.src) || location.href).href;
  var paddle = null;

  async function paddleLaden() {
    var module = await Promise.all([import(ORT_URL), import(ESEARCH_URL)]);
    var ort = module[0], eo = module[1];
    ort.env.wasm.wasmPaths = ORT_WASM;
    ort.env.wasm.numThreads = 1;   // ohne Cross-Origin-Isolation ohnehin nur ein Thread
    var antwort = await fetch(MODELLE + 'dict.txt');
    if (!antwort.ok) throw new Error('Wörterbuch fehlt');
    var dic = await antwort.text();
    paddle = await eo.init({
      ort: ort,
      det: { input: MODELLE + 'det.onnx' },
      rec: { input: MODELLE + 'rec.onnx', decodeDic: dic, optimize: { space: false } }
    });
    motor = 'paddle';
  }

  // ------------------------------------------------------------ Laden
  function ladeSkript() {
    if (global.Tesseract) return Promise.resolve();
    return new Promise(function (ok, fehler) {
      var s = document.createElement('script');
      s.src = TESSERACT_URL;
      s.onload = ok;
      s.onerror = function () { fehler(new Error('Texterkennung nicht ladbar')); };
      document.head.appendChild(s);
    });
  }

  function tesseractLaden() {
    return ladeSkript().then(function () {
      return global.Tesseract.createWorker('eng', 1, { langPath: SPRACHDATEN });
    }).then(function (w) {
      worker = w;
      motor = 'tesseract';
      return w.setParameters({
        tessedit_char_whitelist: '0123456789./-, ',
        preserve_interword_spaces: '1'
      });
    });
  }

  function bereit() {
    if (paddle || worker) return Promise.resolve(true);
    if (ladend) return ladend;   // nach einem Fehler wird beim nächsten Mal neu versucht
    zustand = 'laedt';
    ladend = paddleLaden()
      .catch(function (e) {
        if (global.console) console.warn('PaddleOCR nicht verfügbar, nutze Tesseract:', e);
        return tesseractLaden();
      })
      .then(function () { zustand = 'bereit'; fehlt = false; return true; })
      .catch(function () { fehlt = true; zustand = 'fehlt'; ladend = null; return false; });
    return ladend;
  }

  // ------------------------------------------------------------ Datum im Text
  function plausibel(t, m, j) {
    if (m < 1 || m > 12 || t < 1 || t > 31) return false;
    var d = new Date(j, m - 1, t);
    if (d.getFullYear() !== j || d.getMonth() !== m - 1 || d.getDate() !== t) return false;
    return imRahmen(d);
  }

  /* Ein gelesenes Datum zählt nur, wenn das Jahr im Bereich vom letzten
   * bis vier Jahre voraus liegt (2026 also 2025–2030). Alles andere ist
   * fast immer ein Lesefehler (Produktionsdatum, Preis, Losnummer). Der
   * Bereich wandert jedes Jahr mit. */
  var JAHRE_ZURUECK = 1, JAHRE_VORAUS = 4;
  function imRahmen(d) {
    var jahr = new Date().getFullYear();
    var j = d.getFullYear();
    return j >= jahr - JAHRE_ZURUECK && j <= jahr + JAHRE_VORAUS;
  }

  /* Typische Verwechslungen der Texterkennung, nur direkt an Ziffern:
   * O/o/Q/D → 0, I/l/|/! → 1. "L2456" (Losnummer) bleibt unberührt. */
  function ocrKorrektur(text) {
    return String(text || '')
      .replace(/(\d)[OoQD]|[OoQD](?=\d)/g, function (t, z) { return z ? z + '0' : '0'; })
      .replace(/(\d)[Il|!]|[Il|!](?=\d)/g, function (t, z) { return z ? z + '1' : '1'; });
  }

  /* 'TT.MM.JJJJ' → 'JJJJ-MM-TT', 'MM.JJJJ' → 'JJJJ-MM' (ISO 8601, Monat
   * genügt, wenn auf der Packung kein Tag steht). Sonst ''. */
  function alsIso(text) {
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(text || '').trim());
    if (m) return m[3] + '-' + m[2] + '-' + m[1];
    m = /^(\d{2})\.(\d{4})$/.exec(String(text || '').trim());
    return m ? m[2] + '-' + m[1] : '';
  }

  function zwei(n) { return String(n).padStart(2, '0'); }
  var jahrErgaenzt = {};   // Daten, deren Jahr nicht auf der Packung stand

  /* Liefert Funde als { datum: 'TT.MM.JJJJ' | 'MM.JJJJ', gewicht }. */
  function ausText(roh) {
    // Lange Striche, die die Texterkennung statt Bindestrich liest, angleichen
    var text = ocrKorrektur(String(roh || '').replace(/[\u2010-\u2015\u2212_]/g, '-')).replace(/,/g, '.');
    var funde = [];
    var m, re;

    // TT.MM.JJJJ oder TT.MM.JJ – Trenner: . / - oder Leerzeichen
    re = /(?:^|\D)(\d{1,2})\s?[.\/\- ]\s?(\d{1,2})\s?[.\/\- ]\s?(\d{4}|\d{2})(?!\d)/g;
    while ((m = re.exec(text)) !== null) {
      var t = +m[1], mo = +m[2], j = +m[3], lang = m[3].length === 4;
      if (!lang) j += 2000;
      if (plausibel(t, mo, j)) funde.push({ datum: zwei(t) + '.' + zwei(mo) + '.' + j, gewicht: lang ? 2 : 1 });
      re.lastIndex = m.index + 1;
    }

    // Jahr zuerst: JJJJ-MM-TT (ISO, oft mit Bindestrich)
    re = /(?:^|\D)(20\d{2})\s?[.\/\-]\s?(\d{1,2})\s?[.\/\-]\s?(\d{1,2})(?!\d)/g;
    while ((m = re.exec(text)) !== null) {
      var ji = +m[1], moi = +m[2], ti = +m[3];
      if (plausibel(ti, moi, ji)) funde.push({ datum: zwei(ti) + '.' + zwei(moi) + '.' + ji, gewicht: 2 });
      re.lastIndex = m.index + 1;
    }

    // Ohne Trenner: TTMMJJJJ oder TTMMJJ
    re = /(?:^|\D)(\d{2})(\d{2})(\d{4}|\d{2})(?!\d)/g;
    while ((m = re.exec(text)) !== null) {
      var t2 = +m[1], mo2 = +m[2], j2 = +m[3];
      if (m[3].length === 2) j2 += 2000;
      if (plausibel(t2, mo2, j2)) funde.push({ datum: zwei(t2) + '.' + zwei(mo2) + '.' + j2, gewicht: 1 });
      re.lastIndex = m.index + 1;
    }

    // Monat/Jahr: MM.JJJJ oder MM/JJ – nur wenn kein volles Datum dasteht
    if (!funde.length) {
      re = /(?:^|[^\d.\/\-])(\d{1,2})\s?[.\/\-]\s?(20\d{2}|\d{2})(?![\d.\/\-]|\s?(?:%|€|eur|g|kg|mg|ml|l|cl|kcal|kj)(?![a-zäöü]))/gi;
      while ((m = re.exec(text)) !== null) {
        var mo3 = +m[1], j3 = +m[2];
        if (j3 < 100) j3 += 2000;
        var letzter = new Date(j3, mo3, 0).getDate();
        if (mo3 >= 1 && mo3 <= 12 && plausibel(letzter, mo3, j3)) {
          funde.push({ datum: zwei(mo3) + '.' + j3, gewicht: m[2].length === 4 ? 1 : 0.5 });
        }
      }
    }

    // Tag.Monat ohne Jahr, z. B. "14.11." bei Frischware (Milch, Fleisch).
    // Das Jahr wird ergänzt: dieses Jahr, außer das Datum läge dann mehr als
    // 30 Tage zurück – dann nächstes Jahr. Wenig Gewicht, damit erst mehrere
    // gleiche Lesungen zählen, und als "Jahr ergänzt" markiert.
    if (!funde.length) {
      // Monat zweistellig oder mit Punkt danach ("14.11", "3.5."), aber
      // keine Preise, Prozente oder Mengen ("2,10 €", "3,5 % Fett", "0,25 kg").
      // Auch mit Bindestrich ("14-11"), aber nicht nach Los-/Artikelnummer ("L 24-11").
      re = /(?<!(?:^|[^a-zäöü])(?:l|los|lot|nr|charge|art)\.?\s?)(?:^|[^\d.\/\-])(\d{1,2})\s?[.\/\-]\s?(\d{2}|\d\.)\.?(?![\d\/\-]|\.\d|\s?(?:%|€|eur|g|kg|mg|ml|l|cl|kcal|kj)(?![a-zäöü]))/gi;
      while ((m = re.exec(text)) !== null) {
        var t4 = +m[1], mo4 = parseInt(m[2], 10);
        if (t4 < 1 || t4 > 31 || mo4 < 1 || mo4 > 12) continue;
        var heute = new Date(); heute.setHours(0, 0, 0, 0);
        var j4 = heute.getFullYear();
        var kandidat = new Date(j4, mo4 - 1, t4);
        if (kandidat < new Date(heute.getTime() - 30 * 86400000)) j4++;
        if (plausibel(t4, mo4, j4)) {
          var d4 = zwei(t4) + '.' + zwei(mo4) + '.' + j4;
          jahrErgaenzt[d4] = true;
          funde.push({ datum: d4, gewicht: 0.5, ohneJahr: true });
        }
      }
    }
    // Ein vollständig gelesenes Datum hebt die Markierung "Jahr ergänzt" auf
    funde.forEach(function (f) { if (!f.ohneJahr) delete jahrErgaenzt[f.datum]; });
    return funde;
  }

  // ------------------------------------------------------------ Ausschnitt
  /* Rechnet die Lage eines Elements (des sichtbaren Rahmens) in Koordinaten
   * des Kamerabilds um – unter Berücksichtigung von object-fit: cover. */
  function rahmenImVideo(video, rahmen) {
    var vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    var vr = video.getBoundingClientRect();
    var fit = (global.getComputedStyle(video).objectFit || 'fill');
    var skala, ox = 0, oy = 0, sx, sy;
    if (fit === 'cover' || fit === 'contain') {
      skala = fit === 'cover' ? Math.max(vr.width / vw, vr.height / vh) : Math.min(vr.width / vw, vr.height / vh);
      sx = sy = skala;
      ox = (vr.width - vw * skala) / 2;
      oy = (vr.height - vh * skala) / 2;
    } else {
      sx = vr.width / vw; sy = vr.height / vh;
    }
    var r = rahmen && rahmen.getBoundingClientRect();
    if (!r || !r.width) {
      return { x: vw * 0.1, y: vh * 0.3, b: vw * 0.8, h: vh * 0.4 };
    }
    // etwas Luft um den Rahmen, falls das Datum knapp danebenliegt
    var luft = 0.08;
    var x = (r.left - vr.left - ox) / sx, y = (r.top - vr.top - oy) / sy;
    var b = r.width / sx, h = r.height / sy;
    x -= b * luft; y -= h * luft; b *= 1 + 2 * luft; h *= 1 + 2 * luft;
    x = Math.max(0, x); y = Math.max(0, y);
    b = Math.min(vw - x, b); h = Math.min(vh - y, h);
    return { x: x, y: y, b: b, h: h };
  }

  function otsu(hist, gesamt) {
    var summe = 0, i;
    for (i = 0; i < 256; i++) summe += i * hist[i];
    var sB = 0, wB = 0, best = 0, schwelle = 127;
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      var wF = gesamt - wB; if (!wF) break;
      sB += i * hist[i];
      var mB = sB / wB, mF = (summe - sB) / wF;
      var zwischen = wB * wF * (mB - mF) * (mB - mF);
      if (zwischen > best) { best = zwischen; schwelle = i; }
    }
    return schwelle;
  }

  /* Schließen (erst ausdehnen, dann schrumpfen) der schwarzen Flächen:
   * Lücken zwischen den Punkten eines Tintenstrahl-Aufdrucks laufen zu,
   * ohne dass die Ziffern dabei dicker werden. */
  function schliessen(schwarz, b, h, r) {
    function schritt(ein, dehnen) {
      var tmp = new Uint8Array(ein.length), aus = new Uint8Array(ein.length), x, y, k, v;
      for (y = 0; y < h; y++) for (x = 0; x < b; x++) {
        v = dehnen ? 0 : 1;
        for (k = -r; k <= r; k++) {
          var xx = x + k; if (xx < 0 || xx >= b) continue;
          if (dehnen ? ein[y * b + xx] : !ein[y * b + xx]) { v = dehnen ? 1 : 0; break; }
        }
        tmp[y * b + x] = v;
      }
      for (y = 0; y < h; y++) for (x = 0; x < b; x++) {
        v = dehnen ? 0 : 1;
        for (k = -r; k <= r; k++) {
          var yy = y + k; if (yy < 0 || yy >= h) continue;
          if (dehnen ? tmp[yy * b + x] : !tmp[yy * b + x]) { v = dehnen ? 1 : 0; break; }
        }
        aus[y * b + x] = v;
      }
      return aus;
    }
    return schritt(schritt(schwarz, true), false);
  }

  /* Schneidet aus, vergrößert, macht schwarz/weiß. weich = Punkte verbinden
   * (Stärke 1 oder 2, je nach Punktabstand). */
  function aufbereiten(video, rahmen, weich) {
    var a = rahmenImVideo(video, rahmen);
    if (!a || a.b < 10 || a.h < 10) return null;
    // Zielhöhe ~ 220 px: genug für Tesseract, nicht zu langsam
    return aufbereitenAus(video, a, Math.max(1, Math.min(3, 220 / a.h)), weich);
  }

  function aufbereitenAus(quelle, a, faktor, weich) {
    var c = document.createElement('canvas');
    c.width = Math.round(a.b * faktor);
    c.height = Math.round(a.h * faktor);
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(quelle, a.x, a.y, a.b, a.h, 0, 0, c.width, c.height);

    var bild = ctx.getImageData(0, 0, c.width, c.height), d = bild.data, n = d.length / 4;
    var grau = new Uint8ClampedArray(n), hist = new Array(256).fill(0), i, g;
    var min = 255, max = 0;
    for (i = 0; i < n; i++) {
      g = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) | 0;
      grau[i] = g; if (g < min) min = g; if (g > max) max = g;
    }
    var spanne = Math.max(1, max - min);
    for (i = 0; i < n; i++) { g = ((grau[i] - min) * 255 / spanne) | 0; grau[i] = g; hist[g]++; }
    var s = otsu(hist, n);
    var dunkel = 0;
    for (i = 0; i < n; i++) if (grau[i] <= s) dunkel++;
    var umdrehen = dunkel > n / 2;   // mehr dunkel als hell → heller Text auf dunklem Grund
    var maske = new Uint8Array(n);
    for (i = 0; i < n; i++) maske[i] = (umdrehen ? grau[i] > s : grau[i] <= s) ? 1 : 0;
    if (weich) maske = schliessen(maske, c.width, c.height, Math.max(1, Math.round(Math.min(c.height, 220) / 110)) * weich);
    for (i = 0; i < n; i++) {
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = maske[i] ? 0 : 255;
      d[i * 4 + 3] = 255;
    }
    ctx.putImageData(bild, 0, 0);
    return c;
  }

  // ------------------------------------------------------------ PaddleOCR
  /* Farbiger Ausschnitt für PaddleOCR. weich=1: über halbe Auflösung
   * gezeichnet, das verbindet die Punkte von Tintenstrahl-Aufdrucken. */
  function ausschnitt(quelle, a, maxSeite, weich) {
    var faktor = Math.min(2.5, maxSeite / Math.max(a.b, a.h));
    var b = Math.max(32, Math.round(a.b * faktor)), h = Math.max(32, Math.round(a.h * faktor));
    var c = document.createElement('canvas');
    c.width = b; c.height = h;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (weich) {
      var k = document.createElement('canvas');
      k.width = Math.max(16, Math.round(b / 2)); k.height = Math.max(16, Math.round(h / 2));
      k.getContext('2d').drawImage(quelle, a.x, a.y, a.b, a.h, 0, 0, k.width, k.height);
      ctx.drawImage(k, 0, 0, b, h);
    } else {
      ctx.drawImage(quelle, a.x, a.y, a.b, a.h, 0, 0, b, h);
    }
    return c;
  }

  /* Liest alle Textzeilen und wertet jede für sich und alle zusammen aus.
   * Sicher gelesene Zeilen (mean = Zuversicht des Modells) zählen mehr. */
  async function paddleLesen(canvas) {
    var r = await paddle.ocr(canvas);
    var zeilen = (r && r.src) || [];
    var funde = [], gesehen = {};
    function sammle(text, zuversicht) {
      ausText(text).forEach(function (f) {
        if (zuversicht >= 0.85) f.gewicht = f.gewicht * 1.5;
        var alt = gesehen[f.datum];
        if (!alt || alt.gewicht < f.gewicht) gesehen[f.datum] = f;
      });
    }
    zeilen.forEach(function (z) { sammle(z.text, z.mean); });
    // Datum über zwei Textblöcke verteilt (z. B. "14.11." und "2027")
    sammle(zeilen.map(function (z) { return z.text; }).join(' '), 0);
    for (var d in gesehen) funde.push(gesehen[d]);
    funde.text = zeilen.map(function (z) { return z.text; }).join(' ').replace(/\s+/g, ' ').trim();
    return funde;
  }

  // ------------------------------------------------------------ Ein Leseversuch
  /* Liest einmal und gibt die Funde zurück (leer, wenn nichts). */
  async function lesen(video, rahmen) {
    if (motor === 'paddle') {
      if (!paddle || laeuft || !video) return [];
      laeuft = true;
      try {
        var a = rahmenImVideo(video, rahmen);
        if (!a || a.b < 10 || a.h < 10) return [];
        return await paddleLesen(ausschnitt(video, a, 960, (modusZaehler++) % 2));
      } catch (e) {
        return [];
      } finally {
        laeuft = false;
      }
    }
    if (!worker || laeuft || !video) return [];
    laeuft = true;
    try {
      // Reihum: normal / Punkte schwach verbinden / Punkte stark verbinden,
      // jeweils als eine Zeile und als verstreuter Text gelesen.
      var runde = modusZaehler++;
      var weich = runde % 3;
      var psm = Math.floor(runde / 3) % 2 === 0 ? '7' : '11';
      var c = aufbereiten(video, rahmen, weich);
      if (!c) return [];
      await worker.setParameters({ tessedit_pageseg_mode: psm });
      var r = await worker.recognize(c);
      var text = (r && r.data && r.data.text) || '';
      var funde = ausText(text);
      funde.text = text.replace(/\s+/g, ' ').trim();   // für die Anzeige "Gelesen: …"
      return funde;
    } catch (e) {
      return [];
    } finally {
      laeuft = false;
    }
  }

  /* Ein Foto (aus der Kamera-App) komplett auswerten. Fotos sind schärfer
   * als das Videobild, weil die Kamera-App scharfstellt und nah ran kann
   * (Makro). Gelesen wird in mehreren Varianten; Ergebnis: bestes Datum
   * oder null. */
  async function lesenFoto(datei) {
    if (!(await bereit())) return null;
    while (laeuft) await new Promise(function (r) { setTimeout(r, 80); });
    laeuft = true;
    if (motor === 'paddle') {
      try {
        var foto = await createImageBitmap(datei);
        var fb = foto.width, fh = foto.height;
        // Ganzes Foto, dann die Mitte (Datum oft klein), jeweils normal und weich
        var mitte = { x: fb * 0.15, y: fh * 0.2, b: fb * 0.7, h: fh * 0.6 };
        var teile = [[{ x: 0, y: 0, b: fb, h: fh }, 1280, 0], [mitte, 1280, 0], [mitte, 1280, 1], [{ x: 0, y: 0, b: fb, h: fh }, 1600, 1]];
        var stimme = new Abstimmung(), bestes = null, bestGewicht = 0;
        for (var i = 0; i < teile.length; i++) {
          var funde = await paddleLesen(ausschnitt(foto, teile[i][0], teile[i][1], teile[i][2]));
          funde.forEach(function (f) { if (f.gewicht > bestGewicht) { bestGewicht = f.gewicht; bestes = f.datum; } });
          var sicher = stimme.hinzu(funde);
          if (sicher) { bestes = sicher; break; }
          if (bestGewicht >= 3) break;   // vierstelliges Jahr, sicher gelesen
        }
        if (foto.close) foto.close();
        return bestes;
      } catch (e) {
        return null;
      } finally {
        laeuft = false;
      }
    }
    try {
      var bild = await createImageBitmap(datei);
      var b = bild.width, h = bild.height;
      // Auf ~1600 px Breite bringen: groß genug für kleine Ziffern
      var faktor = Math.min(1, 1600 / Math.max(b, h));
      var a = { x: 0, y: 0, b: b, h: h };
      var abstimmung = new Abstimmung();
      var varianten = [[0, '11'], [1, '11'], [2, '11'], [0, '6']];
      var ergebnis = null, texte = [];
      for (var i = 0; i < varianten.length && !ergebnis; i++) {
        var c = aufbereitenAus(bild, a, faktor, varianten[i][0]);
        await worker.setParameters({ tessedit_pageseg_mode: varianten[i][1] });
        var r = await worker.recognize(c);
        var text = (r && r.data && r.data.text) || '';
        texte.push(text);
        var funde = ausText(text);
        // Bei einem Foto genügt ein Fund mit vierstelligem Jahr oder zwei gleiche
        funde.forEach(function (f) { f.gewicht = Math.max(f.gewicht, 1); });
        ergebnis = abstimmung.hinzu(funde);
        if (!ergebnis && funde.length && i === varianten.length - 1) ergebnis = funde[0].datum;
      }
      if (bild.close) bild.close();
      return ergebnis;
    } catch (e) {
      return null;
    } finally {
      laeuft = false;
    }
  }

  /* Ganzen Text eines Fotos lesen, z. B. die Zutatenliste für den
   * Schutzcheck. Ergebnis: { text, mean } (mean = mittlere Zuversicht 0–1,
   * die schwächste Zeile zählt doppelt) oder null. Die Bewertung macht die
   * Sicherheitsengine; eine unsichere Erkennung macht sie strenger. */
  async function lesenText(datei) {
    if (!(await bereit())) return null;
    while (laeuft) await new Promise(function (r) { setTimeout(r, 80); });
    laeuft = true;
    try {
      var bild = await createImageBitmap(datei);
      var ganz = { x: 0, y: 0, b: bild.width, h: bild.height };
      var text = '', mean = 0;
      if (motor === 'paddle') {
        var r = await paddle.ocr(ausschnitt(bild, ganz, 1600, 0));
        var zeilen = ((r && r.src) || []).filter(function (z) { return z.text && z.text.trim(); });
        text = zeilen.map(function (z) { return z.text; }).join('\n');
        if (zeilen.length) {
          var summe = 0, min = 1;
          zeilen.forEach(function (z) { summe += z.mean; min = Math.min(min, z.mean); });
          mean = (summe + min) / (zeilen.length + 1);
        }
      } else {
        await worker.setParameters({ tessedit_pageseg_mode: '6' });
        var t = await worker.recognize(aufbereitenAus(bild, ganz, Math.min(1, 1600 / Math.max(ganz.b, ganz.h)), 0));
        text = (t && t.data && t.data.text) || '';
        mean = ((t && t.data && t.data.confidence) || 0) / 100;
      }
      if (bild.close) bild.close();
      text = text.trim();
      return text ? { text: text, mean: mean } : null;
    } catch (e) {
      return null;
    } finally {
      laeuft = false;
    }
  }

  /* Datum beim Eintippen formatieren. Die Zahlentastatur des iPhones hat
   * keinen Punkt – deshalb werden die Punkte selbst gesetzt:
   * 14112027 → 14.11.2027, 141127 → 14.11.2027, 112027 → 11.2027 */
  function feldFormatieren(feld) {
    if (!feld || feld.dataset.mhdFormat) return;
    feld.dataset.mhdFormat = '1';
    feld.addEventListener('input', function (e) {
      if (e.inputType && e.inputType.indexOf('delete') === 0) return;
      var z = feld.value.replace(/\D/g, '').slice(0, 8);
      var v = z.length > 4 ? z.slice(0, 2) + '.' + z.slice(2, 4) + '.' + z.slice(4)
            : z.length > 2 ? z.slice(0, 2) + '.' + z.slice(2) : z;
      if (v !== feld.value) feld.value = v;
    });
    feld.addEventListener('blur', function () {
      var z = feld.value.replace(/\D/g, '');
      if (!z) return;
      var t, m, j;
      if (z.length === 8) { t = +z.slice(0, 2); m = +z.slice(2, 4); j = +z.slice(4); }
      else if (z.length === 6) {
        t = +z.slice(0, 2); m = +z.slice(2, 4); j = 2000 + +z.slice(4);
        if (m < 1 || m > 12) {
          // MMJJJJ (nur Monat und Jahr), z. B. 112027
          var mo = +z.slice(0, 2), jj = +z.slice(2);
          if (mo >= 1 && mo <= 12 && jj >= 2000) { feld.value = zwei(mo) + '.' + jj; return; }
        }
      } else if (z.length === 4) {
        // MMJJ, z. B. 1127 → 11.2027
        var mo4 = +z.slice(0, 2);
        if (mo4 >= 1 && mo4 <= 12) feld.value = zwei(mo4) + '.' + (2000 + +z.slice(2));
        return;
      } else return;
      if (m >= 1 && m <= 12 && t >= 1 && t <= 31) feld.value = zwei(t) + '.' + zwei(m) + '.' + j;
    });
  }

  // ------------------------------------------------------------ Abstimmung
  function Abstimmung() { this.stimmen = {}; this.versuche = 0; }
  Abstimmung.prototype.hinzu = function (funde) {
    this.versuche++;
    for (var i = 0; i < funde.length; i++) {
      var f = funde[i];
      this.stimmen[f.datum] = (this.stimmen[f.datum] || 0) + f.gewicht;
    }
    var bestes = null, punkte = 0;
    for (var datum in this.stimmen) {
      if (this.stimmen[datum] > punkte) { punkte = this.stimmen[datum]; bestes = datum; }
    }
    // Volles Datum: 2 Punkte. Monat/Jahr: höhere Hürde, da leichter verwechselbar.
    var noetig = bestes && bestes.length === 7 ? 2.5 : 2;
    return punkte >= noetig ? bestes : null;
  };

  global.MHDScan = {
    bereit: bereit,
    lesen: lesen,
    ausText: ausText,
    lesenFoto: lesenFoto,
    lesenText: lesenText,
    imRahmen: imRahmen,
    alsIso: alsIso,
    jahrErgaenzt: function (datum) { return !!jahrErgaenzt[datum]; },
    ocrKorrektur: ocrKorrektur,
    feldFormatieren: feldFormatieren,
    zustand: function () { return zustand; },
    motor: function () { return motor; },
    Abstimmung: Abstimmung,
    verfuegbar: function () { return !fehlt; }
  };
})(window);
