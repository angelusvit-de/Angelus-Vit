// Keine Entwarnung ohne aktuelle Rückrufdaten. Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import '../kern/web/safety/rueckrufStand.js';
import { serverStarten } from './hilfe-app.js';

const R = globalThis.RueckrufStand;
const STUNDE = 3600 * 1000, JETZT = Date.parse('2027-01-10T12:00:00Z');
const vor = h => new Date(JETZT - h * STUNDE).toISOString();
const warte = ms => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------ Regel
test('Aktuell nur mit geladenen Daten, höchstens 24 Stunden alt', () => {
  for (const s of [null, undefined, '', 'unsinn', 0, vor(24.01), vor(500)]) assert.equal(R.aktuell(s, JETZT), false, String(s));
  for (const s of [vor(0), vor(23.9), vor(24)]) assert.equal(R.aktuell(s, JETZT), true, s);
});

test('Server: entwarnende Ergebnisse nur mit aktuellen Daten, Treffer immer', () => {
  for (const s of ['kein_rueckruf', 'charge_weicht_ab']) {
    assert.equal(R.antwortStatus(s, null, JETZT), 'nicht_geprueft');
    assert.equal(R.antwortStatus(s, vor(25), JETZT), 'nicht_geprueft');
    assert.equal(R.antwortStatus(s, vor(1), JETZT), s);
  }
  for (const s of ['treffer_bestaetigt', 'rueckfrage', 'nur_charge_hinweis', 'name_noetig']) assert.equal(R.antwortStatus(s, null, JETZT), s);
});

test('App: nur "kein Rückruf" mit ausdrücklich aktuellen Daten wird safe', () => {
  assert.equal(R.auswerten({ status: 'kein_rueckruf', datenAktuell: true }).status, 'safe');
  assert.equal(R.auswerten({ status: 'charge_weicht_ab', datenAktuell: true }).status, 'safe');
  // Fehlende Angabe (älterer Server), Fehler, Unbekanntes: nie safe
  for (const d of [null, {}, { error: 'x' }, { status: 'kein_rueckruf' }, { status: 'kein_rueckruf', datenAktuell: false },
    { status: 'nicht_geprueft', datenAktuell: false }, { status: 'neu', datenAktuell: true }]) assert.equal(R.auswerten(d).status, 'ungeprueft', JSON.stringify(d));
  assert.equal(R.auswerten({ status: 'treffer_bestaetigt', datenAktuell: false }).status, 'warn');
  assert.equal(R.auswerten({ status: 'rueckfrage', datenAktuell: false }).status, 'unklar');
});

// ------------------------------------------------------------ Nachprüfung
const SAFE = { status: 'kein_rueckruf', datenAktuell: true, datenStand: vor(1) }, OFFEN = { status: 'nicht_geprueft', datenAktuell: false };

test('Ein erkannter Rückruf fällt nie zurück, eine mögliche Meldung nicht ohne Daten', () => {
  for (const d of [SAFE, OFFEN, {}, { status: 'rueckfrage', datenAktuell: true }, { status: 'name_noetig' }]) {
    const p = { status: 'warn', grund: 'Listerien' };
    assert.equal(R.uebernehmen(p, d), false);
    assert.deepEqual([p.status, p.grund], ['warn', 'Listerien']);
  }
  const u = { status: 'unklar' };
  R.uebernehmen(u, OFFEN); assert.equal(u.status, 'unklar');
  R.uebernehmen(u, SAFE); assert.equal(u.status, 'safe');
});

test('Nachprüfung: ungeprüft wird safe oder Rückruf, mit Grund und Nachweis', () => {
  const p = { status: 'ungeprueft', ampel: 'yellow', ampelNachAbgleich: 'green' };
  R.uebernehmen(p, OFFEN); assert.deepEqual([p.status, p.ampel], ['ungeprueft', 'yellow']);
  R.uebernehmen(p, SAFE);
  assert.deepEqual(p, { status: 'safe', ampel: 'green', geprueftMit: SAFE.datenStand });
  const w = { status: 'ungeprueft' };
  assert.equal(R.uebernehmen(w, { status: 'treffer_bestaetigt', treffer: { title: 'Wurst', reason: 'Fremdkörper' } }), true);
  assert.deepEqual(w, { status: 'warn', rueckrufTitel: 'Wurst', grund: 'Fremdkörper' });
});

test('"Alle erneut prüfen" ohne Daten: safe wird ungeprüft, Grün verschwindet', () => {
  const p = { status: 'safe', ampel: 'green', geprueftMit: vor(100) };
  R.uebernehmen(p, OFFEN);
  assert.deepEqual(p, { status: 'ungeprueft', ampel: 'yellow', ampelNachAbgleich: 'green' });
});

test('Alte Einträge ohne Nachweis gelten als ungeprüft, Rückrufe bleiben', () => {
  const alt = { status: 'safe' }, neu = { status: 'safe', geprueftMit: vor(1) }, warn = { status: 'warn' };
  assert.deepEqual([alt, neu, warn].map(R.ohneNachweis), [true, false, false]);
  assert.deepEqual([alt.status, neu.status, warn.status], ['ungeprueft', 'safe', 'warn']);
});

// ------------------------------------------------------------ Schutzcheck
test('Schutzcheck: ohne aktuelle Daten nie Grün, Rot bleibt Rot', () => {
  const k = {}; vm.createContext(k);
  const lies = p => readFileSync(new URL('../kern/web/safety/' + p, import.meta.url), 'utf8');
  vm.runInContext(lies('safetyEngine.js'), k);
  const katalog = JSON.parse(lies('rulesCatalog.json'));
  const bewerte = e => k.SafetyEngine.evaluate({ now: new Date(JETZT), product: { name: 'Reis', zutaten: 'Reis' }, expiryText: '01.06.2027', ...e }, katalog);
  assert.equal(bewerte({ recallStatus: 'clear', recallCurrent: true }).ampel, 'green');
  for (const e of [R.auswerten(OFFEN), { recallStatus: 'clear', recallCurrent: false }, { recallStatus: 'clear' }]) {
    const b = bewerte({ recallStatus: e.recallStatus, recallCurrent: e.recallCurrent });
    assert.equal(b.ampel, 'yellow');
    assert.equal(b.audit.recallChecked, false);
  }
  const o = R.auswerten(OFFEN);
  assert.equal(bewerte(o).ampelNachAbgleich, 'green');
  const rot = bewerte({ ...o, packagingDamage: true });
  assert.deepEqual([rot.ampel, rot.ampelNachAbgleich], ['red', 'red']);
});

// ------------------------------------------------------------ Echter Server
// Statt des Abrufs von lebensmittelwarnung.de ein eigenes "npx", das wartet,
// bis die Datei "los" da ist. Die Uhr des Servers lässt sich vorstellen.
const MELDUNG = { id: 'r1', title: 'Leberwurst fein', product: 'Leberwurst fein', reason: 'Fremdkörper', manufacturer: 'Huber', lotNumbers: 'L77', bestBefore: '05.02.2027', published: '2027-01-01' };
async function mitServer(inhalt, tun) {
  const ordner = mkdtempSync(path.join(tmpdir(), 'rueckruf-')), datei = n => path.join(ordner, n);
  writeFileSync(datei('daten.json'), JSON.stringify(inhalt));
  writeFileSync(datei('npx'), `#!/bin/sh\nwhile [ ! -e "${datei('los')}" ]; do /bin/sleep 0.05; done\n/bin/cat "${datei('daten.json')}"\n`, { mode: 0o755 });
  writeFileSync(datei('uhr.mjs'), `import { existsSync } from 'node:fs'; const n = Date.now; Date.now = () => n() + (existsSync(${JSON.stringify(datei('spaeter'))}) ? 25 * 3600000 : 0);`);
  const s = await serverStarten({ PATH: ordner, NODE_OPTIONS: `--import=${datei('uhr.mjs')}` });
  const post = (p, b) => fetch(s.basis + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
  const hol = p => fetch(s.basis + p).then(r => r.json());
  try {
    await tun({ hol, post, pruefe: b => post('/api/check', b), setze: n => writeFileSync(datei(n), ''),
      bis: async f => { for (let i = 0; i < 100; i++) { if (await f()) return; await warte(50); } assert.fail('Zeit abgelaufen'); } });
  } finally { s.stoppen(); rmSync(ordner, { recursive: true, force: true }); }
}

test('Server: nie geladen → aktuell → veraltet', async () => {
  await mitServer([MELDUNG], async ({ hol, pruefe, post, setze, bis }) => {
    const reis = { bezeichnung: 'Basmatireis', mhd: '01.06.2027' }, wurst = { bezeichnung: 'Leberwurst fein', mhd: '05.02.2027' }, andere = { bezeichnung: 'Leberwurst fein', mhd: '09.09.2027' };
    // nie geladen
    assert.equal((await hol('/api/status')).datenAktuell, false);
    assert.equal((await hol('/api/recalls')).datenAktuell, false);
    for (const a of [reis, wurst, { charge: 'X12345' }]) {
      const d = await pruefe(a);
      assert.deepEqual([d.status, d.datenAktuell, d.datenStand], ['nicht_geprueft', false, null]);
    }
    // Vor den Daten gespeichert: wird beim ersten Laden nachgeprüft
    await post('/api/purchases', { deviceId: 'g1', name: 'Leberwurst fein', mhd: '05.02.2027', status: 'ungeprueft' });
    setze('los');
    await bis(async () => (await hol('/api/status')).datenAktuell);
    await bis(async () => (await hol('/api/purchases?deviceId=g1')).purchases[0].status === 'warn');
    // aktuell
    assert.equal((await pruefe(reis)).status, 'kein_rueckruf');
    assert.equal((await pruefe(wurst)).status, 'treffer_bestaetigt');
    assert.equal((await pruefe(andere)).status, 'charge_weicht_ab');
    assert.equal((await pruefe(reis)).datenAktuell, true);
    // veraltet: keine Entwarnung, Treffer bleiben
    setze('spaeter');
    assert.equal((await hol('/api/status')).datenAktuell, false);
    assert.equal((await pruefe(reis)).status, 'nicht_geprueft');
    const d = await pruefe(andere);
    assert.deepEqual([d.status, d.kandidaten.length], ['nicht_geprueft', 1]);
    const t = await pruefe(wurst);
    assert.deepEqual([t.status, t.datenAktuell], ['treffer_bestaetigt', false]);
    assert.equal((await hol('/api/recalls')).count, 1);
  });
});

test('Server: eine leere Antwort der Quelle gilt nicht als "keine Rückrufe"', async () => {
  await mitServer([], async ({ hol, pruefe, setze, bis }) => {
    setze('los');
    await bis(async () => (await hol('/api/status')).letzterFehler);
    assert.equal((await hol('/api/status')).datenAktuell, false);
    assert.equal((await pruefe({ bezeichnung: 'Reis' })).status, 'nicht_geprueft');
  });
});
