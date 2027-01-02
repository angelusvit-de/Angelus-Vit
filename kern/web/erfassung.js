/* Angelus Vit – geführte Erfassung eines ganzen Einkaufs (beide Apps).
 *
 * Unterschiede liefert das Objekt "ErfassungApp", das jede App vorher lädt:
 *   aufgenommenText          Bestätigung nach jedem Produkt
 *   fertigText               Überschrift der Zusammenfassung
 *   texte                    bereit, bereitHilfe, vollstaendig, wirdGeprueft
 *   schrittGewechselt(s)     'aus' | 'barcode' | 'mhd' | 'pruefen'
 *   schonErfasst(weiter)     Barcode ist in diesem Durchgang schon erfasst;
 *                            weiter() nimmt ihn als eigenen Posten auf
 *   felderZeigen(barcode)    die Angaben werden zur Bestätigung gezeigt
 *   eingabenPruefen()        eigene Felder gültig? false hält "Übernehmen" an
 *   ergaenzen(eintrag, mhd)  Eintrag ergänzen, bevor er gespeichert wird; false
 *                            nimmt ihn nicht in die Produktliste auf.
 *                            eintrag.verpackungBeschaedigt geht in den Schutzcheck
 *   gespeichert(eintrag)     gespeichert; gibt '' zurück oder eine Meldung, dann
 *                            wird der Eintrag wieder herausgenommen
 *   zusatz(eintrag)          weitere Angabe für die Listen oder ''
 */
(function(){
  'use strict';

  var API = (location.protocol !== 'file:' && location.origin)
    ? location.origin.replace(/\/$/, '')
    : 'https://angelus-vit-backend.onrender.com';

  // Strichcodes wie bisher, dazu die zweidimensionalen Codes, in denen
  // Charge und Haltbarkeit mitgeliefert werden können.
  var FORMATE = ['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf',
                 'qr_code','data_matrix'];

  var schritt = 'aus';
  var stream = null, video = null, laufend = false;
  var aktuell = null;
  var erfasst = [];
  var ocrLaeuft = false;
  var kandidaten = {};

  var messung = lade('angelusvit.erfassung.messung',
    { gesamt:0, ausCode:0, ausText:0, korrigiert:0 });

  var el = function(id){ return document.getElementById(id); };

  var licht = window.KameraLicht ? KameraLicht.knopfVerbinden(el('licht'), function(){ return stream; }) : null;

  function lade(schluessel, standard){
    try {
      var roh = JSON.parse(localStorage.getItem(schluessel));
      return (roh && typeof roh === 'object') ? Object.assign({}, standard, roh) : standard;
    } catch (e) { return standard; }
  }
  function sichere(schluessel, wert){
    try { localStorage.setItem(schluessel, JSON.stringify(wert)); } catch (e) {}
  }

  function geraetId(){
    var id = null;
    try { id = localStorage.getItem('angelus-device-id'); } catch (e) {}
    if (!id) {
      id = 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { localStorage.setItem('angelus-device-id', id); } catch (e) {}
    }
    return id;
  }

  // ------------------------------------------------------- Anweisungstext

  // Eine Anweisung pro Schritt, groß und eindeutig. Ruhig formuliert,
  // ohne Ausrufezeichen (CLAUDE.md).
  var TEXTE = {
    aus:     { nr:'1', an:ErfassungApp.texte.bereit,
               hilfe:ErfassungApp.texte.bereitHilfe },
    barcode: { nr:'1', an:'Scanne jetzt den Barcode.',
               hilfe:'Halte den Strichcode des Produkts vor die Kamera. Er wird von selbst erkannt.' },
    mhd:     { nr:'2', an:'Scanne jetzt das Haltbarkeitsdatum (MHD).',
               hilfe:'Halte das Datum in den weißen Rahmen. Es steht meist neben dem Barcode, auf dem Deckel oder am Boden.' },
    pruefen: { nr:'3', an:'Stimmt alles? Dann übernehmen.',
               hilfe:'Du kannst hier noch etwas ändern. Danach kommt das nächste Produkt.' }
  };

  function zeigeSchritt(s){
    schritt = s;
    var t = TEXTE[s];
    el('nr').textContent = t.nr;
    var naechstes = s === 'barcode' && erfasst.length;
    el('anweisung').textContent = naechstes ? 'Scanne jetzt den Barcode des nächsten Produkts.' : t.an;
    el('hilfe').textContent = naechstes
      ? 'Oder tippe unten auf „' + ErfassungApp.texte.vollstaendig + '“, wenn alles erfasst ist.'
      : t.hilfe;
    el('fortschritt').textContent = s === 'aus' ? ''
      : 'Produkt ' + (erfasst.length + 1) + ' · Schritt ' + t.nr + ' von 3';

    el('rahmen').style.display = (s === 'mhd') ? 'block' : 'none';
    el('buehne').classList.toggle('datum', s === 'mhd');
    // Linie nur, solange wirklich gelesen wird
    el('scan-linie').hidden = !(s === 'barcode' || s === 'mhd');
    el('pruefen').hidden       = (s !== 'pruefen');
    // Das Bild bleibt auch beim Bestätigen sichtbar: display:none lässt
    // Safari die Kamera einfrieren.
    el('buehne').style.display = (s === 'aus') ? 'none' : 'block';
    el('btn-start').hidden         = (s !== 'aus');
    fertigKnopf();
    el('btn-ueberspringen').hidden = (s !== 'mhd');
    // Barcode von Hand geht immer, wenn gerade kein Produkt in Arbeit ist –
    // auch wenn die Kamera nicht startet
    var ohneProdukt = (s === 'barcode' || s === 'aus');
    el('btn-barcode-tippen').hidden = !ohneProdukt;
    if (!ohneProdukt) el('manuell').hidden = true;
    if (s !== 'mhd') setStatus('');
    ErfassungApp.schrittGewechselt(s);
  }

  // "Fertig" zeigt, solange die Kamera läuft oder schon etwas erfasst ist.
  function fertigKnopf(){
    var k = el('btn-fertig');
    k.hidden = (schritt === 'aus' && !erfasst.length);
    k.innerHTML = erfasst.length
      ? ErfassungApp.texte.vollstaendig + '<small>' + erfasst.length + (erfasst.length === 1 ? ' Produkt' : ' Produkte') + ' erfasst – weiter zur Übersicht</small>'
      : 'Scannen beenden';
  }

  function fertig(){
    // Ein Produkt, das gerade noch bestätigt wird, nicht stillschweigend verlieren
    if (schritt === 'pruefen' && aktuell &&
        !confirm('Das aktuelle Produkt ist noch nicht übernommen. Trotzdem beenden?')) return;
    kameraAus();
    if (erfasst.length) zusammenfassen();
  }

  function setStatus(text, art){
    var n = el('status');
    n.textContent = text || '';
    n.className = 'status' + (art ? ' ' + art : '');
  }

  // ------------------------------------------------------- Kamera

  function engine(){ return window.BarcodeDetector || window.__BarcodeDetector || null; }

  function warteAufEngine(ms){
    if (engine()) return Promise.resolve(true);
    return new Promise(function(fertig){
      var los = function(){ fertig(!!engine()); };
      window.addEventListener('barcode-bereit', los, { once:true });
      setTimeout(los, ms || 9000);
    });
  }

  async function kameraAn(){
    if (stream) return;
    MHDScan.bereit();   // Texterkennung schon im Hintergrund laden
    setStatus('Kamera wird gestartet …', 'arbeitet');
    try {
      if (!(await warteAufEngine())) throw new Error('Code-Erkennung nicht ladbar');

      // Für iOS bei jedem Start ein frisches <video>-Element.
      var halter = el('halter');
      halter.innerHTML = '';
      video = document.createElement('video');
      video.setAttribute('playsinline',''); video.muted = true;
      halter.appendChild(video);

      stream = await navigator.mediaDevices.getUserMedia({
        video:{ facingMode:{ ideal:'environment' }, width:{ ideal:1920 }, height:{ ideal:1080 } },
        audio:false
      });
      video.srcObject = stream;
      await video.play();
      if (licht) licht.pruefen();

      laufend = true;
      setStatus('');
      neuesProdukt();
      schleife();
      zurArbeit();
    } catch (err) {
      // Erst zurücksetzen, dann melden – sonst löscht der Reset die Meldung.
      kameraAus();
      setStatus((err && (err.name === 'NotAllowedError' || err.name === 'SecurityError'))
        ? 'Die App darf die Kamera gerade nicht benutzen. Erlaube den Kamerazugriff in den Einstellungen deines Telefons.'
        : 'Die Kamera ließ sich gerade nicht starten. Bitte noch einmal versuchen.', 'fehler');
    }
  }

  function kameraAus(){
    laufend = false;
    if (licht) licht.aus();
    if (stream) { stream.getTracks().forEach(function(t){ t.stop(); }); stream = null; }
    el('halter').innerHTML = '';
    video = null;
    zeigeSchritt('aus');
  }

  function rueckmeldung(){
    var b = el('buehne');
    b.classList.remove('blitz'); void b.offsetWidth; b.classList.add('blitz');
    if (navigator.vibrate) navigator.vibrate(45);
  }

  function neuesProdukt(){
    aktuell = null;
    kandidaten = {};
    zeigeSchritt('barcode');
  }

  // Ansicht auf Anweisung, Kamerabild und Knöpfe ausrichten – ohne dass
  // man selbst scrollen muss
  function zurArbeit(){
    requestAnimationFrame(function(){ el('arbeit').scrollIntoView({ block:'start', behavior:'smooth' }); });
  }

  // ------------------------------------------------------- Hauptschleife

  async function schleife(){
    var Detector = engine();
    var detector = new Detector({ formats: FORMATE });
    var letzterOcr = 0;

    while (laufend && stream && video) {
      try {
        if (video.readyState >= 2) {

          if (schritt === 'barcode') {
            var codes = await detector.detect(video);
            if (codes && codes.length && codes[0].rawValue) {
              codeErkannt(String(codes[0].rawValue));
            }

          } else if (schritt === 'mhd' && !ocrLaeuft && Date.now() - letzterOcr > 350) {
            letzterOcr = Date.now();
            datumVersuchen();   // bewusst ohne await: die Schleife läuft weiter
          }
        }
      } catch (e) { /* Einzelbild unbrauchbar */ }
      await new Promise(function(r){ setTimeout(r, 110); });
    }
  }

  /* Der eine Ort, an dem sich entscheidet, wie viel Arbeit noch bleibt:
     Steckt im Code bereits das Haltbarkeitsdatum, ist das Produkt fertig
     erfasst. Sonst geht es wie bisher weiter zum Abscannen des Datums. */
  function codeErkannt(roh, nochmal){
    var gs1 = (window.GS1 && window.GS1.lies) ? window.GS1.lies(roh) : null;

    var barcode = gs1 ? gs1.ean : roh.replace(/\D/g, '');
    if (!barcode || barcode.length < 8) return;

    if (!nochmal && erfasst.some(function(p){ return p.barcode === barcode; })) {
      setStatus('Dieses Produkt ist schon erfasst.', 'arbeitet');
      ErfassungApp.schonErfasst(function(){ if (schritt === 'barcode' || schritt === 'aus') codeErkannt(roh, true); });
      return;
    }

    aktuell = {
      barcode: barcode,
      name: '',
      mhd: (gs1 && (gs1.mhd || gs1.verbrauch)) || '',
      charge: (gs1 && gs1.charge) || '',
      herkunft: 'keine'
    };

    rueckmeldung();
    nameLaden(barcode);

    if (aktuell.mhd) {
      // Alles schon im Code – Schritt 2 entfällt.
      aktuell.herkunft = 'code';
      zeigeBestaetigung();
      return;
    }

    zeigeSchritt('mhd');
    setStatus(gs1 ? 'Code gelesen, Datum fehlt darin – bitte scannen.' : 'Datum wird gesucht …', 'arbeitet');
    ocrVorbereiten();
  }

  async function nameLaden(code){
    try {
      var res = await fetch(API + '/api/lookup?barcode=' + encodeURIComponent(code));
      if (!res.ok) return;
      var p = await res.json();
      if (aktuell && aktuell.barcode === code) {
        aktuell.name = p.name || '';
        el('feld-name').value = aktuell.name;
      }
    } catch (e) { /* Produkt bleibt namenlos, der Mensch trägt ihn ein */ }
  }

  // ------------------------------------------------------- Datumserkennung
  // Die eigentliche Erkennung steckt in mhd-scan.js (gemeinsam mit der App).

  var abstimmung = null;

  function ocrVorbereiten(){
    abstimmung = new MHDScan.Abstimmung();
    MHDScan.bereit().then(function(ok){
      if (!ok) setStatus('Datumserkennung nicht verfügbar – bitte eintragen.', 'fehler');
    });
  }

  async function datumVersuchen(){
    if (ocrLaeuft || !video || !abstimmung) return;
    if (MHDScan.zustand() !== 'bereit') {
      setStatus(MHDScan.zustand() === 'fehlt'
        ? 'Datumserkennung konnte nicht geladen werden (Internet?). Nutze „Foto vom Datum“ oder tippe es ein.'
        : 'Datumserkennung wird vorbereitet …', MHDScan.zustand() === 'fehlt' ? 'fehler' : 'arbeitet');
      if (MHDScan.zustand() === 'fehlt') MHDScan.bereit();
      return;
    }
    ocrLaeuft = true;
    try {
      var funde = await MHDScan.lesen(video, el('rahmen'));
      if (schritt !== 'mhd' || !aktuell) return;
      var datum = abstimmung.hinzu(funde);
      if (datum) {
        aktuell.mhd = datum;
        aktuell.herkunft = 'text';
        rueckmeldung();
        zeigeBestaetigung();
      } else if (funde.text) {
        setStatus('Gelesen: ' + funde.text.slice(0, 40), 'arbeitet');
      } else if (abstimmung.versuche >= 14) {
        setStatus('Noch nichts erkannt. Etwa 15 cm Abstand, Packung gerade halten, gutes Licht – oder „Foto vom Datum“.', 'arbeitet');
      }
    } catch (e) { /* Einzelversuch gescheitert */ }
    finally { ocrLaeuft = false; }
  }

  // ------------------------------------------------------- Bestätigung

  var HERKUNFT_TEXT = {
    code: 'Haltbarkeit und Charge kamen direkt aus dem Code auf der Packung.',
    text: 'Das Datum wurde aus dem Kamerabild gelesen. Bitte kurz vergleichen.',
    keine: ''
  };

  function zeigeBestaetigung(){
    if (!aktuell) return;
    el('feld-name').value   = aktuell.name || '';
    el('feld-mhd').value    = aktuell.mhd || '';
    el('feld-charge').value = aktuell.charge || '';
    el('feld-mhd').className = aktuell.herkunft === 'keine' ? '' : 'gefunden';

    var hinweis = el('herkunft');
    var text = HERKUNFT_TEXT[aktuell.herkunft] || '';
    hinweis.textContent = text;
    hinweis.style.display = text ? 'block' : 'none';
    ErfassungApp.felderZeigen(aktuell.barcode);

    zeigeSchritt('pruefen');
    // Barcode und Datum sind da: Eingaben und "Übernehmen" ins Bild holen
    requestAnimationFrame(function(){
      el('btn-uebernehmen').parentNode.scrollIntoView({ block:'end', behavior:'smooth' });
    });
  }

  // ------------------------------------------------------- Bedienung

  el('btn-start').addEventListener('click', kameraAn);
  el('btn-fertig').addEventListener('click', fertig);
  el('btn-verwerfen').addEventListener('click', function(){ neuesProdukt(); zurArbeit(); });
  // Barcode von Hand: Feld zeigen und ohne eigenes Scrollen hinholen
  el('btn-barcode-tippen').addEventListener('click', function(){
    var f = el('manuell');
    f.hidden = false;
    requestAnimationFrame(function(){
      el('feld-barcode').scrollIntoView({ behavior:'smooth', block:'center' });
      try { el('feld-barcode').focus({ preventScroll:true }); } catch (e) { el('feld-barcode').focus(); }
    });
  });
  el('manuell').addEventListener('submit', function(e){
    e.preventDefault();
    var code = el('feld-barcode').value.replace(/\D/g, '');
    if (code.length < 8) { setStatus('Bitte den ganzen Barcode eintippen (8 oder 13 Ziffern).', 'fehler'); return; }
    el('feld-barcode').value = '';
    el('manuell').hidden = true;
    codeErkannt(code);
  });
  MHDScan.feldFormatieren(el('feld-mhd'));
  el('btn-ueberspringen').addEventListener('click', function(){
    if (aktuell) { aktuell.herkunft = 'keine'; zeigeBestaetigung(); }
  });

  el('btn-uebernehmen').addEventListener('click', function(){
    if (!aktuell || !ErfassungApp.eingabenPruefen()) return;
    var name   = el('feld-name').value.trim();
    var mhd    = el('feld-mhd').value.trim();
    var charge = el('feld-charge').value.trim();

    // Zuerst auf dem Gerät speichern. Klappt das nicht, bleibt das Produkt
    // stehen und gilt nicht als erfasst.
    var eintrag = lokalAnlegen(aktuell.barcode, name, mhd, charge);
    if (!eintrag) { setStatus(Ablage.FEHLER, 'fehler'); return; }
    var hinweis = ErfassungApp.gespeichert(eintrag);
    if (hinweis) { lokalEntfernen(eintrag.id); setStatus(hinweis, 'fehler'); return; }

    // Zählwerk: woher kam das Datum, und musste der Mensch nachbessern?
    messung.gesamt++;
    if (aktuell.herkunft === 'code') messung.ausCode++;
    if (aktuell.herkunft === 'text') {
      messung.ausText++;
      if (mhd !== aktuell.mhd) messung.korrigiert++;
    }
    sichere('angelusvit.erfassung.messung', messung);

    erfasst.unshift({
      barcode: aktuell.barcode,
      name: name || 'Unbekanntes Produkt',
      mhd: mhd, charge: charge, herkunft: aktuell.herkunft, zusatz: ErfassungApp.zusatz(eintrag)
    });
    zeichne();
    // Rückruf und Schutzcheck laufen im Hintergrund, während schon das
    // nächste Produkt gescannt wird. Die Zusammenfassung wartet darauf.
    var posten = erfasst[0];
    posten.pruefung = (eintrag.id ? anServer(eintrag, aktuell.barcode, name, mhd, charge) : Promise.resolve())
      .then(function(){ return pruefen(posten, eintrag); });
    if (window.Bestaetigung) {
      Bestaetigung.zeigen({ name: name || 'Unbekanntes Produkt', zeile: [mhd ? 'MHD ' + mhd : '', posten.zusatz].filter(Boolean).join(' · '),
                            zielText: ErfassungApp.aufgenommenText, dauer: 2500 });
    }
    neuesProdukt();
    // Zurück zur ersten Ansicht: Schritt 1, Kamerabild, "Barcode eintippen"
    zurArbeit();
  });

  // In dieselbe Produktliste schreiben, die die App unter "Produkte" zeigt.
  function lokalMerken(eintrag){
    var liste = Ablage.produkte();
    eintrag.id = liste.reduce(function(m, p){ return Math.max(m, Number(p.id) || 0); }, 0) + 1;
    liste.unshift(eintrag);
    return Ablage.produkteSichern(liste);
  }

  function lokalEntfernen(id){
    if (id) Ablage.produkteSichern(Ablage.produkte().filter(function(p){ return p.id !== id; }));
  }

  // Gibt den gespeicherten Eintrag zurück oder null. Nicht aufgenommene
  // Einträge (ergaenzen gibt false zurück) haben keine id.
  function lokalAnlegen(barcode, name, mhd, charge){
    var eintrag = {
      barcode: barcode || '–', name: name || 'Unbekanntes Produkt',
      charge: charge || '–', mhd: mhd || '–', status: 'ungeprueft',
      mhdIso: (window.MHDScan && MHDScan.alsIso(mhd)) || '',
      date: new Date().toLocaleDateString('de-DE'), serverId: null
    };
    // Haltbarkeit: zunächst nach dem Namen, nach der Prüfung mit Kategorien
    if (window.Haltbarkeit) eintrag.gruppe = Haltbarkeit.ermitteln({ name: name }, Haltbarkeit.konfig());
    if (ErfassungApp.ergaenzen(eintrag, mhd) === false) return eintrag;
    return lokalMerken(eintrag) ? eintrag : null;
  }

  async function anServer(eintrag, barcode, name, mhd, charge){
    try {
      var res = await fetch(API + '/api/purchases', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({
          deviceId: geraetId(), barcode: barcode,
          name: name || 'Unbekanntes Produkt',
          mhd: mhd, charge: charge, status: 'unklar'
        })
      });
      var data = await res.json();
      if (data && data.purchase) {
        eintrag.serverId = data.purchase.id;
        lokalAktualisieren(eintrag.id, { serverId: eintrag.serverId });
      }
    } catch (e) { /* offline – der Eintrag bleibt wenigstens auf dem Gerät */ }
  }

  // ------------------------------------------------------- Prüfen im Hintergrund

  var katalog = null;
  function katalogLaden(){
    if (!katalog) katalog = fetch('safety/rulesCatalog.json').then(function(r){ return r.json(); }).catch(function(){ return null; });
    return katalog;
  }
  katalogLaden();
  if (window.Haltbarkeit) Haltbarkeit.laden();

  function kohorten(){
    try { var k = JSON.parse(localStorage.getItem('angelusvit.schutz.kohorten')); return Array.isArray(k) ? k : []; }
    catch (e) { return []; }
  }

  function lokalAktualisieren(id, felder){
    var liste = Ablage.produkte();
    var p = liste.filter(function(x){ return x.id === id; })[0];
    if (!p) return;
    Object.assign(p, felder);
    if (!Ablage.produkteSichern(liste)) setStatus(Ablage.FEHLER, 'fehler');
  }

  async function pruefen(posten, eintrag){
    try {
      var name = posten.name && posten.name !== 'Unbekanntes Produkt' ? posten.name : '';
      var res = await fetch(API + '/api/check', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ barcode: posten.barcode, bezeichnung: name, mhd: posten.mhd,
                               charge: posten.charge, deviceId: geraetId() })
      });
      if (!res.ok) throw new Error('Status ' + res.status);
      var data = await res.json();
      var ergebnis = RueckrufStand.auswerten(data);
      posten.status = ergebnis.status;
      posten.treffer = data.treffer || null;
      var felder = { status: posten.status };
      if (posten.status === 'safe') felder.geprueftMit = data.datenStand;
      if (window.Haltbarkeit) {
        var prd = data.produkt || {};
        felder.gruppe = Haltbarkeit.ermitteln({ name: name || prd.name || data.name || '', kategorien: prd.kategorien || [] },
                                              Haltbarkeit.konfig());
      }
      if (data.treffer) { felder.rueckrufTitel = data.treffer.title || ''; felder.grund = data.treffer.reason || ''; }

      // Schutzcheck im Browser – Personengruppen verlassen das Gerät nicht
      var k = await katalogLaden();
      if (k && window.SafetyEngine && (data.produkt || name)) {
        var pr = data.produkt || {};
        posten.bericht = SafetyEngine.evaluate({
          product: { name: name || pr.name || '', kategorien: pr.kategorien || [], labels: pr.labels || [], zutaten: pr.zutaten || '' },
          recallStatus: ergebnis.recallStatus,
          recallCurrent: ergebnis.recallCurrent,
          cohorts: kohorten(),
          expiryText: posten.mhd || '',
          packagingDamage: !!(eintrag && eintrag.verpackungBeschaedigt)
        }, k);
        felder.ampel = posten.bericht.ampel;
        if (posten.status === 'ungeprueft') felder.ampelNachAbgleich = posten.bericht.ampelNachAbgleich;
      }
      if (eintrag && eintrag.id) lokalAktualisieren(eintrag.id, felder);
    } catch (e) {
      posten.status = 'offen';   // offline: die App prüft beim nächsten Öffnen nach
    }
    return posten;
  }

  // ------------------------------------------------------- Zusammenfassung

  var RUECKRUF_ZEILE = {
    safe:      ['ok',  'Nicht vom Rückruf betroffen'],
    warn:      ['warn','Betroffen – nicht verwenden'],
    unklar:    ['ask', 'Ähnliche Meldung – bitte in der App vergleichen'],
    unbekannt: ['ask', 'Produkt unbekannt – Rückruf nicht geprüft'],
    ungeprueft: ['ask', RueckrufStand.TEXT + ' Die App holt das nach.'],
    offen:     ['ask', 'Noch nicht geprüft (keine Verbindung) – die App holt das nach']
  };
  var AMPEL_ZEILE = { green:['ok','Grün – Keine Warnzeichen erkannt'], yellow:['ask','Gelb – Vorsicht, bitte prüfen'], red:['warn','Rot – Nicht essen'] };
  var RANG = { ok:0, ask:1, warn:2 };

  async function zusammenfassen(){
    document.querySelectorAll('main > .karte').forEach(function(k){ k.hidden = true; });
    var box = el('zusammenfassung');
    box.hidden = false;
    el('zus-kopf').textContent = ErfassungApp.texte.wirdGeprueft;
    el('zus-text').textContent = '';
    el('zus-zahlen').innerHTML = '';
    el('zus-liste').innerHTML = '';
    (document.querySelector('main.rollt') || window).scrollTo({ top:0 });   // .rollt: eigener Scrollbereich

    await Promise.all(erfasst.map(function(p){ return p.pruefung || null; }));

    var posten = erfasst.map(function(p){
      var r = RUECKRUF_ZEILE[p.status] || RUECKRUF_ZEILE.offen;
      var a = p.bericht ? AMPEL_ZEILE[p.bericht.ampel] : null;
      var z = p.bericht && window.Bestaetigung ? Bestaetigung.zubereitungsHinweis(p.bericht) : null;
      var stufe = Math.max(RANG[r[0]], a ? RANG[a[0]] : 1);
      return { p:p, r:r, a:a, z:z, stufe: ['ok','ask','warn'][stufe] };
    }).sort(function(x, y){
      // Rückrufe zuerst, dann nach Stufe
      return ((y.p.status === 'warn') - (x.p.status === 'warn')) || (RANG[y.stufe] - RANG[x.stufe]);
    });

    var rueckrufe = posten.filter(function(x){ return x.p.status === 'warn'; }).length;
    var ohne = posten.filter(function(x){ return x.p.status === 'safe'; }).length;
    var ungeprueft = posten.filter(function(x){ return ['warn','safe','unklar'].indexOf(x.p.status) === -1; }).length;
    var ansehen = posten.filter(function(x){ return x.stufe !== 'ok'; }).length;

    el('zus-kopf').textContent = ErfassungApp.fertigText;
    el('zus-text').textContent = rueckrufe
      ? (rueckrufe === 1 ? 'Ein Produkt ist' : rueckrufe + ' Produkte sind') + ' von einem Rückruf betroffen. Bitte nicht verwenden und zur Seite legen. Details stehen unten und in der App.' +
        (ungeprueft ? ' Bei ' + ungeprueft + ' weiteren konnten Rückrufe noch nicht geprüft werden.' : '')
      : ungeprueft
        ? 'Bei ' + ungeprueft + (ungeprueft === 1 ? ' Produkt' : ' Produkten') + ' konnten Rückrufe noch nicht geprüft werden. Das ist keine Entwarnung. Einzelheiten stehen unten.'
      : ansehen
        ? 'Kein Produkt ist von einem Rückruf betroffen. Bei ' + ansehen + (ansehen === 1 ? ' Produkt' : ' Produkten') + ' gibt es einen Hinweis – sieh sie dir unten kurz an.'
        : 'Kein Produkt ist von einem Rückruf betroffen, und der Schutzcheck hat keine Warnzeichen erkannt.';
    el('zus-zahlen').innerHTML =
      '<div><b>' + erfasst.length + '</b><span>erfasst</span></div>' +
      '<div><b>' + ohne + '</b><span>ohne Rückruf</span></div>' +
      '<div><b>' + ansehen + '</b><span>bitte ansehen</span></div>';
    el('zus-liste').innerHTML = posten.map(function(x){
      return '<li class="' + x.stufe + '"><b>' + schuetze(x.p.name) + '</b>' +
        '<span>' + (x.p.mhd ? 'MHD ' + schuetze(x.p.mhd) : 'ohne Datum') + (x.p.zusatz ? ' · ' + schuetze(x.p.zusatz) : '') + '</span>' +
        '<span class="zeile ' + x.r[0] + '">Rückruf: ' + schuetze(x.r[1]) + '</span>' +
        (x.a ? '<span class="zeile">Schutzcheck: ' + schuetze(x.a[1]) +
          (x.p.bericht.ampel !== 'green' && !/^nicht essen/i.test(x.p.bericht.actionDe) ? ' – ' + schuetze(x.p.bericht.actionDe) : '') + '</span>' : '') +
        (x.z ? '<span class="zeile">Zubereitung: Roh oder kalt nicht essen. Nur vollständig durcherhitzt.</span>' : '') +
        '</li>';
    }).join('');
    el('btn-zu-produkten').focus({ preventScroll:true });
  }

  el('btn-zu-produkten').addEventListener('click', function(){ location.href = 'index.html#produkte'; });
  el('btn-noch-einer').addEventListener('click', function(){ location.reload(); });

  function zeichne(){
    el('anzahl').textContent = erfasst.length;
    fertigKnopf();
    el('liste').innerHTML = erfasst.map(function(p){
      var zusatz = [p.zusatz, p.mhd && 'MHD ' + p.mhd, p.charge && 'Charge ' + p.charge]
        .filter(Boolean).join(' · ') || 'kein Datum';
      return '<li><b>' + schuetze(p.name) + '</b><span>' +
             schuetze(p.barcode) + ' · ' + schuetze(zusatz) +
             (p.herkunft === 'code' ? ' · aus dem Code' : '') +
             '</span></li>';
    }).join('');

    // Die Auswertung (woher das Datum kam) ist ein Werkzeug fürs Team und
    // wird hier nicht angezeigt; gezählt wird weiter auf dem Gerät.
    if (messung.gesamt && el('quote')) {
      var teile = [];
      if (messung.ausCode) teile.push('<b>' + messung.ausCode + '</b> aus dem Code');
      if (messung.ausText) teile.push('<b>' + messung.ausText + '</b> aus der Texterkennung');
      var vonHand = messung.gesamt - messung.ausCode - messung.ausText;
      if (vonHand > 0) teile.push('<b>' + vonHand + '</b> von Hand');

      el('quote').innerHTML = 'Von <b>' + messung.gesamt + '</b> Produkten: ' +
        teile.join(', ') +
        (messung.ausText
          ? '. Von den erkannten Daten wurden <b>' + messung.korrigiert + '</b> korrigiert.'
          : '.');
    }
  }

  function schuetze(s){
    return String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  zeigeSchritt('aus');
  zeichne();
})();
