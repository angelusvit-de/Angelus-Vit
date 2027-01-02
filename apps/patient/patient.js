/* Angelus Vit – Patienten-App: alles, was nur diese App hat.
 * Einrichtung, Name, "Bald verbrauchen" auf der Startseite und die Frage
 * "Hast du davon gegessen?". Der gemeinsame Ablauf steht in
 * kern/web/app-kern.js und ruft das Objekt "App" auf. */

// ---- Ersteinrichtung ----
const ONBOARDING_SPEICHER = 'angelus-onboarding-fertig';
function onboardingNoetig() {
  try { return !localStorage.getItem(ONBOARDING_SPEICHER); } catch (e) { return false; }
}
// Name für die Begrüßung: bleibt nur auf diesem Gerät
const NAME_SPEICHER = 'angelusvit.name';
function nameSpeichern(text) {
  const n = String(text || '').trim().slice(0, 40);
  try { if (n) localStorage.setItem(NAME_SPEICHER, n); else localStorage.removeItem(NAME_SPEICHER); } catch (e) {}
  const feld = document.getElementById('einst-name');
  if (feld) feld.value = n;
  renderStatus();
}
function gespeicherterName() {
  try { return localStorage.getItem(NAME_SPEICHER) || ''; } catch (e) { return ''; }
}
function onboardingFertig() {
  nameSpeichern(document.getElementById('onb-name').value);
  try {
    localStorage.setItem(ONBOARDING_SPEICHER, '1');
  } catch (e) {}
  document.getElementById('onboarding').hidden = true;
}

// ---- Bald verbrauchen (frühe MHD-Warnung) auf der Startseite ----
function baldVerbrauchenZeigen() {
  const hk = window.Haltbarkeit && Haltbarkeit.konfig();
  const bald = hk ? Haltbarkeit.baldVerbrauchen(products, hk) : [];
  document.getElementById('bald').hidden = !bald.length;
  document.getElementById('bald-liste').innerHTML = bald.map(({ p, b }) => `
    <button type="button" class="zuletzt-zeile bald" onclick="switchTab('products')">
      <span class="zuletzt-text">
        <span class="zuletzt-name">${esc(p.name)}</span>
        <span class="zuletzt-meta">${esc(b.art === 'geoeffnet' || b.art === 'ueberschritten' ? 'Geöffnet' : b.gruppe === 'kuehl' ? 'Leicht verderblich' : 'MHD ' + p.mhd)}</span>
      </span>
      <span class="zuletzt-status">${esc(b.art === 'ueberschritten' ? 'Frist vorbei' : b.tage <= 0 ? 'heute' : b.tage === 1 ? 'morgen' : 'bis ' + String(b.frist.getDate()).padStart(2, '0') + '.' + String(b.frist.getMonth() + 1).padStart(2, '0') + '.')}</span>
    </button>`).join('');
}

// Gibt es einen Rückruf, zu dem noch nicht gefragt wurde, ob gegessen?
// Dann fragt die App selbst – nicht nur über die Push-Mitteilung.
function offeneWarnungAbfragen() {
  if (document.getElementById('consumed-modal').classList.contains('open')) return;
  if (!document.getElementById('onboarding').hidden) return;
  const offen = products.find(p => p.status === 'warn' && p.verzehrt === undefined && !p.spaeter);
  if (offen) zeigeVerzehrAbfrage(offen.id, null, true);
}

const App = {
  ansichten: ['scan', 'products', 'recalls', 'guide', 'settings'],
  aufgenommenText: 'Zu deinen Produkten hinzugefügt',

  start() {
    document.getElementById('einst-name').value = gespeicherterName();
    if (onboardingNoetig() && !new URL(location.href).searchParams.get('warnung')) {
      document.getElementById('onboarding').hidden = false;
    }
  },
  begruessungsName: gespeicherterName,
  startZeichnen: () => false,
  statusErgaenzen: baldVerbrauchenZeigen,
  nachAbgleich: offeneWarnungAbfragen,
  neuesProdukt() {},
  eingabenPruefen: () => true,
  verpackungBeschaedigt: () => false,
  listeZeichnen: () => false,
  nachPruefung() {},
  gespeichert: () => '',
  rueckrufOffen: p => !p.ausgesondert,
  produkteGeaendert() {},
  ansichtGewechselt() {},

  verbrauchtKnopf: p =>
    `<div class="product-actions"><button class="chip-btn" onclick="haltbarSetzen(${p.id}, 'verbraucht', true)">Aufgegessen oder entsorgt</button></div>`,
  karteHerkunft: () => '',
  rueckrufKarte: p => `
    <p class="verzehr-info">${p.verzehrt === true ? 'Gegessen' + (p.verzehrtWann ? ': ' + WANN[p.verzehrtWann] : '') : p.verzehrt === false ? '' : 'Noch offen: Hast du davon gegessen?'}</p>
    ${p.verzehrt === false ? '<p style="margin:6px 0 0;color:var(--safe-text);font-weight:600;">Nicht gegessen</p>' : ''}
    <button class="btn btn-secondary" style="margin-top:12px;" onclick="zeigeVerzehrAbfrage(${p.id}, null, true)">${p.verzehrt === undefined ? 'Jetzt beantworten' : 'Was jetzt tun?'}</button>`,
  rueckrufDetails: p => p.grund ? `<p class="karten-info">Grund: ${esc(p.grund)}</p>` : ''
};

appStarten();
