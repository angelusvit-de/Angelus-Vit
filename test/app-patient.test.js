// Patienten-App: Startseite und alle eingebundenen Dateien werden geladen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverStarten, allesLaden, fehltUeberall, GEMEINSAM } from './hilfe-app.js';

for (const [name, env] of [['APP=patient', { APP: 'patient' }], ['ohne Angabe (wie bei Render)', {}]]) {
  test(`Patienten-App lädt vollständig, ${name}`, async () => {
    const s = await serverStarten(env);
    try {
      const dateien = await allesLaden(s.basis);
      for (const p of [...GEMEINSAM, '/patient.js', '/patient-erfassen.js']) assert.ok(dateien.has(p), `${p} ist nicht eingebunden`);
      assert.equal(JSON.parse(dateien.get('/manifest.json')).name, 'Angelus Vit');
      assert.equal((await fetch(s.basis + '/api/status')).status, 200);
      await fehltUeberall(s.basis, ['/kueche.js', '/lieferschein.js', '/kueche.css', '/kueche-app.js', '/abgleich.js']);
      // Nichts vom früheren Küchen-Modus übrig
      for (const p of ['/', '/erfassen.html', '/patient.js', '/patient-erfassen.js']) {
        assert.doesNotMatch(dateien.get(p), /Kueche\b|kueche|Küchen-Modus|Wareneingang/, p);
      }
    } finally { s.stoppen(); }
  });
}
