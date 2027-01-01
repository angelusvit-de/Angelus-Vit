// Küchen-App: Mengen, Rückruf nach Verbrauch, voller Speicher. Start: npm test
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
const ZEIT = '2027-01-02T08:00:00.000Z';
const ware = (wert, einheit, extra) => ({ id: 1, name: 'Milch', status: 'safe', menge: L.neueMenge(wert, einheit, 'Maria', ZEIT), ...extra });

// Gerätespeicher mit begrenztem Platz
function speicher(platz = Infinity) {
  const m = new Map();
  return {
    platz,
    getItem: k => (m.has(k) ? m.get(k) : null),
    removeItem: k => { m.delete(k); },
    setItem(k, v) {
      const belegt = [...m].reduce((s, [a, b]) => s + (a === k ? 0 : a.length + b.length), 0);
      if (belegt + k.length + String(v).length > this.platz) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    }
  };
}

// ------------------------------------------------------------ Eingabe
test('Menge lesen: ganze Zahlen und Komma-Werte nur bei kg und Liter', () => {
  gleich(L.mengeLesen('12', 'karton'), { wert: 12 });
  gleich(L.mengeLesen(' 2,5 ', 'kg'), { wert: 2.5 });
  gleich(L.mengeLesen('0.75', 'liter'), { wert: 0.75 });
  gleich(L.mengeLesen('0.500', 'kg'), { wert: 0.5 });
  gleich(L.mengeLesen('3,0', 'stueck'), { wert: 3 });
  for (const e of ['stueck', 'packung', 'karton']) assert.match(L.mengeLesen('2,5', e).fehler, /nur bei kg und Liter/);
});

test('Menge lesen: Unklares wird abgelehnt statt geraten', () => {
  for (const t of ['', ' ', '0', '0,0', '-1', 'zwei', '1,2,3', '1e3', '100000', '1,2345']) {
    assert.ok(L.mengeLesen(t, 'kg').fehler, `"${t}" müsste abgelehnt werden`);
  }
  // 1.500 könnte 1,5 oder 1500 heißen
  assert.match(L.mengeLesen('1.500', 'kg').fehler, /Tausenderpunkt/);
  assert.ok(L.mengeLesen('1', 'palette').fehler);
});

test('Plus und Minus: ganze Schritte, nie null oder negativ', () => {
  assert.equal(L.schritt('1', 'stueck', 1), 2);
  assert.equal(L.schritt('1', 'stueck', -1), 1);
  assert.equal(L.schritt('2,5', 'kg', 1), 3.5);
  assert.equal(L.schritt('0,5', 'kg', -1), 0.5);
  assert.equal(L.schritt('', 'stueck', 1), 1);
});

test('Menge als Text: deutsch, Einzahl und Mehrzahl', () => {
  assert.equal(L.mengeText(1, 'karton'), '1 Karton');
  assert.equal(L.mengeText(12, 'karton'), '12 Kartons');
  assert.equal(L.mengeText(2.5, 'kg'), '2,5 kg');
  assert.equal(L.mengeText(0, 'stueck'), '0 Stück');
});

// ------------------------------------------------------------ Bestand
test('Jeder Eintrag speichert geliefert, angenommen, Rest und Einheit', () => {
  gleich(L.neueMenge(12, 'karton', 'Maria', ZEIT),
    { geliefert: 12, angenommen: 12, rest: 12, einheit: 'karton', bestaetigt: { von: 'Maria', zeit: ZEIT } });
});

test('Alte Produkte ohne Menge: unbekannt, nicht 0', () => {
  const alt = { id: 9, name: 'Quark', status: 'safe', mhd: '02.01.2027' };
  assert.equal(L.bekannt(alt), false);
  assert.equal(L.restText(alt), 'Menge unbekannt');
  gleich(L.summen([alt]), { je: [], unbekannt: 1 });
  assert.equal(L.verbrauchen(alt, 'Maria', ZEIT).menge, undefined);
  assert.equal(L.bekannt({ menge: { rest: null, einheit: 'kg' } }), false);
});

test('Verschiedene Einheiten werden nie zusammengezählt', () => {
  gleich(L.summen([ware(2, 'karton'), ware(5, 'liter'), ware(3, 'karton'), { name: 'alt' }]),
    { je: [{ einheit: 'karton', menge: 5 }, { einheit: 'liter', menge: 5 }], unbekannt: 1 });
});

test('Komma-Werte ohne Rundungsfehler', () => {
  gleich(L.summen([ware(0.1, 'kg'), ware(0.2, 'kg')]).je, [{ einheit: 'kg', menge: 0.3 }]);
});

// ------------------------------------------------------------ Rückruf nach Verbrauch
test('Rückruf erscheint auch bei schon verbrauchter Ware, bis er geklärt ist', () => {
  const verbraucht = L.verbrauchen(ware(12, 'karton', { mhdIso: '2027-01-02' }), 'Jonas', ZEIT);
  assert.equal(verbraucht.menge.rest, 0);
  assert.equal(verbraucht.menge.geliefert, 12);
  gleich(L.offeneAufgaben([verbraucht], '2027-01-02', '2027-01-03'), { rueckrufe: [], datum: [] });

  // Der Rückruf kommt erst danach
  const zurueck = { ...verbraucht, status: 'warn' };
  const a = L.offeneAufgaben([zurueck], '2027-01-02', '2027-01-03');
  assert.equal(a.rueckrufe.length, 1);
  assert.equal(a.rueckrufe[0].verbraucht, true);
  assert.equal(L.rueckrufOffen(zurueck), true);

  const geklaert = { ...zurueck, rueckrufGeklaert: { von: 'Maria', zeit: ZEIT } };
  assert.equal(L.offeneAufgaben([geklaert], '2027-01-02', '2027-01-03').rueckrufe.length, 0);
});

test('Rückruf auf vorhandene Ware: offen, bis sie ausgesondert ist', () => {
  const p = ware(4, 'kg', { status: 'warn' });
  const a = L.offeneAufgaben([p], '2027-01-02', '2027-01-03');
  assert.equal(a.rueckrufe[0].verbraucht, false);
  assert.equal(L.offeneAufgaben([{ ...p, ausgesondert: { von: 'Maria', zeit: ZEIT } }], '2027-01-02', '2027-01-03').rueckrufe.length, 0);
});

test('Datum: abgelaufen, heute, morgen; nur Monat gilt bis Monatsende', () => {
  const mit = iso => ({ id: iso, status: 'safe', mhdIso: iso });
  const a = L.offeneAufgaben(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01', '2026-12'].map(mit), '2027-01-02', '2027-01-03');
  gleich(a.datum.map(x => [x.p.id, x.art]), [['2027-01-01', 'abgelaufen'], ['2027-01-02', 'heute'], ['2027-01-03', 'morgen'], ['2026-12', 'abgelaufen']]);
});

// ------------------------------------------------------------ Protokoll und CSV
test('CSV: Menge, Einheit, Lieferant; alte Einträge bleiben leer', () => {
  gleich(L.csvMenge({ menge: { wert: 2.5, einheit: 'kg' }, lieferant: 'Müller' }), ['2,5', 'kg', 'Müller']);
  gleich(L.csvMenge({ text: 'alt' }), ['', '', '']);
  assert.equal(L.CSV_KOPF.length, 6 + 3);
});

// ------------------------------------------------------------ Speicher
const mitSpeicher = platz => laden(['kern/web/ablage.js', 'apps/kueche/kueche-daten.js'], { localStorage: speicher(platz), sessionStorage: speicher() });

test('Voller Speicher: Speichern meldet den Fehler, Altes bleibt erhalten', () => {
  const k = mitSpeicher(120);
  assert.equal(k.Ablage.produkteSichern([{ id: 1 }]), true);
  assert.equal(k.Ablage.produkteSichern([{ id: 1 }, { id: 2, name: 'x'.repeat(200) }]), false);
  gleich(k.Ablage.produkte(), [{ id: 1 }]);
  assert.equal(k.KuecheDaten.protokollieren({ person: 'Maria', typ: 'erledigt', text: 'y'.repeat(200) }), false);
  gleich(k.KuecheDaten.protokoll(), []);
});

test('Kaputte oder fehlende Daten führen zu leeren Listen', () => {
  const k = mitSpeicher();
  k.localStorage.setItem('angelus-products', '{kaputt');
  gleich(k.Ablage.produkte(), []);
  gleich(k.KuecheDaten.lieferanten(), []);
});

test('Einheit je Barcode wird gemerkt', () => {
  const k = mitSpeicher();
  k.KuecheDaten.einheitMerken('4001', 'karton');
  k.KuecheDaten.einheitMerken('4002', 'kg');
  k.KuecheDaten.einheitMerken('4001', 'liter');
  assert.equal(k.KuecheDaten.einheitFuer('4001'), 'liter');
  assert.equal(k.KuecheDaten.einheitFuer('4002'), 'kg');
  assert.equal(k.KuecheDaten.einheitFuer('4003'), '');
  k.KuecheDaten.einheitMerken('–', 'kg');
  assert.equal(k.KuecheDaten.einheitFuer('–'), '');
});

test('Zuerst verbrauchen: eine Liste, Dringendstes zuerst, jede Ware einmal', () => {
  const p = (id, name) => ({ id, name });
  const datum = [{ p: p(1, 'Quark'), art: 'morgen' }, { p: p(2, 'Huhn'), art: 'abgelaufen' }, { p: p(3, 'Sahne'), art: 'heute' }, { p: p(4, 'Lachs'), art: 'morgen' }];
  const bald = [{ p: p(4, 'Lachs'), b: { art: 'ueberschritten', tage: 0 } }, { p: p(1, 'Quark'), b: { art: 'kuehl', tage: 0 } }, { p: p(5, 'Schinken'), b: { art: 'kuehl', tage: 3 } }];
  gleich(L.zuerst(datum, bald).map(x => [x.p.name, x.art, x.tage]),
    [['Huhn', 'abgelaufen', -2], ['Lachs', 'offen', -1], ['Quark', 'tage', 0], ['Sahne', 'tage', 0], ['Schinken', 'tage', 3]]);
  gleich(L.zuerst([], []), []);
});
