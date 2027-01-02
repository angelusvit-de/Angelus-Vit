// Rückruf-Abgleich gegen echte Meldungen von lebensmittelwarnung.de
// (Stand Dezember 2026, test/fixtures/rueckrufe-2026-12.json).
//
// Zwei Seiten, beide Pflicht:
//   - Fehlalarme: ähnliche, aber andere Produkte dürfen nie "Rückruf
//     bestätigt" ergeben.
//   - Treffer: das zurückgerufene Produkt mit passendem MHD oder passender
//     Charge muss immer erkannt werden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  pruefe, bewerteTreffer, recallContainsCharge, recallContainsMhd, nameScore, datenAus, recallGrenztEin
} from '../kern/abgleich.js';

const hier = path.dirname(fileURLToPath(import.meta.url));
const R = JSON.parse(fs.readFileSync(path.join(hier, 'fixtures/rueckrufe-2026-12.json'), 'utf8'));
const meldung = titel => R.find(r => r.title.startsWith(titel));

// ------------------------------------------------------------ Fehlalarme
const ANDERE_PRODUKTE = [
  'Fleischwurst',              // früher ähnlich zu "Leberwurst fein" (…wurst)
  'Hähnchenbrustfilet',        // früher ähnlich zu "…mit Hähnchengeschmack"
  'Gut&Günstig Butter',        // Handelsmarke allein ist kein Treffer
  'Kinder Schokolade',
  'Barilla Spaghetti',
  'Haselnüsse gemahlen',
  'Nutella',
  'Bio Mozzarella Kugel',
  'Weichkäse',
  'Salami Classic',
  'Rapunzel Mandeln'           // gleiche Marke, anderes Produkt
];

for (const name of ANDERE_PRODUKTE) {
  test(`Fehlalarm: "${name}" wird nie als Rückruf bestätigt`, () => {
    // Mit einem Datum, das in einer echten Meldung vorkommt – gleiche Daten
    // sind häufig und dürfen allein nichts auslösen
    for (const mhd of ['', '04.12.2026', '31.12.2026', '15.09.2027']) {
      const u = pruefe({ name, mhd, charge: '' }, R);
      assert.notEqual(u.status, 'treffer_bestaetigt', `${name} mit MHD ${mhd}: ${u.treffer && u.treffer.title}`);
    }
  });
}

test('Fehlalarm: ähnliche Wörter zählen nicht als gleiches Produkt', () => {
  assert.ok(nameScore('Fleischwurst', 'Leberwurst fein 100 Gramm') < 0.45);
  assert.ok(nameScore('Hähnchenbrustfilet', 'Instantnudeln mit Hähnchengeschmack') < 0.45);
});

test('Fehlalarm: Charge nur als ganze Nummer, nicht als Bruchstück oder Postleitzahl', () => {
  const r = meldung('Leberwurst fein');
  assert.equal(recallContainsCharge(r, '3825082'), true);
  assert.equal(recallContainsCharge(r, '38250'), false);   // Bruchstück
  assert.equal(recallContainsCharge(r, '31515'), false);   // Postleitzahl des Herstellers
  assert.equal(recallContainsCharge(r, '123'), false);     // zu kurz
});

test('Fehlalarm: gleiches Datum ohne Namenstreffer löst keine Nachricht aus', () => {
  const r = meldung('Leberwurst fein');
  assert.equal(bewerteTreffer({ name: 'Nutella', mhd: '04.12.2026', charge: '–' }, r), null);
  assert.equal(bewerteTreffer({ name: 'Unbekanntes Produkt', mhd: '04.12.2026', charge: '–' }, { ...r, title: 'x', product: 'x' }), null);
});

// ------------------------------------------------------------ Treffer
test('Treffer: Name und MHD aus der Meldung', () => {
  const u = pruefe({ name: 'Leberwurst fein', mhd: '04.12.2026', charge: '' }, R);
  assert.equal(u.status, 'treffer_bestaetigt');
  assert.match(u.treffer.title, /Leberwurst fein/);
  assert.deepEqual(u.gruende, ['name', 'mhd']);
});

test('Treffer: Name und Charge, auch mit anderer Schreibweise', () => {
  const r = meldung('Leberwurst fein');
  assert.equal(pruefe({ name: 'Leberwurst fein', charge: '3825083', mhd: '' }, R).treffer, r);
  assert.equal(recallContainsCharge({ lotNumbers: 'Los L-2456' }, 'L 2456'), true);
  assert.equal(recallContainsCharge({ lotNumbers: 'Los L2456' }, 'L-2456'), true);
});

test('Treffer: Marke vor dem Produktnamen (wie in Open Food Facts)', () => {
  const u = pruefe({ name: 'Sahra Muskatnuss gemahlen', mhd: '31.12.2026', charge: '' }, R);
  assert.equal(u.status, 'treffer_bestaetigt');
});

test('Treffer: Meldung ohne Charge und MHD betrifft die ganze Produktion', () => {
  const u = pruefe({ name: 'Gelee Konfekt', mhd: '01.01.2028', charge: '' }, R);
  assert.equal(u.status, 'treffer_bestaetigt');
  assert.equal(u.pauschal, true);
});

test('Vorsicht: ähnliche Meldung für die ganze Produktion wird Rückfrage, nie "keine Meldung"', () => {
  const u = pruefe({ name: 'Aptamil Pre', mhd: '01.01.2028', charge: '' }, R);
  assert.equal(u.status, 'rueckfrage');
});

test('Gleiches Produkt, anderes MHD: keine Warnung, aber Meldung wird gezeigt', () => {
  const u = pruefe({ name: 'Leberwurst fein', mhd: '01.01.2027', charge: '' }, R);
  assert.equal(u.status, 'charge_weicht_ab');
  assert.ok(u.kandidaten.length > 0);
});

test('Alle echten Meldungen mit lesbarem MHD werden mit Name und MHD erkannt', () => {
  let geprueft = 0;
  const verfehlt = [];
  for (const r of R) {
    const d = [...datenAus(r.bestBefore || '')][0];
    if (!d) continue;
    // Wie in Open Food Facts: Name ohne Menge, Marke getrennt
    const name = r.title
      .replace(/,?\s*\d+[\d,.]*\s*(Gramm|Kilogramm|Milliliter|Liter|g|kg|ml|l)\b.*$/i, '');
    const marke = (r.title.match(/der Marken?\s+([^\s,]+)/i) || [])[1] || '';
    geprueft++;
    const u = pruefe({ name, marke, mhd: d, charge: '' }, R);
    if (u.status !== 'treffer_bestaetigt') verfehlt.push(`${name} (${d}): ${u.status}`);
  }
  assert.ok(geprueft > 150, 'zu wenige Meldungen geprüft');
  assert.deepEqual(verfehlt, []);
});

test('Push: bestätigt nur mit Namen und Merkmal', () => {
  const r = meldung('Leberwurst fein');
  assert.equal(bewerteTreffer({ name: 'Leberwurst fein', mhd: '04.12.2026', charge: '–' }, r), 'bestaetigt');
  assert.equal(bewerteTreffer({ name: 'Leberwurst fein', mhd: '01.01.2027', charge: '–' }, r), 'verdacht');
  assert.equal(recallGrenztEin(r), true);
  assert.equal(recallContainsMhd(r, '08.12.2026'), true);
});
