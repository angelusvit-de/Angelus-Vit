/* Angelus Vit – wann darf "kein Rückruf" gesagt werden?
 *
 * Nur mit geladenen Rückrufdaten, die höchstens 24 Stunden alt sind. Sonst
 * heißt das Ergebnis "ungeprüft". Treffer aus älteren Daten gelten weiter.
 * Diese Regel steht nur hier; Server, Einzelprüfung, geführte Erfassung und
 * Nachprüfung verwenden sie gemeinsam.
 *
 * Läuft im Browser (RueckrufStand), auf dem Server und in Tests.
 */
(function (root) {
  'use strict';

  var MAX_ALTER_MS = 24 * 60 * 60 * 1000;
  var TEXT = 'Rückrufe konnten noch nicht geprüft werden.';

  // stand: Zeitpunkt der letzten erfolgreichen Aktualisierung (ISO) oder null
  function aktuell(stand, jetzt) {
    var t = typeof stand === 'string' ? Date.parse(stand) : NaN;
    return isFinite(t) && (jetzt == null ? Date.now() : jetzt) - t <= MAX_ALTER_MS;
  }

  // Ergebnisse, die entwarnen. "charge_weicht_ab" heißt: die ähnliche Meldung
  // nennt ein anderes Datum oder eine andere Charge.
  var ENTWARNUNG = ['kein_rueckruf', 'charge_weicht_ab'];

  /* Server: Ergebnis des Abgleichs → Status der Antwort von /api/check */
  function antwortStatus(status, stand, jetzt) {
    return ENTWARNUNG.indexOf(status) !== -1 && !aktuell(stand, jetzt) ? 'nicht_geprueft' : status;
  }

  /* App: Antwort von /api/check → { status, recallStatus, recallCurrent }.
   * status wie am Produkt gespeichert: warn, unklar, unbekannt, safe, ungeprueft.
   * Entwarnt wird nur, wenn der Server die Daten ausdrücklich aktuell nennt;
   * alles Unbekannte (Fehler, ältere Server) bleibt ungeprüft. */
  function auswerten(data) {
    data = data || {};
    var frisch = data.datenAktuell === true, s = data.status;
    var status = s === 'treffer_bestaetigt' ? 'warn'
      : s === 'rueckfrage' || s === 'nur_charge_hinweis' ? 'unklar'
      : s === 'name_noetig' ? 'unbekannt'
      : ENTWARNUNG.indexOf(s) !== -1 && frisch ? 'safe' : 'ungeprueft';
    return {
      status: status,
      // Angaben für den Schutzcheck
      recallStatus: status === 'warn' ? 'active' : status === 'unklar' || (s === 'charge_weicht_ab' && frisch) ? 'unclear'
        : status === 'safe' ? 'clear' : 'unknown',
      recallCurrent: frisch
    };
  }

  /* Neues Ergebnis zu einem gespeicherten Produkt. Ein erkannter Rückruf
   * bleibt immer bestehen, eine mögliche Meldung bis zur Prüfung mit
   * aktuellen Daten. */
  function neuerStatus(alt, neu) {
    if (alt === 'warn') return 'warn';
    if (alt === 'unklar' && neu === 'ungeprueft') return 'unklar';
    return neu;
  }

  // Ohne Rückrufabgleich ist Grün nicht möglich
  function ohneGruen(p) {
    if (p.ampel === 'green') { p.ampelNachAbgleich = 'green'; p.ampel = 'yellow'; }
  }

  /* "Kein Rückruf" ohne Nachweis, mit welchen Daten geprüft wurde (geprueftMit):
   * stammt aus älteren Versionen, die auch ohne Daten entwarnt haben. Gilt als
   * ungeprüft und wird nachgeholt. Gibt zurück, ob etwas geändert wurde. */
  function ohneNachweis(p) {
    if (p.status !== 'safe' || p.geprueftMit) return false;
    p.status = 'ungeprueft';
    ohneGruen(p);
    return true;
  }

  /* Ergebnis der Nachprüfung am Produkt eintragen. Gibt zurück, ob dadurch ein
   * neuer Rückruf dazugekommen ist. */
  function uebernehmen(p, data) {
    var alt = p.status, neu = neuerStatus(alt, auswerten(data).status);
    p.status = neu;
    if (neu === 'safe') p.geprueftMit = data.datenStand; else delete p.geprueftMit;
    if (neu === 'warn' && data && data.treffer) {
      p.rueckrufTitel = data.treffer.title || p.rueckrufTitel || '';
      p.grund = data.treffer.reason || p.grund || '';
    }
    if (neu === 'ungeprueft') ohneGruen(p);
    else {
      if (neu === 'safe' && p.ampelNachAbgleich) p.ampel = p.ampelNachAbgleich;
      delete p.ampelNachAbgleich;
    }
    return neu === 'warn' && alt !== 'warn';
  }

  root.RueckrufStand = { MAX_ALTER_MS: MAX_ALTER_MS, TEXT: TEXT, aktuell: aktuell, antwortStatus: antwortStatus,
    auswerten: auswerten, neuerStatus: neuerStatus, ohneNachweis: ohneNachweis, uebernehmen: uebernehmen };
})(globalThis);
