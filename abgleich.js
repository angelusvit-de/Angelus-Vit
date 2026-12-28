// Angelus Vit – Abgleich Produkt ↔ Rückrufmeldung
//
// Eigenes Modul, damit sich der Abgleich ohne laufenden Server testen lässt
// (test/abgleich.test.js). Der Server nutzt nur die Funktionen hier.
//
// Grundsatz: Ein "Rückruf bestätigt" ist eine starke Aussage. Er braucht
//   1. einen deutlichen Namenstreffer (nicht nur ein gemeinsames Wortende
//      wie "…wurst" oder ein gemeinsamer Wortanfang wie "Hähnchen…") und
//   2. ein passendes Merkmal (Charge oder MHD) in den Feldern der Meldung,
//      die die betroffene Ware beschreiben – nicht irgendwo in Anschrift,
//      Postleitzahl oder Link.
// Was nur ähnlich ist, wird eine Rückfrage, keine Warnung.

// Ab diesem Wert kommt eine Meldung als Kandidat in Frage (Rückfrage).
export const KANDIDAT_AB = 0.45;
// Ab diesem Wert genügt der Name zusammen mit Charge oder MHD für eine Warnung.
export const BESTAETIGT_AB = 0.6;
// Meldungen ohne Charge und MHD betreffen die ganze Produktion. Dort entscheidet
// der Name allein – deshalb muss er besonders gut passen.
export const PAUSCHAL_AB = 0.75;

// ---------------------------------------------------------------- Zeichen
function bigrams(str) {
  const s = String(str || '').toLowerCase().replace(/[^a-zäöüß0-9 ]/g, '').trim();
  const result = [];
  for (let i = 0; i < s.length - 1; i++) result.push(s.slice(i, i + 2));
  return result;
}

export function similarity(a, b) {
  const bgA = bigrams(a);
  const bgB = bigrams(b);
  if (!bgA.length || !bgB.length) return 0;
  const pool = [...bgB];
  let matches = 0;
  for (const bg of bgA) {
    const idx = pool.indexOf(bg);
    if (idx !== -1) { matches++; pool.splice(idx, 1); }
  }
  return (2 * matches) / (bgA.length + bgB.length);
}

// ---------------------------------------------------------------- Wörter
const NOISE_WORDS = new Set([
  'g', 'kg', 'mg', 'ml', 'cl', 'l', 'stk', 'stueck', 'stück', 'packung', 'pack',
  'beutel', 'dose', 'glas', 'flasche', 'becher', 'tafel', 'der', 'die', 'das',
  'und', 'mit', 'im', 'in', 'von', 'vom', 'fuer', 'für', 'pro', 'ca', 'je',
  'gramm', 'kilogramm', 'liter', 'milliliter', 'stueck', 'bio', 'ja', 'classic',
  'original', 'neu', 'sorte', 'sorten', 'verschiedene', 'produkte', 'produkt',
  'update', 'marke', 'marken',
  // Handelsmarken und Händler stehen auf tausenden unterschiedlichen
  // Produkten und sagen über das einzelne Produkt nichts aus
  'gut', 'günstig', 'guenstig', 'rewe', 'beste', 'wahl', 'edeka', 'aldi', 'lidl',
  'penny', 'netto', 'kaufland', 'globus', 'dm', 'rossmann', 'norma', 'real'
]);

export function normalizeTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[®™©]/g, ' ')
    .replace(/[^a-zäöüß0-9]+/g, ' ')
    .split(' ')
    .filter(t => t.length >= 2 && !NOISE_WORDS.has(t) && !/^\d+$/.test(t));
}

// Lange Wörter, die trotzdem nur eine Warengattung oder Zubereitung
// beschreiben – sie machen allein noch keinen Kandidaten
const GATTUNG = new Set([
  'schokolade', 'gemahlen', 'getrocknet', 'tiefgefroren', 'geschmack', 'gehackt',
  'geraeuchert', 'geräuchert', 'scheiben', 'streifen', 'spaghetti', 'nudeln',
  'joghurt', 'kaesekuchen', 'mischung', 'gewuerz', 'gewürz', 'sonnenblumenkerne'
]);

function gewicht(token) { return token.length >= 5 ? 2 : 1; }

// Wie gut findet sich ein Wort in der anderen Wortliste wieder?
// 1   = gleiches Wort
// 0.8 = eines ist der Anfang des anderen ("Pinienkerne"/"Pinienkernen",
//       "Schoko"/"Schokolade", "Zauberflek"/"Zauberfleks"), kürzeres ≥ 5 Zeichen
// 0   = sonst. Gemeinsame Wortanfänge zusammengesetzter Wörter
//       ("Hähnchenbrustfilet"/"Hähnchengeschmack") und gemeinsame Enden
//       ("Fleischwurst"/"Leberwurst") zählen ausdrücklich nicht.
function wortTreffer(token, liste) {
  if (liste.includes(token)) return 1;
  for (const o of liste) {
    const kurz = token.length <= o.length ? token : o;
    const lang = token.length <= o.length ? o : token;
    if (kurz.length >= 5 && lang.startsWith(kurz) && lang.length - kurz.length <= 3) return 0.8;
  }
  return 0;
}

function abdeckung(a, b) {
  let gesamt = 0, treffer = 0;
  for (const t of a) {
    gesamt += gewicht(t);
    // Gattungswörter zählen nur halb: "Schokolade" verbindet noch kein Produkt
    treffer += gewicht(t) * wortTreffer(t, b) * (GATTUNG.has(t) ? 0.5 : 1);
  }
  return gesamt ? treffer / gesamt : 0;
}

// Zwei Werte, beide 0…1:
//   score – streng, für eine Warnung. Beide Richtungen zählen: Der Produktname
//           muss sich in der Meldung wiederfinden UND die Meldung im Namen.
//           Ein einzelnes gemeinsames Gattungswort ("Salami") reicht nicht.
//   breit – großzügig, nur für "Könnte dieses Produkt sein". Lieber einmal zu
//           viel nachfragen, als eine echte Meldung zu übersehen. Dazu zählt
//           auch ein gemeinsames langes, markentypisches Wort ("Aptamil").
export function nameWerte(name, recallTitle) {
  const a = normalizeTokens(name);
  const b = normalizeTokens(recallTitle);
  if (!a.length || !b.length) return { score: 0, breit: 0 };
  const p = abdeckung(a, b);
  const r = abdeckung(b, a);
  let score = p + r ? (2 * p * r) / (p + r) : 0;
  // Zeichenvergleich nur als Rettung für fast identische Schreibweisen
  const zeichen = similarity(name, recallTitle);
  if (zeichen >= 0.85) score = Math.max(score, zeichen);
  const markenwort = a.some(t => t.length >= 7 && !GATTUNG.has(t) && b.includes(t));
  const breit = Math.max(score, p, r, markenwort ? KANDIDAT_AB : 0);
  return { score, breit };
}

export function nameScore(name, recallTitle) {
  return nameWerte(name, recallTitle).score;
}

// ---------------------------------------------------------------- Meldung
const NUR_BESCHRIFTUNG = /^(hersteller|inverkehrbringer|firma|kontakt|anschrift)\s*[:\-]?\s*$/i;

export function ersteZeile(wert) {
  const zeilen = String(wert || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .filter(z => !NUR_BESCHRIFTUNG.test(z));
  const erste = zeilen[0] || '';
  return erste.replace(/^(hersteller|inverkehrbringer|firma)\s*[:\-]\s*/i, '').trim();
}

// Produktname gegen Überschrift und Produktbezeichnung der Meldung. Steht die
// Marke nur in der Herstellerzeile, darf sie den Namen ergänzen
// ("Kölln Müsli" ↔ Meldung "Müsli", Hersteller "Peter Kölln").
export function besteNameWerte(name, recall) {
  const best = { score: 0, breit: 0 };
  if (!name) return best;
  const hersteller = ersteZeile(recall.manufacturer);
  const felder = [recall.title, recall.product]
    .filter(Boolean)
    .flatMap(f => hersteller ? [f, f + ' ' + hersteller] : [f]);
  for (const f of felder) {
    const w = nameWerte(name, f);
    if (w.score > best.score) best.score = w.score;
    if (w.breit > best.breit) best.breit = w.breit;
  }
  return best;
}

export function besterNameScore(name, recall) {
  return besteNameWerte(name, recall).score;
}

// marke: aus der Produktdatenbank, dort getrennt vom Namen gespeichert.
// Verglichen wird mit und ohne Marke, der bessere Wert zählt.
function namensVarianten(name, marke) {
  const m = String(marke || '').split(',')[0].trim();
  if (!m || normalizeTokens(name).some(t => normalizeTokens(m).includes(t))) return [name];
  return [name, m + ' ' + name];
}

export function findeKandidaten(name, rueckrufe, marke) {
  if (!name) return [];
  const varianten = namensVarianten(name, marke);
  return rueckrufe
    .map(r => {
      const w = { score: 0, breit: 0 };
      for (const v of varianten) {
        const x = besteNameWerte(v, r);
        w.score = Math.max(w.score, x.score);
        w.breit = Math.max(w.breit, x.breit);
      }
      return { recall: r, ...w };
    })
    .filter(c => c.breit >= KANDIDAT_AB)
    .sort((a, b) => b.score - a.score || b.breit - a.breit);
}

// Nennt die Meldung Charge oder MHD? Sonst ist die ganze Produktion betroffen.
export function recallGrenztEin(recall) {
  const charge = String(recall.lotNumbers || '').trim();
  const mhd = String(recall.bestBefore || '').trim();
  return !!(charge || mhd);
}

// Nur die Felder, die die betroffene Ware beschreiben. Anschrift, Freitext,
// Links und Bilder bleiben draußen – dort stehen Postleitzahlen, Telefon- und
// Veröffentlichungsdaten, die sonst zufällig wie Charge oder MHD aussehen.
function warenText(recall) {
  return [recall.lotNumbers, recall.bestBefore, recall.product, recall.title,
          recall.packaging].filter(Boolean).join('\n');
}

function chargenTeile(text) {
  return String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

// Charge als ganzes Merkmal, nicht als Bruchstück einer längeren Nummer.
// "L 2456", "L-2456" und "L2456" gelten als gleich; "2456" passt nicht auf
// "324567".
export function recallContainsCharge(recall, charge) {
  const gesucht = chargenTeile(charge).join('');
  if (gesucht.length < 4) return false; // zu kurz → zu viele Zufallstreffer
  const teile = chargenTeile(warenText(recall));
  for (let i = 0; i < teile.length; i++) {
    let s = '';
    for (let j = i; j < teile.length && s.length < gesucht.length; j++) {
      s += teile[j];
      if (s === gesucht) return true;
    }
  }
  return false;
}

const DATUM_MUSTER = /\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/g;

function datumNormal(tag, monat, jahr) {
  const j = jahr.length === 2 ? '20' + jahr : jahr;
  return `${tag.padStart(2, '0')}.${monat.padStart(2, '0')}.${j}`;
}

export function datenAus(text) {
  const treffer = new Set();
  let m;
  DATUM_MUSTER.lastIndex = 0;
  while ((m = DATUM_MUSTER.exec(String(text || ''))) !== null) {
    treffer.add(datumNormal(m[1], m[2], m[3]));
  }
  return treffer;
}

export function recallContainsMhd(recall, mhd) {
  const gesucht = datenAus(mhd);
  if (!gesucht.size) return false;
  const vorhanden = datenAus(warenText(recall));
  for (const d of gesucht) if (vorhanden.has(d)) return true;
  return false;
}

// ---------------------------------------------------------------- Urteil
// Ein Produkt gegen eine Liste von Meldungen. Ergebnis wie bisher von
// /api/check erwartet: status, treffer, pauschal, kandidaten, gruende.
export function pruefe({ name, marke, charge, mhd }, rueckrufe) {
  const kandidaten = findeKandidaten(name, rueckrufe, marke);

  if (name && kandidaten.length) {
    const pauschal = kandidaten.find(c => !recallGrenztEin(c.recall) && c.score >= PAUSCHAL_AB);
    if (pauschal) {
      return { status: 'treffer_bestaetigt', treffer: pauschal.recall, pauschal: true,
               gruende: ['name', 'ganze Produktion'], kandidaten };
    }

    if (charge || mhd) {
      for (const c of kandidaten) {
        if (c.score < BESTAETIGT_AB) continue;
        const gruende = ['name'];
        if (charge && recallContainsCharge(c.recall, charge)) gruende.push('charge');
        if (mhd && recallContainsMhd(c.recall, mhd)) gruende.push('mhd');
        if (gruende.length > 1) {
          return { status: 'treffer_bestaetigt', treffer: c.recall, pauschal: false, gruende, kandidaten };
        }
      }
      // Merkmal passt nur zu einem schwach ähnlichen Produkt → nachfragen
      const schwach = kandidaten.some(c =>
        (charge && recallContainsCharge(c.recall, charge)) || (mhd && recallContainsMhd(c.recall, mhd)));
      if (schwach) return { status: 'rueckfrage', treffer: null, kandidaten };
      // Eine ähnliche Meldung betrifft die ganze Produktion: Dort lässt sich
      // über Charge und MHD nichts ausschließen → der Mensch vergleicht selbst
      if (kandidaten.some(c => !recallGrenztEin(c.recall))) {
        return { status: 'rueckfrage', treffer: null, kandidaten };
      }
      return { status: 'charge_weicht_ab', treffer: null, kandidaten };
    }

    return { status: 'rueckfrage', treffer: null, kandidaten };
  }

  if (name) return { status: 'kein_rueckruf', treffer: null, kandidaten: [] };
  return { status: null, treffer: null, kandidaten: [] };
}

// Gespeicherter Einkauf gegen eine neue Meldung (für Push).
// 'bestaetigt', 'verdacht' oder null.
export function bewerteTreffer(purchase, recall) {
  const ohne = v => !v || v === '–';
  const w = ohne(purchase.name) ? { score: 0, breit: 0 } : besteNameWerte(purchase.name, recall);
  const score = w.score;
  const chargeTrifft = !ohne(purchase.charge) && recallContainsCharge(recall, purchase.charge);
  const mhdTrifft = !ohne(purchase.mhd) && recallContainsMhd(recall, purchase.mhd);

  if (!recallGrenztEin(recall) && score >= PAUSCHAL_AB) return 'bestaetigt';
  if (score >= BESTAETIGT_AB && (chargeTrifft || mhdTrifft)) return 'bestaetigt';
  if (w.breit >= KANDIDAT_AB) return 'verdacht';
  // Ohne Namen: nur eine lange, eindeutige Charge ist einen Hinweis wert.
  // Ein gleiches Datum allein ist Zufall und kein Grund für eine Nachricht.
  if (chargeTrifft && chargenTeile(purchase.charge).join('').length >= 6) return 'verdacht';
  return null;
}
