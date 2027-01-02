// Küchen-App: Mindestbestand, Kurz zählen, Einkaufsliste. Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const gleich = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
function laden(dateien, extra = {}) {
  const k = { ...extra };
  vm.createContext(k);
  for (const d of dateien) vm.runInContext(lies(d), k);
  return k;
}
const L = laden(['apps/kueche/lager.js']).Lager;
const HEUTE = '2027-01-02', ZEIT = '2027-01-02T08:00:00.000Z';
let nr = 0;
const ware = (wert, einheit, extra) => ({ id: ++nr, name: 'Milch', barcode: '4001', status: 'safe', mhdIso: '2027-02-01',
  ...(wert == null ? {} : { menge: L.neueMenge(wert, einheit, 'Maria', ZEIT) }), ...extra });
const MILCH = { schluessel: 'b:4001', name: 'Milch', menge: 10, einheit: 'liter' };
const pruefe = (...l) => L.mindestPruefen([MILCH], l, HEUTE)[0];

test('Knapp: ruhiger Text mit Rest und gewünschter Menge', () => {
  const x = pruefe(ware(1, 'liter'), ware(2, 'liter'));
  assert.equal(x.stand, 'knapp');
  assert.equal(x.fehlt, 7);
  assert.equal(L.mindestText(x), 'Milch vermutlich knapp: noch etwa 3 Liter, gewünscht 10. Bitte nachsehen.');
});

test('Null Bestand warnt: aufgebraucht oder gar kein Produkt mehr gespeichert', () => {
  for (const x of [pruefe(), pruefe(L.verbrauchen(ware(12, 'liter'), 'M', ZEIT))]) {
    gleich([x.stand, x.rest, x.fehlt], ['knapp', 0, 10]);
    assert.equal(L.mindestText(x), 'Milch vermutlich knapp: nichts mehr da, gewünscht 10 Liter. Bitte nachsehen.');
  }
});

test('Genug da, genau erreicht, und ohne Auswahl keine Warnung', () => {
  assert.equal(pruefe(ware(10, 'liter')).stand, 'genug');
  gleich(L.mindestPruefen([], [ware(1, 'liter')], HEUTE), []);
});

test('Abgelaufene und zurückgerufene Ware zählt nicht mit', () => {
  const x = pruefe(ware(20, 'liter', { mhdIso: '2027-01-01' }), ware(20, 'liter', { status: 'warn' }), ware(2, 'liter'));
  gleich([x.stand, x.rest], ['knapp', 2]);
});

test('Andere Einheit oder unbekannte Menge: bitte nachzählen, keine Rechnung', () => {
  for (const x of [pruefe(ware(3, 'karton')), pruefe(ware(3, 'liter'), ware(1, 'karton')), pruefe(ware()), pruefe(ware(3, 'liter'), ware())]) {
    gleich([x.stand, x.rest, x.fehlt], ['zaehlen', null, null]);
    assert.equal(L.mindestText(x), 'Milch: Menge unklar, gewünscht 10 Liter. Bitte nachzählen.');
  }
  // Schon ohne den unklaren Teil genug
  assert.equal(pruefe(ware(11, 'liter'), ware()).stand, 'genug');
});

test('Kurz zählen: ein Schritt je Lieferung, ohne Ware einer je Artikel', () => {
  const a = ware(1, 'liter', { mhdIso: '2027-03-01' }), b = ware(1, 'liter', { mhdIso: '2027-01-20' }), alt = ware(1, 'liter', { mhdIso: '2026-12-01' });
  const mehl = { schluessel: 'n:mehl', name: 'Mehl', menge: 5, einheit: 'kg' };
  gleich(L.zaehlSchritte([MILCH, mehl], [a, b, alt, ware(1, 'kg', { barcode: '77' })], HEUTE).map(s => s.id), ['p:' + b.id, 'p:' + a.id, 'm:n:mehl']);
});

test('Einkaufsliste: fehlende Menge, Unklares getrennt', () => {
  const reis = { schluessel: 'n:reis', name: 'Reis', menge: 5, einheit: 'kg' };
  const l = L.mindestPruefen([MILCH, reis], [ware(3, 'liter'), ware(null, null, { barcode: '–', name: 'Reis' })], HEUTE);
  assert.equal(L.einkaufsText(l, 'Haus Test', '02.01.2027'),
    'Einkaufsliste Haus Test, 02.01.2027\n\n- Milch: etwa 7 Liter\n\nMenge unklar, bitte vorher nachzählen:\n- Reis (gewünscht 5 kg)');
});

test('Voller Speicher: Mindestbestand gilt nur mit Protokoll; Zurücksetzen löscht alles', () => {
  const m = new Map();
  const speicher = { sperre: null, getItem: k => m.get(k) ?? null, removeItem: k => { m.delete(k); }, setItem(k, v) { if (k === this.sperre) throw new Error('voll'); m.set(k, String(v)); } };
  const D = laden(['kern/web/ablage.js', 'apps/kueche/kueche-daten.js'], { localStorage: speicher, sessionStorage: speicher }).KuecheDaten;
  assert.equal(D.mindestSichern([MILCH], { text: 'a' }), true);
  speicher.sperre = 'angelusvit.kueche.protokoll';
  assert.equal(D.mindestSichern([], { text: 'b' }), false);
  gleich(D.mindest(), [MILCH]);
  speicher.sperre = null;
  D.zaehlungSichern({ begonnen: ZEIT, fertig: ['p:1'] });
  D.lieferantMerken('Müller');
  D.zuruecksetzen();
  gleich([D.mindest(), D.zaehlung(), D.lieferanten(), D.reklamationen(), D.protokoll()], [[], null, [], [], []]);
});
