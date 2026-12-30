# Angelus Vit – verbindliche Design-Richtlinie

Angelus Vit warnt Risikopatienten (Chemotherapie, nach Organtransplantation,
Autoimmunerkrankungen) und pflegende Angehörige per Barcode-Scan vor
zurückgerufenen Lebensmitteln (Abgleich mit amtlichen Rückrufen über EAN,
MHD und Charge). Die Menschen, die die App nutzen, sind oft krank, müde oder
besorgt. Die App muss deshalb ruhig, klar und vertrauenswürdig wirken – weder
wie eine Consumer-Spielerei noch wie eine Boulevard-Warn-App.

Diese Richtlinie gilt für **jede** Änderung an der Oberfläche dieser Codebase
(`public/*.html`, `public/*.js`, CSS), nicht nur für einzelne Aufgaben.

## Zielbild

- Seriöse, medizinisch vertrauenswürdige Sicherheits-App.
- Orientierung:
  - Apple Health: ruhige Datenflächen, klare Hierarchie.
  - Dieter Rams, „Weniger, aber besser“: Zurückhaltung, kein Dekor ohne Funktion.
  - Apple Human Interface Guidelines.
  - WCAG 2.1 AA.
- Leitfrage für jede Design-Entscheidung: **„Würde das in einer Klinik-App von
  Apple oder einer Krankenkasse so aussehen?“** Wenn nein, verwerfen.

## Strikte Verbote

- Keine Emojis in Buttons, Überschriften, Badges oder Statusanzeigen.
- Keine Farbverläufe (auch keine Neon-Verläufe). Nur flache Farbflächen.
- Kein Glassmorphismus: kein `backdrop-filter: blur`, keine transluzenten
  Karten-Overlays.
- Keine schweren Schatten. `box-shadow` höchstens subtil und einlagig, keine
  gestapelten Drop-Shadows.
- Keine Bounce- oder Spring-Animationen, keine Confetti- oder Celebration-Effekte.
- Keine dekorativen Icons ohne funktionalen Zweck.

## Layout & Interaktion

- Alle Touch-Ziele (Buttons, Tabs, Inputs, Pagination) haben mindestens
  `min-height: 44px`. Das wird zentral per CSS-Regel gesetzt, nicht inline pro
  Element.
- Pro Screen höchstens **eine** gefüllte Primäraktion (`.btn-primary` /
  `var(--primary)`). Sekundäraktionen sind ausschließlich dezente Outline- oder
  reine Text-Buttons. Nie zwei gefüllte Buttons nebeneinander.
- Textkontrast:
  - mindestens 4.5:1 (WCAG AA) für Fließtext,
  - mindestens 3:1 für große Überschriften,
  - jeweils gegen den tatsächlichen Hintergrund geprüft, auch im Dunkelmodus.
- Vorhersehbarkeit: Keine automatisch ausgelösten Aktionen beim bloßen Wechsel
  eines Tabs oder View-States. Dazu zählen Kamera, Netzwerk-Calls mit
  Seiteneffekt und Navigation. Jede wirkungsvolle Aktion braucht einen
  expliziten Tap.

## Farbsystem

Alle Farben sind CSS-Variablen in `:root` (mit Dunkelmodus-Gegenstück in
`@media (prefers-color-scheme: dark)`). Keine Hex-Literale im Markup oder
verstreut im CSS.

| Token | Hell | Zweck |
|---|---|---|
| `--bg` | `#F7F7F5` | ruhiger Off-White-Hintergrund |
| `--surface` | `#FFFFFF` | Karten, Listen, Eingabefelder |
| `--surface-2` | `#F2F2F0` | Eingabefläche, sekundäre Fläche |
| `--text` | `#1C1E1F` | Anthrazit, kein reines Schwarz |
| `--text-2` | `#5C6166` | Sekundärtext (≥ 4.5:1 auf `--surface`) |
| `--line` | `#E3E3DF` | feine Rahmen und Trennlinien |
| `--primary` | `#1F5C56` | Petrol: ruhig, medizinisch |
| `--warn` | `#B3261E` | Text oder Akzent echter Rückrufe |
| `--warn-border` | `#C62D23` | Akzentstreifen bei Rückrufen |
| `--warn-bg-subtle` | `#FBEFEE` | nur für einzelne, echte Rückruf-Hinweise |

- **Petrol** ist die einzige Hauptfarbe. Kein Signal-Blau, kein Marken-Bunt.
- **Rot ist reserviert** für echte Rückrufe und sicherheitskritische Hinweise
  (z. B. Notruf):
  - nie dekorativ;
  - nie für ganze Listen oder große Flächen;
  - eine Liste mit mehreren Einträgen wird nicht komplett rot, nur weil ein
    Eintrag betroffen ist;
  - Rückrufe in Listen erhalten nur einen Akzentstreifen links und das
    Text-Label „Rückruf“;
  - mehrere Rückrufe untereinander dürfen sich optisch nicht gegenseitig
    verstärken.

## Tonalität

- Mikrocopy ruhig und sachlich, keine Ausrufezeichen-Dramatik, kein
  Alarmismus außerhalb echter Rückrufe.
- Arzt bzw. Klinik bleiben „im Loop“. Die App gibt Handlungsleitfäden, keine
  automatisierte Diagnose. Formulierungen dürfen das nicht verwischen
  (z. B. „Sprich mit deinem Behandlungsteam“ statt „Du bist infiziert“).

## Technische Leitplanken

- API-Routen und Datenmodelle (`/api/status`, `/api/check`, `/api/recalls`,
  `/api/purchases*`, `/api/push*`, `/api/test/recall`) werden bei reinen
  Design-Änderungen nicht angefasst.
- Interne Seiten (`messung.html`, `cockpit9.12.html`) sind Werkzeuge für das
  Team, folgen aber denselben Farb-Tokens.

## Schutzcheck (Ampel) – verbindliche Invarianten

Die Ampel ROT / GELB / GRÜN ist ein sicherheitskritischer Teil der App.
Für jede Änderung an `public/safety/`, `public/schutzcheck.js` oder der
Anbindung gilt:

**Architektur**

- Die Ampel entsteht deterministisch aus Regelkatalog und Engine:
  `public/safety/rulesCatalog.json` + `public/safety/safetyEngine.js`.
  Kein Sprachmodell, keine Heuristik außerhalb des Katalogs.
- Der Katalog wird aus `tools/katalog_erzeugen.py` erzeugt, nie von Hand
  bearbeitet. Jede inhaltliche Änderung erhöht `catalogVersion`.
- Die freigegebene Stufenmatrix steht in `docs/schutzcheck-matrix.html`.
  Abweichungen davon nur nach neuer Freigabe.
- Texterkennung (OCR) liefert nur Text. Sie darf eine Stufe nie senken;
  unsichere Erkennung macht die Ampel strenger.
- Pflicht-Tests (`npm test`) müssen vor jedem Commit grün sein: Golden
  Fixtures, Fehlalarm-Fälle, Fail-Safe-Regeln. Neue Regeln bekommen einen
  Treffer- und einen Fehlalarm-Test.

**Sicherheit (Fail-Safe)**

- Aktiver Rückruf, beschädigte Verpackung und abgelaufenes Datum sind immer
  ROT, auch bei „durcherhitzt“.
- GRÜN nur, wenn alles erfüllt ist: Produkt erkannt, Zutaten vorhanden,
  Rückrufabgleich erfolgreich und aktuell, gültiges Datum, keine Regel
  Gelb oder Rot. Fehlt etwas, mindestens GELB.
- Unklare Zubereitung stuft nie ab. Abstufen nur bei ausdrücklicher Angabe
  „durcherhitzt“ und nur, wo die Regel ein `heatedLevel` hat.
- Ohne gewählte Gruppe gilt die strengste Stufe aller Gruppen. Bei
  Mehrfachauswahl gewinnt die strengste Stufe.
- ROT im Schutzcheck gilt als sicherheitskritischer Hinweis im Sinne des
  Farbsystems.

**UX und Sprache**

- GRÜN heißt immer „Keine Warnzeichen erkannt“, nie „sicher“, „geeignet“
  oder „unbedenklich“.
- Jedes Ergebnis zeigt, was geprüft wurde (Rückrufe · Zutaten · Alkohol ·
  MHD), den gefundenen Text und eine konkrete Handlung.
- Der Hinweis „Unterstützendes Sicherheitstool – ersetzt keine individuelle
  ärztliche, apothekerische oder ernährungstherapeutische Beratung.“ steht
  unter jedem Ergebnis.
- Signale: Akzentstreifen plus Text-Label (Rot/Gelb/Hinweis), keine
  farbigen Flächen. Alle Inhalte über `escapeHtml`/`textContent`.

**Datenschutz**

- Personengruppen bleiben in `localStorage` des Geräts. Sie gehen in keinen
  Request, kein Log, keine Push-Nachricht.
- Medikamente werden nicht abgefragt und nicht abgeglichen (entfernt am
  28.12.2026: verwirrend und datenschutzrechtlich heikel). Nicht wieder
  einführen ohne neue Freigabe.
- Der Server liefert nur Produktfakten und den Rückrufabgleich.

**Quellen und Freigabe**

- Keine Quellen erfinden. Regeln ohne geprüfte Quelle tragen
  `sourceRef.status = "ungeprüft"`.
- Der Katalog hat den Status ENTWURF. Vor einem Release für Patientinnen und
  Patienten ist die fachliche Freigabe durch Arzt, Ernährungstherapie und
  Apotheke Pflicht; erst dann darf der Hinweis „fachlich noch nicht
  freigegeben“ aus der Oberfläche entfernt werden.

## Frühe MHD-Warnung („Bald verbrauchen“)

- Logik in `public/safety/haltbarkeit.js` (rein, testbar), alle Zahlen und
  Wortlisten in `public/safety/haltbarkeit.json`. Werte tragen den Status
  „Platzhalter, fachlich ungeprüft“ bis zur fachlichen Freigabe. Keine
  weiteren Zahlen oder Quellen erfinden (BfR: „weit vor Ablauf“ ohne Zahl,
  geöffneter Aufschnitt 2 bis 3 Tage).
- Eigener Hinweis: verändert weder Ampel noch Regelkatalog.
- Gruppen `kuehl`, `haltbar`, `unklar`. Bei `unklar` nicht raten, sondern am
  Produkt fragen („Muss das gekühlt werden?“). Ältere Produkte ohne Gruppe
  gelten als `unklar`. Treffen kühl- und haltbar-Merkmale zu, gilt `kuehl`.
- Öffnen verkürzt höchstens, verlängert nie (es zählt das frühere Datum).
- Rückruf, abgelaufenes Datum oder Ampel Rot: nie „bald essen“, dort gilt nur
  die bestehende Warnung.
- „Aufgegessen oder entsorgt“ blendet nur den Hinweis aus; das Produkt bleibt
  gespeichert, damit ein späterer Rückruf weiter warnt.
- Kein Rot, kein Alarmton, keine Mitteilung. MHD nur mit Monat gilt bis
  Monatsende; gerechnet wird mit dem lokalen Datum.

## Küchen-Modus (Gemeinschaftsverpflegung)

`public/kueche.js` – für Küchen in Senioren- und Pflegeheimen, Kliniken, Kitas.

- Namen des Teams, PINs, Wareneingang und Küchenprotokoll bleiben
  in `localStorage` des Geräts. An den Server gehen weiterhin nur Barcode,
  Name, MHD, Charge und Status eines Produkts.
- Die PIN (gehasht mit Salz) ist eine Bediensperre gegen Verwechslung, kein
  Schutz gegen Angriffe. So auch gegenüber Nutzern formulieren.
- Rückrufe gelten in der Küche erst als erledigt, wenn die Ware mit Person und
  Uhrzeit als ausgesondert bestätigt ist. Entscheidungen trifft die
  Küchenleitung.
- Keine Temperaturkontrolle (Kühlgeräte, Temperatur bei Anlieferung): am
  30.12.2026 entfernt. Nicht wieder einführen ohne neue Freigabe. Alte
  Temperatur-Einträge bleiben im Protokoll und im CSV-Export lesbar; ein altes
  Feld `geraete` in den Küchendaten wird ignoriert. Wareneingang erfasst nur
  Lieferant, Art der Ware und „Verpackung unbeschädigt“.

### Lieferscheine (`public/lieferschein.js`)

- Nur im Küchen-Modus und nur für angemeldete Personen. Kamera oder
  Bildauswahl öffnen sich erst nach ausdrücklichem Tippen.
- Bilder liegen in IndexedDB (`angelusvit-lieferscheine`), nie in
  `localStorage`, nie auf dem Server. Vor dem Speichern verkleinert (lange
  Seite ≤ 2000 px, JPEG) und neu gezeichnet, damit keine Standortdaten im
  Bild bleiben. Kein Upload, keine KI, keine Texterkennung ohne neue Freigabe.
- Datenform pro Eintrag: `id, version, zeit, person, lieferant, lieferdatum,
  notiz, seiten[{ blob, breite, hoehe, text: null }]`. Das Feld `text` ist für
  eine spätere Texterkennung reserviert; Zugriff über `Lieferschein.alle()`.
- Gespeichert gilt erst nach erfolgreichem Zurücklesen. Bei Fehler oder vollem
  Speicher klare Meldung, nie so tun, als sei gespeichert.
- Löschen nur durch die Küchenleitung mit Rückfrage. Speichern und Löschen
  stehen im Küchenprotokoll. Küchen-Modus beenden löscht alle Lieferscheine,
  die Rückfrage sagt das.
- Hinweis sichtbar: „Bleibt nur auf diesem Gerät. Original bitte weiter
  aufbewahren.“
- Große Ansicht hat einen eigenen Zoom (zwei Finger, Doppeltipp, Knöpfe),
  weil `basis.js` das Seiten-Zoomen sperrt.

## Review-Checkliste

Vor jedem Commit an UI-Code abhaken:

- [ ] Keine Emojis in Buttons, Überschriften, Badges, Statusanzeigen.
- [ ] Keine `linear-gradient` / `radial-gradient`, kein `backdrop-filter`.
- [ ] `box-shadow` höchstens einlagig und subtil.
- [ ] Keine Bounce-, Spring- oder Celebration-Animationen.
- [ ] Jedes Icon hat eine Funktion (Button, Status), keins ist reines Dekor.
- [ ] Alle Touch-Ziele ≥ 44 px hoch (zentrale CSS-Regel).
- [ ] Höchstens eine gefüllte Primäraktion pro Screen, nie zwei nebeneinander.
- [ ] Kontrast geprüft: Fließtext ≥ 4.5:1, große Überschriften ≥ 3:1, hell und dunkel.
- [ ] Farben nur über Tokens, keine neuen Hex-Literale.
- [ ] Rot nur bei echten Rückrufen/sicherheitskritisch, keine roten Massenflächen.
- [ ] Kein automatischer Kamera-Start, Netzwerk-Call mit Seiteneffekt oder
      Navigation beim Tab- oder Ansichtswechsel.
- [ ] Texte sachlich, ohne Ausrufezeichen, Behandlungsteam bleibt im Loop.
- [ ] Schutzcheck: `npm test` grün, GRÜN nur „Keine Warnzeichen erkannt“,
      keine Gruppen- oder Medikamentendaten im Netzwerk.
- [ ] API-Routen, Datenmodelle und JS-Funktionssignaturen unverändert
      (sofern die Aufgabe nicht ausdrücklich anderes verlangt).
