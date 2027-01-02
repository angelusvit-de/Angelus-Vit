// Gemeinsame Hilfe für die Startseiten-Tests: startet den Server mit einer
// App auf einem freien Port und lädt alle Dateien, die sie einbindet.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));

export async function freierPort() {
  return new Promise((ok, fehler) => {
    const s = createServer();
    s.on('error', fehler);
    s.listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

// env.APP weglassen = ohne Angabe. PATH ist leer, damit der Test keine
// Rückrufe aus dem Internet lädt.
export async function serverStarten(env) {
  const port = await freierPort();
  const kind = spawn(process.execPath, [SERVER], { env: { PATH: '', PORT: String(port), ...env } });
  let ausgabe = '';
  await new Promise((ok, fehler) => {
    const lesen = d => { ausgabe += d; if (/läuft auf/.test(ausgabe)) ok(); };
    kind.stdout.on('data', lesen);
    kind.stderr.on('data', lesen);
    kind.on('exit', code => fehler(new Error(`Server beendet (${code}): ${ausgabe}`)));
  });
  return { basis: `http://localhost:${port}`, stoppen: () => kind.kill() };
}

// Adressen in einer Datei: src/href im Markup, in Skripten die Dateien, die
// erst zur Laufzeit geladen werden (fetch, MODELLE, Service Worker, Symbole).
function verweise(text, istHtml) {
  const funde = [];
  const muster = istHtml
    ? [/<(?:script|link|a|img)\b[^>]*?\b(?:src|href)="([^"]+)"/g]
    : [/fetch\((?:url \|\| |\(basis \|\| ''\) \+ )?'([^']+\.\w+)'/g, /register\('([^']+)'/g, /'(\/[\w-]+\.png)'/g];
  for (const m of muster) for (const t of text.matchAll(m)) funde.push(t[1]);
  for (const t of text.matchAll(/MODELLE \+ '([^']+)'/g)) funde.push('ocr/' + t[1]);
  if (!istHtml) for (const t of text.matchAll(/'(index\.html)#/g)) funde.push(t[1]);
  return funde;
}

/* Lädt "/" und folgt allen eigenen Verweisen. Gibt die Pfade zurück. */
export async function allesLaden(basis) {
  const offen = ['/'], gesehen = new Map();
  while (offen.length) {
    const pfad = offen.shift();
    if (gesehen.has(pfad)) continue;
    const res = await fetch(basis + pfad);
    assert.equal(res.status, 200, `${pfad} wird nicht geladen`);
    const typ = res.headers.get('content-type') || '';
    const roh = Buffer.from(await res.arrayBuffer());
    assert.ok(roh.length > 0, `${pfad} ist leer`);
    gesehen.set(pfad, roh.toString('utf8'));
    let neu = [];
    if (/html/.test(typ)) neu = verweise(roh.toString('utf8'), true);
    else if (/javascript/.test(typ)) neu = verweise(roh.toString('utf8'), false);
    else if (pfad.endsWith('manifest.json')) neu = JSON.parse(roh).icons.map(i => i.src);
    for (const v of neu) {
      // Skripte laden relativ zur Seite, nicht zu ihrem eigenen Ordner
      const url = new URL(v, /javascript/.test(typ) ? basis + '/' : basis + pfad);
      if (url.origin === basis) offen.push(url.pathname);
    }
  }
  return gesehen;
}

export const GEMEINSAM = ['/stil.css', '/basis.js', '/ablage.js', '/gs1.js', '/mhd-scan.js', '/licht.js', '/schutzcheck.js',
  '/bestaetigung.js', '/scanner.js', '/app-kern.js', '/verzehr.js', '/erfassung.js', '/erfassung.css', '/erfassen.html',
  '/manifest.json', '/sw.js', '/icon-192.png', '/icon-512.png', '/safety/rueckrufStand.js', '/safety/safetyEngine.js', '/safety/rulesCatalog.json',
  '/safety/haltbarkeit.js', '/safety/haltbarkeit.json', '/ocr/det.onnx', '/ocr/rec.onnx', '/ocr/dict.txt'];

export async function fehltUeberall(basis, pfade) {
  for (const p of pfade) assert.equal((await fetch(basis + p)).status, 404, `${p} gehört nicht in diese App`);
}
