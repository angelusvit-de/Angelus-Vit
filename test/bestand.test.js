// Küchen-App: Bestand mit MHD, Entnahme, Rückgängig. Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const k = {};
vm.createContext(k);
vm.runInContext(readFileSync(new URL('../apps/kueche/lager.js', import.meta.url), 'utf8'), k);
const L = k.Lager;
const gleich = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const HEUTE = '2027-01-02', ZEIT = '2027-01-02T08:00:00.000Z';
let nr = 0;
const ware = (wert, einheit, extra) => ({ id: ++nr, name: 'Milch', barcode: '4001', status: 'safe', mhdIso: '2027-02-01',
  ...(wert == null ? {} : { menge: L.neueMenge(wert, einheit, 'Maria', ZEIT) }), ...extra });

test('Gleicher Barcode ein Artikel, ohne Barcode gleicher Name, frühestes MHD zuerst', () => {
  const b = L.bestand([ware(2, 'liter', { mhdIso: '2027-02-01' }), ware(3, 'liter', { mhdIso: '2027-01-10', name: 'Milch 3,5 %' }), ware(1, 'liter', { mhdIso: '', mhd: '–' }),
    ware(1, 'kg', { barcode: '–', name: 'Apfel' }), ware(2, 'kg', { barcode: '', name: ' apfel ' }), ware(1, 'kg', { barcode: '–', name: 'Unbekanntes Produkt' }), ware(1, 'kg', { barcode: '–', name: 'Unbekanntes Produkt' })], HEUTE);
  gleich(b.map(a => [a.name, a.posten.length]), [['Apfel', 2], ['Milch', 3], ['Unbekanntes Produkt', 1], ['Unbekanntes Produkt', 1]]);
  gleich(b[1].posten.map(x => x.ablauf), ['2027-01-10', '2027-02-01', '']);
  gleich(b[1].verfuegbar, { je: [{ einheit: 'liter', menge: 6 }], unbekannt: 0 });
});

test('Zurückgerufen, ausgesondert, abgelaufen: nicht verfügbar; offen bleibt sichtbar', () => {
  const [a] = L.bestand([ware(5, 'liter'), ware(4, 'liter', { status: 'warn' }), ware(3, 'liter', { mhdIso: '2027-01-01' }),
    ware(2, 'liter', { status: 'warn', ausgesondert: { von: 'M', zeit: ZEIT } }), ware(1, 'liter', { mhdIso: HEUTE })], HEUTE);
  gleich(a.verfuegbar.je, [{ einheit: 'liter', menge: 6 }]);
  gleich(a.posten.map(x => x.zustand).sort(), ['abgelaufen', 'da', 'da', 'rueckruf']);
  assert.equal(a.erledigt.length, 1);
});

test('Rückruf nach Verbrauch bleibt im Bestand sichtbar, bis er geklärt ist', () => {
  const p = { ...L.verbrauchen(ware(5, 'liter'), 'Maria', ZEIT), status: 'warn' };
  assert.equal(L.zustand(p, HEUTE), 'rueckruf');
  assert.equal(L.zustand({ ...p, rueckrufGeklaert: { von: 'Maria', zeit: ZEIT } }, HEUTE), 'erledigt');
});

test('Datum: auch ältere Produkte ohne mhdIso; nur Monat gilt bis Monatsende; Unsinn zählt nicht', () => {
  assert.equal(L.ablauf({ mhd: '05.01.2027' }), '2027-01-05');
  assert.equal(L.ablauf({ mhd: '02.2027' }), '2027-02-28');
  assert.equal(L.ablauf({ mhdIso: '2028-02' }), '2028-02-29');
  for (const mhd of ['–', '', '31.02.2027', '01.13.2027', 'bald']) assert.equal(L.ablauf({ mhd }), '', mhd);
  assert.equal(L.offeneAufgaben([{ id: 1, status: 'safe', mhd: '01.01.2027' }], HEUTE, '2027-01-03').datum[0].art, 'abgelaufen');
});

test('Verfügbar als Text: Einheiten getrennt, Unbekanntes nie als 0', () => {
  const text = l => L.verfuegbarText(L.bestand(l, HEUTE)[0].verfuegbar);
  assert.equal(text([ware(9, 'karton'), ware(2.5, 'kg')]), '9 Kartons und 2,5 kg');
  assert.equal(text([ware(9, 'karton'), ware()]), '9 Kartons und 1 Lieferung mit unbekannter Menge');
  assert.equal(text([ware()]), 'Menge unbekannt');
  assert.equal(text([ware(3, 'karton', { mhdIso: '2026-12-01' })]), 'nichts');
});

// ------------------------------------------------------------ Entnahme
test('Rest angeben: 0 ergibt denselben Stand wie „Aufgebraucht“', () => {
  const p = ware(9, 'karton');
  gleich(L.restSetzen(p, 0, 'karton', 'Jonas', ZEIT), JSON.parse(JSON.stringify(L.verbrauchen(p, 'Jonas', ZEIT))));
  const r = L.restSetzen(p, 4, 'karton', 'Jonas', ZEIT);
  gleich(r.menge, { geliefert: 9, angenommen: 9, rest: 4, einheit: 'karton', bestaetigt: { von: 'Jonas', zeit: ZEIT } });
  assert.equal(p.menge.rest, 9);
});

test('Rest wird nie negativ und nie umgerechnet', () => {
  const p = ware(2, 'karton');
  for (const w of [-1, NaN, '3']) assert.equal(L.restSetzen(p, w, 'karton', 'J', ZEIT), null);
  assert.equal(L.restSetzen(p, 1, 'palette', 'J', ZEIT), null);
  assert.ok(L.mengeLesen('-1', 'kg', true).fehler);
  gleich(L.mengeLesen('0', 'kg', true), { wert: 0 });
  assert.ok(L.mengeLesen('0', 'kg').fehler);
  assert.equal(L.schritt('1', 'karton', -1, true), 0);
  assert.equal(L.schritt('0', 'karton', -1, true), 0);
  assert.equal(L.schritt('0,5', 'kg', -1, true), 0);
});

test('In anderer Einheit gezählt: neue Zahl, die Annahme bleibt unverändert lesbar', () => {
  const p = ware(2, 'karton'), r = L.restSetzen(p, 18, 'liter', 'J', ZEIT);
  assert.equal(L.restText(r), '18 Liter');
  assert.equal(L.angenommenText(r), '2 Kartons');
  assert.equal(L.annahmeEinheit(r), 'karton');
  assert.equal(L.restZuGross(r, 20), false);
  assert.equal(L.angenommenText(L.verbrauchen(r, 'J', ZEIT)), '2 Kartons');
  const z = L.restSetzen(L.restSetzen(r, 5, 'stueck', 'J', ZEIT), 1, 'karton', 'J', ZEIT);
  gleich(z.menge, { geliefert: 2, angenommen: 2, rest: 1, einheit: 'karton', bestaetigt: { von: 'J', zeit: ZEIT } });
});

test('Rest größer als angenommen: nachfragen, nicht ablehnen', () => {
  const p = ware(9, 'karton');
  assert.equal(L.restZuGross(p, 10), true);
  assert.equal(L.restZuGross(p, 9), false);
  assert.equal(L.restZuGross(ware(), 10), false);
  assert.equal(L.restSetzen(p, 10, 'karton', 'J', ZEIT).menge.rest, 10);
});

test('Unbekannte Menge: Rest angeben macht den Rest bekannt, nicht die Annahme', () => {
  const r = L.restSetzen(ware(), 3, 'liter', 'Jonas', ZEIT);
  assert.equal(L.restText(r), '3 Liter');
  assert.equal(L.angenommenText(r), 'Menge unbekannt');
  assert.equal(L.restZuGross(r, 10), false);
});

test('Aufgebraucht und rückgängig: genau der alte Stand, auch nach dem Speichern', () => {
  for (const p of [ware(9, 'karton'), ware()]) {
    const nach = L.verbrauchen(p, 'Jonas', ZEIT);
    const s = JSON.parse(JSON.stringify(L.schrittMerken(p, nach, 'Aufgebraucht', ZEIT)));
    const geladen = JSON.parse(JSON.stringify(nach));
    assert.equal(L.ruecknehmbar(s, geladen), true);
    gleich(L.zuruecknehmen(s, geladen), JSON.parse(JSON.stringify(p)));
  }
});

test('Rückgängig nicht mehr, wenn sich seitdem etwas geändert hat; ein Rückruf bleibt', () => {
  const p = ware(9, 'karton'), nach = L.verbrauchen(p, 'Jonas', ZEIT), s = L.schrittMerken(p, nach, 'Aufgebraucht', ZEIT);
  assert.equal(L.ruecknehmbar(s, { ...nach, menge: { ...nach.menge, rest: 2 } }), false);
  assert.equal(L.ruecknehmbar(s, { ...nach, rueckrufGeklaert: { von: 'M', zeit: ZEIT } }), false);
  assert.equal(L.ruecknehmbar(s, undefined), false);
  assert.equal(L.zuruecknehmen(s, { ...nach, status: 'warn' }).status, 'warn');
});
