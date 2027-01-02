// Küchen-App: Startseite und alle eingebundenen Dateien werden geladen.
// Dazu die Regeln der Trennung, die für beide Apps gelten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serverStarten, allesLaden, fehltUeberall, GEMEINSAM } from './hilfe-app.js';

const wurzel = fileURLToPath(new URL('../', import.meta.url));
const dateienIn = ordner => readdirSync(wurzel + ordner, { recursive: true, withFileTypes: true })
  .filter(d => d.isFile()).map(d => d.name);

test('Küchen-App lädt vollständig', async () => {
  const s = await serverStarten({ APP: 'kueche' });
  try {
    const dateien = await allesLaden(s.basis);
    for (const p of [...GEMEINSAM, '/kueche.js', '/lieferschein.js', '/kueche.css', '/kueche-app.js', '/kueche-erfassen.js',
      '/lager.js', '/kueche-daten.js', '/menge.js', '/menge.css', '/bilder.js', '/fenster.js', '/fotos.js', '/annahme.js', '/reklamation.js', '/bestand.js', '/mindest.js', '/zurueck.js']) {
      assert.ok(dateien.has(p), `${p} ist nicht eingebunden`);
    }
    assert.equal(JSON.parse(dateien.get('/manifest.json')).name, 'Angelus Vit Küche');
    assert.equal((await fetch(s.basis + '/api/status')).status, 200);
    await fehltUeberall(s.basis, ['/patient.js', '/patient-erfassen.js', '/abgleich.js']);
    assert.doesNotMatch(dateien.get('/'), /view-guide|id="onboarding"|Ratgeber/);
  } finally { s.stoppen(); }
});

test('Ungültiger Wert für APP bricht mit klarer Meldung ab', () => {
  const r = spawnSync(process.execPath, [wurzel + 'server.js'], { env: { PATH: '', APP: 'klinik' }, encoding: 'utf8', timeout: 10000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /APP="klinik" gibt es nicht.*patient oder kueche/);
});

test('Gemeinsame Dateien liegen nur einmal vor', () => {
  const kern = new Set(dateienIn('kern'));
  for (const app of ['apps/patient', 'apps/kueche']) {
    for (const d of dateienIn(app)) assert.ok(!kern.has(d), `${app}/${d} überdeckt eine Datei aus kern/`);
  }
});

test('Keine Abfrage, welche App gerade läuft', () => {
  for (const ordner of ['kern/web/', 'apps/patient/', 'apps/kueche/']) {
    for (const d of readdirSync(wurzel + ordner).filter(n => /\.(js|html)$/.test(n))) {
      assert.doesNotMatch(readFileSync(wurzel + ordner + d, 'utf8'), /angelusvit\.modus|Kueche\.aktiv|window\.Kueche\b/, ordner + d);
    }
  }
});

test('Küche: immer hell, jede Ansicht vorhanden, „Alles erledigt“ nur mit aktuellen Daten', () => {
  const lies = d => readFileSync(wurzel + 'apps/kueche/' + d, 'utf8');
  for (const d of ['index.html', 'erfassen.html']) assert.match(lies(d), /<html lang="de" data-theme="light">/);
  for (const d of ['stil.css', 'erfassung.css']) {
    const css = readFileSync(wurzel + 'kern/web/' + d, 'utf8');
    assert.match(css, /prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)/);
  }
  const ansichten = lies('kueche-app.js').match(/ansichten: \[([^\]]+)\]/)[1].match(/\w+/g);
  for (const a of ansichten) assert.ok(lies('index.html').includes(`id="view-${a}"`), a);
  assert.match(lies('kueche.js'), /var fertig = .*!a\.unklar\.length && rueckrufeGeprueft\(\) && !datenFehler;/);
});

test('Küche: jedes Fenster und jede Unterseite lässt sich zurückwischen', () => {
  const lies = d => readFileSync(wurzel + 'apps/kueche/' + d, 'utf8');
  for (const d of ['bestand.js', 'lieferschein.js', 'mindest.js', 'reklamation.js']) {
    const js = lies(d), fenster = js.match(/Fenster\.zeigen\(/g).length;
    assert.equal(js.match(/data-zurueck/g).length, fenster, d);
  }
  const html = lies('index.html');
  const unterseiten = lies('kueche-app.js').match(/ansichten: \[([^\]]+)\]/)[1].match(/\w+/g).filter(a => !html.includes(`id="tab-${a}"`));
  for (const a of unterseiten) assert.match(html, new RegExp(`id="view-${a}"[^>]*>\\s*<div class="fest">\\s*<button[^>]*kue-zurueck`), a);
  assert.match(lies('erfassen.html'), /<body class="herein">/);
  // Jede Ansicht: Kopf fest, Inhalt mit eigenem Scrollbereich
  for (const v of html.split('<section ').slice(1)) assert.match(v, /class="(annahme-start )?rollt"/, v.slice(0, 60));
  assert.match(lies('erfassen.html'), /src="zurueck\.js"/);
});
