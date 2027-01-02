/* Angelus Vit – Abfrage nach einem Rückruf: gegessen, wann, was jetzt tun.
 * Öffnet sich auch nach dem Tippen auf eine Rückruf-Mitteilung. */
// ---------------------------------------------------------------------
// Abfrage nach Klick auf eine Rückruf-Benachrichtigung
// ---------------------------------------------------------------------
// Ablauf nach einem Rückruf:
//   1. Hast du davon gegessen?   Ja → 2.   Nein → Entsorgen
//   2. Wann zuletzt?             → Was jetzt zu tun ist
// Die Antworten bleiben am Produkt gespeichert, damit der Rat jederzeit
// wieder aufrufbar ist ("Was jetzt tun?" in der Produktliste).
let verzehrProdukt = null;

const WANN = {
  heute:   'Heute',
  gestern: 'Gestern',
  tage:    'Vor 2 bis 7 Tagen',
  woche:   'Vor mehr als einer Woche'
};

// id = lokale Produkt-ID. Aus einer Push-Mitteilung kommt dagegen die
// Server-ID (ausServer = false heißt hier: id ist eine Server-ID).
function zeigeVerzehrAbfrage(id, produktName, lokal) {
  const nr = Number(id);
  let p = lokal
    ? products.find(x => x.id === nr)
    : products.find(x => x.serverId === nr);
  if (!p) {
    // Produkt (noch) nicht in der lokalen Liste – trotzdem fragen.
    p = { id: null, serverId: lokal ? null : nr, name: produktName || 'Betroffenes Produkt', status: 'warn' };
  }
  verzehrProdukt = p;
  verzehrSchritt(p.verzehrt === true ? 'ja' : p.verzehrt === false ? 'nein' : 'frage');
  document.getElementById('consumed-modal').classList.add('open');
}

function schliesseVerzehrAbfrage() {
  document.getElementById('consumed-modal').classList.remove('open');
  verzehrProdukt = null;
}

function spaeterAntworten() {
  if (verzehrProdukt && verzehrProdukt.id) {
    verzehrProdukt.spaeter = true;   // nicht bei jedem Abgleich erneut aufdrängen
    sichereProdukte();
  }
  schliesseVerzehrAbfrage();
}

function produktKopf(p) {
  // Unter dem Namen klein: vollständige Bezeichnung aus der Meldung, Scan-Datum, Grund
  const voll = p.rueckrufTitel && p.rueckrufTitel.trim() !== String(p.name).trim() ? p.rueckrufTitel : '';
  const merkmale = [p.mhd && p.mhd !== '–' ? 'MHD ' + p.mhd : '', p.charge && p.charge !== '–' ? 'Charge ' + p.charge : ''].filter(Boolean).join(' · ');
  return `<div class="modal-product">
    <div class="modal-product-name">${esc(p.name)}</div>
    ${voll ? `<div class="modal-product-zeile">${esc(voll)}</div>` : ''}
    ${merkmale ? `<div class="modal-product-zeile">${esc(merkmale)}</div>` : ''}
    ${p.date && p.date !== '–' ? `<div class="modal-product-zeile">Eingescannt am ${esc(p.date)}</div>` : ''}
    ${p.grund ? `<div class="modal-product-zeile">Grund: ${esc(p.grund)}</div>` : ''}
  </div>`;
}

function verzehrSchritt(schritt) {
  const p = verzehrProdukt;
  const box = document.getElementById('verzehr-inhalt');
  if (!p) return;
  let html = '';

  if (schritt === 'frage') {
    html = `
      <div class="modal-title" id="consumed-title">Rückruf für dein Produkt</div>
      ${produktKopf(p)}
      <p class="modal-question">Hast du davon gegessen?</p>
      <div class="modal-actions">
        <button class="modal-btn modal-btn-yes" onclick="verzehrSchritt('wann')">Ja</button>
        <button class="modal-btn modal-btn-no" onclick="verzehrAntwort(false)">Nein</button>
      </div>
      <button class="text-link" onclick="spaeterAntworten()">Später beantworten</button>`;

  } else if (schritt === 'wann') {
    html = `
      <div class="modal-title" id="consumed-title">Wann hast du zuletzt davon gegessen?</div>
      <p class="modal-sub">Das hilft deinem Behandlungsteam bei der Einschätzung.</p>
      <div class="wahl-liste">
        ${Object.keys(WANN).map(k => `<button onclick="verzehrAntwort(true, '${k}')">${WANN[k]}</button>`).join('')}
      </div>
      <button class="text-link" onclick="verzehrSchritt('frage')">‹ Zurück</button>`;

  } else if (schritt === 'ja') {
    const wann = p.verzehrtWann;
    const zeitRat = {
      heute:   'Beschwerden können in den nächsten Stunden bis Tagen auftreten. Achte heute und in den kommenden Tagen besonders auf dich.',
      gestern: 'Beschwerden können in den nächsten Stunden bis Tagen auftreten. Achte in den kommenden Tagen besonders auf dich.',
      tage:    'Viele Erreger, etwa Salmonellen, machen sich nach ein bis drei Tagen bemerkbar. Manche, etwa Listerien, auch erst deutlich später.',
      woche:   'Auch wenn du bisher nichts merkst: Manche Erreger, etwa Listerien, können noch Wochen nach dem Essen Beschwerden auslösen (bis zu etwa 70 Tage). Erwähne den Verzehr deshalb in jedem Fall.'
    }[wann] || '';
    html = `
      <div class="rat-kopf warn" id="consumed-title">Bitte melde dich bei deinem Behandlungsteam</div>
      ${produktKopf(p)}
      ${wann ? `<p class="verzehr-info">Zuletzt gegessen: ${WANN[wann]}</p>` : ''}
      <ol class="schritte">
        <li><strong>Behandlungsteam informieren – auch ohne Beschwerden.</strong>Sag, welches Produkt du wann gegessen hast. Spätestens beim nächsten Termin ansprechen.</li>
        <li><strong>Nichts mehr davon essen.</strong>Reste nicht wegwerfen, sondern verschlossen aufbewahren – mit Verpackung. Sie kann für Rückfragen wichtig sein.</li>
        <li><strong>Auf dich achten.</strong>${esc(zeitRat)}</li>
      </ol>
      <div class="rat-box warn">
        <strong>Sofort ärztliche Hilfe holen oder 112 anrufen bei:</strong>
        <div class="symptome"><span>Fieber über 38 °C</span><span>Schüttelfrost</span><span>Durchfall</span><span>Erbrechen</span><span>Starke Bauchschmerzen</span><span>Kopf- oder Nackenschmerzen</span><span>Verwirrtheit</span><span>Atemnot</span></div>
      </div>
      <a class="btn btn-notruf" href="tel:112">Notruf 112</a>
      <button class="btn btn-primary" style="margin-top:10px;" onclick="schliesseVerzehrAbfrage()">Fertig</button>
      <button class="text-link" onclick="verzehrSchritt('frage')">Antwort ändern</button>`;

  } else if (schritt === 'nein') {
    html = `
      <div class="rat-kopf safe" id="consumed-title">Gut, dass du noch nichts gegessen hast</div>
      ${produktKopf(p)}
      <p style="margin:0 0 4px; font-size:16px;">So wirst du das Produkt sicher los:</p>
      <ol class="schritte">
        <li><strong>Nicht essen – auch nicht probieren.</strong>Auch Kochen oder Erhitzen macht es nicht sicher, etwa bei Fremdkörpern oder Allergenen.</li>
        <li><strong>Zurück in den Laden bringen.</strong>Du bekommst den Kaufpreis erstattet – in der Regel auch ohne Kassenbon.</li>
        <li><strong>Oder sicher wegwerfen.</strong>Verschlossen in eine Tüte packen und in den Restmüll geben, nicht in Biotonne oder Kompost.</li>
        <li><strong>Kühlschrank und Flächen reinigen.</strong>Fach, Ablage und Behälter, die das Produkt berührt haben, mit heißem Wasser und Spülmittel abwischen.</li>
        <li><strong>Hände gründlich waschen.</strong>Mindestens 20 Sekunden mit Seife, nachdem du das Produkt angefasst hast.</li>
        <li><strong>Mitbewohner fragen.</strong>Hat jemand anderes im Haushalt davon gegessen? Dann sollte er oder sie das wissen.</li>
      </ol>
      <div class="rat-box info"><p>Fühlst du dich trotzdem unwohl oder bist unsicher, ob du doch etwas davon gegessen hast, sprich mit deinem Behandlungsteam.</p></div>
      <button class="text-link" onclick="verzehrSchritt('frage')">Antwort ändern</button>
      <button class="btn btn-primary" style="margin-top:6px;" onclick="schliesseVerzehrAbfrage()">Fertig</button>`;
  }

  box.innerHTML = html;
  box.scrollTop = 0;
}

async function verzehrAntwort(verzehrt, wann) {
  const p = verzehrProdukt;
  if (!p) return;
  p.verzehrt = verzehrt;
  p.verzehrtWann = verzehrt ? (wann || null) : null;
  p.spaeter = false;
  if (p.id) renderProducts();
  verzehrSchritt(verzehrt ? 'ja' : 'nein');

  if (!p.serverId) return;
  try {
    await fetch(`${apiBase}/api/purchases/consumed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, purchaseId: p.serverId, verzehrt, wann: p.verzehrtWann })
    });
  } catch (e) {
    // Für den Ablauf unkritisch – der Rat wird trotzdem angezeigt
  }
}

// Fall 1: App wurde durch den Klick auf die Benachrichtigung neu geöffnet
function pruefeWarnungAusUrl(urlString) {
  try {
    const url = new URL(urlString || window.location.href, window.location.origin);
    const warnung = url.searchParams.get('warnung');
    const produkt = url.searchParams.get('produkt');
    if (warnung) {
      zeigeVerzehrAbfrage(warnung, produkt ? decodeURIComponent(produkt) : null, false);
      // Status vom Server holen, damit das Produkt auch in der Liste als Rückruf erscheint
      setTimeout(produkteVomServerAbgleichen, 500);
      // Parameter aus der Adresse entfernen, damit die Abfrage nicht
      // bei jedem Neuladen wieder erscheint.
      window.history.replaceState({}, '', window.location.pathname);
    }
  } catch (e) {}
}

// Fall 2: App lief bereits – der Service Worker meldet die Warnung
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data && event.data.type === 'rueckruf-warnung') {
      pruefeWarnungAusUrl(event.data.url);
    }
    // Mitteilung kam, während die App offen ist: Warnton und Liste abgleichen
    if (event.data && event.data.type === 'rueckruf-push') {
      warnton();
      produkteVomServerAbgleichen();
    }
  });
}
