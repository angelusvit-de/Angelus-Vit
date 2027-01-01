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
    if (name === 'products') Bestand.oeffnen();
    if (name === 'mehr') Kueche.renderMehr();
    // Rückrufe und Einstellungen liegen unter "Mehr"
    if (name === 'recalls' || name === 'settings') document.getElementById('tab-mehr').classList.add('active');
  },

  // Der Bestand zeichnet seine Liste selbst (bestand.js)
  listeZeichnen: ziel => Bestand.zeichnen(ziel, products),
  verbrauchtKnopf: () => ''
};

appStarten();
