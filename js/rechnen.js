/*
 * Alle Berechnungen der Verbrauchs-App – nachgebaut aus den Formeln der Excel-Verbrauchstabelle.
 * Reine Funktionen: bekommen die Daten, geben Ergebnisse zurück, ändern nichts.
 */
(function (global) {
  'use strict';

  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

  const schluessel = (j, m) => `${j}-${String(m).padStart(2, '0')}`;
  const teile = k => { const [j, m] = k.split('-').map(Number); return { j, m }; };
  function verschieben(k, n) {
    const { j, m } = teile(k);
    const x = j * 12 + (m - 1) + n;
    return schluessel(Math.floor(x / 12), (x % 12) + 1);
  }
  const zahl = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const summe = a => a.reduce((s, v) => s + zahl(v), 0);
  const tageZwischen = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  // ---------------------------------------------------------------- Zählerstände
  /** Alle Monatsschlüssel mit Ablesung eines Zählers, aufsteigend */
  function monateMitStand(daten, zid) {
    return Object.keys(daten.ablesungen || {}).filter(k => {
      const w = daten.ablesungen[k].werte || {};
      return w[zid] && typeof w[zid].stand === 'number';
    }).sort();
  }

  /** Letzte Ablesung eines Zählers vor einem Monat: { k, w } oder null */
  function vorherigerStand(daten, zid, k) {
    const liste = monateMitStand(daten, zid).filter(x => x < k);
    if (!liste.length) return null;
    const v = liste[liste.length - 1];
    return { k: v, w: daten.ablesungen[v].werte[zid] };
  }

  /**
   * Verbrauch eines Zählers in einem Monat = Stand des Monats − letzter Stand davor.
   * Bei Zählerwechsel (Excel: „alter ZS“): (Endstand alter Zähler − letzter Stand) + (neuer Stand − Anfangsstand neuer Zähler).
   * Ergebnis null, wenn es keinen Stand oder keinen Vorwert gibt.
   */
  function verbrauch(daten, zid, k) {
    const e = daten.ablesungen[k];
    const w = e && e.werte && e.werte[zid];
    if (!w || typeof w.stand !== 'number') return null;
    const v = vorherigerStand(daten, zid, k);
    if (!v) return null;
    if (typeof w.altEnde === 'number') return (w.altEnde - v.w.stand) + (w.stand - zahl(w.neuAnfang));
    return w.stand - v.w.stand;
  }

  /** Monatsverbräuche eines Jahres (12 Werte, null = unbekannt) */
  function jahresVerlauf(daten, zid, j) {
    return MONATE.map((_, i) => verbrauch(daten, zid, schluessel(j, i + 1)));
  }

  /** Jahre, für die es Ablesungen gibt */
  function jahre(daten) {
    const s = new Set(Object.keys(daten.ablesungen || {}).map(k => teile(k).j));
    Object.keys(daten.pv || {}).forEach(k => s.add(teile(k).j));
    return [...s].sort((a, b) => a - b);
  }

  /** Jahressumme aus Ablesungen (nur Monate mit bekanntem Verbrauch) und Anzahl dieser Monate */
  function jahresSumme(daten, zid, j) {
    const v = jahresVerlauf(daten, zid, j).filter(x => x !== null);
    return { summe: summe(v), monate: v.length };
  }

  /** Durchschnitt je Monat über alle Jahre (für die Mittelwertlinie) */
  function monatsMittel(daten, zid) {
    const alle = jahre(daten);
    return MONATE.map((_, i) => {
      const v = alle.map(j => verbrauch(daten, zid, schluessel(j, i + 1))).filter(x => x !== null);
      return v.length ? summe(v) / v.length : null;
    });
  }

  // ---------------------------------------------------------------- Verträge
  /** Berechnete Felder eines Vertrages (Excel: Blatt Strom/Gas/Wasser, Spalten K–Q) */
  function vertrag(v) {
    const tage = v.von && v.bis ? tageZwischen(v.von, v.bis) + 1 : 0;
    const gesamt = zahl(v.kosten) - zahl(v.bonus);
    return {
      tage,
      gesamt,
      preis: zahl(v.menge) ? zahl(v.kosten) / v.menge : null,          // € je Einheit (Excel: I/H)
      jeTagMenge: tage ? zahl(v.menge) / tage : 0,
      jeTagKosten: tage ? gesamt / tage : 0
    };
  }

  /** Verträge auf Kalenderjahre umgelegt (Excel: Spalten U–W) → [{ j, menge, kosten }] */
  function kalenderjahre(liste) {
    const erg = {};
    (liste || []).forEach(v => {
      if (!v.von || !v.bis || !zahl(v.kosten)) return;   // laufender Vertrag ohne Abrechnung zählt noch nicht
      const r = vertrag(v);
      const a = new Date(v.von), b = new Date(v.bis);
      for (let j = a.getFullYear(); j <= b.getFullYear(); j++) {
        const von = j === a.getFullYear() ? v.von : `${j}-01-01`;
        const bis = j === b.getFullYear() ? v.bis : `${j}-12-31`;
        const t = tageZwischen(von, bis) + 1;
        erg[j] = erg[j] || { j, menge: 0, kosten: 0, tage: 0 };
        erg[j].menge += r.jeTagMenge * t;
        erg[j].kosten += r.jeTagKosten * t;
        erg[j].tage += t;
      }
    });
    return Object.values(erg).sort((x, y) => x.j - y.j);
  }

  /** Aktuellster Vertrag eines Zählers */
  function letzterVertrag(liste) {
    const l = (liste || []).filter(v => v.von).slice().sort((a, b) => a.von.localeCompare(b.von));
    return l.length ? l[l.length - 1] : null;
  }

  // ---------------------------------------------------------------- Photovoltaik
  /**
   * Berechnete Werte eines PV-Monats (Excel: Blatt Daten-PV).
   * kmVorher = letzter bekannter Kilometerstand davor (oder Anfangs-km aus den Einstellungen).
   */
  function pvMonat(e, kmVorher) {
    e = e || {};
    const n = f => zahl(e[f]);
    const vb = n('verbrauch');
    const gefKm = n('kmStand') ? n('kmStand') - zahl(kmVorher) : 0;
    const autoGesamt = n('autoPV') + n('autoSpeicher') + n('autoZuhause') + n('autoLadesaeule');
    const r = {
      erhalt: n('ausPV') + n('ausSpeicher') + n('ausNetz'),
      vergabe: vb + n('inSpeicher') + n('insNetz'),
      autarkie: vb ? 1 - n('ausNetz') / vb : 0,
      autoGesamt,
      gefKm,
      vb100: gefKm > 0 ? autoGesamt / (gefKm / 100) : 0,
      // Einsparungen (Excel AL–AO); bei Verbrauch 0 liefert Excel über WENNFEHLER 0
      eHaus: vb ? (vb - n('autoZuhause')) * n('arbeitspreis') + n('grundpreis') - ((vb - n('autoZuhause')) / vb) * n('kostenNetz') : 0,
      // nur Monate mit eingetragenem WP-Verbrauch zählen (neuere Formel aus der Tabelle des Vaters)
      eWP: vb && n('wpVerbrauch') ? n('altHeizVerbrauch') * n('wirkungsgrad') * n('altHeizPreis') - (n('wpVerbrauch') / vb) * n('kostenNetz') : 0,
      eAuto: vb && gefKm > 0 ? gefKm / 100 * n('dieselVerbrauch') * n('dieselpreis') - (n('autoZuhause') / vb * n('kostenNetz')) - n('kostenLadesaeule') : 0,
      eEinsp: n('einspeiseverguetung')
    };
    r.eGesamt = r.eHaus + r.eWP + r.eAuto + r.eEinsp;
    return r;
  }

  /** Alle PV-Monate in zeitlicher Folge mit berechneten Werten und laufendem Ergebnis */
  function pvVerlauf(daten) {
    const pv = daten.pv || {};
    const kmStart = zahl((daten.einstellungen || {}).kmStart);
    let km = kmStart, ergebnis = 0;
    return Object.keys(pv).sort().map(k => {
      const e = pv[k];
      const r = pvMonat(e, km);
      if (zahl(e.kmStand)) km = e.kmStand;
      ergebnis = ergebnis - zahl(e.kostenAnlage) + r.eGesamt;
      return { k, ...teile(k), e, r, ergebnis };
    });
  }

  const PV_SUMMEN = ['ausPV', 'ausSpeicher', 'ausNetz', 'verbrauch', 'inSpeicher', 'insNetz', 'wpVerbrauch', 'wpWaerme', 'altHeizVerbrauch',
    'autoPV', 'autoSpeicher', 'autoZuhause', 'autoLadesaeule', 'kostenAnlage', 'kostenNetz', 'kostenLadesaeule', 'einspeiseverguetung'];
  const PV_R_SUMMEN = ['erhalt', 'vergabe', 'autoGesamt', 'gefKm', 'eHaus', 'eWP', 'eAuto', 'eEinsp', 'eGesamt'];

  /** Summen eines Jahres (Excel: Zeile „Gesamt“) */
  function pvJahr(verlauf, j) {
    const ms = verlauf.filter(x => x.j === j);
    const s = { j, monate: ms.length, e: {}, r: {} };
    PV_SUMMEN.forEach(f => { s.e[f] = summe(ms.map(x => x.e[f])); });
    PV_R_SUMMEN.forEach(f => { s.r[f] = summe(ms.map(x => x.r[f])); });
    s.r.autarkie = s.e.verbrauch ? 1 - s.e.ausNetz / s.e.verbrauch : 0;
    const mittel = (a) => { const v = a.filter(x => zahl(x) > 0); return v.length ? summe(v) / v.length : 0; };
    s.e.arbeitspreis = mittel(ms.map(x => x.e.arbeitspreis));
    s.e.grundpreis = mittel(ms.map(x => x.e.grundpreis));
    s.e.dieselpreis = mittel(ms.map(x => x.e.dieselpreis));
    s.r.vb100 = mittel(ms.map(x => x.r.vb100));
    s.ergebnis = ms.length ? ms[ms.length - 1].ergebnis : null;
    return s;
  }

  /**
   * Amortisation wie im Excel-Makro „Amortisierung_berechnen“:
   * mittlere Monatseinsparung aller Monate mit Einsparung ≠ 0; Restzeit = (Kosten − bisherige Einsparung) / Mittel.
   */
  function amortisation(verlauf) {
    const kosten = summe(verlauf.map(x => x.e.kostenAnlage));
    const mitE = verlauf.filter(x => x.r.eGesamt !== 0);
    const einsparung = summe(mitE.map(x => x.r.eGesamt));
    if (!kosten || !mitE.length || einsparung <= 0) return { kosten, einsparung, monate: mitE.length, mittel: null, rest: null, gesamt: null };
    const mittel = einsparung / mitE.length;
    const rest = Math.max(0, Math.round((kosten - einsparung) / mittel));
    const gesamt = Math.round(kosten / mittel);
    // Datum, ab dem die Anlage voraussichtlich bezahlt ist
    const letzter = verlauf[verlauf.length - 1].k;
    return { kosten, einsparung, monate: mitE.length, mittel, rest, gesamt, ab: verschieben(letzter, rest), erster: verlauf.find(x => zahl(x.e.kostenAnlage)) };
  }
  const dauerText = m => m === null || m === undefined ? '–' : `${Math.floor(m / 12)} Jahre, ${m % 12} Monate`;

  global.Rechnen = {
    MONATE, MONATE_KURZ, schluessel, teile, verschieben, zahl, summe,
    monateMitStand, vorherigerStand, verbrauch, jahresVerlauf, jahre, jahresSumme, monatsMittel,
    vertrag, kalenderjahre, letzterVertrag,
    pvMonat, pvVerlauf, pvJahr, amortisation, dauerText
  };
})(typeof window !== 'undefined' ? window : globalThis);
