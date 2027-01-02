# Bedienung der Küchen-App – verbindliche Regeln

Gilt für jede Änderung an der Küchen-App (`apps/kueche/`). Die Regeln aus
`CLAUDE.md` gelten weiter, besonders „Keine Entwarnung ohne aktuelle
Rückrufdaten“ und die Invarianten des Schutzchecks.

1. Jeder Bildschirm beantwortet eine Frage und hat höchstens eine Hauptaktion.
2. Das Wichtigste ist ohne Scrollen sichtbar.
3. Jede Aufgabe wird dort erledigt, wo sie angezeigt wird. Keine Information
   steht an mehreren Stellen mit unterschiedlichen Knöpfen.
4. Häufiges mit höchstens zwei Tipps, Seltenes unter „Mehr“.
5. Rückrufe stehen immer ganz oben, vollständig und nie eingeklappt. Nur sie
   sind rot.
6. Pro Eintrag höchstens zwei Zeilen Text, alles Weitere nach Antippen.
7. Küchensprache: kurze Wörter, Verb auf jedem Knopf, überall dieselben
   Begriffe.
8. Nach jeder Aktion sofort eine sichtbare Rückmeldung und „Rückgängig“.
   Rückfragen nur bei Löschen und Rückrufen.
9. Vorschläge statt leerer Felder.
10. Tippflächen mindestens 48 px hoch, mit Abstand, wichtige Knöpfe im unteren
    Bereich.

## Darstellung

- Immer hell. Name und Menge groß, keine Erklärsätze auf den vier Bildschirmen.
- Jedes Symbol hat ein Wort dazu.
- Der aktive Punkt in der Leiste ist grün hinterlegt und pulsiert beim Wechsel
  genau einmal, ohne nachzufedern.
- Unterseiten von „Mehr“, Fenster und „Lieferung erfassen“ kommen in 0,3 Sekunden
  von rechts. Zurück zu „Mehr“ schiebt die Seite nach rechts hinaus.
- Überall, wo ein Zurück-Knopf zu sehen ist, geht dasselbe mit einem Wisch vom
  linken Rand nach rechts (`zurueck.js`). Neue Fenster markieren ihren Knopf
  dafür mit `data-zurueck`. Nicht Gespeichertes geht nur nach Rückfrage
  verloren. Die Anmeldung lässt sich nicht wegwischen.
- Wer am Gerät Bewegungen reduziert hat, sieht beides ohne Bewegung.
- Rückrufe sind das Auffälligste auf dem Bildschirm. Gibt es mehrere, trägt
  jeder nur den roten Streifen und die rote Überschrift, keine Fläche.

## Was feststeht, was scrollt

- Der Bildschirm selbst scrollt nie. Fest stehen Kopfzeile, Überschrift,
  „‹ Mehr“, Suche und Filter (`.fest`), der Hauptknopf und „Rückgängig“
  (`.kue-unten`) und die Leiste unten. Nur der Inhalt dazwischen (`.rollt`)
  bewegt sich, auch beim Ziehen über den Anfang hinaus.
- Eine neue Seite beginnt oben. Zurück auf „Mehr“ bleibt die Liste, wo sie war.
  Den offenen Punkt in der Leiste noch einmal tippen führt nach oben.
- Handy quer: zu niedrig dafür, dort scrollt die ganze Seite unter der Kopfzeile.

## Die vier Bildschirme

| Punkt | Frage |
|---|---|
| Heute | Was muss ich jetzt tun? |
| Annahme | Was kommt rein? |
| Bestand | Was haben wir da? |
| Mehr | Seltenes, jeweils als eigene Unterseite |
