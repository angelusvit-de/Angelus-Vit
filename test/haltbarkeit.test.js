// Tests für die frühe MHD-Warnung ("Bald verbrauchen"). Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const kontext = {};
vm.createContext(kontext);
vm.runInContext(readFileSync(new URL('../kern/web/safety/haltbarkeit.js', import.meta.url), 'utf8'), kontext);
const H = kontext.Haltbarkeit;
const K = JSON.parse(readFileSync(new URL('../kern/web/safety/haltbarkeit.json', import.meta.url), 'utf8'));

// Lokales Datum, mittags (kein UTC-Versatz)
const HEUTE = new Date(2027, 2, 10, 12, 0, 0);    // 10.03.2027
const d = (t, m = 3, j = 2027) => `${String(t).padStart(2, '0')}.${String(m).padStart(2, '0')}.${j}`;
const bew = (p, jetzt = HEUTE) => H.bewerten(Object.assign({ status: 'safe' }, p), K, jetzt);

// ------------------------------------------------------------ Konfiguration
test('Konfiguration: Startwerte und Status "Platzhalter, fachlich ungeprüft"', () => {
  assert.equal(K.fristen.kuehl.tageVorMhd, 5);
  assert.equal(K.fristen.haltbar.tageVorMhd, 1);
  assert.equal(K.fristen.kuehlGeoeffnet.tageNachOeffnen, 2);
  for (const f of Object.values(K.fristen)) assert.equal(f.status, 'Platzhalter, fachlich ungeprüft');
  assert.equal(K.status, 'Platzhalter, fachlich ungeprüft');
});

// ------------------------------------------------------------ Gruppe
test('Gruppe: leicht verderblich über Name oder Kategorie', () => {
  assert.equal(H.ermitteln({ name: 'Leberwurst fein' }, K), 'kuehl');
  assert.equal(H.ermitteln({ name: 'Räucherlachs' }, K), 'kuehl');
  assert.equal(H.ermitteln({ name: 'Irgendwas', kategorien: ['en:cheeses'] }, K), 'kuehl');
});

test('Gruppe: haltbar über Name oder Kategorie, Tiefkühl und H-Milch sicher haltbar', () => {
  assert.equal(H.ermitteln({ name: 'Spaghetti No. 5' }, K), 'haltbar');
  assert.equal(H.ermitteln({ name: 'X', kategorien: ['en:canned-foods'] }, K), 'haltbar');
  assert.equal(H.ermitteln({ name: 'Tiefkühl Fischstäbchen' }, K), 'haltbar');
  assert.equal(H.ermitteln({ name: 'Haltbare Milch 1,5 %' }, K), 'haltbar');
  assert.equal(H.ermitteln({ name: 'Rapsöl' }, K), 'haltbar');
});

test('Gruppe: unklar, wenn nichts passt – kein Raten', () => {
  assert.equal(H.ermitteln({ name: 'Kölln Zauberfleks' }, K), 'unklar');   // "öl" steckt nur mitten im Wort
  assert.equal(H.ermitteln({ name: '' }, K), 'unklar');
  assert.equal(H.ermitteln({}, K), 'unklar');
});

test('Gruppe: bei Widerspruch gilt das Strengere (kuehl)', () => {
  assert.equal(H.ermitteln({ name: 'Teewurst' }, K), 'kuehl');
});

test('Gruppe: Küche – Art der Ware geht vor', () => {
  assert.equal(H.ermitteln({ name: 'Spaghetti', warenart: 'kuehl' }, K), 'kuehl');
  assert.equal(H.ermitteln({ name: 'Lachs', warenart: 'tk' }, K), 'haltbar');
  assert.equal(H.ermitteln({ name: 'Unbekannt', warenart: 'trocken' }, K), 'haltbar');
});

test('Gruppe: ältere Produkte ohne Gruppe gelten als unklar', () => {
  assert.equal(H.gruppe({ name: 'Leberwurst' }), 'unklar');
  assert.equal(H.gruppe({ gruppe: 'kuehl' }), 'kuehl');
  const b = bew({ name: 'Leberwurst', mhd: d(11) });
  assert.equal(b.zeigen, false);
  assert.equal(b.fragen, true);
});

// ------------------------------------------------------------ kuehl
test('kuehl: Hinweis ab 5 Tagen vor MHD (Grenztage)', () => {
  assert.equal(bew({ gruppe: 'kuehl', mhd: d(16) }).zeigen, false);   // 6 Tage
  const b5 = bew({ gruppe: 'kuehl', mhd: d(15) });                     // 5 Tage
  assert.equal(b5.zeigen, true);
  assert.equal(b5.art, 'bald');
  assert.equal(b5.tage, 5);
  assert.equal(bew({ gruppe: 'kuehl', mhd: d(10) }).tage, 0);          // heute
  assert.match(H.text(b5), /Leicht verderblich\. Besser bald essen, nicht bis zum MHD warten\./);
});

test('kuehl geöffnet: spätestens 2 Tage nach dem Öffnen, früheres Datum zählt', () => {
  const b = bew({ gruppe: 'kuehl', mhd: d(30), geoeffnet: '2027-03-10' });
  assert.equal(b.zeigen, true);
  assert.equal(b.art, 'geoeffnet');
  assert.equal(b.tage, 2);
  // MHD früher als Öffnungsfrist: MHD zählt
  const fr = bew({ gruppe: 'kuehl', mhd: d(11), geoeffnet: '2027-03-10' });
  assert.equal(fr.tage, 1);
});

test('kuehl geöffnet: Öffnen verlängert nie eine Frist', () => {
  const ohne = bew({ gruppe: 'kuehl', mhd: d(12) });
  const mit = bew({ gruppe: 'kuehl', mhd: d(12), geoeffnet: '2027-03-09' });
  assert.ok(mit.frist <= ohne.frist);
});

test('kuehl geöffnet: Öffnungsfrist vorbei – ruhiger Hinweis, kein "bald essen"', () => {
  const b = bew({ gruppe: 'kuehl', mhd: d(30), geoeffnet: '2027-03-07' });
  assert.equal(b.art, 'ueberschritten');
  assert.doesNotMatch(H.text(b), /bald essen/);
});

// ------------------------------------------------------------ haltbar
test('haltbar: Hinweis ab 1 Tag vor MHD (Grenztage)', () => {
  assert.equal(bew({ gruppe: 'haltbar', mhd: d(12) }).zeigen, false);  // 2 Tage
  assert.equal(bew({ gruppe: 'haltbar', mhd: d(11) }).zeigen, true);   // morgen
  assert.equal(bew({ gruppe: 'haltbar', mhd: d(10) }).zeigen, true);   // heute
});

test('haltbar: Öffnen spielt keine Rolle', () => {
  assert.equal(bew({ gruppe: 'haltbar', mhd: d(30), geoeffnet: '2027-03-01' }).zeigen, false);
});

// ------------------------------------------------------------ Datum
test('MHD nur mit Monat gilt bis Monatsende', () => {
  const am28 = new Date(2027, 2, 28, 12, 0, 0);
  assert.equal(bew({ gruppe: 'kuehl', mhd: '03.2027' }).zeigen, false);       // 21 Tage bis 31.03.
  assert.equal(bew({ gruppe: 'kuehl', mhd: '03.2027' }, am28).tage, 3);       // gilt bis 31.03.
  assert.equal(bew({ gruppe: 'kuehl', mhdIso: '2027-03' }, am28).tage, 3);
  assert.equal(bew({ gruppe: 'haltbar', mhd: '02.2027' }).ausgeschlossen, 'abgelaufen');
  // Februar im Schaltjahr
  assert.equal(H._intern.mhdDatum({ mhd: '02.2028' }).getDate(), 29);
});

test('Lokales Datum: spät abends zählt derselbe Kalendertag', () => {
  const spaet = new Date(2027, 2, 10, 23, 59, 0);
  assert.equal(bew({ gruppe: 'kuehl', mhd: d(15) }, spaet).tage, 5);
  const frueh = new Date(2027, 2, 10, 0, 1, 0);
  assert.equal(bew({ gruppe: 'kuehl', mhd: d(15) }, frueh).tage, 5);
});

test('Kein Datum: kein Hinweis (außer geöffnet bei kuehl)', () => {
  assert.equal(bew({ gruppe: 'kuehl', mhd: '–' }).zeigen, false);
  assert.equal(bew({ gruppe: 'haltbar' }).zeigen, false);
  assert.equal(bew({ gruppe: 'kuehl', geoeffnet: '2027-03-10' }).tage, 2);
});

// ------------------------------------------------------------ Ausschlüsse
test('Rückruf: nie "bald essen"', () => {
  const b = bew({ gruppe: 'kuehl', mhd: d(11), status: 'warn' });
  assert.equal(b.zeigen, false);
  assert.equal(b.ausgeschlossen, 'rueckruf');
});

test('Ampel Rot: nie "bald essen"', () => {
  const b = bew({ gruppe: 'kuehl', mhd: d(11), ampel: 'red' });
  assert.equal(b.zeigen, false);
  assert.equal(b.ausgeschlossen, 'rot');
});

test('Abgelaufen: nie "bald essen", auch nicht geöffnet', () => {
  const b = bew({ gruppe: 'kuehl', mhd: d(9), geoeffnet: '2027-03-09' });
  assert.equal(b.zeigen, false);
  assert.equal(b.ausgeschlossen, 'abgelaufen');
});

test('Aufgegessen oder entsorgt: kein Hinweis mehr', () => {
  assert.equal(bew({ gruppe: 'kuehl', mhd: d(11), verbraucht: '2027-03-10T10:00:00Z' }).zeigen, false);
  assert.equal(bew({ gruppe: 'kuehl', mhd: d(11), erledigt: { von: 'X' } }).zeigen, false);
});

test('Liste "Bald verbrauchen": nur Treffer, nach Frist sortiert', () => {
  const liste = H.baldVerbrauchen([
    { id: 1, gruppe: 'kuehl', mhd: d(14) },
    { id: 2, gruppe: 'haltbar', mhd: d(11) },
    { id: 3, gruppe: 'kuehl', mhd: d(11), status: 'warn' },
    { id: 4, gruppe: 'haltbar', mhd: d(30) },
    { id: 5, mhd: d(11) }
  ], K, HEUTE);
  assert.deepEqual(liste.map(x => x.p.id), [2, 1]);
});
