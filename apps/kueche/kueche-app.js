/* Angelus Vit Küche – verbindet den gemeinsamen Ablauf (kern/web/app-kern.js)
 * mit Team, Aufgaben und Protokoll der Küche (kueche.js). */
const App = {
  ansichten: ['scan', 'kueche', 'products', 'recalls', 'settings'],
  aufgenommenText: 'In die Digi-Küche aufgenommen',

  // Einrichtung oder Anmeldung vor allem anderen
  start() {
    Kueche.start({
      produkte: () => products,
      speichern: () => renderProducts(),
      banner: showBanner,
      nachAnmeldung: () => { renderProducts(); switchTab('kueche'); }
    });
  },
  begruessungsName() {
    const p = Kueche.person();
    return p ? p.name.split(' ')[0] : '';
  },
  statusErgaenzen() {},
  nachAbgleich() {},
  // Wer hat geprüft, Wareneingang, Protokoll (bleibt lokal)
  nachPruefung: (eintrag, status) => Kueche.nachPruefung(eintrag, status),
  produkteGeaendert: () => Kueche.renderAnsicht(),
  ansichtGewechselt(name) { if (name === 'kueche') Kueche.renderAnsicht(); },

  // Verbraucht oder entsorgt wird unter "Küche" bestätigt, mit Person und Zeit
  verbrauchtKnopf: () => '',
  karteHerkunft: p => p.erfasstVon
    ? `<p class="karten-info">Geprüft von ${esc(p.erfasstVon)}${p.wareneingang && p.wareneingang.lieferant ? ' · Lieferant ' + esc(p.wareneingang.lieferant) : ''}</p>` : '',
  rueckrufKarte: p => `
    ${p.grund ? `<p style="margin:10px 0 0;">Grund: ${esc(p.grund)}</p>` : ''}
    <p class="verzehr-info">${p.ausgesondert ? 'Ausgesondert von ' + esc(p.ausgesondert.von) + ' am ' + esc(new Date(p.ausgesondert.zeit).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })) : 'Noch nicht ausgesondert. Ware sperren und unter „Küche“ bestätigen. Wurde davon schon ausgegeben, Pflege- oder Heimleitung informieren.'}</p>
    ${p.ausgesondert ? '' : `<button class="btn btn-secondary" style="margin-top:12px;" onclick="switchTab('kueche')">Zur Küche</button>`}`,
  rueckrufDetails: () => ''
};

appStarten();
