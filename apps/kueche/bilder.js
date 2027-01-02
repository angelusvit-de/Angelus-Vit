/* Angelus Vit Küche – Bilder auf dem Gerät: verkleinern, ablegen, groß ansehen,
 * teilen. Genutzt von Lieferscheinen und Reklamationen.
 *
 * Fotos werden vor dem Speichern verkleinert (lange Seite höchstens 2000 px,
 * JPEG) und dabei neu gezeichnet, so dass keine Standortdaten (EXIF) im Bild
 * bleiben. Gespeichert wird in IndexedDB dieses Geräts – kein Upload, keine KI,
 * keine Texterkennung.
 */
(function (global) {
  'use strict';

  var MAX_SEITE = 2000;
  var JPEG_QUALITAET = 0.85;

  // ------------------------------------------------------------ Ablage (IndexedDB)
  /* Eine Datenbank mit einer Ablage, Schlüssel id, Zeitstempel zeit. */
  function ablage(DB_NAME, STORE) {
    function oeffnen() {
      return new Promise(function (ok, fehler) {
        if (!global.indexedDB) return fehler(new Error('Dieses Gerät kann keine Bilder dauerhaft speichern.'));
        var r = indexedDB.open(DB_NAME, 1);
        r.onupgradeneeded = function () {
          var s = r.result.createObjectStore(STORE, { keyPath: 'id' });
          s.createIndex('zeit', 'zeit');
        };
        r.onsuccess = function () { ok(r.result); };
        r.onerror = function () { fehler(r.error); };
        r.onblocked = function () { fehler(new Error('Speicher ist gerade belegt. Bitte die App einmal neu öffnen.')); };
      });
    }
    function vorgang(modus, arbeit) {
      return oeffnen().then(function (db) {
        return new Promise(function (ok, fehler) {
          var tx = db.transaction(STORE, modus);
          var ergebnis;
          var r = arbeit(tx.objectStore(STORE));
          if (r) r.onsuccess = function () { ergebnis = r.result; };
          tx.oncomplete = function () { db.close(); ok(ergebnis); };
          tx.onerror = function () { db.close(); fehler(tx.error || (r && r.error)); };
          tx.onabort = function () { db.close(); fehler(tx.error || new Error('Speichern abgebrochen.')); };
        });
      });
    }
    function alle() {
      return vorgang('readonly', function (s) { return s.getAll(); }).then(function (l) {
        return (l || []).sort(function (a, b) { return a.zeit < b.zeit ? 1 : -1; });
      });
    }
    function holen(id) { return vorgang('readonly', function (s) { return s.get(id); }); }
    function ablegen(eintrag) {
      // Dauerhaften Speicher anfragen, damit der Browser die Bilder nicht von
      // sich aus aufräumt (die Antwort ändert nichts am Speichern selbst)
      if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (x) {} }
      return vorgang('readwrite', function (s) { return s.put(eintrag); });
    }
    function entfernen(id) { return vorgang('readwrite', function (s) { return s.delete(id); }); }
    function allesLoeschen() {
      return new Promise(function (ok) {
        if (!global.indexedDB) return ok();
        var r = indexedDB.deleteDatabase(DB_NAME);
        r.onsuccess = r.onerror = r.onblocked = function () { ok(); };
      });
    }
    return { alle: alle, holen: holen, ablegen: ablegen, entfernen: entfernen, allesLoeschen: allesLoeschen };
  }

  // ------------------------------------------------------------ Bild
  function bildLaden(datei) {
    if (global.createImageBitmap) {
      return createImageBitmap(datei, { imageOrientation: 'from-image' }).catch(function () { return imgLaden(datei); });
    }
    return imgLaden(datei);
  }
  function imgLaden(datei) {
    return new Promise(function (ok, fehler) {
      var url = URL.createObjectURL(datei);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); ok(img); };
      img.onerror = function () { URL.revokeObjectURL(url); fehler(new Error('Das Bild ließ sich nicht öffnen.')); };
      img.src = url;
    });
  }
  /* Verkleinern und neu zeichnen: lange Seite höchstens 2000 px, JPEG.
   * Das neue Bild enthält keine Metadaten (keine Standortdaten). */
  function verkleinern(datei) {
    return bildLaden(datei).then(function (bild) {
      var w = bild.width, hgt = bild.height;
      var f = Math.min(1, MAX_SEITE / Math.max(w, hgt));
      var c = document.createElement('canvas');
      c.width = Math.round(w * f); c.height = Math.round(hgt * f);
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';   // Hintergrund für transparente Bilder (kein Farb-Token: Bildinhalt, keine Oberfläche)
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bild, 0, 0, c.width, c.height);
      if (bild.close) bild.close();
      return new Promise(function (ok, fehler) {
        c.toBlob(function (blob) {
          if (!blob) return fehler(new Error('Das Bild ließ sich nicht verkleinern.'));
          ok({ blob: blob, breite: c.width, hoehe: c.height });
        }, 'image/jpeg', JPEG_QUALITAET);
      });
    });
  }

  /* Über das Gerät teilen; geht das nicht, herunterladen. */
  function teilen(dateien, titel) {
    if (navigator.canShare && navigator.share && navigator.canShare({ files: dateien })) {
      return navigator.share({ files: dateien, title: titel });
    }
    dateien.forEach(function (d) {
      var url = URL.createObjectURL(d);
      var a = document.createElement('a');
      a.href = url; a.download = d.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    });
    return Promise.resolve();
  }

  // ------------------------------------------------------------ Große Ansicht
  /* Eigener Zoom: In der App ist das Zoomen gesperrt (basis.js). Hier geht es
   * mit zwei Fingern, Doppeltipp oder den Knöpfen; verschieben mit einem
   * Finger. */
  function betrachter(urls, start, name) {
    var index = start, skala = 1, x = 0, y = 0;
    var b = document.createElement('div');
    b.className = 'ls-betrachter';
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-modal', 'true');
    b.setAttribute('aria-label', name || 'Bild groß');
    b.innerHTML = '<div class="ls-b-leiste"><span id="ls-b-seite"></span>' +
      '<button type="button" class="ls-b-knopf" id="ls-b-zu">Schließen</button></div>' +
      '<div class="ls-b-flaeche" id="ls-b-flaeche"><img id="ls-b-bild" alt=""></div>' +
      '<div class="ls-b-leiste unten">' +
      '<button type="button" class="ls-b-knopf" id="ls-b-weniger" aria-label="Verkleinern">−</button>' +
      '<button type="button" class="ls-b-knopf" id="ls-b-passend">Ganze Seite</button>' +
      '<button type="button" class="ls-b-knopf" id="ls-b-mehr" aria-label="Vergrößern">+</button>' +
      (urls.length > 1 ? '<button type="button" class="ls-b-knopf" id="ls-b-zurueck" aria-label="Vorherige Seite">‹</button>' +
        '<button type="button" class="ls-b-knopf" id="ls-b-vor" aria-label="Nächste Seite">›</button>' : '') +
      '</div>';
    document.body.appendChild(b);
    var bild = b.querySelector('#ls-b-bild'), flaeche = b.querySelector('#ls-b-flaeche');

    function zeigen() {
      bild.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + skala + ')';
    }
    function seite(i) {
      index = (i + urls.length) % urls.length;
      bild.src = urls[index]; bild.alt = 'Seite ' + (index + 1);
      b.querySelector('#ls-b-seite').textContent = 'Seite ' + (index + 1) + ' von ' + urls.length;
      skala = 1; x = 0; y = 0; zeigen();
    }
    function zoom(f) { skala = Math.min(6, Math.max(1, skala * f)); if (skala === 1) { x = 0; y = 0; } zeigen(); }

    var zeiger = {}, startAbstand = 0, startSkala = 1, letzt = null, letzterTipp = 0;
    flaeche.addEventListener('pointerdown', function (ev) {
      flaeche.setPointerCapture(ev.pointerId);
      zeiger[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(zeiger);
      if (ids.length === 2) {
        var a = zeiger[ids[0]], c = zeiger[ids[1]];
        startAbstand = Math.hypot(a.x - c.x, a.y - c.y); startSkala = skala;
      } else {
        letzt = { x: ev.clientX, y: ev.clientY };
        var jetzt = Date.now();
        if (jetzt - letzterTipp < 300) { skala = skala > 1 ? 1 : 2.5; x = 0; y = 0; zeigen(); }
        letzterTipp = jetzt;
      }
    });
    flaeche.addEventListener('pointermove', function (ev) {
      if (!zeiger[ev.pointerId]) return;
      zeiger[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(zeiger);
      if (ids.length === 2 && startAbstand) {
        var a = zeiger[ids[0]], c = zeiger[ids[1]];
        skala = Math.min(6, Math.max(1, startSkala * Math.hypot(a.x - c.x, a.y - c.y) / startAbstand));
        zeigen();
      } else if (ids.length === 1 && letzt && skala > 1) {
        x += ev.clientX - letzt.x; y += ev.clientY - letzt.y;
        letzt = { x: ev.clientX, y: ev.clientY };
        zeigen();
      }
    });
    function los(ev) {
      delete zeiger[ev.pointerId];
      if (Object.keys(zeiger).length < 2) startAbstand = 0;
      letzt = null;
    }
    flaeche.addEventListener('pointerup', los);
    flaeche.addEventListener('pointercancel', los);
    flaeche.addEventListener('wheel', function (ev) { ev.preventDefault(); zoom(ev.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });

    function schliessen() { document.removeEventListener('keydown', taste); b.remove(); }
    function taste(ev) {
      if (ev.key === 'Escape') schliessen();
      else if (ev.key === '+' || ev.key === '=') zoom(1.4);
      else if (ev.key === '-') zoom(1 / 1.4);
    }
    document.addEventListener('keydown', taste);
    b.querySelector('#ls-b-zu').onclick = schliessen;
    b.querySelector('#ls-b-mehr').onclick = function () { zoom(1.4); };
    b.querySelector('#ls-b-weniger').onclick = function () { zoom(1 / 1.4); };
    b.querySelector('#ls-b-passend').onclick = function () { skala = 1; x = 0; y = 0; zeigen(); };
    var vor = b.querySelector('#ls-b-vor'), zur = b.querySelector('#ls-b-zurueck');
    if (vor) vor.onclick = function () { seite(index + 1); };
    if (zur) zur.onclick = function () { seite(index - 1); };
    seite(index);
    b.querySelector('#ls-b-zu').focus();
  }

  global.Bilder = { ablage: ablage, verkleinern: verkleinern, teilen: teilen, betrachter: betrachter };
})(window);
