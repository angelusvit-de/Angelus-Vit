/* Angelus Vit Küche – Fotos zu Reklamationen: aufnehmen, verkleinern, ablegen.
 *
 * Ein Foto wird sofort nach der Aufnahme gespeichert und zurückgelesen. Wird
 * die Meldung verworfen, wird es wieder gelöscht. Verkleinern (ohne
 * Standortdaten) und Ablage: bilder.js.
 */
(function (global) {
  'use strict';

  var HOECHSTENS = 3;
  var ablage = Bilder.ablage('angelusvit-reklamationen', 'fotos');

  function speichern(datei) {
    return Bilder.verkleinern(datei).then(function (b) {
      var e = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), zeit: new Date().toISOString(),
                blob: b.blob, breite: b.breite, hoehe: b.hoehe };
      return ablage.ablegen(e).then(function () { return ablage.holen(e.id); }).then(function (zurueck) {
        if (!zurueck || !zurueck.blob) throw new Error('Das Foto ließ sich nach dem Speichern nicht wiederfinden.');
        return zurueck;
      });
    });
  }
  function fehlerText(err) {
    return err && (err.name === 'QuotaExceededError' || /quota/i.test(String(err.message)))
      ? 'Das Foto wurde nicht gespeichert. Der Speicher auf diesem Gerät ist voll.'
      : 'Das Foto wurde nicht gespeichert. ' + ((err && err.message) || 'Bitte noch einmal versuchen.');
  }
  function loeschen(ids) {
    return Promise.all((ids || []).map(function (id) { return ablage.entfernen(id).catch(function () {}); }));
  }
  /* Fotos abgebrochener Meldungen entfernen (älter als ein Tag, nirgends verwendet) */
  function aufraeumen(benutzt) {
    return ablage.alle().then(function (l) {
      var grenze = new Date(Date.now() - 86400000).toISOString();
      return loeschen(l.filter(function (f) { return f.zeit < grenze && benutzt.indexOf(f.id) === -1; }).map(function (f) { return f.id; }));
    }).catch(function () {});
  }

  /* Aufnahme-Feld. Kamera und Auswahl öffnen sich nur nach ausdrücklichem Tippen. */
  function feld(ziel) {
    var fotos = [], laeuft = false;      // { id, url }
    ziel.innerHTML = '<div class="foto-liste"></div><div class="foto-knoepfe">' +
      '<button type="button" class="foto-auf">Foto aufnehmen</button><button type="button" class="foto-wahl">Bild wählen</button></div>' +
      '<input type="file" class="foto-kamera" accept="image/*" capture="environment" hidden><input type="file" class="foto-datei" accept="image/*" hidden>' +
      '<p class="menge-fehler" role="alert"></p>';
    function q(k) { return ziel.querySelector(k); }
    function zeichnen() {
      q('.foto-liste').innerHTML = fotos.map(function (f, i) {
        return '<figure><img src="' + f.url + '" alt="Foto ' + (i + 1) + '"><button type="button" data-foto-weg="' + i + '">Entfernen</button></figure>';
      }).join('');
      q('.foto-knoepfe').hidden = fotos.length >= HOECHSTENS;
      ziel.querySelectorAll('[data-foto-weg]').forEach(function (b) {
        b.onclick = function () {
          var f = fotos.splice(+b.dataset.fotoWeg, 1)[0];
          URL.revokeObjectURL(f.url);
          loeschen([f.id]);
          zeichnen();
        };
      });
    }
    function gewaehlt(ev) {
      var datei = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!datei || laeuft || fotos.length >= HOECHSTENS) return;
      laeuft = true;
      q('.menge-fehler').textContent = 'Foto wird gespeichert …';
      speichern(datei).then(function (f) {
        if (!ziel.isConnected) return loeschen([f.id]);   // inzwischen verworfen
        fotos.push({ id: f.id, url: URL.createObjectURL(f.blob) });
        q('.menge-fehler').textContent = '';
        zeichnen();
      }).catch(function (err) { q('.menge-fehler').textContent = fehlerText(err); })
        .then(function () { laeuft = false; });
    }
    q('.foto-kamera').onchange = gewaehlt;
    q('.foto-datei').onchange = gewaehlt;
    q('.foto-auf').onclick = function () { q('.foto-kamera').click(); };
    q('.foto-wahl').onclick = function () { q('.foto-datei').click(); };
    return {
      ids: function () { return fotos.map(function (f) { return f.id; }); },
      laeuft: function () { return laeuft; },
      // behalten: die Fotos gehören jetzt zu einer gespeicherten Meldung
      schliessen: function (behalten) {
        fotos.forEach(function (f) { URL.revokeObjectURL(f.url); });
        if (!behalten) loeschen(fotos.map(function (f) { return f.id; }));
        fotos = [];
      }
    };
  }

  global.Fotos = { feld: feld, holen: ablage.holen, aufraeumen: aufraeumen, allesLoeschen: ablage.allesLoeschen };
})(window);
