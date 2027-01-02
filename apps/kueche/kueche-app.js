/* Angelus Vit Küche – verbindet den gemeinsamen Ablauf (kern/web/app-kern.js)
 * mit Team, Aufgaben und Protokoll der Küche (kueche.js). */

/* Unterseiten von "Mehr" schieben sich von rechts über die Liste und beim
 * Zurückgehen wieder hinaus. Nur die Darstellung: gewechselt ist sofort. */
const Seitenwechsel = {
  DAUER: 300,          // wie in kueche.css
  vorher: 'kueche',
  raeumen: null,
  unterseite: name => !document.getElementById('tab-' + name),
  zeigen(name) {
    const von = this.vorher;
    this.vorher = name;
    if (this.raeumen) this.raeumen();
    document.getElementById('view-' + name).style.animation = '';   // von zurueck.js angehalten
    const hinein = von === 'mehr' && this.unterseite(name), zurueck = name === 'mehr' && this.unterseite(von);
    if ((!hinein && !zurueck) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Mit dem Finger zurückgeschoben (zurueck.js): "Mehr" liegt schon da
    if (Zurueck.gewischt) {
      const da = document.getElementById('view-' + name);
      da.classList.add('bleibt');
      this.raeumen = () => { da.classList.remove('bleibt'); this.raeumen = null; };
      return;
    }
    const alt = document.getElementById('view-' + von), neu = document.getElementById('view-' + name);
    alt.classList.add(hinein ? 'weicht' : 'geht');
    neu.classList.add(hinein ? 'kommt' : 'bleibt');
    alt.inert = true;
    const uhr = setTimeout(() => this.ende(alt), this.DAUER);
    this.raeumen = () => {
      clearTimeout(uhr);
      this.ende(alt);
      neu.classList.remove('kommt', 'bleibt');
      this.raeumen = null;
    };
  },
  // "kommt" und "bleibt" bleiben bis zum nächsten Wechsel: sonst würde die Seite noch einmal eingeblendet
  ende(alt) {
    alt.classList.remove('weicht', 'geht');
    alt.inert = false;
  }
};

function nachOben(bereich) {
  bereich.scrollTop = 0;
  bereich.querySelectorAll('.rollt').forEach(r => { r.scrollTop = 0; });
}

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
  neuesProdukt(barcode) { Annahme.neu(barcode); nachOben(document.getElementById('pruef-bereich')); },
  eingabenPruefen: () => Annahme.pruefen(),
  verpackungBeschaedigt: () => Annahme.verpackungBeschaedigt(),
  // Wer hat geprüft, Menge, Mängel, Wareneingang, Protokoll (bleibt lokal)
  nachPruefung: eintrag => Kueche.nachPruefung(eintrag),
  gespeichert: (eintrag, status) => Kueche.gespeichert(eintrag, status),
  rueckrufOffen: p => Lager.rueckrufOffen(p),
  produkteGeaendert: () => Kueche.renderHeute(),
  ansichtGewechselt(name) {
    // Alles ohne eigenen Punkt in der Leiste liegt unter "Mehr". Zuerst, damit
    // der Punkt beim Öffnen einer Unterseite nicht noch einmal pulsiert
    if (Seitenwechsel.unterseite(name)) document.getElementById('tab-mehr').classList.add('active');
    // Jede Seite scrollt für sich und beginnt oben; nur "Mehr" bleibt beim
    // Zurückgehen, wo es war. Den offenen Punkt noch einmal tippen: nach oben
    if (name !== 'mehr' || !Seitenwechsel.unterseite(Seitenwechsel.vorher)) nachOben(document.getElementById('view-' + name));
    Seitenwechsel.zeigen(name);
    if (name === 'kueche') Kueche.renderHeute();
    if (name === 'reklamationen' || name === 'lieferscheine') Kueche.renderAnnahme();
    if (name === 'products') Bestand.oeffnen();
    if (['mehr', 'nachbestellen', 'protokoll', 'team', 'settings'].includes(name)) Kueche.renderMehr();
  },

  // Der Bestand zeichnet seine Liste selbst (bestand.js)
  listeZeichnen: ziel => Bestand.zeichnen(ziel, products),
  verbrauchtKnopf: () => ''
};

appStarten();
// Zurück aus "Lieferung erfassen", wenn es unter "Annahme" geöffnet wurde
if (location.hash === '#annahme') {
  history.replaceState(null, '', location.pathname + location.search);
  switchTab('scan');
}
