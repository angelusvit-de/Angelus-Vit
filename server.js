// Angelus Vit – Backend-Prototyp
// Verbindet: Barcode-Auflösung (Open Food Facts) + Rückrufdaten (lebensmittelwarnung.de)
//
// WICHTIG: Prototyp zum Testen der Machbarkeit. Vor produktivem Einsatz:
// - Lizenzfrage der Rückruf-Datenquelle klären (siehe README.md)
// - Matching-Genauigkeit mit echten historischen Rückrufen validieren
// - Fehlerbehandlung, Monitoring und Rate-Limits ergänzen

import express from 'express';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const execFileAsync = promisify(execFile);
const app = express();
app.use(express.json());

// Liefert die Frontend-Datei (public/index.html) direkt mit aus –
// dadurch kann auch das iPhone im selben WLAN die App per Adresse öffnen,
// ohne die HTML-Datei manuell übertragen zu müssen.
app.use(express.static(path.join(__dirname, 'public')));

// CORS: für den Prototyp offen, damit die HTML-Datei (file:// oder anderer Origin)
// die API ansprechen kann. Vor Produktivbetrieb auf die echte Frontend-Domain einschränken.
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const PORT = process.env.PORT || 3001;
const RECALL_REFRESH_MS = 20 * 60 * 1000; // alle 20 Minuten neu laden
const SIMILARITY_THRESHOLD = 0.45; // Prototyp-Schwellenwert – mit echten Daten kalibrieren

let recallCache = [];
let lastRefresh = null;

// ---------------------------------------------------------------------------
// Speicher (bewusst einfach: nur im Arbeitsspeicher).
// ACHTUNG: Bei jedem Neustart/Deploy des Servers sind diese Daten weg.
// Für echte Nutzer später durch eine richtige Datenbank ersetzen.
// ---------------------------------------------------------------------------
const purchases = [];      // { id, deviceId, barcode, name, charge, status, date, notified[] }
const subscriptions = {};  // deviceId -> Push-Abo des Browsers
const testRecalls = [];    // manuell zu Testzwecken erzeugte "Rückrufe"
let purchaseId = 1;

// VAPID-Schlüssel: weisen den Server gegenüber Apple/Google als Absender aus.
// Werden beim Start erzeugt, sofern nicht als Umgebungsvariablen gesetzt.
let vapidKeys;
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  vapidKeys = {
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY
  };
} else {
  vapidKeys = webpush.generateVAPIDKeys();
  console.log('[push] Neue VAPID-Schlüssel erzeugt (bei Neustart ändern sie sich).');
}
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:kontakt@example.com',
  vapidKeys.publicKey,
  vapidKeys.privateKey
);
let lastRefreshError = null;

// ---------------------------------------------------------------------------
// 1) Rückrufe von lebensmittelwarnung.de laden
//    (über die offizielle CLI, die die amtlichen RSS-Feeds parst)
// ---------------------------------------------------------------------------
async function refreshRecalls() {
  try {
    const { stdout } = await execFileAsync(
      'npx',
      [
        '--yes',
        '--package=@maschinenlesbar.org/lebensmittelwarnung-cli',
        'lebensmittel',
        'warnings',
        '--type', 'lebensmittel',
        '--compact'
      ],
      { maxBuffer: 1024 * 1024 * 20 }
    );
    const vorher = new Set(recallCache.map(r => r.id || r.title));
    recallCache = JSON.parse(stdout);
    lastRefresh = new Date().toISOString();
    lastRefreshError = null;
    console.log(`[recalls] ${recallCache.length} aktuelle Meldungen geladen (${lastRefresh})`);

    // Nur wirklich NEUE Meldungen gegen gespeicherte Einkäufe prüfen
    if (vorher.size > 0) {
      const neue = recallCache.filter(r => !vorher.has(r.id || r.title));
      if (neue.length) {
        const versendet = await matchPurchasesAgainstRecalls(neue);
        console.log(`[push] ${neue.length} neue Meldungen, ${versendet} Benachrichtigungen versendet`);
      }
    }
  } catch (err) {
    lastRefreshError = err.message;
    console.error('[recalls] Aktualisierung fehlgeschlagen:', err.message);
  }
}

// ---------------------------------------------------------------------------
// 2) Einfache Textähnlichkeit (Dice-Koeffizient über Bigramme)
//    – bewusst simpel gehalten, kein externes Paket nötig.
//    Für den echten Betrieb: durch eine geprüfte Fuzzy-Matching-Bibliothek
//    ersetzen und mit echten Rückruf-/Produktnamen-Paaren testen.
// ---------------------------------------------------------------------------
function bigrams(str) {
  const s = str.toLowerCase().replace(/[^a-zäöüß0-9 ]/g, '').trim();
  const result = [];
  for (let i = 0; i < s.length - 1; i++) result.push(s.slice(i, i + 2));
  return result;
}

function similarity(a, b) {
  const bgA = bigrams(a);
  const bgB = bigrams(b);
  if (!bgA.length || !bgB.length) return 0;
  const pool = [...bgB];
  let matches = 0;
  for (const bg of bgA) {
    const idx = pool.indexOf(bg);
    if (idx !== -1) {
      matches++;
      pool.splice(idx, 1);
    }
  }
  return (2 * matches) / (bgA.length + bgB.length);
}

// ---------------------------------------------------------------------------
// 3) Barcode -> Produktname (Open Food Facts – offiziell, kostenlos, kein Key)
// ---------------------------------------------------------------------------
// Die zusätzlichen Felder (Kategorien, Zutaten, Labels) braucht der
// Schutzcheck im Frontend. Bewertet wird dort, nicht hier: der Server soll
// nicht erfahren, welche Personengruppe oder Medikamente jemand gewählt hat,
// weil das ein Rückschluss auf den Gesundheitszustand wäre.
const OFF_FELDER = [
  'product_name', 'product_name_de', 'brands',
  'categories_tags', 'labels_tags', 'allergens_tags',
  'ingredients_text', 'ingredients_text_de'
].join(',');

async function lookupBarcode(barcode) {
  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${OFF_FELDER}`,
    { headers: { 'User-Agent': 'AngelusVit/0.2 (kontakt@angelusvit.de)' } }
  );
  if (!res.ok) return null;
  const data = await res.json();
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  return {
    name: p.product_name_de || p.product_name || 'Unbekanntes Produkt',
    brand: p.brands || null,
    kategorien: p.categories_tags || [],
    labels: p.labels_tags || [],
    allergene: p.allergens_tags || [],
    zutaten: p.ingredients_text_de || p.ingredients_text || ''
  };
}

// ---------------------------------------------------------------------------
// Endpunkte
// ---------------------------------------------------------------------------

app.get('/api/status', (req, res) => {
  res.json({
    letzteAktualisierung: lastRefresh,
    letzterFehler: lastRefreshError,
    anzahlRueckrufe: recallCache.length
  });
});

app.get('/api/recalls', (req, res) => {
  const alle = [...testRecalls, ...recallCache];
  res.json({ updated: lastRefresh, count: alle.length, recalls: alle });
});

// ---------------------------------------------------------------------------
// Cockpit: Kennzahlen für den Betreiber
//
// Nicht für Nutzer gedacht. Die Frage dahinter ist: Worauf trifft die App
// eigentlich? Wie viele Meldungen kommen herein, wie oft lassen sie sich auf
// eine Charge oder ein Datum eingrenzen, und woran scheitern Produkte.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Rückrufgründe.
//
// lebensmittelwarnung.de liefert im Feld "reason" ein festes Vokabular, keinen
// Fließtext: "Krankheitserreger", "Fremdkörper", "Allergene", "Rückstände und
// Kontaminanten", "Gesundheitsschädliche Substanz", "Sonstige Gründe",
// "Irreführung und Täuschung". Eine Meldung kann mehrere nennen, durch Komma
// getrennt.
//
// Hier stand vorher eine Stichwortsuche nach Erregernamen ("Listerien",
// "Salmonellen"). Das war falsch: Am 9.12.2026 über 232 Meldungen geprüft —
// bei allen 62 Meldungen mit dem Grund "Krankheitserreger" taucht nirgends im
// Datensatz ein Erregername auf, auch nicht in der Rohbeschreibung. Den
// konkreten Erreger nennt nur die verlinkte Seite. Die Folge war, dass die
// größte Kategorie unter "Sonstiges" verschwand.
//
// Nur "Krankheitserreger" betrifft die Risikogruppe unmittelbar.
// ---------------------------------------------------------------------------
const INFEKTIOESER_GRUND = /krankheitserreger/i;

function gruendeAus(reason) {
  return String(reason || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

// Ein Grund je Meldung, für die Listendarstellung. Krankheitserreger hat
// Vorrang, weil es die Kategorie mit Versorgungsrelevanz ist.
function hauptGrund(reason) {
  const alle = gruendeAus(reason);
  if (!alle.length) return 'Ohne Angabe';
  return alle.find(g => INFEKTIOESER_GRUND.test(g)) || alle[0];
}

const EAN_IM_TEXT = /\b\d{8}\b|\b\d{13}\b/;
const WOCHEN_ZURUECK = 12;

function absteigend(zaehler, wieviele) {
  return Object.entries(zaehler)
    .map(([name, anzahl]) => ({ name, anzahl }))
    .sort((a, b) => b.anzahl - a.anzahl)
    .slice(0, wieviele);
}

app.get('/api/cockpit', (req, res) => {
  const alle = [...testRecalls, ...recallCache];
  const jetzt = Date.now();
  const TAG = 86400000;

  let neu7 = 0, neu30 = 0, mitEan = 0, ohneDatum = 0;
  const eingrenzung = { beides: 0, nurMhd: 0, nurCharge: 0, keins: 0 };
  const gruende = {};
  const laender = {};

  const wochen = [];
  for (let i = WOCHEN_ZURUECK - 1; i >= 0; i--) {
    const ende = new Date(jetzt - i * 7 * TAG);
    wochen.push({ bis: ende.toISOString().slice(0, 10), anzahl: 0 });
  }

  for (const r of alle) {
    const charge = String(r.lotNumbers || '').trim();
    const mhd = String(r.bestBefore || '').trim();
    if (charge && mhd) eingrenzung.beides++;
    else if (mhd) eingrenzung.nurMhd++;
    else if (charge) eingrenzung.nurCharge++;
    else eingrenzung.keins++;

    const gs = gruendeAus(r.reason);
    if (gs.length) for (const g of gs) gruende[g] = (gruende[g] || 0) + 1;
    else gruende['Ohne Angabe'] = (gruende['Ohne Angabe'] || 0) + 1;

    if (EAN_IM_TEXT.test(JSON.stringify(r))) mitEan++;

    const states = Array.isArray(r.affectedStates) ? r.affectedStates : [];
    for (const l of states) {
      const name = String(l).trim();
      if (name) laender[name] = (laender[name] || 0) + 1;
    }

    const t = Date.parse(r.published || '');
    if (!Number.isFinite(t)) { ohneDatum++; continue; }
    const tage = (jetzt - t) / TAG;
    if (tage <= 7) neu7++;
    if (tage <= 30) neu30++;
    const idx = WOCHEN_ZURUECK - 1 - Math.floor(tage / 7);
    if (idx >= 0 && idx < WOCHEN_ZURUECK) wochen[idx].anzahl++;
  }

  const eingrenzbar = alle.length ? Math.round((alle.length - eingrenzung.keins) / alle.length * 100) : 0;

  const neueste = alle
    .slice()
    .sort((a, b) => (Date.parse(b.published || '') || 0) - (Date.parse(a.published || '') || 0))
    .slice(0, 8)
    .map(r => ({
      titel: r.title || 'Ohne Titel',
      hersteller: ersteZeile(r.manufacturer),
      grund: hauptGrund(r.reason),
      gemeldet: r.published || null,
      eingegrenzt: !!(String(r.lotNumbers || '').trim() || String(r.bestBefore || '').trim())
    }));

  const geraete = new Set(purchases.map(p => p.deviceId));

  res.json({
    stand: lastRefresh,
    meldungen: {
      gesamt: alle.length,
      neu7, neu30, ohneDatum,
      mitEan,
      eingrenzbarProzent: eingrenzbar
    },
    wochen,
    eingrenzung,
    gruende: absteigend(gruende, 8),
    laender: absteigend(laender, 8),
    neueste,
    eigene: {
      produkte: purchases.length,
      geraete: geraete.size,
      pushAbos: Object.keys(subscriptions).length
    }
  });
});

// Diagnose: zeigt die Rohdaten der ersten Meldungen inkl. aller Feldnamen.
// Hilft zu prüfen, in welchem Feld die Chargennummer tatsächlich steht.
app.get('/api/debug', (req, res) => {
  res.json({
    anzahl: recallCache.length,
    feldnamen: recallCache.length ? Object.keys(recallCache[0]) : [],
    beispiele: recallCache.slice(0, 3)
  });
});

// ---------------------------------------------------------------------------
// Messung: Wie oft liefert Open Food Facts überhaupt verwertbare Daten?
//
// Der Schutzcheck steht und fällt damit, ob zu einem Barcode Kategorien oder
// ein Zutatentext hinterlegt sind. Diese Zahl ist bisher nicht gemessen –
// hier lässt sie sich mit echten Barcodes aus einem echten Einkauf ermitteln.
//
// Aufruf:  /api/felddeckung?barcodes=4000521006204,4311501482469,...
// ---------------------------------------------------------------------------
app.get('/api/felddeckung', async (req, res) => {
  const liste = String(req.query.barcodes || '')
    .split(/[,\s]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 60); // Open Food Facts nicht überrennen

  if (!liste.length) {
    return res.status(400).json({
      error: 'Parameter "barcodes" fehlt',
      beispiel: '/api/felddeckung?barcodes=4000521006204,4311501482469'
    });
  }

  const zeilen = [];
  for (const code of liste) {
    let p = null;
    try {
      p = await lookupBarcode(code);
    } catch (err) {
      zeilen.push({ barcode: code, gefunden: false, fehler: err.message });
      continue;
    }
    if (!p) {
      zeilen.push({ barcode: code, gefunden: false });
    } else {
      zeilen.push({
        barcode: code,
        gefunden: true,
        name: p.name,
        kategorien: p.kategorien.length,
        zutaten: p.zutaten ? p.zutaten.length : 0,
        labels: p.labels.length,
        // Das ist die Zahl, auf die es ankommt: ohne eines von beiden kann
        // der Schutzcheck nichts sagen und muss "unbekannt" anzeigen.
        schutzcheckMoeglich: p.kategorien.length > 0 || !!p.zutaten
      });
    }
    await new Promise(r => setTimeout(r, 120)); // freundlich zur fremden API
  }

  const gefunden = zeilen.filter(z => z.gefunden);
  const bewertbar = zeilen.filter(z => z.schutzcheckMoeglich);
  const anteil = n => liste.length ? Math.round((n / liste.length) * 100) : 0;

  res.json({
    geprueft: liste.length,
    inOpenFoodFacts: gefunden.length,
    mitKategorieOderZutaten: bewertbar.length,
    prozentGefunden: anteil(gefunden.length),
    prozentBewertbar: anteil(bewertbar.length),
    einzeln: zeilen
  });
});

app.get('/api/lookup', async (req, res) => {
  const barcode = (req.query.barcode || '').trim();
  if (!barcode) return res.status(400).json({ error: 'Parameter "barcode" fehlt' });
  try {
    const product = await lookupBarcode(barcode);
    if (!product) return res.status(404).json({ error: 'Produkt nicht in Open Food Facts gefunden' });
    res.json(product);
  } catch (err) {
    res.status(502).json({ error: 'Open Food Facts nicht erreichbar', details: err.message });
  }
});

// ---------------------------------------------------------------------------
// Sucht eine Chargennummer in ALLEN Textfeldern einer Rückrufmeldung.
// Grund: je nach Datenquelle steht die Charge mal in einem eigenen Feld,
// mal nur im Fließtext der Meldung.
// ---------------------------------------------------------------------------
function recallContainsCharge(recall, charge) {
  const needle = charge.toLowerCase().trim();
  if (needle.length < 3) return false; // zu kurz → zu viele Zufallstreffer
  const haystack = JSON.stringify(recall).toLowerCase();
  return haystack.includes(needle);
}

// ---------------------------------------------------------------------------
// Mindesthaltbarkeitsdatum.
//
// Aus den echten Meldungen ausgezählt: 204 von 223 nennen ein MHD, aber nur
// 155 eine Chargennummer. Das MHD ist also das häufigere Merkmal – und auf der
// Packung das deutlich besser lesbare. Nach § 2 der Los-Kennzeichnungs-
// Verordnung darf es die Losnummer sogar ersetzen, weshalb es Produkte gibt,
// auf denen gar keine Charge steht.
//
// Die Angaben kommen in gemischter Form ("31.08.2028", "Mindesthaltbarkeits-
// datum: 09.06.2028", mehrere Daten untereinander), deshalb werden schlicht
// alle Datumsangaben aus der Meldung gezogen und verglichen.
// ---------------------------------------------------------------------------
const DATUM_MUSTER = /\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/g;

function datumNormal(tag, monat, jahr) {
  const j = jahr.length === 2 ? '20' + jahr : jahr;
  return `${tag.padStart(2, '0')}.${monat.padStart(2, '0')}.${j}`;
}

function datenAus(text) {
  const treffer = new Set();
  let m;
  DATUM_MUSTER.lastIndex = 0;
  while ((m = DATUM_MUSTER.exec(String(text || ''))) !== null) {
    treffer.add(datumNormal(m[1], m[2], m[3]));
  }
  return treffer;
}

function recallContainsMhd(recall, mhd) {
  const gesucht = datenAus(mhd);
  if (!gesucht.size) return false;
  const vorhanden = datenAus(JSON.stringify(recall));
  for (const d of gesucht) if (vorhanden.has(d)) return true;
  return false;
}

// Grenzt die Meldung die betroffene Ware überhaupt ein? Sieben der 223
// Meldungen nennen weder Charge noch MHD – dort ist die gesamte Produktion
// betroffen und ein Namenstreffer allein genügt für eine echte Warnung.
function recallGrenztEin(recall) {
  const charge = String(recall.lotNumbers || '').trim();
  const mhd = String(recall.bestBefore || '').trim();
  return !!(charge || mhd);
}

// Erste verwertbare Zeile eines mehrzeiligen Feldes. Beim Hersteller folgt
// darunter die Anschrift, die für den Namensabgleich nur Rauschen wäre.
//
// Vorsicht: Manche Meldungen setzen die Beschriftung in eine eigene Zeile
// ("Hersteller:" und erst darunter die Firma). Eine solche Zeile als
// Vergleichsname zu nehmen, würde zu Fehltreffern führen – sie wird deshalb
// übersprungen, ebenso ein vorangestelltes "Hersteller:" in derselben Zeile.
const NUR_BESCHRIFTUNG = /^(hersteller|inverkehrbringer|firma|kontakt|anschrift)\s*[:\-]?\s*$/i;

function ersteZeile(wert) {
  const zeilen = String(wert || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .filter(z => !NUR_BESCHRIFTUNG.test(z));
  const erste = zeilen[0] || '';
  return erste.replace(/^(hersteller|inverkehrbringer|firma)\s*[:\-]\s*/i, '').trim();
}

// ---------------------------------------------------------------------------
// Namensabgleich mit Wortgewichtung.
// Reine Zeichenketten-Ähnlichkeit scheitert an Produktnamen wie
// "Kölln Zauberfleks Schoko (375g)" vs. "Kölln Müsli Schoko". Deshalb wird
// hier über Wörter verglichen: lange Wörter (Marke, Produktlinie) zählen mehr
// als kurze, Mengenangaben und Füllwörter fallen raus.
// ---------------------------------------------------------------------------
const NOISE_WORDS = new Set([
  'g', 'kg', 'mg', 'ml', 'cl', 'l', 'stk', 'stueck', 'stück', 'packung', 'pack',
  'beutel', 'dose', 'glas', 'flasche', 'becher', 'tafel', 'der', 'die', 'das',
  'und', 'mit', 'im', 'in', 'von', 'vom', 'fuer', 'für', 'pro', 'ca', 'je'
]);

function normalizeTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[®™©]/g, ' ')
    .replace(/[^a-zäöüß0-9]+/g, ' ')
    .split(' ')
    .filter(t => t.length >= 2 && !NOISE_WORDS.has(t) && !/^\d+$/.test(t));
}

function nameScore(name, recallTitle) {
  const a = normalizeTokens(name);
  const b = normalizeTokens(recallTitle);
  if (!a.length || !b.length) return 0;

  let gewichtGesamt = 0;
  let gewichtTreffer = 0;

  for (const token of a) {
    const gewicht = token.length >= 5 ? 2 : 1; // längere Wörter sind aussagekräftiger
    gewichtGesamt += gewicht;

    if (b.includes(token)) {
      gewichtTreffer += gewicht;
      continue;
    }
    // Teiltreffer: "Zauberfleks" vs. "Zauberflek", "Schokolade" vs. "Schoko"
    const stamm = token.slice(0, 5);
    if (b.some(other => other.startsWith(stamm) || token.startsWith(other.slice(0, 5)))) {
      gewichtTreffer += gewicht * 0.6;
    }
  }

  const wortScore = gewichtGesamt ? gewichtTreffer / gewichtGesamt : 0;
  const zeichenScore = similarity(name, recallTitle) * 0.9; // Rückfallebene
  return Math.max(wortScore, zeichenScore);
}

// Eine Meldung beschreibt dasselbe Produkt in mehreren Feldern: "title" ist
// die Überschrift, "product" die ausführliche Bezeichnung, "manufacturer" die
// Herstellerzeile (hilfreich bei Marken wie Kölln oder Wurzener, die im
// Produktnamen stehen). Verglichen wird gegen alle drei, der beste Wert zählt.
function besterNameScore(name, recall) {
  if (!name) return 0;
  const felder = [recall.title, recall.product, ersteZeile(recall.manufacturer)];
  let best = 0;
  for (const f of felder) {
    if (!f) continue;
    const s = nameScore(name, f);
    if (s > best) best = s;
  }
  return best;
}

// Liefert die nach Namen passenden Rückrufe, beste zuerst.
function findeKandidaten(name, rueckrufe) {
  if (!name) return [];
  return rueckrufe
    .map(r => ({ recall: r, score: besterNameScore(name, r) }))
    .filter(c => c.score >= SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// Zweistufige Prüfung:
//   Stufe 1 – der Name grenzt ein, welche Meldungen überhaupt in Frage kommen.
//   Stufe 2 – die Chargennummer entscheidet innerhalb dieser Auswahl.
//
// Die frühere Variante hat bei manueller Chargeneingabe blind alle Meldungen
// durchsucht. Da Chargennummern nicht herstellerübergreifend eindeutig sind,
// entstanden dabei Fehlalarme. Ein reiner Chargentreffer ohne Namen gilt jetzt
// als Hinweis, der bestätigt werden muss, nicht als Warnung.
// ---------------------------------------------------------------------------
app.post('/api/check', async (req, res) => {
  const barcode = req.body?.barcode ? String(req.body.barcode).trim() : '';
  const charge = req.body?.charge ? String(req.body.charge).trim() : '';
  const mhd = req.body?.mhd ? String(req.body.mhd).trim() : '';
  const bezeichnung = req.body?.bezeichnung ? String(req.body.bezeichnung).trim() : '';

  if (!barcode && !charge && !mhd && !bezeichnung) {
    return res.status(400).json({ error: 'Bitte Barcode, Bezeichnung, MHD oder Chargennummer angeben' });
  }

  const product = barcode ? await lookupBarcode(barcode).catch(() => null) : null;

  // Die manuelle Eingabe hat Vorrang: Wer die Packung in der Hand hält, weiß
  // mehr als die Datenbank.
  const name = bezeichnung || product?.name || null;
  const nameQuelle = bezeichnung ? 'manuell' : (product?.name ? 'datenbank' : null);

  const alleRueckrufe = [...testRecalls, ...recallCache];
  const kandidaten = findeKandidaten(name, alleRueckrufe);

  // Die Meldungen tragen mehr verwertbare Angaben, als bisher weitergereicht
  // wurden: MHD, Verpackungseinheit, Hersteller und die betroffenen
  // Bundesländer. Letztere dienen ausdrücklich NICHT als Filter – wer an einer
  // Landesgrenze wohnt oder etwas mitgebracht bekommt, wäre sonst ungewarnt.
  // Sie werden nur angezeigt, damit der Mensch selbst einordnen kann.
  const kandidatenAusgabe = kandidaten.slice(0, 5).map(c => ({
    id: c.recall.id || c.recall.title,
    titel: c.recall.title,
    produkt: c.recall.product || '',
    hersteller: ersteZeile(c.recall.manufacturer),
    grund: c.recall.reason,
    chargen: c.recall.lotNumbers || '',
    mhd: c.recall.bestBefore || '',
    packung: c.recall.packaging || '',
    laender: Array.isArray(c.recall.affectedStates) ? c.recall.affectedStates : [],
    grenztEin: recallGrenztEin(c.recall),
    gemeldet: c.recall.published || null,
    score: Math.round(c.score * 100) / 100
  }));

  // ---- Fall A: Name vorhanden ------------------------------------------
  if (name) {
    if (kandidaten.length) {
      // Eine Meldung ohne Charge und ohne MHD betrifft die ganze Produktion.
      // Dann gibt es nichts zu vergleichen und der Namenstreffer genügt.
      const pauschal = kandidaten.find(c => !recallGrenztEin(c.recall));
      if (pauschal) {
        return res.json({
          status: 'treffer_bestaetigt',
          barcode: barcode || null, charge: charge || null, mhd: mhd || null,
          name, nameQuelle, produkt: product, treffer: pauschal.recall,
          pauschal: true, kandidaten: kandidatenAusgabe
        });
      }
    }

    if (kandidaten.length && (charge || mhd)) {
      const bestaetigt = kandidaten.find(c =>
        (charge && recallContainsCharge(c.recall, charge)) ||
        (mhd && recallContainsMhd(c.recall, mhd))
      );
      if (bestaetigt) {
        return res.json({
          status: 'treffer_bestaetigt',
          barcode: barcode || null, charge: charge || null, mhd: mhd || null,
          name, nameQuelle, produkt: product, treffer: bestaetigt.recall,
          pauschal: false, kandidaten: kandidatenAusgabe
        });
      }
      return res.json({
        status: 'charge_weicht_ab',
        barcode: barcode || null, charge: charge || null, mhd: mhd || null,
        name, nameQuelle, produkt: product, treffer: null,
        kandidaten: kandidatenAusgabe
      });
    }

    if (kandidaten.length) {
      // Name passt, Merkmal fehlt noch – nachfragen statt warnen.
      return res.json({
        status: 'rueckfrage',
        barcode: barcode || null, charge: null, mhd: null, name, nameQuelle,
        produkt: product, treffer: null,
        kandidaten: kandidatenAusgabe
      });
    }

    return res.json({
      status: 'kein_rueckruf',
      barcode: barcode || null, charge: charge || null, mhd: mhd || null,
      name, nameQuelle, produkt: product, treffer: null, kandidaten: []
    });
  }

  // ---- Fall B: kein Name, aber eine Chargennummer -----------------------
  if (charge) {
    const chargenFunde = alleRueckrufe
      .filter(r => recallContainsCharge(r, charge))
      .slice(0, 5)
      .map(r => ({
        id: r.id || r.title,
        titel: r.title,
        grund: r.reason,
        chargen: r.lotNumbers || '',
        gemeldet: r.published || null,
        score: null
      }));

    return res.json({
      status: chargenFunde.length ? 'nur_charge_hinweis' : 'kein_rueckruf',
      barcode: barcode || null, charge, name: null, nameQuelle: null,
      produkt: null, treffer: null, kandidaten: chargenFunde
    });
  }

  // ---- Fall C: Barcode unbekannt, nichts zum Vergleichen ----------------
  return res.json({
    status: 'name_noetig',
    barcode: barcode || null, charge: null, name: null, nameQuelle: null,
    produkt: null, treffer: null, kandidaten: []
  });
});

// ---------------------------------------------------------------------------
// Push-Benachrichtigungen
// ---------------------------------------------------------------------------

// Öffentlichen Schlüssel abholen (braucht der Browser zum Abonnieren)
app.get('/api/push/key', (req, res) => {
  res.json({ publicKey: vapidKeys.publicKey });
});

// Browser meldet sein Push-Abo an
app.post('/api/push/subscribe', (req, res) => {
  const { deviceId, subscription } = req.body || {};
  if (!deviceId || !subscription) {
    return res.status(400).json({ error: 'deviceId und subscription erforderlich' });
  }
  subscriptions[deviceId] = subscription;
  console.log(`[push] Abo gespeichert für Gerät ${deviceId}`);
  res.json({ ok: true });
});

// Testnachricht direkt schicken
app.post('/api/push/test', async (req, res) => {
  const { deviceId } = req.body || {};
  const sub = subscriptions[deviceId];
  if (!sub) return res.status(404).json({ error: 'Kein Push-Abo für dieses Gerät' });
  try {
    await sendPush(deviceId, {
      title: 'Angelus Vit',
      body: 'Testbenachrichtigung – Push funktioniert.'
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function sendPush(deviceId, payload) {
  const sub = subscriptions[deviceId];
  if (!sub) return false;
  try {
    await webpush.sendNotification(sub, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.error(`[push] Versand an ${deviceId} fehlgeschlagen:`, err.statusCode || err.message);
    // Abgelaufene Abos entfernen
    if (err.statusCode === 404 || err.statusCode === 410) delete subscriptions[deviceId];
    return false;
  }
}

// ---------------------------------------------------------------------------
// Gespeicherte Einkäufe
// ---------------------------------------------------------------------------

app.get('/api/purchases', (req, res) => {
  const deviceId = req.query.deviceId;
  if (!deviceId) return res.status(400).json({ error: 'deviceId fehlt' });
  res.json({ purchases: purchases.filter(p => p.deviceId === deviceId) });
});

app.post('/api/purchases', (req, res) => {
  const { deviceId, barcode, name, charge, mhd, status } = req.body || {};
  if (!deviceId) return res.status(400).json({ error: 'deviceId fehlt' });

  const entry = {
    id: purchaseId++,
    deviceId,
    barcode: barcode || '',
    name: name || 'Unbekanntes Produkt',
    charge: charge || '',
    mhd: mhd || '',
    status: status || 'unklar',
    date: new Date().toISOString(),
    notified: []
  };
  purchases.push(entry);
  res.json({ ok: true, purchase: entry });
});

app.post('/api/purchases/consumed', (req, res) => {
  const { deviceId, purchaseId: pid, verzehrt, wann } = req.body || {};
  const purchase = purchases.find(p => p.id === pid && p.deviceId === deviceId);
  if (!purchase) return res.status(404).json({ error: 'Einkauf nicht gefunden' });

  purchase.verzehrt = !!verzehrt;
  purchase.verzehrtBeantwortetAm = new Date().toISOString();
  // Zeitraum des letzten Verzehrs: heute | gestern | tage | woche
  purchase.verzehrtWann = ['heute', 'gestern', 'tage', 'woche'].includes(wann) ? wann : null;
  console.log(`[antwort] Gerät ${deviceId}: "${purchase.name}" verzehrt = ${purchase.verzehrt}`);

  res.json({ ok: true, purchase });
});

app.post('/api/purchases/delete', (req, res) => {
  const { deviceId, id } = req.body || {};
  const idx = purchases.findIndex(p => p.id === id && p.deviceId === deviceId);
  if (idx >= 0) purchases.splice(idx, 1);
  res.json({ ok: true });
});

// Alles zu einem Gerät löschen: Einkäufe und das Push-Abo. Art. 17 DSGVO
// verlangt das, und eine Klinik fragt im Zweifel als Erstes danach.
app.post('/api/purchases/forget', (req, res) => {
  const { deviceId } = req.body || {};
  if (!deviceId) return res.status(400).json({ error: 'deviceId fehlt' });

  const vorher = purchases.length;
  for (let i = purchases.length - 1; i >= 0; i--) {
    if (purchases[i].deviceId === deviceId) purchases.splice(i, 1);
  }
  const hatteAbo = Object.prototype.hasOwnProperty.call(subscriptions, deviceId);
  delete subscriptions[deviceId];

  const weg = vorher - purchases.length;
  console.log(`[loeschen] Gerät ${deviceId}: ${weg} Einkäufe entfernt, Abo ${hatteAbo ? 'gelöscht' : 'war keins da'}`);
  res.json({ ok: true, geloescht: weg, aboGeloescht: hatteAbo });
});

// ---------------------------------------------------------------------------
// Automatisches Verfallen
//
// Ein Einkauf wird nur so lange gebraucht, wie das Produkt verzehrt werden
// kann. Danach ist er ein Datensatz ohne Zweck - und je weniger davon
// herumliegt, desto weniger kann verlorengehen.
// ---------------------------------------------------------------------------

const AUFBEWAHRUNG_NACH_MHD_TAGE = 60;
const AUFBEWAHRUNG_OHNE_MHD_TAGE = 180;
const TAG_MS = 24 * 60 * 60 * 1000;

function alsDatum(text) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(text || '').trim());
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getFullYear() !== Number(m[3]) || d.getMonth() !== Number(m[2]) - 1) return null;
  return d;
}

function raeumeAlteEinkaeufe() {
  const jetzt = Date.now();
  const vorher = purchases.length;

  for (let i = purchases.length - 1; i >= 0; i--) {
    const p = purchases[i];
    const mhd = alsDatum(p.mhd);
    const grenze = mhd
      ? mhd.getTime() + AUFBEWAHRUNG_NACH_MHD_TAGE * TAG_MS
      : Date.parse(p.date) + AUFBEWAHRUNG_OHNE_MHD_TAGE * TAG_MS;
    if (Number.isFinite(grenze) && jetzt > grenze) purchases.splice(i, 1);
  }

  const weg = vorher - purchases.length;
  if (weg) console.log(`[aufraeumen] ${weg} abgelaufene Einkäufe gelöscht`);
  return weg;
}

// ---------------------------------------------------------------------------
// TEST-FUNKTION (nur für den Prototyp!)
// Erklärt ein bereits gespeichertes Produkt zum Rückruf und löst damit
// den kompletten Benachrichtigungs-Ablauf aus.
// ---------------------------------------------------------------------------
app.post('/api/test/recall', async (req, res) => {
  const { deviceId, purchaseId: pid, grund, verzoegerungSekunden } = req.body || {};
  const purchase = purchases.find(p => p.id === pid && p.deviceId === deviceId);
  if (!purchase) return res.status(404).json({ error: 'Einkauf nicht gefunden' });

  const fakeRecall = {
    id: 'TEST-' + Date.now(),
    title: purchase.name,
    reason: grund || 'TESTFALL – Kontamination (simuliert, kein echter Rückruf)',
    lotNumbers: purchase.charge || '',
    barcode: purchase.barcode || '',
    published: new Date().toISOString(),
    istTestfall: true
  };

  const delaySek = Number(verzoegerungSekunden) || 0;

  if (delaySek > 0) {
    // Verzögert auslösen, damit die Benachrichtigung ankommt, während
    // die App bereits geschlossen ist.
    setTimeout(async () => {
      testRecalls.unshift(fakeRecall);
      const versendet = await matchPurchasesAgainstRecalls([fakeRecall]);
      console.log(`[test] Verzögerter Testrückruf ausgelöst, ${versendet} Benachrichtigung(en) versendet`);
    }, delaySek * 1000);

    return res.json({ ok: true, recall: fakeRecall, verzoegertUm: delaySek });
  }

  testRecalls.unshift(fakeRecall);
  const versendet = await matchPurchasesAgainstRecalls([fakeRecall]);
  res.json({ ok: true, recall: fakeRecall, benachrichtigungenVersendet: versendet });
});

// ---------------------------------------------------------------------------
// Abgleich: neue Rückrufe gegen gespeicherte Einkäufe → Push verschicken
// ---------------------------------------------------------------------------
// Bewertet einen gespeicherten Einkauf gegen eine Rückrufmeldung.
// Ergebnis: 'bestaetigt', 'verdacht' oder null.
function bewerteTreffer(purchase, recall) {
  // Hinweis: Früher stand hier ein Abgleich über recall.barcode. Die Auswertung
  // der 223 echten Meldungen hat ergeben, dass die Quelle überhaupt kein
  // Barcode- oder EAN-Feld liefert – der Zweig konnte nie zutreffen und ist
  // deshalb entfallen.

  const nameTrifft =
    purchase.name && besterNameScore(purchase.name, recall) >= SIMILARITY_THRESHOLD;
  const chargeTrifft =
    purchase.charge && purchase.charge !== '–' &&
    recallContainsCharge(recall, purchase.charge);
  const mhdTrifft =
    purchase.mhd && purchase.mhd !== '–' &&
    recallContainsMhd(recall, purchase.mhd);

  if (!nameTrifft && !chargeTrifft && !mhdTrifft) return null;

  // Die Meldung nennt kein Eingrenzungsmerkmal: betroffen ist die gesamte
  // Produktion. Dann ist jeder Käufer dieses Produkts betroffen und es gibt
  // nichts zu vergleichen – der Namenstreffer ist die Warnung.
  if (nameTrifft && !recallGrenztEin(recall)) return 'bestaetigt';

  // Richtiges Produkt und passendes Merkmal.
  if (nameTrifft && (chargeTrifft || mhdTrifft)) return 'bestaetigt';

  // Nur eine Stufe: reicht für eine Warnung nicht aus, aber für eine Rückfrage.
  // Der Name allein sagt nichts über die Charge, und Chargennummern sind nicht
  // herstellerübergreifend eindeutig.
  return 'verdacht';
}

async function matchPurchasesAgainstRecalls(newRecalls) {
  let count = 0;

  for (const purchase of purchases) {
    for (const recall of newRecalls) {
      const recallId = recall.id || recall.title;
      if (purchase.notified.includes(recallId)) continue; // schon gemeldet

      const stufe = bewerteTreffer(purchase, recall);
      if (!stufe) continue;

      purchase.status = stufe === 'bestaetigt' ? 'warn' : 'verdacht';
      purchase.notified.push(recallId);
      // Grund mitliefern, damit die App ihn auch ohne Push-Mitteilung zeigt
      purchase.rueckrufGrund = recall.reason || '';
      // Vollständige Produktbezeichnung aus der amtlichen Meldung
      purchase.rueckrufTitel = recall.title || '';

      const testVorsatz = recall.istTestfall ? 'TEST: ' : '';
      const produktText = `${purchase.name}${purchase.charge && purchase.charge !== '–' ? ' (Charge ' + purchase.charge + ')' : ''}`;

      const ok = await sendPush(purchase.deviceId, {
        title: stufe === 'bestaetigt'
          ? `${testVorsatz}Rückruf für dein Produkt`
          : `${testVorsatz}Möglicher Rückruf – bitte prüfen`,
        body: stufe === 'bestaetigt'
          ? `${produktText}: ${recall.reason || 'Rückruf gemeldet'}`
          : `Eine Meldung könnte auf ${produktText} zutreffen. Bitte Chargennummer auf der Verpackung vergleichen.`,
        url: `/?warnung=${purchase.id}&produkt=${encodeURIComponent(purchase.name)}&stufe=${stufe}`
      });
      if (ok) count++;
    }
  }
  return count;
}

app.listen(PORT, async () => {
  console.log(`Angelus-Vit-Backend läuft auf http://localhost:${PORT}`);
  await refreshRecalls();
  raeumeAlteEinkaeufe();
  setInterval(refreshRecalls, RECALL_REFRESH_MS);
  setInterval(raeumeAlteEinkaeufe, RECALL_REFRESH_MS);
});
