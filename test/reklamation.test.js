// Küchen-App: Mängel bei der Annahme, Reklamationen, Fotos. Start: npm test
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

// ------------------------------------------------------------ Teilannahme
test('12 laut Lieferschein, 2 fehlen, 1 zurückgewiesen: 9 im Bestand', () => {
  gleich(L.annahme(12, [{ grund: 'zu_wenig', menge: 2, behandlung: 'fehlt' }, { grund: 'beschaedigt', menge: 1, behandlung: 'zurueckgewiesen' }]),
    { geliefert: 10, angenommen: 9 });
});

test('Ohne Mangel und bei trotzdem angenommener Ware bleibt alles im Bestand', () => {
  gleich(L.annahme(12, []), { geliefert: 12, angenommen: 12 });
  gleich(L.annahme(12, [{ menge: 3, behandlung: 'angenommen' }]), { geliefert: 12, angenommen: 12 });
});

test('Alles zurückgewiesen: 0 angenommen; Komma-Werte ohne Rundungsfehler', () => {
  assert.equal(L.annahme(4, [{ menge: 4, behandlung: 'zurueckgewiesen' }]).angenommen, 0);
  gleich(L.annahme(0.3, [{ menge: 0.1, behandlung: 'fehlt' }]), { geliefert: 0.2, angenommen: 0.2 });
});

test('Mehr gemeldet als auf dem Lieferschein: Fehler statt negativer Menge', () => {
  assert.match(L.annahme(2, [{ menge: 2, behandlung: 'fehlt' }, { menge: 1, behandlung: 'angenommen' }]).fehler, /größer/);
});

test('Was fehlt, kann weder angenommen noch zurückgewiesen werden', () => {
  assert.equal(L.behandlungFuer('zu_wenig', 'angenommen'), 'fehlt');
  assert.equal(L.behandlungFuer('beschaedigt', 'angenommen'), 'angenommen');
  assert.equal(L.behandlungFuer('falsch', undefined), 'zurueckgewiesen');
});

test('Mangel als Text', () => {
  assert.equal(L.mangelText({ grund: 'zu_wenig', menge: 4, behandlung: 'fehlt' }, 'stueck'), 'Zu wenig geliefert: 4 Stück');
  assert.equal(L.mangelText({ grund: 'beschaedigt', menge: 1, behandlung: 'zurueckgewiesen' }, 'karton'), 'Beschädigt: 1 Karton, zurückgewiesen');
});

// ------------------------------------------------------------ Erinnerung
test('Erinnerung nach 7 Tagen, nur solange nichts abgeschlossen ist', () => {
  const r = (tag, stand) => ({ id: tag + stand, tag, stand });
  const l = [r('2026-12-25', 'offen'), r('2026-12-25', 'gemeldet'), r('2026-12-26', 'offen'), r('2026-12-01', 'erhalten'), r('2026-12-01', 'abgelehnt')];
  gleich(L.erinnern(l, '2027-01-01', 7).map(x => x.id), ['2026-12-25offen', '2026-12-25gemeldet']);
  assert.equal(L.erinnern(l, '2027-01-01', 3).length, 3);
  // Über die Zeitumstellung hinweg ganze Tage
  assert.equal(L.offeneTage({ tag: '2027-03-27' }, '2027-03-29'), 2);
});

// ------------------------------------------------------------ Text für den Lieferanten
const meldung = { name: 'Milch', menge: 2.5, einheit: 'liter', grund: 'beschaedigt', behandlung: 'zurueckgewiesen', lieferdatum: '2027-01-01', charge: 'L24', mhd: '05.01.2027', person: 'Maria Schulz', notiz: 'intern' };
test('Text enthält Artikel, Menge, Grund, Lieferdatum und Charge, aber keine Namen', () => {
  const t = L.lieferantenText(meldung, 'Haus Test');
  for (const s of ['Milch', '2,5 Liter', 'Beschädigt', '01.01.2027', 'Charge: L24', 'nicht angenommen', 'Haus Test']) assert.ok(t.includes(s), s);
  assert.doesNotMatch(t, /Maria|intern|05\.01\.2027/);
});
test('Text ohne Charge; MHD nur beim Grund „MHD zu kurz“', () => {
  const t = L.lieferantenText({ ...meldung, charge: '–', grund: 'mhd_kurz' }, '');
  assert.doesNotMatch(t, /Charge/);
  assert.match(t, /Mindesthaltbarkeitsdatum: 05\.01\.2027/);
});

// ------------------------------------------------------------ Speichern
function speicher() {
  const m = new Map();
  return { sperre: null, getItem: k => m.get(k) ?? null, removeItem: k => { m.delete(k); },
    setItem(k, v) { if (this.sperre === k) throw new Error('QuotaExceededError'); m.set(k, String(v)); } };
}
test('Voller Speicher: Reklamation und Protokoll gelten nur zusammen', () => {
  const localStorage = speicher();
  const k = laden(['kern/web/ablage.js', 'apps/kueche/kueche-daten.js'], { localStorage, sessionStorage: speicher() });
  assert.equal(k.KuecheDaten.reklamationenSichern([{ id: 'a' }], { text: 'eins' }), true);
  localStorage.sperre = 'angelusvit.kueche.protokoll';
  assert.equal(k.KuecheDaten.reklamationenSichern([{ id: 'b' }, { id: 'a' }], { text: 'zwei' }), false);
  gleich(k.KuecheDaten.reklamationen(), [{ id: 'a' }]);
  assert.equal(k.KuecheDaten.protokoll().length, 1);
  localStorage.sperre = 'angelusvit.kueche.reklamationen';
  assert.equal(k.KuecheDaten.reklamationenSichern([], { text: 'drei' }), false);
  assert.equal(k.KuecheDaten.protokoll().length, 1);
  k.KuecheDaten.zuruecksetzen();
  gleich(k.KuecheDaten.reklamationen(), []);
});

test('Bilder werden nur in bilder.js verkleinert und abgelegt', () => {
  for (const d of ['lieferschein.js', 'fotos.js', 'reklamation.js', 'annahme.js']) {
    assert.doesNotMatch(lies('apps/kueche/' + d), /indexedDB\.|toBlob|createImageBitmap/, d);
  }
});
