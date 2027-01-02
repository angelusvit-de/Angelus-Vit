# Angelus Vit – verbindliche Richtlinie für beide Apps

Angelus Vit warnt Risikopatienten (Chemotherapie, nach Organtransplantation,
Autoimmunerkrankungen) und pflegende Angehörige per Barcode-Scan vor
zurückgerufenen Lebensmitteln (Abgleich mit amtlichen Rückrufen über EAN,
MHD und Charge). Die Menschen, die die App nutzen, sind oft krank, müde oder
besorgt. Die App muss deshalb ruhig, klar und vertrauenswürdig wirken – weder
wie eine Consumer-Spielerei noch wie eine Boulevard-Warn-App.

Diese Richtlinie gilt für **jede** Änderung an der Oberfläche dieser Codebase
(`apps/`, `kern/web/`), nicht nur für einzelne Aufgaben.

## Aufbau: zwei Apps, ein Kern

| Ordner | Inhalt |
|---|---|
| `apps/patient/` | Oberfläche der Patienten-App (`patient.js`, `patient-erfassen.js`) |
| `apps/kueche/` | Oberfläche der Küchen-App (`kueche.js`, `lieferschein.js`, `kueche-app.js`, `kueche-erfassen.js`, `lager.js`, `kueche-daten.js`, `menge.js`, `annahme.js`, `reklamation.js`, `fotos.js`, `bilder.js`, `fenster.js`, `zurueck.js`, `bestand.js`, `mindest.js`, `kueche.css`, `menge.css`) |
| `kern/abgleich.js` | Rückruf-Abgleich (läuft nur auf dem Server) |
| `kern/web/` | alles Gemeinsame im Browser: Schutzcheck, MHD-Regeln, Scanner, Texterkennung, Textgröße, Ablauf (`app-kern.js`, `erfassung.js`), Designsystem (`stil.css`), Team-Werkzeuge |
| `server.js` | ein Server für beide Apps; `APP=patient` (Standard) oder `APP=kueche` |

- **Logik gemeinsam, Oberfläche getrennt.** Sicherheitslogik wird niemals
  kopiert. Eine Datei aus `kern/` darf in keiner App noch einmal vorkommen.
- **Jede Änderung in `kern/` muss immer in beiden Apps geprüft werden**
  (`npm run patient` und `npm run kueche`), nicht nur in der, für die sie
  gedacht war.
- Nirgends abfragen, welche App gerade läuft. Unterschiede liefert jede App
  über ihr Objekt `App` (Beschreibung oben in `kern/web/app-kern.js`) bzw.
  `ErfassungApp` (`kern/web/erfassung.js`).
- Auf dem Gerät gespeichert wird nur über `kern/web/ablage.js`. Jedes
  Speichern meldet, ob es geklappt hat. Schlägt es fehl, sagt die App das und
  nimmt die Änderung zurück; nie so tun, als wäre gespeichert.
- `server.js` und `package.json` bleiben im Hauptordner (Render startet dort).
- Der Server liefert `apps/<APP>` und `kern/web` unter denselben Adressen aus
  (`/safety/…`, `/ocr/…`, `/sw.js`). Diese Adressen nicht ändern: installierte
  Apps verwenden sie.

# Gemeinsame Regeln (beide Apps)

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

## Keine Entwarnung ohne aktuelle Rückrufdaten

- „Kein Rückruf“ nur mit geladenen Rückrufdaten, die höchstens 24 Stunden alt
  sind. Sonst: „Rückrufe konnten noch nicht geprüft werden.“ Gilt für
  Einzelprüfung, geführte Erfassung, erneutes Prüfen, Startseite, Rückrufseite
  und Schutzcheck (Grün ist dann nicht möglich).
- Die Regel steht nur in `kern/web/safety/rueckrufStand.js`; Server und Apps
  verwenden sie gemeinsam. Jede unbekannte oder fehlerhafte Antwort gilt als
  ungeprüft, nie als „kein Rückruf“.
- Treffer aus älteren Daten werden weiter gezeigt. Ein erkannter Rückruf
  (`warn`) fällt nie auf einen anderen Status zurück.
- Betroffene Produkte haben den Status `ungeprueft` und werden automatisch
  nachgeprüft. `geprueftMit` am Produkt nennt den Datenstand der Prüfung.
- Eine leere Antwort der Rückrufquelle ist eine Störung, nicht „keine Rückrufe“.

## Schutzcheck (Ampel) – verbindliche Invarianten

Die Ampel ROT / GELB / GRÜN ist ein sicherheitskritischer Teil der App.
Für jede Änderung an `kern/web/safety/`, `kern/web/schutzcheck.js` oder der
Anbindung gilt:

**Architektur**

- Die Ampel entsteht deterministisch aus Regelkatalog und Engine:
  `kern/web/safety/rulesCatalog.json` + `kern/web/safety/safetyEngine.js`.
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

- Logik in `kern/web/safety/haltbarkeit.js` (rein, testbar), alle Zahlen und
  Wortlisten in `kern/web/safety/haltbarkeit.json`. Werte tragen den Status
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
- [ ] Änderung in `kern/`: in beiden Apps geprüft (Patient und Küche).
- [ ] API-Routen, Datenmodelle und JS-Funktionssignaturen unverändert
      (sofern die Aufgabe nicht ausdrücklich anderes verlangt).

# Patienten-App (`apps/patient/`)

Für Risikopatientinnen und -patienten und pflegende Angehörige. Start mit
`npm run patient` (Port 3001), auf Render mit `npm start`.

- Einrichtung ohne Konto und ohne Gesundheitsfragen. Der Name ist freiwillig
  und bleibt auf dem Gerät.
- „Bald verbrauchen“ steht auf der Startseite, nur wenn es Einträge gibt.
- Nach einem Rückruf fragt die App „Hast du davon gegessen?“ und gibt einen
  Handlungsleitfaden; das Behandlungsteam bleibt im Loop.
- Keine Küchen-Funktionen (Team, PIN, Wareneingang, Protokoll, Lieferscheine).

# Küchen-App (`apps/kueche/`)

Für Küchen in Senioren- und Pflegeheimen, Kliniken, Kitas. Start mit
`npm run kueche` (Port 3002).

**Bedienung:** Die zehn Regeln in `docs/bedienung-kueche.md` sind für jede
Änderung an der Küchen-App verbindlich.

- Startet direkt mit der Einrichtung oder der PIN-Anmeldung. Kein Ratgeber,
  keine private Einrichtung.
- Vier Bereiche: „Heute“ (Start: Rückrufe, dann „Zuerst verbrauchen“), „Annahme“
  (Lieferung, einzelnes Produkt, Lieferschein fotografieren), „Bestand“, „Mehr“
  (eigene Seiten: Nachbestellen, Reklamationen, Lieferscheine, Rückrufliste,
  Protokoll, Team, Einstellungen).
- Immer hell, auch wenn das Gerät dunkel eingestellt ist (`data-theme="light"`
  am `html`-Element). Der Dunkelmodus gilt nur für die Patienten-App.
- „Zuerst verbrauchen“ ist eine Liste nach Dringlichkeit (`Lager.zuerst`), mit
  Abgelaufenem zuerst. Erledigt wird dort mit Person und Uhrzeit.
- „Alles erledigt“ nur mit aktuellen Rückrufdaten, mit Verbindung und ohne
  möglichen Rückruf.
- Knöpfe heißen überall gleich: „Ist weg“, „Wegwerfen“ (abgelaufen), „Rest
  angeben“, „Ware aussondern“.
- „Küche zurücksetzen“ (nur Küchenleitung, mit Rückfrage) löscht Team, PINs,
  Küchenprotokoll, Bestand, Mindestbestände, alle Lieferscheine, alle
  Reklamationen mit Fotos und die Lieferantennamen. Zuerst vergisst der Server
  die Artikel (`produkteVergessen`); ist er nicht erreichbar, wird nichts gelöscht.

- Namen des Teams, PINs, Wareneingang und Küchenprotokoll bleiben
  in `localStorage` des Geräts. An den Server gehen weiterhin nur Barcode,
  Name, MHD, Charge und Status eines Produkts.
- Die PIN (gehasht mit Salz) ist eine Bediensperre gegen Verwechslung, kein
  Schutz gegen Angriffe. So auch gegenüber Nutzern formulieren.
- Rückrufe gelten in der Küche erst als erledigt, wenn die Ware mit Person und
  Uhrzeit als ausgesondert bestätigt ist. Entscheidungen trifft die
  Küchenleitung. Ist die Ware schon verbraucht oder entsorgt, erscheint der
  Rückruf trotzdem und bleibt offen, bis eine Person die Klärung bestätigt.
- Keine Temperaturkontrolle (Kühlgeräte, Temperatur bei Anlieferung): am
  30.12.2026 entfernt. Nicht wieder einführen ohne neue Freigabe. Alte
  Temperatur-Einträge bleiben im Protokoll und im CSV-Export lesbar; ein altes
  Feld `geraete` in den Küchendaten wird ignoriert.

## Mengen (`lager.js`, `menge.js`, `kueche-daten.js`)

- Rechenlogik nur in `lager.js` (rein, mit Tests), gespeicherte Küchendaten nur
  über `kueche-daten.js`.
- Am Produkt: `menge: { geliefert, angenommen, rest, einheit, bestaetigt }`.
  Fehlt sie, ist die Menge unbekannt, nicht 0. Wird der Rest in einer anderen
  Einheit gezählt, bleibt die Annahme in `menge.annahme` stehen.
- Einheiten: Stück, Packung, Karton, kg, Liter. Komma-Werte nur bei kg und
  Liter. Nie umrechnen, verschiedene Einheiten nie zusammenzählen.
- Mengen und Lieferanten gehen nie an den Server.
- Tempo zählt: kein zusätzlicher Schritt beim Erfassen, Lieferant einmal je
  Lieferung.

## Bestand (`bestand.js`, Rechnen in `lager.js`)

- Eine Schätzung, und so heißt sie auch in der Oberfläche. Niemand muss jede
  Entnahme buchen.
- Gleicher Barcode ist ein Artikel, ohne Barcode der gleiche Name. Darunter jede
  Lieferung, frühestes MHD zuerst.
- „Ist weg“, „Wegwerfen“ und „Rest angeben“ mit 0 ergeben
  denselben Stand (`Lager.verbrauchen`). Das Produkt bleibt gespeichert, damit
  ein späterer Rückruf warnt.
- Rest nie negativ. Mehr als angenommen: nachfragen, nicht ablehnen.
- Nur der letzte Schritt des Tages lässt sich rückgängig machen, und nur, wenn
  sich am Produkt seitdem nichts geändert hat.
- Zurückgerufen, ausgesondert, abgelaufen: nicht verfügbar, aber sichtbar, bis es
  erledigt ist. Suche und Filter dürfen einen Rückruf nicht still verbergen.
- Ganz entfernen nur bei falscher Erfassung, mit Rückfrage und Protokoll.

## Mindestbestand (`mindest.js`, Rechnen in `lager.js`)

- Nur die Küchenleitung legt ihn fest. Ohne Auswahl keine Warnung.
- Er bleibt gespeichert, auch wenn nichts mehr da ist; genau dann warnt er.
- Andere Einheit oder unbekannte Menge: „Bitte nachzählen“, keine Rechnung.
- Anzeige unter „Mehr“, „Nachbestellen“, mit ruhiger Zahl in der Leiste. Kein Rot,
  kein Ton, keine Mitteilung.
- „Kurz zählen“ speichert jeden Schritt sofort und lässt sich 24 Stunden lang
  fortsetzen. Eine unbekannte Menge wird nie vorbelegt.
- Einkaufsliste nur zum Teilen oder Kopieren, keine Bestellung.

## Mängel und Reklamationen (`annahme.js`, `reklamation.js`, `fotos.js`)

- „Stimmt nicht“ ist freiwillig; ohne Mangel kein zusätzlicher Handgriff.
  `annahme.js` gilt für die einzelne Prüfung und die geführte Erfassung.
- Nur angenommene Ware kommt in den Bestand. Ist nichts angenommen, entsteht
  kein Produkt, nur eine Reklamation.
- Beschädigt und trotzdem angenommen: geht als beschädigte Verpackung in den
  Schutzcheck ein (immer Rot).
- Stand: Offen, Gemeldet, Gutschrift oder Ersatz erhalten, Abgelehnt. Jede
  Änderung mit Person und Uhrzeit ins Protokoll; Reklamation und Protokoll
  gelten nur zusammen als gespeichert.
- Die App verschickt nie selbst etwas. Der Text für den Lieferanten enthält
  keine Namen aus dem Team und keine interne Notiz.
- Fotos (höchstens drei je Mangel) in IndexedDB (`angelusvit-reklamationen`),
  Verkleinern und Ablage nur über `bilder.js`.
- Erinnerung als Zahl an „Mehr“ nach 7 Tagen, änderbar durch die Küchenleitung.

## Lieferscheine (`apps/kueche/lieferschein.js`)

- Nur in der Küchen-App und nur für angemeldete Personen. Kamera oder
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
  stehen im Küchenprotokoll. „Küche zurücksetzen“ löscht alle Lieferscheine,
  die Rückfrage sagt das.
- Hinweis sichtbar: „Bleibt nur auf diesem Gerät. Original bitte weiter
  aufbewahren.“
- Große Ansicht hat einen eigenen Zoom (zwei Finger, Doppeltipp, Knöpfe),
  weil `basis.js` das Seiten-Zoomen sperrt.
