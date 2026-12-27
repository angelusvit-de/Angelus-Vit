// Pflicht-Testsuite für die Schutzcheck-Engine (Golden Fixtures, Fehlalarme,
// Fail-Safe-Grundregeln). Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const kontext = {};
vm.createContext(kontext);
vm.runInContext(readFileSync(new URL('../public/safety/safetyEngine.js', import.meta.url), 'utf8'), kontext);
const Engine = kontext.SafetyEngine;
const KATALOG = JSON.parse(readFileSync(new URL('../public/safety/rulesCatalog.json', import.meta.url), 'utf8'));

const JETZT = new Date(2026, 11, 27, 12, 0, 0);
const ALLE = ['chemo_neutropenia', 'transplant_immunosupp', 'biologics_autoimmune',
              'hiv_primary_immunodef', 'pregnancy_lactation', 'elderly_frail'];

function pruefe(eingabe) {
  return Engine.evaluate(Object.assign({ now: JETZT, recallStatus: 'clear', recallCurrent: true }, eingabe), KATALOG);
}
const ids = r => r.signals.map(s => s.ruleId);
const stufe = (r, id) => (r.signals.find(s => s.ruleId === id) || {}).level;

// Ein Produkt, an dem nichts auszusetzen ist (Ausgangspunkt für Fehlalarm-Tests)
const NEUTRAL = { name: 'Haferflocken', kategorien: ['en:cereals'], zutaten: 'Haferflocken (100 %)' };

// ------------------------------------------------------------ Katalog
test('Katalog: jede Regel hat alle Pflichtfelder und eine Quelle (ggf. ungeprüft)', () => {
  const pflicht = ['id', 'domain', 'version', 'severityByCohort', 'medGroupTriggers', 'matchers', 'regex',
                   'offCategories', 'negations', 'titleDe', 'reasonDe', 'actionDe', 'hygieneTipDe', 'sourceRef'];
  for (const r of KATALOG.rules) {
    for (const f of pflicht) assert.ok(f in r, `${r.id}: Feld ${f} fehlt`);
    assert.ok(r.sourceRef.status, `${r.id}: sourceRef.status fehlt`);
    for (const k of ALLE) assert.ok(k in r.severityByCohort, `${r.id}: Stufe für ${k} fehlt`);
  }
});

test('Katalog: alle regulären Ausdrücke sind gültig', () => {
  for (const r of KATALOG.rules) {
    for (const m of [...r.regex, ...r.negations.strip, ...r.negations.cancelIf, ...(r.heatedPhrases || [])]) {
      assert.doesNotThrow(() => new RegExp(m, 'giu'), `${r.id}: ${m}`);
    }
  }
});

test('Katalog: Stufen entsprechen der freigegebenen Matrix (Stichproben)', () => {
  const r = id => KATALOG.rules.find(x => x.id === id);
  assert.equal(Object.values(r('hot_smoked_fish').severityByCohort).slice(0, 6).join(), ['red', 'red', 'yellow', 'red', 'red', 'yellow'].join());
  assert.equal(r('nuts_dried_fruit_aflatoxin').severityByCohort.biologics_autoimmune, null);
  assert.equal(r('cyp3a4_inhibitors').medGroupTriggers.med_cyp3a4_immunosupp, 'red');
  assert.equal(r('tyramine_maoi').medGroupTriggers.med_maoi, 'red');
  assert.equal(r('storage_temp_over_5').severityByCohort.chemo_neutropenia, 'info');
});

// ------------------------------------------------------------ Golden Fixtures
test('1. Rohmilch-Hartkäse: ROT für jede Gruppe, Signale Rohmilch, Rinde, Lagerung, MHD', () => {
  const produkt = { name: 'Bergkäse', kategorien: ['en:cheeses', 'en:hard-cheeses'], zutaten: '' };
  const etikett = 'Mit Rohmilch hergestellt. Rinde zum Verzehr geeignet. Bei max. +8 °C lagern. MHD 03.05.2021';
  for (const k of ALLE) {
    const r = pruefe({ product: produkt, labelText: etikett, cohorts: [k] });
    assert.equal(r.ampel, 'red', k);
    for (const id of ['raw_milk_unpasteurized', 'soft_mold_rind_cheese', 'storage_temp_over_5', 'best_before_expired']) {
      assert.ok(ids(r).includes(id), `${k}: ${id} fehlt (${ids(r)})`);
    }
  }
  const r = pruefe({ product: produkt, labelText: etikett });
  assert.equal(r.signals.find(s => s.ruleId === 'raw_milk_unpasteurized').matchedText, 'Rohmilch');
  assert.equal(r.signals[0].level, 'red', 'sortiert: rot zuerst');
  assert.equal(r.groups[r.groupOrder[0]][0].level, 'red', 'erste Gruppe enthält Rot');
});

test('2. Vorgeschnittener Fertigsalat: nie GRÜN, ROT bei Chemo, GELB bei Biologika', () => {
  const produkt = { name: 'Salatmischung', kategorien: ['en:salads'],
                    zutaten: 'Eisbergsalat, Karotte. Vorgeschnitten, verzehrfertig. Unter Schutzatmosphäre verpackt.' };
  for (const k of ALLE) assert.notEqual(pruefe({ product: produkt, cohorts: [k], expiryText: '30.12.2026' }).ampel, 'green', k);
  assert.equal(pruefe({ product: produkt, cohorts: ['chemo_neutropenia'], expiryText: '30.12.2026' }).ampel, 'red');
  const bio = pruefe({ product: produkt, cohorts: ['biologics_autoimmune'], expiryText: '30.12.2026' });
  assert.equal(bio.ampel, 'yellow');
  assert.ok(ids(bio).includes('map_packaging'));
});

test('3. Alkohol: Likörpraline und Weinsauce ROT, „0,0 % alkoholfrei“ ohne Alkohol-Signal', () => {
  const praline = pruefe({ product: { name: 'Likörpralinen', kategorien: ['en:chocolates'], zutaten: 'Zucker, Kakaobutter, Kirschlikör (8 %), Kakaomasse' }, expiryText: '01.06.2027' });
  assert.equal(praline.ampel, 'red');
  assert.equal(stufe(praline, 'alcohol_strict'), 'red');
  const sauce = pruefe({ product: { name: 'Weinsauce', kategorien: ['en:sauces'], zutaten: 'Weißwein, Sahne, Zwiebeln' }, cohorts: ['elderly_frail'], expiryText: '01.06.2027' });
  assert.equal(sauce.ampel, 'red');
  const frei = pruefe({ product: { name: 'Pils 0,0 % alkoholfrei', kategorien: ['en:non-alcoholic-beverages'], zutaten: 'Wasser, Gerstenmalz, Hopfen. 0,0 % vol' }, expiryText: '01.06.2027' });
  assert.ok(!ids(frei).includes('alcohol_strict'), ids(frei).join());
  assert.equal(frei.ampel, 'green');
  const spur = pruefe({ product: { name: 'Malzbier alkoholfrei', zutaten: 'Wasser, Malz. Alkoholgehalt < 0,5 % vol' }, expiryText: '01.06.2027' });
  assert.equal(stufe(spur, 'alcohol_strict'), 'yellow');
});

test('4. Grapefruitsaft und Johanniskraut-Tee: ROT bei Transplantation und CYP3A4-Filter', () => {
  const saft = { name: 'Grapefruitsaft', kategorien: ['en:juices'], zutaten: 'Grapefruitsaft aus Grapefruitsaftkonzentrat' };
  const tee = { name: 'Johanniskraut-Tee', kategorien: ['en:herbal-teas'], zutaten: 'Johanniskraut (100 %)' };
  for (const p of [saft, tee]) {
    assert.equal(pruefe({ product: p, cohorts: ['transplant_immunosupp'], expiryText: '01.06.2027' }).ampel, 'red', p.name);
    assert.equal(pruefe({ product: p, cohorts: ['biologics_autoimmune'], medGroups: ['med_cyp3a4_immunosupp'], expiryText: '01.06.2027' }).ampel, 'red', p.name + ' Filter');
  }
  // Ohne passende Gruppe und ohne Filter kein Wechselwirkungs-Signal
  assert.ok(!ids(pruefe({ product: saft, cohorts: ['pregnancy_lactation'], expiryText: '01.06.2027' })).includes('cyp3a4_inhibitors'));
});

test('5. Tonic Water und Tiramisu: ROT in Schwangerschaft', () => {
  const tonic = pruefe({ product: { name: 'Tonic Water', kategorien: ['en:sodas'], zutaten: 'Wasser, Zucker, Kohlensäure, Säuerungsmittel Citronensäure, Aroma, Chinin' }, cohorts: ['pregnancy_lactation'], expiryText: '01.06.2027' });
  assert.equal(tonic.ampel, 'red');
  assert.ok(ids(tonic).includes('quinine_tonic'));
  const tiramisu = pruefe({ product: { name: 'Tiramisu', kategorien: ['en:desserts'], zutaten: 'Mascarpone, Zucker, Löffelbiskuit, Eigelb, Marsala, Kaffee' }, cohorts: ['pregnancy_lactation'], expiryText: '29.12.2026' });
  assert.equal(tiramisu.ampel, 'red');
  assert.ok(ids(tiramisu).includes('alcohol_strict'));
  assert.ok(ids(tiramisu).includes('raw_egg'));
});

test('6. Unbekannter Barcode ohne Zutaten und ohne Etikett: GELB, Datenlage minimal', () => {
  const r = pruefe({ product: null });
  assert.equal(r.ampel, 'yellow');
  assert.equal(r.dataCompleteness, 'minimal');
  assert.ok(ids(r).includes('data_minimal'));
});

test('7. Aktiver Rückruf überschreibt alles zu ROT, auch bei Durcherhitzen', () => {
  const r = pruefe({ product: NEUTRAL, recallStatus: 'active', preparation: 'heated', expiryText: '01.06.2027' });
  assert.equal(r.ampel, 'red');
  assert.equal(r.signals[0].ruleId, 'recall_active');
});

// ------------------------------------------------------------ Grün und Fail-Safe
test('Grün nur bei vollständiger Prüfung, Text heißt „Keine Warnzeichen erkannt“', () => {
  const r = pruefe({ product: NEUTRAL, expiryText: '01.06.2027' });
  assert.equal(r.ampel, 'green');
  assert.equal(r.headlineDe, 'Keine Warnzeichen erkannt');
  assert.equal(r.dataCompleteness, 'complete');
  assert.ok(!/sicher|geeignet/i.test(r.headlineDe));
});

test('Fail-Safe: ohne Datum, ohne aktuellen Rückrufabgleich oder mit unsicherer Texterkennung kein Grün', () => {
  assert.equal(pruefe({ product: NEUTRAL }).ampel, 'yellow');
  assert.equal(pruefe({ product: NEUTRAL, expiryText: '01.06.2027', recallStatus: 'unknown' }).ampel, 'yellow');
  assert.equal(pruefe({ product: NEUTRAL, expiryText: '01.06.2027', recallCurrent: false }).ampel, 'yellow');
  assert.equal(pruefe({ product: NEUTRAL, expiryText: '01.06.2027', labelText: 'Haferflocken', ocrConfidence: 0.5 }).ampel, 'yellow');
});

test('Fail-Safe: Risiko-Kategorie ohne Zutaten wird GELB', () => {
  const r = pruefe({ product: { name: 'Gouda jung', kategorien: ['en:cheeses'], zutaten: '' }, expiryText: '01.06.2027' });
  assert.equal(r.ampel, 'yellow');
  assert.ok(ids(r).includes('data_missing_risk'));
});

test('Datum: Verbrauchsdatum abgelaufen ROT, letzter Tag GELB bei Chemo', () => {
  const p = { name: 'Hähnchenbrust', kategorien: ['en:meats'], zutaten: 'Hähnchenbrustfilet' };
  assert.equal(pruefe({ product: p, expiryText: 'zu verbrauchen bis 20.12.2026' }).ampel, 'red');
  const morgen = pruefe({ product: p, expiryText: 'zu verbrauchen bis 28.12.2026', cohorts: ['chemo_neutropenia'] });
  assert.equal(stufe(morgen, 'use_by_last_day'), 'yellow');
  assert.equal(morgen.ampel, 'yellow');
});

test('Datum: MM/JJJJ gilt bis Monatsende', () => {
  assert.equal(pruefe({ product: NEUTRAL, expiryText: '12/2026' }).ampel, 'green');
  assert.equal(pruefe({ product: NEUTRAL, expiryText: '11/2026' }).ampel, 'red');
});

test('Beschädigte Verpackung ROT, auch durcherhitzt', () => {
  const r = pruefe({ product: NEUTRAL, packagingDamage: true, preparation: 'heated', expiryText: '01.06.2027' });
  assert.equal(r.ampel, 'red');
  assert.equal(stufe(r, 'damaged_packaging'), 'red');
});

test('Zubereitung: nur ausdrücklich „durcherhitzt“ stuft ab, unklar nie', () => {
  const salami = { name: 'Salami', kategorien: ['en:salamis'], zutaten: 'Schweinefleisch, Speck, Salz, Gewürze' };
  assert.equal(pruefe({ product: salami, preparation: 'unknown', expiryText: '01.06.2027' }).ampel, 'red');
  assert.equal(pruefe({ product: salami, preparation: 'raw', expiryText: '01.06.2027' }).ampel, 'red');
  const heiss = pruefe({ product: salami, preparation: 'heated', expiryText: '01.06.2027' });
  assert.equal(stufe(heiss, 'raw_meat_cured'), 'info');
  // Rohmilch: nur die Angabe auf dem Etikett stuft ab, nicht die eigene Auswahl
  const rohmilch = { name: 'Bergkäse', zutaten: 'Rohmilch, Salz, Lab' };
  assert.equal(stufe(pruefe({ product: rohmilch, preparation: 'heated', expiryText: '01.06.2027' }), 'raw_milk_unpasteurized'), 'red');
  assert.equal(stufe(pruefe({ product: rohmilch, labelText: 'Vor dem Verzehr auf über 72 °C erhitzen', expiryText: '01.06.2027' }), 'raw_milk_unpasteurized'), 'info');
  // Aflatoxin ist hitzestabil: keine Abstufung
  const nuss = pruefe({ product: { name: 'Pistazien', zutaten: 'Pistazien geröstet, Salz' }, cohorts: ['chemo_neutropenia'], preparation: 'heated', expiryText: '01.06.2027' });
  assert.equal(stufe(nuss, 'nuts_dried_fruit_aflatoxin'), 'yellow');
});

test('Wirkstoff-Filter greifen nur, wenn aktiv', () => {
  const kaese = { name: 'Parmesan gerieben', kategorien: ['en:cheeses'], zutaten: 'Parmigiano Reggiano (Milch, Salz, Lab), 24 Monate gereift' };
  assert.ok(!ids(pruefe({ product: kaese, cohorts: ['elderly_frail'], expiryText: '01.06.2027' })).includes('tyramine_maoi'));
  assert.equal(stufe(pruefe({ product: kaese, cohorts: ['elderly_frail'], medGroups: ['med_maoi'], expiryText: '01.06.2027' }), 'tyramine_maoi'), 'red');
  const spinat = { name: 'Blattspinat', zutaten: 'Spinat' };
  assert.equal(stufe(pruefe({ product: spinat, medGroups: ['med_warfarin_vka'], expiryText: '01.06.2027' }), 'vitamin_k_vka'), 'info');
});

test('Ohne Auswahl gilt die strengste Stufe aller Gruppen', () => {
  const r = pruefe({ product: { name: 'Thunfisch in Öl', zutaten: 'Thunfisch, Sonnenblumenöl, Salz' }, expiryText: '01.06.2027' });
  assert.equal(r.strictDefault, true);
  assert.equal(stufe(r, 'tuna_mercury'), 'yellow');
});

test('Säugling im Haushalt: Honig ROT, Honigmelone nicht', () => {
  assert.equal(pruefe({ product: { name: 'Blütenhonig', zutaten: 'Honig' }, cohorts: ['infant_household'], expiryText: '01.06.2027' }).ampel, 'red');
  assert.ok(!ids(pruefe({ product: { name: 'Honigmelone', zutaten: 'Honigmelone' }, cohorts: ['infant_household'], expiryText: '01.06.2027' })).includes('infant_honey'));
});

test('Audit und Datenlage werden vollständig ausgegeben', () => {
  const r = pruefe({ product: NEUTRAL, expiryText: '01.06.2027', labelText: 'L2456A', ocrConfidence: 0.95 });
  for (const f of ['recallChecked', 'ingredientsChecked', 'expiryChecked', 'tempChecked', 'alcoholChecked',
                   'medInteractionsChecked', 'ocrUsed', 'ruleCatalogVersion', 'checkedAt']) {
    assert.ok(f in r.audit, f);
  }
  assert.equal(r.audit.ruleCatalogVersion, KATALOG.catalogVersion);
  assert.equal(r.audit.ocrUsed, true);
});

// ------------------------------------------------------------ Fehlalarme
const FEHLALARME = [
  ['pasteurisiert', { name: 'Frische Vollmilch', kategorien: ['en:milks'], zutaten: 'Vollmilch, pasteurisiert, 3,5 % Fett' }],
  ['ohne Alkohol', { name: 'Fruchtgummi', zutaten: 'Zucker, Glukosesirup, Gelatine. Ohne Alkohol.' }],
  ['Leberkäse', { name: 'Leberkäse', kategorien: ['en:meats'], zutaten: 'Schweinefleisch, Speck, Trinkwasser, Salz, Gewürze' }],
  ['Weinsäure', { name: 'Brausepulver', zutaten: 'Zucker, Säuerungsmittel Weinsäure, Natron' }],
  ['Butterkäse', { name: 'Butterkäse', kategorien: ['en:cheeses'], zutaten: 'Pasteurisierte Milch, Salz, Lab, Milchsäurekulturen' }],
  ['Weinsteinbackpulver', { name: 'Backpulver', zutaten: 'Weinsteinbackpulver: Natron, Weinstein, Maisstärke' }],
  ['Schweinefleisch', { name: 'Kochschinken', kategorien: ['en:hams'], zutaten: 'Schweinefleisch, Salz, Dextrose' }],
  ['Tomate', { name: 'Passierte Tomaten', zutaten: 'Tomaten' }],
  ['Genuss', { name: 'Vollkornbrot', zutaten: 'Roggenvollkornmehl, Wasser, Salz. Für vollen Genuss.' }],
  ['Austernpilze', { name: 'Pilzpfanne', zutaten: 'Austernpilze, Zwiebeln' }],
  ['Weißweinessig', { name: 'Senf', zutaten: 'Wasser, Senfsaat, Weißweinessig, Salz' }]
];
for (const [titel, produkt] of FEHLALARME) {
  test(`Fehlalarm ausgeschlossen: ${titel}`, () => {
    const r = pruefe({ product: produkt, expiryText: '01.06.2027', cohorts: ALLE });
    const regelSignale = r.signals.filter(s => s.level !== 'info' && s.source !== 'system');
    assert.equal(regelSignale.map(s => s.ruleId + ':' + s.matchedText).join(' | '), '', titel);
  });
}

test('Erdnussbutter: Nuss-Signal ja', () => {
  const r = pruefe({ product: { name: 'Erdnussbutter', zutaten: 'Erdnüsse (98 %), Salz' }, cohorts: ['transplant_immunosupp'], expiryText: '01.06.2027' });
  assert.ok(ids(r).includes('nuts_dried_fruit_aflatoxin'));
});
