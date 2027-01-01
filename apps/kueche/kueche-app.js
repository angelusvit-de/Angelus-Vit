/* Angelus Vit Küche – verbindet den gemeinsamen Ablauf (kern/web/app-kern.js)
 * mit Team, Aufgaben und Protokoll der Küche (kueche.js). */
const App = {
  ansichten: ['kueche', 'scan', 'products', 'mehr', 'recalls', 'settings'],
  get aufgenommenText() { return Annahme.aufgenommenText(); },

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
  // Bei jeder Änderung an den Produkten: "Heute" mitziehen, auch wenn ein
  // Rückruf eintrifft, während die Ansicht offen ist
  statusErgaenzen() {
    const karte = document.getElementById('status-card');
    if (products.length && !karte.classList.contains('warn') && !karte.classList.contains('hinweis')) {
      document.getElementById('status-title').textContent = 'Kein Rückruf';
      document.getElementById('status-text').textContent = 'Zu den erfassten Produkten gibt es keinen Rückruf.';
    }
    Kueche.renderHeute();
  },
  nachAbgleich() {},
  neuesProdukt: barcode => Annahme.neu(barcode),
  eingabenPruefen: () => Annahme.pruefen(),
  verpackungBeschaedigt: () => Annahme.verpackungBeschaedigt(),
  // Wer hat geprüft, Menge, Mängel, Wareneingang, Protokoll (bleibt lokal)
  nachPruefung: eintrag => Kueche.nachPruefung(eintrag),
  gespeichert: (eintrag, status) => Kueche.gespeichert(eintrag, status),
  rueckrufOffen: p => Lager.rueckrufOffen(p),
  produkteGeaendert: () => Kueche.renderHeute(),
  ansichtGewechselt(name) {
    if (name === 'kueche') Kueche.renderHeute();
    if (name === 'scan') Kueche.renderAnnahme();
    if (name === 'mehr') Kueche.renderMehr();
    // Rückrufe und Einstellungen liegen unter "Mehr"
    if (name === 'recalls' || name === 'settings') document.getElementById('tab-mehr').classList.add('active');
  },

  // Verbraucht oder entsorgt wird unter "Heute" bestätigt, mit Person und Zeit
  verbrauchtKnopf: () => '',
  karteHerkunft: p => `<p class="karten-info">${esc([Lager.istVerbraucht(p) ? 'Verbraucht oder entsorgt' : '',
    Lager.bekannt(p) ? 'Rest: ' + Lager.restText(p) + ' von ' + Lager.angenommenText(p) : 'Menge unbekannt',
    (p.maengel || []).length ? 'Gemeldet: ' + p.maengel.map(m => Lager.mangelText(m, p.menge.einheit)).join('; ') : '',
    Lager.lieferant(p) ? 'Lieferant ' + Lager.lieferant(p) : '', p.erfasstVon ? 'Geprüft von ' + p.erfasstVon : ''].filter(Boolean).join(' · '))}</p>`,
  rueckrufKarte: p => {
    const wann = b => esc(b.von) + ' am ' + esc(new Date(b.zeit).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }));
    const text = p.ausgesondert ? 'Ausgesondert von ' + wann(p.ausgesondert)
      : p.rueckrufGeklaert ? 'Nach Verbrauch geklärt von ' + wann(p.rueckrufGeklaert)
      : Lager.istVerbraucht(p) ? 'Bereits verbraucht oder entsorgt. Bitte Küchenleitung informieren, klären, ob die Ware ausgegeben wurde, und unter „Heute“ bestätigen.'
      : 'Noch nicht ausgesondert. Ware sperren und unter „Heute“ bestätigen. Wurde davon schon ausgegeben, Pflege- oder Heimleitung informieren.';
    return `${p.grund ? `<p style="margin:10px 0 0;">Grund: ${esc(p.grund)}</p>` : ''}
      <p class="verzehr-info">${text}</p>
      ${Lager.rueckrufOffen(p) ? `<button class="btn btn-secondary" style="margin-top:12px;" onclick="switchTab('kueche')">Zu „Heute“</button>` : ''}`;
  },
  rueckrufDetails: () => ''
};

appStarten();
