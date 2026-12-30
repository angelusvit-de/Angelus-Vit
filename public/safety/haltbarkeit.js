/* Angelus Vit – frühe MHD-Warnung für Risikopatienten ("Bald verbrauchen")
 *
 * Leicht verderbliche Ware soll deutlich vor Ablauf des MHD verbraucht
 * werden, weil sich Listerien auch im Kühlschrank vermehren. Dieses Modul
 * berechnet nur einen eigenen, ruhigen Hinweis. Es verändert weder die Ampel
 * noch den Regelkatalog.
 *
 * Reine Logik: keine Oberfläche, kein Speicher, kein Netz. Alle Zahlen und
 * Wortlisten stehen in haltbarkeit.json (Status: Platzhalter, fachlich
 * ungeprüft). Gerechnet wird mit dem lokalen Kalenderdatum, nicht mit UTC.
 *
 * Grundsätze:
 * - Rückruf, abgelaufenes Datum oder Ampel Rot: nie "bald essen". Dort gilt
 *   nur die bestehende Warnung. Früh gegessen heißt nicht sicher.
 * - Gruppe "unklar": nicht raten, sondern am Produkt fragen.
 * - Öffnen verkürzt höchstens, verlängert nie: es zählt das frühere Datum.
 *
 * Läuft im Browser (window.Haltbarkeit) und in Node-Tests (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Haltbarkeit = factory();
})(this, function () {
  'use strict';

  var TAG_MS = 86400000;

  // ------------------------------------------------------------ Datum
  function tag(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function plusTage(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function differenzTage(von, bis) { return Math.round((tag(bis) - tag(von)) / TAG_MS); }
  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* MHD eines Produkts als lokales Datum. Nur Monat und Jahr: gilt bis zum
   * letzten Tag des Monats. Akzeptiert mhdIso (JJJJ-MM-TT, JJJJ-MM) und mhd
   * (TT.MM.JJJJ, MM.JJJJ). Ohne gültiges Datum: null. */
  function mhdDatum(p) {
    var s = String((p && (p.mhdIso || p.mhd)) || '').trim();
    var m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return gueltig(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{4})-(\d{2})$/.exec(s))) return monatsende(+m[1], +m[2]);
    if ((m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s))) return gueltig(+m[3], +m[2], +m[1]);
    if ((m = /^(\d{2})\.(\d{4})$/.exec(s))) return monatsende(+m[2], +m[1]);
    return null;
  }
  function gueltig(j, mo, t) {
    var d = new Date(j, mo - 1, t);
    return d.getMonth() === mo - 1 && d.getDate() === t ? d : null;
  }
  function monatsende(j, mo) {
    if (mo < 1 || mo > 12) return null;
    return new Date(j, mo, 0);
  }
  function lokalesDatum(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? gueltig(+m[1], +m[2], +m[3]) : null;
  }

  // ------------------------------------------------------------ Gruppe
  function enthaeltWort(text, wort) {
    // Kurze Wörter (z. B. "öl", "tee") nur am Wortende, damit "Kölln" nicht
    // als Öl gilt, "Rapsöl" aber schon.
    if (wort.length > 4) return text.indexOf(wort) !== -1;
    var re = new RegExp(wort.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&') + '(?![a-zäöüß])');
    return re.test(text);
  }
  function trifft(text, kategorien, woerter, kats) {
    return (woerter || []).some(function (w) { return enthaeltWort(text, w); }) ||
      (kats || []).some(function (k) { return kategorien.indexOf(k) !== -1; });
  }

  /* Gruppe eines neuen Produkts bestimmen.
   * fakten: { name, kategorien, warenart }. Ergebnis: 'kuehl' | 'haltbar' | 'unklar'.
   * Reihenfolge: Art der Ware (Küche) – sicher haltbar (Tiefkühl, H-Milch,
   * Konserve) – leicht verderblich – haltbar – sonst unklar. Treffen beide
   * zu, gilt das Strengere (kuehl). */
  function ermitteln(fakten, konfig) {
    var z = (konfig && konfig.zuordnung) || {};
    var f = fakten || {};
    if (f.warenart && z.warenart && z.warenart[f.warenart]) return z.warenart[f.warenart];
    var text = String(f.name || '').toLowerCase();
    var kategorien = (f.kategorien || []).map(function (k) { return String(k).toLowerCase(); });
    if (!text && !kategorien.length) return 'unklar';
    if (trifft(text, kategorien, z.haltbarSicherWoerter, z.haltbarSicherKategorien)) return 'haltbar';
    if (trifft(text, kategorien, z.kuehlWoerter, z.kuehlKategorien)) return 'kuehl';
    if (trifft(text, kategorien, z.haltbarWoerter, z.haltbarKategorien)) return 'haltbar';
    return 'unklar';
  }

  /* Gruppe eines gespeicherten Produkts. Ältere Produkte ohne Gruppe gelten
   * als "unklar" (es wird nicht nachträglich geraten). */
  function gruppe(p) {
    return p && (p.gruppe === 'kuehl' || p.gruppe === 'haltbar') ? p.gruppe : 'unklar';
  }

  // ------------------------------------------------------------ Bewertung
  /* Ergebnis:
   * { zeigen, art, frist (Date|null), tage, gruppe, fragen, ausgeschlossen }
   *   art: 'bald' (Frist naht) | 'geoeffnet' (seit dem Öffnen) |
   *        'ueberschritten' (Öffnungsfrist vorbei, MHD noch nicht) | null
   *   ausgeschlossen: 'rueckruf' | 'rot' | 'abgelaufen' | 'erledigt' | null */
  function bewerten(p, konfig, jetzt) {
    var heute = tag(jetzt || new Date());
    var g = gruppe(p);
    var aus = { zeigen: false, art: null, frist: null, tage: null, gruppe: g, fragen: false, ausgeschlossen: null };
    if (!p) return aus;

    // Bestehende Warnungen haben Vorrang – dort nie "bald essen"
    if (p.status === 'warn') { aus.ausgeschlossen = 'rueckruf'; return aus; }
    if (p.ampel === 'red') { aus.ausgeschlossen = 'rot'; return aus; }
    var mhd = mhdDatum(p);
    if (mhd && mhd < heute) { aus.ausgeschlossen = 'abgelaufen'; return aus; }
    if (p.verbraucht || p.erledigt || p.ausgesondert) { aus.ausgeschlossen = 'erledigt'; return aus; }

    if (g === 'unklar') { aus.fragen = true; return aus; }

    var fr = (konfig && konfig.fristen) || {};
    if (g === 'haltbar') {
      if (!mhd) return aus;
      var vorH = (fr.haltbar && fr.haltbar.tageVorMhd) || 0;
      if (differenzTage(heute, mhd) <= vorH) {
        aus.zeigen = true; aus.art = 'bald'; aus.frist = mhd; aus.tage = differenzTage(heute, mhd);
      }
      return aus;
    }

    // kuehl
    var vorK = (fr.kuehl && fr.kuehl.tageVorMhd) || 0;
    var nachAuf = (fr.kuehlGeoeffnet && fr.kuehlGeoeffnet.tageNachOeffnen) || 0;
    var auf = lokalesDatum(p.geoeffnet);
    var fristAuf = auf ? plusTage(auf, nachAuf) : null;
    // Es zählt das frühere Datum; Öffnen verlängert nie
    var frist = mhd && fristAuf ? (fristAuf < mhd ? fristAuf : mhd) : (mhd || fristAuf);
    if (!frist) return aus;

    if (fristAuf && fristAuf < heute) {
      aus.zeigen = true; aus.art = 'ueberschritten'; aus.frist = fristAuf; aus.tage = differenzTage(heute, fristAuf);
      return aus;
    }
    if (auf) {
      aus.zeigen = true; aus.art = 'geoeffnet'; aus.frist = frist; aus.tage = differenzTage(heute, frist);
      return aus;
    }
    if (differenzTage(heute, mhd) <= vorK) {
      aus.zeigen = true; aus.art = 'bald'; aus.frist = mhd; aus.tage = differenzTage(heute, mhd);
    }
    return aus;
  }

  // ------------------------------------------------------------ Texte
  function datumText(d) {
    return d ? String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' : '';
  }
  /* Ruhige Texte, kein Alarm. */
  function text(b) {
    if (!b || !b.zeigen) return '';
    var bis = b.tage <= 0 ? 'Am besten heute.' : b.tage === 1 ? 'Am besten bis morgen.' : 'Am besten bis ' + datumText(b.frist);
    if (b.art === 'ueberschritten') {
      return 'Seit dem Öffnen ist die empfohlene Frist vorbei. Im Zweifel nicht mehr essen.';
    }
    if (b.art === 'geoeffnet') return 'Geöffnet. Besser bald essen. ' + bis;
    if (b.gruppe === 'kuehl') return 'Leicht verderblich. Besser bald essen, nicht bis zum MHD warten. ' + bis;
    return 'MHD läuft ' + (b.tage <= 0 ? 'heute' : 'morgen') + ' ab. Bald verbrauchen.';
  }

  // ------------------------------------------------------------ Liste
  /* Produkte, die bald verbraucht werden sollten, nach Frist sortiert. */
  function baldVerbrauchen(produkte, konfig, jetzt) {
    return (produkte || []).map(function (p) { return { p: p, b: bewerten(p, konfig, jetzt) }; })
      .filter(function (x) { return x.b.zeigen; })
      .sort(function (a, b) { return a.b.frist - b.b.frist; });
  }

  // ------------------------------------------------------------ Laden (Browser)
  var geladen = null, versprechen = null;
  function laden(url) {
    if (!versprechen && typeof fetch === 'function') {
      versprechen = fetch(url || 'safety/haltbarkeit.json')
        .then(function (r) { return r.json(); })
        .then(function (k) { geladen = k; return k; })
        .catch(function () { return null; });
    }
    return versprechen || Promise.resolve(null);
  }

  return {
    ermitteln: ermitteln,
    gruppe: gruppe,
    bewerten: bewerten,
    text: text,
    baldVerbrauchen: baldVerbrauchen,
    laden: laden,
    konfig: function () { return geladen; },
    _intern: { mhdDatum: mhdDatum, iso: iso }
  };
});
