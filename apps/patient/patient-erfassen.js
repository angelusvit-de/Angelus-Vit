/* Angelus Vit – Patienten-App: Texte für die geführte Erfassung.
 * Der Ablauf steht in kern/web/erfassung.js. */
window.ErfassungApp = {
  aufgenommenText: 'Zu deinen Produkten hinzugefügt',
  fertigText: 'Dein Einkauf ist erfasst',
  texte: {
    bereit: 'Bereit für deinen Einkauf',
    bereitHilfe: 'Leg den Einkauf auf den Tisch. Die App führt dich Produkt für Produkt: erst der Barcode, dann das Haltbarkeitsdatum. Tippe auf „Kamera starten“.',
    vollstaendig: 'Einkauf vollständig gescannt',
    wirdGeprueft: 'Einen Moment, dein Einkauf wird geprüft …'
  },
  schrittGewechselt: function () {},
  schonErfasst: function () {},
  felderZeigen: function () {},
  eingabenPruefen: function () { return true; },
  ergaenzen: function () {},
  gespeichert: function () { return ''; },
  zusatz: function () { return ''; }
};
