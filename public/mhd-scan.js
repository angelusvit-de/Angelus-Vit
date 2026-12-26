/* Angelus Vit – Erkennung des Mindesthaltbarkeitsdatums im Kamerabild.
 *
 * Wird von der App (index.html) und der geführten Erfassung (erfassen.html)
 * gemeinsam genutzt. Warum die frühere Erkennung oft scheiterte und was hier
 * anders ist:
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
  var worker = null, ladend = null, fehlt = false, laeuft = false, modusZaehler = 0;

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

  function bereit() {
    if (worker) return Promise.resolve(true);
    if (fehlt) return Promise.resolve(false);
    if (ladend) return ladend;
    ladend = ladeSkript().then(function () {
      return global.Tesseract.createWorker('eng');
    }).then(function (w) {
      worker = w;
      return w.setParameters({
        tessedit_char_whitelist: '0123456789./-, ',
        preserve_interword_spaces: '1'
      });
    }).then(function () { return true; })
      .catch(function () { fehlt = true; return false; });
    return ladend;
  }

  // ------------------------------------------------------------ Datum im Text
  function plausibel(t, m, j) {
    if (m < 1 || m > 12 || t < 1 || t > 31) return false;
    var d = new Date(j, m - 1, t);
    if (d.getFullYear() !== j || d.getMonth() !== m - 1 || d.getDate() !== t) return false;
    var heute = new Date(); heute.setHours(0, 0, 0, 0);
    var grenze = new Date(); grenze.setFullYear(grenze.getFullYear() + 6);
    return d >= new Date(heute.getTime() - 86400000 * 90) && d <= grenze;
  }

  function zwei(n) { return String(n).padStart(2, '0'); }

  /* Liefert Funde als { datum: 'TT.MM.JJJJ' | 'MM.JJJJ', gewicht }. */
  function ausText(roh) {
    var text = String(roh || '').replace(/,/g, '.');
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
      re = /(?:^|[^\d.\/\-])(\d{1,2})\s?[.\/\-]\s?(20\d{2}|\d{2})(?![\d.\/\-])/g;
      while ((m = re.exec(text)) !== null) {
        var mo3 = +m[1], j3 = +m[2];
        if (j3 < 100) j3 += 2000;
        var letzter = new Date(j3, mo3, 0).getDate();
        if (mo3 >= 1 && mo3 <= 12 && plausibel(letzter, mo3, j3)) {
          funde.push({ datum: zwei(mo3) + '.' + j3, gewicht: m[2].length === 4 ? 1 : 0.5 });
        }
      }
    }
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
    var faktor = Math.max(1, Math.min(3, 220 / a.h));
    var c = document.createElement('canvas');
    c.width = Math.round(a.b * faktor);
    c.height = Math.round(a.h * faktor);
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, a.x, a.y, a.b, a.h, 0, 0, c.width, c.height);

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
    if (weich) maske = schliessen(maske, c.width, c.height, Math.max(1, Math.round(c.height / 110)) * weich);
    for (i = 0; i < n; i++) {
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = maske[i] ? 0 : 255;
      d[i * 4 + 3] = 255;
    }
    ctx.putImageData(bild, 0, 0);
    return c;
  }

  // ------------------------------------------------------------ Ein Leseversuch
  /* Liest einmal und gibt die Funde zurück (leer, wenn nichts). */
  async function lesen(video, rahmen) {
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
      return ausText((r && r.data && r.data.text) || '');
    } catch (e) {
      return [];
    } finally {
      laeuft = false;
    }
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
    Abstimmung: Abstimmung,
    verfuegbar: function () { return !fehlt; }
  };
})(window);
