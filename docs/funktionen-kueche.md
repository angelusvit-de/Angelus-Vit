# Funktionen der Küchen-App – Abhakliste für den Umbau „Übersicht“

Stand vor dem Umbau: Commit 7755382. Hinter jeder Funktion steht der neue Ort.

- [x] nach dem Umbau im Browser mit Testdaten ausprobiert
- [ ] vorhanden, aber nicht vollständig ausprobiert (Grund steht dahinter);
      bitte am Handy testen

## Anmeldung und Einrichtung
- [x] Küche einrichten (Name, Art, Schutzstufe, Leitung, Team, PIN) – unverändert
- [x] Mit Person und PIN anmelden, automatisch abmelden – unverändert
- [x] Person wechseln (oben rechts, bisher auch unter Mehr) – neu: nur oben rechts

## Heute
- [x] Rückruf mit Grund, Menge, Lieferant; als ausgesondert bestätigen – Heute
- [x] Rückruf zu schon verbrauchter Ware: informiert und geklärt – Heute
- [x] Abgelaufen, läuft heute oder morgen ab; „Wegwerfen“ oder „Ist weg“ – Heute, „Zuerst verbrauchen“
- [x] Zuerst verbrauchen; „Ist weg“, Rest angeben – Heute
- [x] Erinnerung an offene Reklamationen – Zahl an „Mehr“
- [x] Hinweis auf knappe Artikel – Zahl an „Mehr“, Seite „Nachbestellen“
- [x] Stand der Rückrufprüfung, Hinweis bei fehlenden oder alten Daten – Heute
- [x] Letzten Schritt rückgängig machen – Heute und Bestand
- [x] Zahl offener Rückrufe am Navigationspunkt – Heute

## Annahme
- [ ] Lieferung erfassen: Kamera, Barcode und Datum eintippen, Licht – Annahme und Heute (Eintippen geprüft, Kamera und Licht brauchen ein Handy)
- [x] Gleiche Ware mit anderem Datum erfassen, Verwerfen – Lieferung erfassen
- [x] Lieferant einmal je Lieferung, mit Vorschlägen – Lieferung erfassen
- [x] Menge und Einheit – beide Erfassungswege
- [ ] „Stimmt nicht“: fehlt, beschädigt, Notiz, Fotos – beide Erfassungswege (Mengen und beschädigt geprüft, Fotos brauchen ein Handy)
- [x] Artikel fehlt ganz – Lieferung erfassen und Mehr, Reklamationen
- [x] Zusammenfassung der Lieferung – Lieferung erfassen
- [ ] Einzelnes Produkt: Scanner, Barcode, MHD scannen oder tippen, Name, Charge – Annahme (Eintippen geprüft, Kamera braucht ein Handy)
- [x] Wareneingang: Lieferant, Art der Ware – Annahme, einzelnes Produkt
- [ ] Schutzcheck mit Zubereitung, Zutaten fotografieren, neu bewerten – Annahme, einzelnes Produkt (Ergebnis geprüft, Foto der Zutaten nicht)
- [x] Lieferschein fotografieren: Seiten, Bild wählen, Lieferant, Datum, Notiz – Annahme

## Bestand
- [x] Suche – Bestand
- [x] Filter: Alle, Bald verbrauchen, Menge unbekannt, Rückruf möglich – Bestand, „Filtern“
- [x] Artikel mit Lieferungen, frühestes MHD zuerst – Bestand, nach Antippen
- [x] „Ist weg“, Rest angeben – Bestand, nach Antippen
- [x] Kühlfrage, Heute geöffnet, Doch nicht geöffnet – Bestand, nach Antippen
- [x] Details: Barcode, Charge, Lieferant, Schutzcheck – Bestand, nach Antippen
- [x] Testfall Rückruf – Bestand, nach Antippen
- [x] Falsch erfasst, entfernen – Bestand, nach Antippen
- [x] Nicht mehr da – Bestand, am Ende der Liste
- [x] Rückruf und Abgelaufenes im Bestand sichtbar, führt zu Heute – Bestand
- [x] Mindestbestand festlegen oder ändern – Bestand nach Antippen (nur Leitung)

## Mehr
- [ ] Lieferscheine: suchen, ansehen, zoomen, teilen, löschen (Leitung) – Mehr, Lieferscheine (Teilen braucht ein Handy)
- [x] Rückrufliste mit Suche und Seiten – Mehr, Rückrufliste
- [x] Alle auf Rückrufe prüfen (bisher Bestand) – Mehr, Rückrufliste
- [ ] Reklamationen: Stand ändern, Text teilen oder kopieren, Fotos teilen,
      passender Lieferschein, abgeschlossene (bisher Annahme) – Mehr, Reklamationen (Stand geprüft, Teilen braucht ein Handy)
- [x] Mindestbestand-Liste, Kurz zählen, Einkaufsliste – Mehr, Nachbestellen
- [x] Protokoll und CSV-Export – Mehr, Protokoll
- [x] Team: Person hinzufügen, entfernen, neue PIN (Leitung) – Mehr, Team
- [x] Automatisch abmelden, Erinnerung an Reklamationen (Leitung) – Mehr, Einstellungen
- [x] Küche zurücksetzen (Leitung) – Mehr, Einstellungen
- [ ] Mitteilungen, Textgröße, Schutzcheck-Gruppen – Mehr, Einstellungen (Textgröße geprüft, Mitteilungen brauchen ein Handy)
- [x] Datenschutz, alle Daten löschen – Mehr, Einstellungen

## Fällt als Anzeige weg (keine Funktion dahinter)
- [x] „Produkte überwacht“, „mit Risiko“, „im Rückruf“ auf der Startseite
- [x] „Zuletzt geprüft“ unter Annahme: führte nur zum Bestand, die Produkte stehen dort
