/* Angelus Vit Küche – verbindet den gemeinsamen Ablauf (kern/web/app-kern.js)
 * mit Team, Aufgaben und Protokoll der Küche (kueche.js). */
const App = {
  ansichten: ['kueche', 'scan', 'products', 'mehr', 'nachbestellen', 'reklamationen', 'lieferscheine', 'recalls', 'protokoll', 'team', 'settings'],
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
  begruessungsName: () => '',
  // "Heute" statt der Statuskarte, bei jeder Änderung an den Produkten: auch
  // wenn ein Rückruf eintrifft, während die Ansicht offen ist
  startZeichnen() { Kueche.renderHeute(); return true; },
  statusErgaenzen() {},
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
    if (name === 'reklamationen' || name === 'lieferscheine') Kueche.renderAnnahme();
    if (name === 'products') Bestand.oeffnen();
    if (['mehr', 'nachbestellen', 'protokoll', 'team', 'settings'].includes(name)) Kueche.renderMehr();
    // Alles ohne eigenen Punkt in der Leiste liegt unter "Mehr"
    if (!document.getElementById('tab-' + name)) document.getElementById('tab-mehr').classList.add('active');
  },

  // Der Bestand zeichnet seine Liste selbst (bestand.js)
  listeZeichnen: ziel => Bestand.zeichnen(ziel, products),
  verbrauchtKnopf: () => ''
};

appStarten();
