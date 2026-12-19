/*
 * Verbrauchs-App – Oberfläche.
 * Ansichten: Übersicht, Ablesen (auch fürs Handy), Zählerstände, Diagramme, Verträge, Photovoltaik, PV-Diagramme, Einstellungen.
 */
(function () {
  'use strict';
  const R = window.Rechnen, D = window.Diagramm, S = window.Speicher;
  const $ = s => document.querySelector(s);
  const inhalt = $('#inhalt');
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, nk = 0, min) => v === null || v === undefined || !isFinite(v) ? '–' : Number(v).toLocaleString('de-DE', { minimumFractionDigits: min === undefined ? nk : min, maximumFractionDigits: nk });
  const eur = v => fmt(v, 2) + ' €';
  const pz = v => fmt(v * 100, 1) + ' %';
  const datumText = iso => iso ? iso.split('-').reverse().join('.') : '';
  const heute = () => new Date().toISOString().slice(0, 10);
  const monatText = k => { const { j, m } = R.teile(k); return `${R.MONATE[m - 1]} ${j}`; };
  /** „1.234,5“ oder „1234.5“ → Zahl; leer → null */
  function zahlLesen(s) {
    s = String(s === null || s === undefined ? '' : s).trim().replace(/\s/g, '').replace(/€|%/g, '');
    if (!s) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = Number(s);
    return isFinite(n) ? n : NaN;
  }
  const eingabeWert = v => v === null || v === undefined ? '' : String(v).replace('.', ',');

  // Farben der PV-Reihen (angelehnt an die Excel-Diagramme)
  const F = {
    pv: '#f2b01e', speicher: '#2ca58d', netz: '#8c8c8c', autarkie: '#c0392b', haus: '#3b7dd8', inSpeicher: '#7fc8a9', insNetz: '#b9b9b9',
    wp: '#e67e22', waerme: '#f5b971', zuhause: '#8e44ad', ladesaeule: '#c39bd3', km: '#34495e',
    anlage: '#7f8c8d', kNetz: '#95a5a6', kLS: '#bb8fce', einsp: '#27ae60', ergebnis: '#188c6a', diesel: '#a04000'
  };

  // Feste Zählerauswahl – in den Einstellungen nur an- oder abhaken
  const STANDARD = [
    { id: 'strom', name: 'Strom', einheit: 'kWh', vertragEinheit: 'kWh', art: 'verbrauch', farbe: '#e0a800', nachkomma: 0 },
    { id: 'gas', name: 'Gas', einheit: 'm³', vertragEinheit: 'kWh', art: 'verbrauch', farbe: '#d9534f', nachkomma: 4 },
    { id: 'wasser', name: 'Wasser', einheit: 'm³', vertragEinheit: 'm³', art: 'verbrauch', farbe: '#2f7ed8', nachkomma: 4 },
    { id: 'abwasser', name: 'Abwasser', einheit: 'm³', vertragEinheit: 'm³', art: 'verbrauch', farbe: '#8d6e63', nachkomma: 4 },
    { id: 'einsp', name: 'Einspeisung', einheit: 'kWh', vertragEinheit: 'kWh', art: 'einspeisung', farbe: '#5cb85c', nachkomma: 0 },
    { id: 'wallbox', name: 'Wallbox', einheit: 'kWh', vertragEinheit: 'kWh', art: 'wallbox', farbe: '#8e44ad', nachkomma: 0 }
  ];

  let daten = null;          // geladener Datenbestand
  let ladeFehler = null;     // Fehler beim Laden (Anmeldung, keine Datei …)
  const ui = { jahr: new Date().getFullYear(), diaArt: 'verlauf', diaZaehler: null, diaMonat: new Date().getMonth() + 1, vertragZ: 'strom', pvJahr: null, pvGruppen: ['erzeugung'], pvZeit: 'monate', pvMonat: new Date().getMonth() + 1, pvAusL: [] };
  // PV-Diagramme: zuletzt gewählte Bereiche, Häkchen, Zeitraum und Vergleichsmonat merken (je Gerät; das Jahr startet immer beim neuesten)
  const PVDIA_MERKEN = 'verbrauch.pvDiagramme';
  try {
    const m = JSON.parse(localStorage.getItem(PVDIA_MERKEN) || 'null');
    if (m) {
      if (Array.isArray(m.gruppen) && m.gruppen.length) ui.pvGruppen = m.gruppen;
      if (Array.isArray(m.aus)) ui.pvAusL = m.aus;
      if (['monate', 'jahre', 'vergleich'].includes(m.zeit)) ui.pvZeit = m.zeit;
      if (m.monat >= 1 && m.monat <= 12) ui.pvMonat = m.monat;
    }
  } catch (e) { /* ungültig: Vorgaben */ }
  const pvDiaMerken = () => { try { localStorage.setItem(PVDIA_MERKEN, JSON.stringify({ gruppen: ui.pvGruppen, aus: ui.pvAusL, zeit: ui.pvZeit, monat: ui.pvMonat })); } catch (e) { /* voll/gesperrt */ } };

  // ------------------------------------------------------------------ Meldungen
  let meldungZeit = null;
  function melden(text, art) {
    const m = $('#meldung');
    m.textContent = text; m.className = 'meldung sichtbar ' + (art || '');
    clearTimeout(meldungZeit);
    meldungZeit = setTimeout(() => { m.className = 'meldung'; }, art === 'fehler' ? 7000 : 3500);
  }
  function status(text) { $('#dateistatus').textContent = text || ''; }

  // ------------------------------------------------------------------ Einstellungen / Zähler
  const E = () => daten.einstellungen || (daten.einstellungen = {});
  function aktiveZaehler() {
    const e = E();
    return (daten.zaehler || []).filter(z => !z.aus && (z.art === 'verbrauch' || (z.art === 'einspeisung' && e.einspeisezaehler) || (z.art === 'wallbox' && e.wallbox)));
  }
  const verbrauchsZaehler = () => (daten.zaehler || []).filter(z => z.art === 'verbrauch' && !z.aus);
  const zaehler = id => (daten.zaehler || []).find(z => z.id === id);
  const zfmt = (z, v) => fmt(v, z.nachkomma || 0, 0);

  function sonderZaehlerSicherstellen() {
    const e = E();
    if (e.einspeisezaehler && !zaehler('einsp')) daten.zaehler.push({ id: 'einsp', name: 'Einspeisung', einheit: 'kWh', vertragEinheit: 'kWh', art: 'einspeisung', farbe: '#5cb85c', nachkomma: 0 });
    if (e.wallbox && !zaehler('wallbox')) daten.zaehler.push({ id: 'wallbox', name: 'Wallbox', einheit: 'kWh', vertragEinheit: 'kWh', art: 'wallbox', farbe: '#8e44ad', nachkomma: 0 });
  }

  function leererBestand(name) {
    return {
      format: 1, name,
      einstellungen: { pv: false, pvAnbieter: '', speicher: false, waermepumpe: false, eauto: false, wallbox: false, einspeisezaehler: false, kmStart: 0 },
      zaehler: STANDARD.map(s => ({ ...s, ...(s.id === 'abwasser' ? { aus: true } : {}) })),
      ablesungen: {}, vertraege: {}, pv: {}
    };
  }

  // ------------------------------------------------------------------ Laden / Speichern
  async function laden() {
    ladeFehler = null; daten = null;
    const p = S.aktiv();
    status(p ? 'Lädt …' : '');
    try {
      if (p && S.anmeldungNoetig()) throw Object.assign(new Error('Bitte anmelden.'), { name: 'AnmeldungFehler' });
      daten = await S.laden();
      normalisieren();
      status(`${p.name} · ${S.ortText()}`);
    } catch (e) {
      ladeFehler = e;
      status(p ? `${p.name} · nicht geladen` : '');
    }
    navAktualisieren();
    zeigen();
  }
  function normalisieren() {
    daten.ablesungen = daten.ablesungen || {};
    daten.vertraege = daten.vertraege || {};
    daten.pv = daten.pv || {};
    daten.zaehler = daten.zaehler || [];
    daten.einstellungen = daten.einstellungen || {};
    // Bestände, die schon SENEC-Werte haben, aus der Zeit vor der Anbieter-Auswahl
    if (daten.einstellungen.pvAnbieter === undefined && daten.senec) daten.einstellungen.pvAnbieter = 'senec';
    zaehlerVereinheitlichen();
    referenzAbleiten();
    daten.zaehler.filter(z => z.art === 'verbrauch').forEach(z => { daten.vertraege[z.id] = daten.vertraege[z.id] || []; });
    // Array-Felder aus PowerShell (einzelner Eintrag wird dort kein Array)
    Object.keys(daten.vertraege).forEach(k => { if (!Array.isArray(daten.vertraege[k])) daten.vertraege[k] = daten.vertraege[k] ? [daten.vertraege[k]] : []; });
  }

  /**
   * Ältere Datenbestände (Zähler z1, z2, z3 mit freiem Namen) auf die feste Auswahl umstellen
   * und fehlende Standardzähler – abgewählt – ergänzen.
   */
  function zaehlerVereinheitlichen() {
    const nachName = { strom: 'strom', gas: 'gas', wasser: 'wasser', abwasser: 'abwasser' };
    daten.zaehler.forEach(z => {
      const neu = nachName[String(z.name || '').trim().toLowerCase()];
      if (!neu || z.id === neu || daten.zaehler.some(x => x.id === neu)) return;
      const alt = z.id;
      Object.values(daten.ablesungen).forEach(e => { if (e.werte && e.werte[alt]) { e.werte[neu] = e.werte[alt]; delete e.werte[alt]; } });
      if (daten.vertraege[alt]) { daten.vertraege[neu] = daten.vertraege[alt]; delete daten.vertraege[alt]; }
      z.id = neu;
    });
    STANDARD.forEach(s => { if (!daten.zaehler.some(z => z.id === s.id)) daten.zaehler.push({ ...s, ...(s.art === 'verbrauch' ? { aus: true } : {}) }); });
    const reihe = id => { const i = STANDARD.findIndex(s => s.id === id); return i < 0 ? 99 : i; };
    daten.zaehler.sort((a, b) => reihe(a.id) - reihe(b.id));
  }

  let speichertGerade = false;
  async function speichern(text) {
    if (speichertGerade) return false;
    speichertGerade = true;
    status('Speichert …');
    try {
      daten.geaendert = new Date().toISOString();
      await S.speichern(daten);
      status(`${S.aktiv().name} · ${S.ortText()} · gespeichert ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`);
      melden(text || 'Gespeichert.', 'ok');
      return true;
    } catch (e) {
      if (e.name === 'KonfliktFehler') {
        const name = `eigene-fassung_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
        try { await window.OneDrive.konfliktSichern(name, JSON.stringify(daten, null, 1)); } catch (x) { /* egal */ }
        alert('Ein anderes Gerät hat inzwischen gespeichert. Deine Änderung wurde als „' + name + '“ im Ordner „sicherungen“ abgelegt.\nDie Daten werden jetzt neu geladen – bitte die Eingabe danach wiederholen.');
        await laden();
      } else if (e.name === 'AnmeldungFehler' && window.OneDrive) {
        if (confirm('Die Anmeldung ist abgelaufen. Jetzt in einem neuen Fenster anmelden und dann speichern?')) {
          try { await window.OneDrive.anmeldenImFenster(); speichertGerade = false; return speichern(text); } catch (x) { melden(x.message, 'fehler'); }
        }
      } else melden('Nicht gespeichert: ' + e.message, 'fehler');
      status(`${S.aktiv().name} · nicht gespeichert`);
      return false;
    } finally { speichertGerade = false; }
  }

  // Beim Zurückkehren zur Seite prüfen, ob ein anderes Gerät gespeichert hat
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !daten) return;
    try { if (await S.neuerStand()) { melden('Neuere Daten von einem anderen Gerät – wird aktualisiert.'); await laden(); } } catch (e) { /* offline */ }
    senecAutomatisch();
  });

  // ------------------------------------------------------------------ Navigation
  function navAktualisieren() {
    const nav = $('#hauptnav');
    nav.hidden = !daten;
    nav.querySelectorAll('[data-nur]').forEach(a => { a.hidden = !(daten && E()[a.dataset.nur]); });
    const sel = $('#profilWahl');
    const l = S.profile();
    sel.hidden = l.length < 2;
    sel.innerHTML = l.map(p => `<option value="${esc(p.id)}" ${p.id === S.aktivId() ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  }
  $('#profilWahl').addEventListener('change', async ev => { S.aktivieren(ev.target.value); senecOffen = 0; await laden(); senecAutomatisch(); });
  window.addEventListener('hashchange', zeigen);
  // Start vom Desktop (lokaler Server): Lebenszeichen, damit sich der Server nach dem Schließen beendet
  if (location.hostname === 'localhost' && location.port === '8773') {
    const lebt = () => fetch('/lebt', { cache: 'no-store' }).catch(() => {});
    lebt(); setInterval(lebt, 15000);
    window.addEventListener('pagehide', () => navigator.sendBeacon('/tschuess'));
  }
  const ansicht = () => (location.hash.slice(1).split('?')[0] || 'start');

  function zeigen() {
    const a = ansicht();
    const menue = { pvmonat: 'pv', referenz: 'pv', senec: 'pv' }[a] || a;
    document.querySelectorAll('#hauptnav a').forEach(x => x.classList.toggle('aktiv', x.dataset.ansicht === menue));
    if (!S.profile().length) return ansichtErsteinrichtung();
    if (!daten) return ansichtNichtGeladen();
    const f = { start: ansichtStart, ablesen: ansichtAblesen, staende: ansichtStaende, diagramme: ansichtDiagramme, vertraege: ansichtVertraege, pv: ansichtPV, pvmonat: ansichtPVMonat, referenz: ansichtReferenz, senec: ansichtSenec, pvdia: ansichtPVDia, einstellungen: ansichtEinstellungen }[a] || ansichtStart;
    f();
    senecHinweis();
    window.scrollTo(0, 0);
  }
  function param(n) { return new URLSearchParams(location.hash.split('?')[1] || '').get(n); }

  // ------------------------------------------------------------------ Ersteinrichtung / Laden
  function ansichtErsteinrichtung() {
    const od = S.onedriveMoeglich();
    inhalt.innerHTML = `
      <section class="karte schmal">
        <h1>Willkommen</h1>
        <p>Lege einen Datenbestand an, zum Beispiel <b>Meine Daten</b>. Weitere (etwa für eine zweite Wohnung oder die Eltern) kannst du später in den Einstellungen hinzufügen.</p>
        <label class="feld">Name<input id="pName" value="Meine Daten"></label>
        <div class="wahl">
          ${od ? `<label><input type="radio" name="pQuelle" value="onedrive" checked> Im OneDrive speichern (Anmeldung mit dem Microsoft-Konto)</label>` : ''}
          <label><input type="radio" name="pQuelle" value="browser" ${od ? '' : 'checked'}> Nur in diesem Browser (zum Ausprobieren)</label>
        </div>
        ${od ? '' : '<p class="hinweis">OneDrive ist in dieser Fassung noch nicht eingerichtet (Anwendungs-ID fehlt).</p>'}
        <button class="knopf haupt" id="pAnlegen">Anlegen</button>
      </section>`;
    $('#pAnlegen').onclick = () => {
      const name = $('#pName').value.trim() || 'Meine Daten';
      const q = (document.querySelector('[name=pQuelle]:checked') || {}).value || 'browser';
      S.neuesProfil(name, q);
      laden();
    };
  }

  function ansichtNichtGeladen() {
    const p = S.aktiv(), e = ladeFehler || {};
    if (e.name === 'AnmeldungFehler') {
      inhalt.innerHTML = `<section class="karte schmal"><h1>${esc(p.name)}</h1>
        <p>Für diesen Datenbestand bitte beim passenden Microsoft-Konto anmelden.</p>
        <label class="haken"><input type="checkbox" id="merken" checked> Auf diesem Gerät angemeldet bleiben</label>
        <button class="knopf haupt" id="anm">Mit Microsoft anmelden</button></section>`;
      $('#anm').onclick = () => window.OneDrive.anmelden($('#merken').checked);
      return;
    }
    if (e.name === 'KeineDatei') {
      inhalt.innerHTML = `<section class="karte schmal"><h1>${esc(p.name)}</h1>
        <p>Für diesen Datenbestand gibt es noch keine Daten${p.quelle === 'onedrive' ? ' im OneDrive' : ''}.</p>
        <p>Du kannst eine gesicherte Datei (<code>verbrauch-daten-….json</code>) einlesen oder leer beginnen und alle Stände von Hand eintragen.</p>
        <div class="knopfreihe"><button class="knopf haupt" id="imp">Datei einlesen …</button><button class="knopf" id="leer">Leer beginnen</button></div></section>`;
      $('#imp').onclick = () => jsonEinlesen(true);
      $('#leer').onclick = async () => { daten = leererBestand(p.name); if (await speichern('Neuer Datenbestand angelegt.')) laden(); };
      return;
    }
    inhalt.innerHTML = `<section class="karte schmal"><h1>Daten konnten nicht geladen werden</h1><p>${esc(e.message || '')}</p>
      <button class="knopf haupt" id="nochmal">Noch einmal versuchen</button></section>`;
    $('#nochmal').onclick = laden;
  }

  function jsonEinlesen(neu) {
    const inp = $('#jsonDatei');
    inp.value = '';
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (!d || d.format !== 1 || !d.ablesungen) throw new Error('Das ist keine Datendatei der Verbrauchs-App.');
        if (!neu && !confirm(`Alle Daten von „${S.aktiv().name}“ durch den Inhalt von „${f.name}“ ersetzen?`)) return;
        daten = d; normalisieren();
        if (await speichern('Daten übernommen.')) { location.hash = '#start'; laden(); }
      } catch (e) { melden(e.message, 'fehler'); }
    };
    inp.click();
  }

  /** Sicherungen aus dem OneDrive (Ordner „sicherungen“) auflisten und eine davon wiederherstellen */
  async function sicherungenZeigen(p) {
    const box = $('#sicherungsListe');
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<p class="hinweis">Sicherungen werden geladen …</p>';
    // Dateiname verbrauch-daten_2026-12-16_18-05-03.json → „16.12.2026, 18:05 Uhr“
    const wann = n => { const m = /_(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)/.exec(n); return m ? `${m[3]}.${m[2]}.${m[1]}, ${m[4]}:${m[5]} Uhr` : n; };
    try {
      const namen = await window.OneDrive.sicherungen();
      if (!namen.length) { box.innerHTML = '<p class="hinweis">Noch keine Sicherungen vorhanden. Sie entstehen beim ersten Speichern nach jedem Öffnen der App.</p>'; return; }
      const inhalte = await Promise.all(namen.map(n => window.OneDrive.sicherungLaden(n).catch(() => null)));
      box.innerHTML = `<p class="hinweis">Jede Sicherung enthält den Stand <b>vor</b> dem ersten Speichern nach dem Öffnen der App. Die 10 neuesten werden aufbewahrt.
        Beim Wiederherstellen wird der jetzige Stand vorher ebenfalls gesichert – es lässt sich also rückgängig machen.</p>
        <div class="tabellenrahmen"><table class="tabelle"><thead><tr><th>Gesichert am</th><th>Datenstand vom</th><th class="zahl">Monate erfasst</th><th></th></tr></thead><tbody>
        ${namen.map((n, i) => { const d = inhalte[i]; return `<tr><td>${wann(n)}</td>
          <td>${d && d.geaendert ? new Date(d.geaendert).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + ' Uhr' : '–'}</td>
          <td class="zahl">${d && d.ablesungen ? Object.keys(d.ablesungen).length : '–'}</td>
          <td>${d ? `<button class="mini" data-zurueck="${i}">wiederherstellen</button>` : '<small>nicht lesbar</small>'}</td></tr>`; }).join('')}
        </tbody></table></div>`;
      box.querySelectorAll('[data-zurueck]').forEach(b => {
        b.onclick = async () => {
          const i = Number(b.dataset.zurueck), d = inhalte[i];
          if (!d || d.format !== 1 || !d.ablesungen) return melden('Diese Sicherung ist keine gültige Datendatei.', 'fehler');
          if (!confirm(`Alle Daten von „${p.name}“ durch die Sicherung vom ${wann(namen[i])} ersetzen?\n\nDer jetzige Stand wird vorher als neue Sicherung abgelegt.`)) return;
          try { await window.OneDrive.sichern(JSON.stringify(daten, null, 1)); }
          catch (e) { return melden('Nicht wiederhergestellt – der jetzige Stand konnte nicht gesichert werden: ' + e.message, 'fehler'); }
          daten = d; normalisieren();
          if (await speichern(`Sicherung vom ${wann(namen[i])} wiederhergestellt.`)) { location.hash = '#start'; laden(); }
        };
      });
    } catch (e) { box.innerHTML = `<p class="hinweis">Die Sicherungen konnten nicht gelesen werden: ${esc(e.message || '')}</p>`; }
  }

  // ------------------------------------------------------------------ Übersicht
  function ansichtStart() {
    const zs = aktiveZaehler();
    const jetzt = new Date(), j = jetzt.getFullYear();
    const karten = zs.map(z => {
      const ms = R.monateMitStand(daten, z.id);
      const letzt = ms[ms.length - 1];
      const w = letzt ? daten.ablesungen[letzt].werte[z.id] : null;
      const vb = letzt ? R.verbrauch(daten, z.id, letzt) : null;
      // Jahr bis zum letzten Monat mit Wert im Vergleich zum gleichen Zeitraum im Vorjahr
      const bisM = letzt && R.teile(letzt).j === j ? R.teile(letzt).m : 0;
      const dieses = R.jahresVerlauf(daten, z.id, j).slice(0, bisM).filter(x => x !== null);
      const vor = R.jahresVerlauf(daten, z.id, j - 1).slice(0, bisM).filter(x => x !== null);
      const s1 = R.summe(dieses), s0 = R.summe(vor);
      const diff = s0 && bisM ? (s1 - s0) / s0 : null;
      return `<div class="kachel" style="--farbe:${z.farbe}">
        <div class="k-titel">${esc(z.name)}</div>
        <div class="k-wert">${w ? zfmt(z, w.stand) : '–'} <small>${esc(z.einheit)}</small></div>
        <div class="k-unter">${letzt ? 'Stand ' + monatText(letzt) + (daten.ablesungen[letzt].datum ? ' (' + datumText(daten.ablesungen[letzt].datum) + ')' : '') : 'noch kein Stand'}</div>
        <div class="k-zeile"><span>Letzter Monat</span><b>${vb === null ? '–' : zfmt(z, vb) + ' ' + esc(z.einheit)}</b></div>
        ${z.art === 'verbrauch' ? `<div class="k-zeile"><span>${j} bis ${bisM ? R.MONATE_KURZ[bisM - 1] : '–'}</span><b>${bisM ? zfmt(z, s1) + ' ' + esc(z.einheit) : '–'}</b></div>
        <div class="k-zeile"><span>Vorjahreszeitraum</span><b>${bisM && vor.length ? zfmt(z, s0) + ' ' + esc(z.einheit) : '–'} ${diff !== null ? `<em class="${diff > 0 ? 'mehr' : 'weniger'}">${diff > 0 ? '+' : ''}${fmt(diff * 100)} %</em>` : ''}</b></div>` : ''}
      </div>`;
    }).join('');

    let pvTeil = '';
    if (E().pv && Object.keys(daten.pv).length) {
      const v = R.pvVerlauf(daten);
      const letzt = v[v.length - 1];
      const js = R.pvJahr(v, letzt.j);
      const a = R.amortisation(v);
      pvTeil = `<h2>Photovoltaik</h2><div class="kacheln">
        <div class="kachel" style="--farbe:${F.pv}"><div class="k-titel">Autarkie ${letzt.j}</div><div class="k-wert">${pz(js.r.autarkie)}</div>
          <div class="k-zeile"><span>Verbrauch</span><b>${fmt(js.e.verbrauch)} kWh</b></div><div class="k-zeile"><span>aus dem Netz</span><b>${fmt(js.e.ausNetz)} kWh</b></div><div class="k-zeile"><span>ins Netz</span><b>${fmt(js.e.insNetz)} kWh</b></div></div>
        <div class="kachel" style="--farbe:${F.einsp}"><div class="k-titel">Einsparung ${letzt.j}</div><div class="k-wert">${eur(js.r.eGesamt)}</div>
          <div class="k-zeile"><span>Monate erfasst</span><b>${js.monate}</b></div><div class="k-zeile"><span>Letzter Monat</span><b>${monatText(letzt.k)}</b></div></div>
        <div class="kachel" style="--farbe:${F.ergebnis}"><div class="k-titel">Amortisation</div><div class="k-wert">${a.rest === null ? '–' : R.dauerText(a.rest)}</div>
          <div class="k-unter">noch bis zur Amortisation${a.ab ? ' (etwa ' + monatText(a.ab) + ')' : ''}</div>
          <div class="k-zeile"><span>Anlage</span><b>${eur(a.kosten)}</b></div><div class="k-zeile"><span>bisher eingespart</span><b>${eur(a.einsparung)}</b></div>
          <div class="k-zeile"><span>Gesamtzeit</span><b>${R.dauerText(a.gesamt)}</b></div></div>
      </div>`;
    }
    inhalt.innerHTML = `<section>
      <div class="kopfzeile"><h1>${esc(S.aktiv().name)}</h1><a class="knopf haupt" href="#ablesen">Zählerstände erfassen</a></div>
      ${referenzHinweis()}<div class="kacheln">${karten}</div>${pvTeil}</section>`;
  }

  // ------------------------------------------------------------------ Ablesen (Handy)
  function vorschlagMonat() {
    const d = new Date(Date.now() - 10 * 864e5);
    return R.schluessel(d.getFullYear(), d.getMonth() + 1);
  }
  function ansichtAblesen() {
    const k = param('m') || vorschlagMonat();
    const e = daten.ablesungen[k] || { werte: {} };
    const zs = aktiveZaehler();
    const opt = [];
    for (let i = -24; i <= 1; i++) { const x = R.verschieben(vorschlagMonat(), i); opt.push(x); }
    if (!opt.includes(k)) opt.unshift(k);
    const zeilen = zs.map(z => {
      const w = e.werte[z.id] || {};
      const v = R.vorherigerStand(daten, z.id, k);
      return `<div class="ablesen" data-z="${z.id}" style="--farbe:${z.farbe}">
        <div class="a-kopf"><b>${esc(z.name)}</b><span class="a-vor">${v ? `vorher ${zfmt(z, v.w.stand)} (${R.MONATE_KURZ[R.teile(v.k).m - 1]} ${R.teile(v.k).j})` : 'kein Vorwert'}</span></div>
        <div class="a-eingabe"><input inputmode="decimal" autocomplete="off" class="a-stand" value="${esc(eingabeWert(w.stand))}" placeholder="Zählerstand"><span class="einheit">${esc(z.einheit)}</span></div>
        <div class="a-info"><span class="a-vb"></span>${w.status ? `<span class="status s-${esc(w.status)}">${statusText(w.status)}</span>` : ''}</div>
        <label class="haken klein"><input type="checkbox" class="a-zw" ${typeof w.altEnde === 'number' ? 'checked' : ''}> Zählerwechsel in diesem Monat</label>
        <div class="a-zwfelder" ${typeof w.altEnde === 'number' ? '' : 'hidden'}>
          <label class="feld">Endstand alter Zähler<input inputmode="decimal" class="a-alt" value="${esc(eingabeWert(w.altEnde))}"></label>
          <label class="feld">Anfangsstand neuer Zähler<input inputmode="decimal" class="a-neu" value="${esc(eingabeWert(w.neuAnfang || 0))}"></label>
        </div>
      </div>`;
    }).join('');
    // E-Auto: Kilometerstand zum Monatsende (steht im PV-Monat als kmStand, daraus werden die gefahrenen km gerechnet)
    const mitKm = !!E().eauto;
    const kmV = mitKm ? kmVorher(k) : null;
    const kmBox = mitKm ? `<div class="ablesen" id="aKmBox" style="--farbe:#262626">
        <div class="a-kopf"><b>Auto: Kilometerstand</b><span class="a-vor">${kmV ? `vorher ${fmt(kmV.km)} km (${kmV.k ? R.MONATE_KURZ[R.teile(kmV.k).m - 1] + ' ' + R.teile(kmV.k).j : 'Beginn der Aufzeichnung'})` : 'kein Vorwert'}</span></div>
        <div class="a-eingabe"><input inputmode="decimal" autocomplete="off" id="aKm" value="${esc(eingabeWert((daten.pv[k] || {}).kmStand))}" placeholder="Kilometerstand"><span class="einheit">km</span></div>
        <div class="a-info"><span class="a-vb" id="aKmInfo"></span></div>
      </div>` : '';
    inhalt.innerHTML = `<section class="schmal">
      <h1>Zählerstände erfassen</h1>
      <div class="zwei">
        <label class="feld">Monat<select id="aMonat">${opt.map(x => `<option value="${x}" ${x === k ? 'selected' : ''}>${monatText(x)}${daten.ablesungen[x] ? ' ✓' : ''}</option>`).join('')}</select></label>
        <label class="feld">Ablesedatum<input type="date" id="aDatum" value="${esc(e.datum || heute())}"></label>
      </div>
      ${zeilen}${kmBox}
      <div class="knopfreihe"><button class="knopf haupt gross" id="aSpeichern">Speichern</button>
      ${E().pv ? `<a class="knopf" href="#pvmonat?m=${k}">PV-Werte für ${esc(monatText(k))}</a>` : ''}</div>
    </section>`;
    $('#aMonat').onchange = ev => { location.hash = '#ablesen?m=' + ev.target.value; };
    inhalt.querySelectorAll('.ablesen[data-z]').forEach(box => {
      const z = zaehler(box.dataset.z);
      const neu = () => {
        const st = zahlLesen(box.querySelector('.a-stand').value);
        const zw = box.querySelector('.a-zw').checked;
        box.querySelector('.a-zwfelder').hidden = !zw;
        const v = R.vorherigerStand(daten, z.id, k);
        let txt = '';
        if (st !== null && !isNaN(st) && v) {
          const vb = zw ? (zahlLesen(box.querySelector('.a-alt').value) || 0) - v.w.stand + st - (zahlLesen(box.querySelector('.a-neu').value) || 0) : st - v.w.stand;
          const lueck = monateZwischen(v.k, k);
          txt = `Verbrauch: <b>${zfmt(z, vb)} ${esc(z.einheit)}</b>${lueck > 1 ? ` <span class="warn">über ${lueck} Monate</span>` : ''}${!zw && vb < 0 ? ' <span class="warn">kleiner als der letzte Stand – so nicht speicherbar (Zählerwechsel?)</span>' : ''}`;
        }
        box.querySelector('.a-vb').innerHTML = txt;
        box.querySelector('.a-stand').classList.toggle('fehler', !!(st !== null && !isNaN(st) && v && !zw && st < v.w.stand));
      };
      box.querySelectorAll('input').forEach(i => { i.oninput = neu; i.onchange = neu; });
      neu();
    });
    if (mitKm) {
      const kmNeu = () => {
        const st = kmLesen($('#aKm').value);
        let txt = '';
        if (st !== null && !isNaN(st) && kmV) txt = st < kmV.km ? '<span class="warn">kleiner als der letzte Kilometerstand</span>' : `gefahren: <b>${fmt(st - kmV.km)} km</b>`;
        $('#aKmInfo').innerHTML = txt;
        $('#aKm').classList.toggle('fehler', !!(st !== null && !isNaN(st) && kmV && st < kmV.km));
      };
      $('#aKm').oninput = kmNeu; kmNeu();
    }
    $('#aSpeichern').onclick = () => ablesenSpeichern(k);
  }
  /** Kilometerstand lesen: "13.250" ist hier 13250 km (Punkt als Tausendertrennung, wie in der Mercedes-App) */
  const kmLesen = s => { const x = String(s || '').trim(); return zahlLesen(/^\d{1,3}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x); };
  /** letzter Kilometerstand vor Monat k: { km, k } (k leer = Startwert aus den Einstellungen) oder null */
  function kmVorher(k) {
    const ks = Object.keys(daten.pv || {}).filter(y => y < k && R.zahl(daten.pv[y].kmStand)).sort();
    if (ks.length) return { km: R.zahl(daten.pv[ks[ks.length - 1]].kmStand), k: ks[ks.length - 1] };
    return R.zahl(E().kmStart) ? { km: R.zahl(E().kmStart), k: null } : null;
  }
  const statusText = s => ({ A: 'abgelesen', B: 'berechnet', ZW: 'Zählerwechsel' }[s] || s);
  function monateZwischen(a, b) { const x = R.teile(a), y = R.teile(b); return (y.j - x.j) * 12 + y.m - x.m; }

  async function ablesenSpeichern(k) {
    const datum = $('#aDatum').value || null;
    // Kilometerstand des E-Autos zuerst prüfen (vor allen Änderungen an den Daten)
    let kmNeu;
    if ($('#aKm')) {
      kmNeu = kmLesen($('#aKm').value);
      if (kmNeu !== null && isNaN(kmNeu)) return melden('Kilometerstand: Bitte eine Zahl eingeben.', 'fehler');
      const kv = kmVorher(k);
      if (kmNeu !== null && kv && kmNeu < kv.km) return melden(`Kilometerstand ${fmt(kmNeu)} ist kleiner als der letzte Stand ${fmt(kv.km)} km. Bitte prüfen.`, 'fehler');
      const kn = Object.keys(daten.pv || {}).filter(y => y > k && R.zahl(daten.pv[y].kmStand)).sort()[0];
      if (kmNeu !== null && kn && kmNeu > R.zahl(daten.pv[kn].kmStand)) return melden(`Kilometerstand ${fmt(kmNeu)} ist größer als der spätere Stand ${fmt(R.zahl(daten.pv[kn].kmStand))} km (${monatText(kn)}). Bitte prüfen.`, 'fehler');
    }
    const neu = JSON.parse(JSON.stringify(daten.ablesungen[k] || { werte: {} }));
    const fuellen = [];   // berechnete Zwischenmonate
    for (const box of inhalt.querySelectorAll('.ablesen[data-z]')) {
      const z = zaehler(box.dataset.z);
      const st = zahlLesen(box.querySelector('.a-stand').value);
      if (st === null) { delete neu.werte[z.id]; continue; }
      if (isNaN(st)) return melden(`${z.name}: Bitte eine Zahl eingeben.`, 'fehler');
      const zw = box.querySelector('.a-zw').checked;
      const w = { stand: st, status: 'A' };
      if (zw) {
        const alt = zahlLesen(box.querySelector('.a-alt').value);
        if (alt === null || isNaN(alt)) return melden(`${z.name}: Bitte den Endstand des alten Zählers eingeben.`, 'fehler');
        w.altEnde = alt; w.status = 'ZW';
        const na = zahlLesen(box.querySelector('.a-neu').value);
        if (na) w.neuAnfang = na;
      }
      const v = R.vorherigerStand(daten, z.id, k);
      // kleiner als der letzte Stand: nur mit „Zählerwechsel“ erlaubt (Wunsch vom 16.12.2026)
      if (v && !zw && st < v.w.stand) {
        box.querySelector('.a-stand').classList.add('fehler');
        return melden(`${z.name}: ${zfmt(z, st)} ist kleiner als der letzte Stand ${zfmt(z, v.w.stand)} (${monatText(v.k)}). Bitte prüfen – bei einem neuen Zähler das Häkchen „Zählerwechsel“ setzen.`, 'fehler');
      }
      // nächster Stand darf nicht kleiner sein
      const nach = R.monateMitStand(daten, z.id).find(x => x > k);
      if (nach) {
        const nw = daten.ablesungen[nach].werte[z.id];
        if (typeof nw.altEnde !== 'number' && nw.stand < st) return melden(`${z.name}: ${zfmt(z, st)} ist größer als der spätere Stand ${zfmt(z, nw.stand)} (${monatText(nach)}). Bitte prüfen.`, 'fehler');
      }
      const alt = (daten.ablesungen[k] || { werte: {} }).werte[z.id];
      if (alt && alt.status !== 'B' && alt.stand !== st && !confirm(`${z.name}: Für ${monatText(k)} steht schon ${zfmt(z, alt.stand)}. Durch ${zfmt(z, st)} ersetzen?`)) return;
      // Lücke zum Vorwert: berechnete Monatswerte anbieten (wie in Excel, Status B)
      if (v && !zw && z.art === 'verbrauch' && monateZwischen(v.k, k) > 1) fuellen.push({ z, v, st });
      neu.werte[z.id] = w;
    }
    if (fuellen.length && confirm(`Für ${fuellen.map(f => f.z.name).join(', ')} fehlen Werte in den Vormonaten.\nSollen für die fehlenden Monate berechnete Mittelwerte (Status „berechnet“) eingetragen werden?`)) {
      fuellen.forEach(({ z, v, st }) => {
        const n = monateZwischen(v.k, k), schritt = (st - v.w.stand) / n;
        for (let i = 1; i < n; i++) {
          const mk = R.verschieben(v.k, i);
          const e = daten.ablesungen[mk] = daten.ablesungen[mk] || { datum: null, werte: {} };
          e.werte[z.id] = { stand: Math.round((v.w.stand + schritt * i) * 10000) / 10000, status: 'B' };
        }
      });
    }
    // Kilometerstand des E-Autos (im PV-Monat; oben schon geprüft)
    if (kmNeu !== undefined) {
      daten.pv = daten.pv || {};
      if (kmNeu !== null) (daten.pv[k] = daten.pv[k] || {}).kmStand = kmNeu;
      else if (daten.pv[k]) { delete daten.pv[k].kmStand; if (!Object.keys(daten.pv[k]).length) delete daten.pv[k]; }
    }
    neu.datum = Object.keys(neu.werte).length ? datum : null;
    if (Object.keys(neu.werte).length) daten.ablesungen[k] = neu; else delete daten.ablesungen[k];
    // Wallbox → „zu Hause geladen“ im PV-Monat vorschlagen
    if (E().pv && E().wallbox && neu.werte.wallbox) {
      const v = R.vorherigerStand(daten, 'wallbox', k);
      const p = daten.pv[k] = daten.pv[k] || {};
      if (v && !p.autoZuhause) p.autoZuhause = Math.round((neu.werte.wallbox.stand - v.w.stand) * 10) / 10;
    }
    if (await speichern(`Zählerstände für ${monatText(k)} gespeichert.`)) ansichtAblesen();
  }

  // ------------------------------------------------------------------ Zählerstände (Jahr)
  function jahresAuswahl(id, wert, liste) {
    return `<select id="${id}">${liste.map(j => `<option ${j === wert ? 'selected' : ''}>${j}</option>`).join('')}</select>`;
  }
  function ansichtStaende() {
    const js = R.jahre(daten);
    if (!js.includes(ui.jahr)) ui.jahr = js[js.length - 1] || new Date().getFullYear();
    const j = ui.jahr, zs = aktiveZaehler();
    const monate = [R.schluessel(j - 1, 12), ...R.MONATE.map((_, i) => R.schluessel(j, i + 1))];
    // Farbe je Zähler für die Spalten (Überschrift kräftig, Spalten leicht getönt)
    const fv = z => `--gf:${z.farbe};--gh:color-mix(in srgb, ${z.farbe} 16%, #fff);--gt:color-mix(in srgb, ${z.farbe} 6%, transparent)`;
    const kopf = zs.map(z => `<th colspan="3" class="gk gz gs" data-zk="${z.id}" style="${fv(z)}">${esc(z.name)} <small>${esc(z.einheit)}</small></th>`).join('');
    const kopf2 = zs.map(z => `<th class="gz gs zahl" style="${fv(z)}">Stand</th><th class="gz zahl" style="${fv(z)}">Verbrauch</th><th class="gz" style="${fv(z)}"></th>`).join('');
    const zeilen = monate.map((k, i) => {
      const e = daten.ablesungen[k];
      const zellen = zs.map(z => {
        const w = e && e.werte[z.id];
        const vb = i === 0 ? null : R.verbrauch(daten, z.id, k);
        return `<td class="zahl gz gs" style="${fv(z)}">${w ? (typeof w.altEnde === 'number' ? `<small>${zfmt(z, w.altEnde)} → </small>` : '') + zfmt(z, w.stand) : ''}</td><td class="zahl gz stark" style="${fv(z)}">${i && vb !== null ? zfmt(z, vb) : ''}</td><td class="gz st" style="${fv(z)}">${w ? `<span class="status s-${esc(w.status)}" title="${statusText(w.status)}">${esc(w.status)}</span>` : ''}</td>`;
      }).join('');
      const { m, j: jj } = R.teile(k);
      return `<tr class="${i === 0 ? 'vorjahr' : ''}"><th><a href="#ablesen?m=${k}">${R.MONATE[m - 1]}${i === 0 ? ' ' + jj : ''}</a></th>${zellen}<td class="gs">${e ? datumText(e.datum) : ''}</td></tr>`;
    }).join('');
    const summen = zs.map(z => { const s = R.jahresSumme(daten, z.id, j); return `<td class="gz gs" style="${fv(z)}"></td><td class="zahl gz" style="${fv(z)}"><b>${zfmt(z, s.summe)}</b></td><td class="gz st" style="${fv(z)}"><small>${s.monate < 12 ? s.monate + ' M.' : ''}</small></td>`; }).join('');
    // Alle Jahre (alle angezeigten Zähler, auch Einspeisung und Wallbox)
    const jahrZeilen = js.slice().reverse().map(x => `<tr><th><a href="#" data-j="${x}">${x}</a></th>${zs.map(z => { const s = R.jahresSumme(daten, z.id, x); return `<td class="zahl gz gs stark" style="${fv(z)}">${s.monate ? zfmt(z, s.summe) : ''}</td><td class="gz st" style="${fv(z)}"><small>${s.monate && s.monate < 12 ? s.monate + ' M.' : ''}</small></td>`; }).join('')}<td class="gs"></td></tr>`).join('');
    inhalt.innerHTML = `<section>
      <div class="kopfzeile"><h1>Zählerstände ${jahresAuswahl('sJahr', j, js)}</h1><a class="knopf" href="#ablesen">Erfassen</a></div>
      <div class="tabellenrahmen" id="sTab"><table class="tabelle grp"><thead><tr><th>Monat</th>${kopf}<th class="gs">Datum</th></tr><tr><th></th>${kopf2}<th class="gs"></th></tr></thead>
      <tbody>${zeilen}</tbody><tfoot><tr><th>Summe ${j}</th>${summen}<td class="gs"></td></tr></tfoot></table></div>
      <p class="hinweis">Status: A = abgelesen, B = berechnet, ZW = Zählerwechsel (davor der Endstand des alten Zählers). Ein Klick auf den Monat öffnet die Eingabe. Unter jeder Spalte steht das Diagramm des Zählers (Balken ${j}, gestrichelt ${j - 1}).</p>
      <div class="dia-raster unter-spalten" id="sDia">${zs.map(z => `<div class="dia-box" id="sd-${z.id}" style="border-top:3px solid ${z.farbe}"></div>`).join('')}</div>
      <h2>Verbrauch je Jahr (aus Zählerständen)</h2>
      <div class="tabellenrahmen jahresrahmen" id="sJahre"><table class="tabelle grp"><colgroup></colgroup><thead><tr><th>Jahr</th>${zs.map(z => `<th colspan="2" class="gk gz gs" style="${fv(z)}">${esc(z.name)} <small>${esc(z.einheit)}</small></th>`).join('')}<th class="gs"></th></tr></thead><tbody>${jahrZeilen}</tbody></table></div>
    </section>`;
    $('#sJahr').onchange = ev => { ui.jahr = Number(ev.target.value); ansichtStaende(); };
    inhalt.querySelectorAll('[data-j]').forEach(a => { a.onclick = ev => { ev.preventDefault(); ui.jahr = Number(a.dataset.j); ansichtStaende(); }; });
    // Diagramme genau unter die Spalten ihres Zählers legen (wenn die Tabelle ohne Scrollen passt)
    const zeichnen = () => {
      const tab = $('#sTab'), raster = $('#sDia'); if (!tab || !raster) return;
      const passt = tab.scrollWidth <= tab.clientWidth + 1 && window.innerWidth > 700;
      if (passt) {
        const links = tab.getBoundingClientRect().left;
        const kz = [...tab.querySelectorAll('th[data-zk]')].map(th => th.getBoundingClientRect());
        const spalten = [kz[0].left - links, ...kz.map(r => r.width)];
        raster.style.gridTemplateColumns = spalten.map(w => w.toFixed(1) + 'px').join(' ') + ' 1fr';
        raster.style.columnGap = '0';
        [...raster.children].forEach((d, i) => { d.style.gridColumn = String(i + 2); d.style.margin = '0 3px'; });
      } else {
        raster.style.gridTemplateColumns = raster.style.columnGap = '';
        [...raster.children].forEach(d => { d.style.gridColumn = d.style.margin = ''; });
      }
      // Jahrestabelle: gleiche Spaltenflucht wie oben (Wert unter Stand+Verbrauch, Monate unter dem Status)
      const jt = $('#sJahre table'), cg = jt.querySelector('colgroup');
      if (passt) {
        const kopf2 = [...tab.querySelectorAll('thead tr:nth-child(2) th')].map(th => th.getBoundingClientRect().width);
        const b = [kopf2[0]];
        zs.forEach((_, i) => { b.push(kopf2[1 + i * 3] + kopf2[2 + i * 3], kopf2[3 + i * 3]); });
        b.push(kopf2[kopf2.length - 1]);
        cg.innerHTML = b.map(w => `<col style="width:${w.toFixed(1)}px">`).join('');
        jt.style.tableLayout = 'fixed';
      } else { cg.innerHTML = ''; jt.style.tableLayout = ''; }
      const malen = hoehe => zs.forEach(z => {
        const box = $('#sd-' + z.id);
        D.balken(box, {
          titel: `${z.name}: Verbrauch je Monat`, quelle: 'abgelesene Zählerstände', kategorien: R.MONATE_KURZ, einheit: z.einheit, breite: box.clientWidth - 20, hoehe,
          reihen: [{ name: `Verbrauch ${j}`, werte: R.jahresVerlauf(daten, z.id, j), farbe: z.farbe, nk: z.nachkomma, einheit: z.einheit },
            { name: `Verbrauch ${j - 1} (Vorjahr)`, typ: 'linie', strich: true, ohnePunkte: true, werte: R.jahresVerlauf(daten, z.id, j - 1), farbe: '#555', nk: z.nachkomma, einheit: z.einheit }]
        });
      });
      // Jahrestabelle in sich scrollbar bis zum Fensterende, damit die Seite selbst nicht scrollt.
      // Reicht der Platz nicht für etwa 6 Jahreszeilen, werden die Diagramme niedriger.
      const jr = $('#sJahre');
      const platz = () => window.innerHeight - (jr.getBoundingClientRect().top + window.scrollY) - 18;
      let h = 230; malen(h);
      if (window.innerWidth > 700) {
        const fehlt = 175 - platz();
        if (fehlt > 0) { h = Math.max(140, h - fehlt); malen(h); }
        jr.style.maxHeight = Math.max(130, platz()) + 'px';
      } else jr.style.maxHeight = '';
    };
    zeichnen();
    clearTimeout(ui.sNeu);
    window.onresize = () => { clearTimeout(ui.sNeu); ui.sNeu = setTimeout(() => { if (ansicht() === 'staende') zeichnen(); }, 150); };
  }

  // ------------------------------------------------------------------ Diagramme (Verbrauch)
  function ansichtDiagramme() {
    const zs = verbrauchsZaehler();
    if (!ui.diaZaehler) ui.diaZaehler = zs.map(z => z.id);
    const js = R.jahre(daten);
    if (!js.includes(ui.jahr)) ui.jahr = js[js.length - 1];
    const arten = [['verlauf', 'Monate eines Jahres'], ['vergleich', 'Monatsvergleich'], ['jahre', 'Kalenderjahre'], ['vertraege', 'Verträge'], ['preis', 'Preis je Einheit'], ['kosten', 'Kostenverteilung']];
    inhalt.innerHTML = `<section>
      <h1>Diagramme</h1>
      <div class="umschalter">${arten.map(([k, t]) => `<button data-art="${k}" class="${ui.diaArt === k ? 'an' : ''}">${t}</button>`).join('')}</div>
      <div class="steuerung">
        ${ui.diaArt === 'kosten' ? '' : `<div class="chips">${zs.map(z => `<label class="chip" style="--farbe:${z.farbe}"><input type="checkbox" value="${z.id}" ${ui.diaZaehler.includes(z.id) ? 'checked' : ''}> ${esc(z.name)}</label>`).join('')}</div>`}
        ${ui.diaArt === 'verlauf' ? `<label class="feld inline">Jahr ${jahresAuswahl('dJahr', ui.jahr, js)}</label>` : ''}
        ${ui.diaArt === 'vergleich' ? `<label class="feld inline">Monat <select id="dMonat">${R.MONATE.map((m, i) => `<option value="${i + 1}" ${i + 1 === ui.diaMonat ? 'selected' : ''}>${m}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="dia-raster" id="dRaster"></div>
    </section>`;
    inhalt.querySelectorAll('[data-art]').forEach(b => { b.onclick = () => { ui.diaArt = b.dataset.art; ansichtDiagramme(); }; });
    inhalt.querySelectorAll('.chip input').forEach(c => { c.onchange = () => { ui.diaZaehler = [...inhalt.querySelectorAll('.chip input:checked')].map(x => x.value); ansichtDiagramme(); }; });
    if ($('#dJahr')) $('#dJahr').onchange = ev => { ui.jahr = Number(ev.target.value); ansichtDiagramme(); };
    if ($('#dMonat')) $('#dMonat').onchange = ev => { ui.diaMonat = Number(ev.target.value); ansichtDiagramme(); };

    const raster = $('#dRaster');
    // dunkles Diagramm wie bei den PV-Diagrammen; die Kostentabelle bleibt hell
    const box = (hell) => { const d = document.createElement('div'); d.className = 'dia-box' + (hell ? '' : ' dunkel'); raster.appendChild(d); return d; };
    const balken = (ziel, opt) => D.balken(ziel, { glanz: true, ...opt });
    const HELL = '#e6e6e6', HELLGRAU = '#bdbdbd', ROT = '#ff5a4a';   // Linienfarben, die auf dem dunklen Grund gut zu sehen sind
    // Verträge und Preise haben viele beschriftete Balken: breitere Diagramme, in echter Pixelbreite gezeichnet
    raster.classList.toggle('breit', ui.diaArt === 'vertraege' || ui.diaArt === 'preis');
    // Endbreite eines Diagramms vorab berechnen (das Raster ordnet sich erst um, wenn alle Diagramme da sind)
    const pxBreite = () => {
      const gesamt = raster.clientWidth, luecke = 16, min = Math.min(gesamt, 820);
      const spalten = Math.max(1, Math.min(gewaehlt.length, Math.floor((gesamt + luecke) / (min + luecke))));
      return Math.max(300, (gesamt - luecke * (spalten - 1)) / spalten - 26);
    };
    const gewaehlt = zs.filter(z => ui.diaZaehler.includes(z.id));
    const jahreMit = z => js.filter(j => R.jahresSumme(daten, z.id, j).monate > 0);

    if (ui.diaArt === 'verlauf') gewaehlt.forEach(z => {
      balken(box(), {
        titel: `${z.name}: Verbrauch ${ui.jahr} je Monat`, quelle: 'abgelesene Zählerstände (Monatsverbrauch = Stand − Vormonat)', kategorien: R.MONATE_KURZ, einheit: z.einheit,
        reihen: [{ name: `Verbrauch ${ui.jahr}`, werte: R.jahresVerlauf(daten, z.id, ui.jahr), farbe: z.farbe, nk: z.nachkomma, einheit: z.einheit },
          { name: `Verbrauch ${ui.jahr - 1} (Vorjahr)`, typ: 'linie', werte: R.jahresVerlauf(daten, z.id, ui.jahr - 1), farbe: HELLGRAU, strich: true, nk: z.nachkomma, einheit: z.einheit },
          { name: 'Ø Verbrauch aller Jahre', typ: 'linie', werte: R.monatsMittel(daten, z.id), farbe: ROT, ohnePunkte: true, nk: z.nachkomma, einheit: z.einheit }]
      });
    });
    if (ui.diaArt === 'vergleich') gewaehlt.forEach(z => {
      const jj = jahreMit(z);
      const w = jj.map(j => R.verbrauch(daten, z.id, R.schluessel(j, ui.diaMonat)));
      const vorhanden = w.filter(x => x !== null);
      const mittel = vorhanden.length ? R.summe(vorhanden) / vorhanden.length : null;
      balken(box(), {
        titel: `${z.name}: ${R.MONATE[ui.diaMonat - 1]} im Vergleich der Jahre`, quelle: 'abgelesene Zählerstände', kategorien: jj.map(String), einheit: z.einheit,
        reihen: [{ name: `Verbrauch im ${R.MONATE[ui.diaMonat - 1]}`, werte: w, farbe: z.farbe, nk: z.nachkomma, einheit: z.einheit },
          { name: 'Ø aller Jahre', typ: 'linie', werte: jj.map(() => mittel), farbe: ROT, ohnePunkte: true, nk: z.nachkomma, einheit: z.einheit }]
      });
    });
    if (ui.diaArt === 'jahre') gewaehlt.forEach(z => {
      // Nur abgerechnete Werte laut Verträgen (die Zählerstände je Jahr stehen unter „Zählerstände“)
      const kj = R.kalenderjahre(daten.vertraege[z.id]);
      const alle = kj.map(x => x.j).sort();
      const ve = z.vertragEinheit || z.einheit;
      if (!alle.length) return;
      balken(box(), {
        titel: `${z.name}: Verbrauch und Kosten je Kalenderjahr`, quelle: 'Verträge / Jahresabrechnungen, tagesgenau auf die Kalenderjahre verteilt', kategorien: alle.map(String), einheit: ve, einheitRechts: '€',
        reihen: [{ name: `Verbrauch laut Abrechnung (${ve}, Balken, Achse links)`, werte: alle.map(j => { const x = kj.find(y => y.j === j); return x ? x.menge : null; }), farbe: z.farbe, einheit: ve },
          { name: 'Kosten laut Abrechnung (€, Linie, Achse rechts)', typ: 'linie', achse: 'rechts', werte: alle.map(j => { const x = kj.find(y => y.j === j); return x ? x.kosten : null; }), farbe: HELL, einheit: '€' }]
      });
    });
    if (ui.diaArt === 'vertraege') gewaehlt.forEach(z => {
      const l = (daten.vertraege[z.id] || []).slice().sort((a, b) => a.von.localeCompare(b.von));
      const ve = z.vertragEinheit || z.einheit;
      balken(box(), {
        titel: `${z.name}: Verbrauch und Kosten je Abrechnungszeitraum`, quelle: 'Verträge / Jahresabrechnungen (Zeiträume wie auf der Rechnung)', kategorien: l.map(vertragZeit), alleKategorien: true, breite: pxBreite(), balkenText: l.map(v => v.versorger || ''), balkenErstesWort: true, hoehe: 380, einheit: ve, einheitRechts: '€',
        reihen: [{ name: `Verbrauch laut Abrechnung (${ve}, Balken, Achse links)`, werte: l.map(v => v.menge), farbe: z.farbe, einheit: ve },
          { name: 'Kosten nach Bonus (€, Linie, Achse rechts)', typ: 'linie', achse: 'rechts', werte: l.map(v => (Number(v.kosten) ? R.vertrag(v).gesamt : null)), farbe: HELL, einheit: '€' }]   // noch nicht abgerechnet: keine Kosten
      });
    });
    if (ui.diaArt === 'preis') gewaehlt.forEach(z => {
      const l = (daten.vertraege[z.id] || []).slice().sort((a, b) => a.von.localeCompare(b.von));
      const ve = z.vertragEinheit || z.einheit, cent = ve === 'kWh';
      balken(box(), {
        titel: `${z.name}: Preis je ${cent ? 'kWh' : ve} je Abrechnungszeitraum`, quelle: 'Verträge: Kosten nach Bonus ÷ Verbrauch laut Abrechnung', kategorien: l.map(vertragZeit), alleKategorien: true, breite: pxBreite(), balkenText: l.map(v => v.versorger || ''), balkenErstesWort: true, hoehe: 380, einheit: cent ? 'ct/kWh' : '€/' + ve,
        reihen: [{ name: cent ? 'Cent je kWh (Balken)' : 'Euro je ' + ve + ' (Balken)', werte: l.map(v => { const p = R.vertrag(v).preis; return p === null ? null : (cent ? p * 100 : p); }), farbe: z.farbe, nk: 2, einheit: cent ? 'ct' : '€' }]
      });
    });
    if (ui.diaArt === 'kosten') {
      // wie Excel (Dash1 „Kostenverteilung“): Kosten der Verträge, umgelegt auf das gewählte Kalenderjahr
      const kj = zs.map(z => ({ z, l: R.kalenderjahre(daten.vertraege[z.id]) }));
      const kjJahre = [...new Set(kj.flatMap(x => x.l.map(y => y.j)))].sort();
      if (!ui.kostenJahr || !kjJahre.includes(ui.kostenJahr)) ui.kostenJahr = kjJahre.filter(j => kj.every(x => { const y = x.l.find(q => q.j === j); return !x.l.length || (y && y.tage >= 365); })).pop() || kjJahre[kjJahre.length - 1];
      const st = raster.previousElementSibling;
      st.insertAdjacentHTML('beforeend', `<label class="feld inline">Jahr ${jahresAuswahl('kJahr', ui.kostenJahr, kjJahre)}</label>`);
      $('#kJahr').onchange = ev => { ui.kostenJahr = Number(ev.target.value); ansichtDiagramme(); };
      const teile = kj.map(({ z, l }) => { const y = l.find(q => q.j === ui.kostenJahr); return { name: z.name, wert: y ? y.kosten : 0, tage: y ? y.tage : 0, farbe: z.farbe }; });
      const s = R.summe(teile.map(t => t.wert));
      D.torte(box(), { titel: `Kostenverteilung ${ui.kostenJahr}`, quelle: 'Verträge / Jahresabrechnungen, tagesgenau auf das Kalenderjahr verteilt', teile, einheit: '€' });
      const tab = box(true);
      tab.innerHTML = `<div class="dia-titel">Kosten ${ui.kostenJahr}</div><table class="tabelle"><tbody>${teile.map(t => `<tr><th>${esc(t.name)}</th><td class="zahl">${eur(t.wert)}</td><td><small>${t.tage && t.tage < 365 ? 'nur ' + t.tage + ' Tage abgerechnet' : ''}</small></td></tr>`).join('')}</tbody>
        <tfoot><tr><th>Jahreskosten</th><td class="zahl"><b>${eur(s)}</b></td><td></td></tr><tr><th>Monatskosten</th><td class="zahl">${eur(s / 12)}</td><td></td></tr></tfoot></table>
        <p class="hinweis">Laufende Verträge ohne eingetragene Kosten werden noch nicht mitgerechnet.</p>`;
    }
    if (!raster.children.length) raster.innerHTML = '<p class="hinweis">Bitte mindestens einen Zähler auswählen.</p>';
  }
  const vertragKurz = v => `${(v.versorger || '').slice(0, 5)} ${v.von ? v.von.slice(2, 4) : ''}-${v.bis ? v.bis.slice(2, 4) : ''}`;
  /** Abrechnungszeitraum zweizeilig für die Achse: "09/12 –" / "08/13" */
  const vertragZeit = v => `${v.von ? v.von.slice(5, 7) + '/' + v.von.slice(2, 4) : '?'} –\n${v.bis ? v.bis.slice(5, 7) + '/' + v.bis.slice(2, 4) : 'läuft'}`;

  // ------------------------------------------------------------------ Verträge
  function ansichtVertraege() {
    const zs = verbrauchsZaehler();
    if (!zs.find(z => z.id === ui.vertragZ)) ui.vertragZ = zs[0] && zs[0].id;
    const z = zaehler(ui.vertragZ);
    const liste = daten.vertraege[z.id] = daten.vertraege[z.id] || [];
    const ve = z.vertragEinheit || z.einheit, cent = ve === 'kWh';
    // Spaltengruppen farbig wie bei den anderen Tabellen; „Abrechnung“ in der Farbe des Zählers
    const zf = `--gf:${z.farbe};--gh:color-mix(in srgb, ${z.farbe} 16%, #fff);--gt:color-mix(in srgb, ${z.farbe} 6%, transparent)`;
    const GRP = [['Zeitraum', 'g-bezug', 2], ['Vertrag', 'g-verw', 3], ['Abrechnung', '', 4], ['Auswertung', 'g-einsp', 4]];
    const sp = []; GRP.forEach(([, k, n], gi) => { for (let i = 0; i < n; i++) sp.push(`gz ${k}${i === 0 ? ' gs' : ''}" style="${k ? '' : zf}`); });
    const td = (si, inhaltTd, extra = '') => `<td class="${extra} ${sp[si]}">${inhaltTd}</td>`;
    const zeilen = liste.map((v, i) => {
      const r = R.vertrag(v), laeuft = !Number(v.kosten);
      return `<tr data-i="${i}" class="${laeuft ? 'laeuft' : ''}">
        ${td(0, `<input type="date" data-f="von" value="${esc(v.von || '')}">`)}${td(1, `<input type="date" data-f="bis" value="${esc(v.bis || '')}">`)}
        ${td(2, `<input data-f="versorger" value="${esc(v.versorger || '')}">`)}${td(3, `<input data-f="vertragsnr" value="${esc(v.vertragsnr || '')}" class="kurz">`)}${td(4, `<input data-f="kundennr" value="${esc(v.kundennr || '')}" class="kurz">`)}
        ${td(5, `<input data-f="menge" inputmode="decimal" class="zahl kurz" value="${esc(eingabeWert(v.menge))}">`)}${td(6, `<input data-f="kosten" inputmode="decimal" class="zahl kurz" value="${esc(eingabeWert(v.kosten))}">`)}${td(7, `<input data-f="bonus" inputmode="decimal" class="zahl kurz" value="${esc(eingabeWert(v.bonus))}">`)}
        ${td(8, laeuft ? '<span class="laeuft-text">noch nicht abgerechnet</span>' : eur(r.gesamt), 'zahl stark')}${td(9, r.preis === null || laeuft ? '–' : cent ? fmt(r.preis * 100, 2) : fmt(r.preis, 2), 'zahl')}${td(10, r.tage, 'zahl')}${td(11, laeuft ? '–' : fmt(r.jeTagMenge, 2), 'zahl')}${td(12, laeuft ? '–' : eur(r.jeTagKosten), 'zahl')}
        <td class="gs"><button class="mini weg" title="Vertrag löschen">✕</button></td></tr>`;
    }).reverse().join('');   // neueste Verträge oben (data-i bleibt der Platz in der gespeicherten Liste)
    const kj = R.kalenderjahre(liste);
    const kopf2 = ['von', 'bis', 'Versorger', 'Vertragsnr.', 'Kundennr.', esc(ve), 'Kosten €', 'Bonus €', 'Gesamt €', cent ? 'ct/kWh' : '€/' + esc(ve), 'Tage', esc(ve) + '/Tag', '€/Tag']
      .map((t, si) => `<th class="${si >= 5 && si !== 2 ? 'zahl ' : ''}${sp[si]}">${t}</th>`).join('');
    let s0 = 0;
    const kopf1 = GRP.map(([t, , n]) => { const h = `<th colspan="${n}" class="gk ${sp[s0]}">${t}</th>`; s0 += n; return h; }).join('');
    inhalt.innerHTML = `<section>
      <h1>Verträge</h1>
      <div class="umschalter">${zs.map(x => `<button data-z="${x.id}" class="${x.id === z.id ? 'an' : ''}" style="--farbe:${x.farbe}">${esc(x.name)}</button>`).join('')}</div>
      <div class="tabellenrahmen rollen" id="vTab1"><table class="tabelle eingabe grp vertraege"><thead><tr>${kopf1}<th class="gs"></th></tr><tr>${kopf2}<th class="gs"></th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>
      <div id="vPruefung"></div>
      <div class="knopfreihe"><button class="knopf" id="vNeu">Neuer Vertrag</button><button class="knopf haupt" id="vSpeichern">Speichern</button></div>
      <h2>Umgerechnet auf Kalenderjahre</h2>
      <div class="tabellenrahmen schmal-links rollen" id="vTab2"><table class="tabelle grp"><thead><tr><th>Jahr</th><th class="zahl gz gs" style="${zf}">${esc(ve)}</th><th class="zahl gz" style="${zf}">Kosten €</th><th class="zahl gz" style="${zf}">Tage erfasst</th></tr></thead>
      <tbody>${kj.slice().reverse().map(x => `<tr><th>${x.j}</th><td class="zahl gz gs" style="${zf}">${fmt(x.menge)}</td><td class="zahl gz stark" style="${zf}">${eur(x.kosten)}</td><td class="zahl gz" style="${zf}">${x.tage < 365 ? `<span class="laeuft-text">${x.tage}</span>` : x.tage}</td></tr>`).join('')}</tbody></table></div>
      <p class="hinweis">Kalenderjahre: Jede Abrechnung wird tagesgenau auf die Jahre verteilt; noch nicht abgerechnete Verträge zählen nicht mit. Weniger als 365 Tage sind orange markiert.</p>
    </section>`;
    inhalt.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => { ui.vertragZ = b.dataset.z; ansichtVertraege(); }; });
    const uebernehmen = () => {
      let ok = true;
      inhalt.querySelectorAll('tbody tr[data-i]').forEach(tr => {
        const v = liste[Number(tr.dataset.i)];
        tr.querySelectorAll('[data-f]').forEach(inp => {
          const f = inp.dataset.f;
          if (['menge', 'kosten', 'bonus'].includes(f)) { const n = zahlLesen(inp.value); if (Number.isNaN(n)) { ok = false; inp.classList.add('fehler'); } else v[f] = n; }
          else v[f] = inp.value.trim();
        });
      });
      return ok;
    };
    inhalt.querySelectorAll('.weg').forEach(b => {
      b.onclick = () => {
        const i = Number(b.closest('tr').dataset.i); uebernehmen();
        const v = liste[i];
        const text = `${z.name}-Vertrag „${v.versorger || 'ohne Versorger'}“ (${v.von ? datumText(v.von) : '?'} – ${v.bis ? datumText(v.bis) : '?'}) löschen?\n\nEndgültig gelöscht wird er erst mit „Speichern“.`;
        if (confirm(text)) { liste.splice(i, 1); ansichtVertraege(); }
      };
    });
    $('#vNeu').onclick = () => {
      uebernehmen();
      const l = R.letzterVertrag(liste);
      const von = l && l.bis ? new Date(Date.parse(l.bis) + 864e5).toISOString().slice(0, 10) : heute();
      const bis = new Date(new Date(von).setFullYear(new Date(von).getFullYear() + 1) - 864e5).toISOString().slice(0, 10);
      liste.push({ von, bis, versorger: l ? l.versorger : '', vertragsnr: l ? l.vertragsnr : '', kundennr: l ? l.kundennr : '', menge: null, kosten: null, bonus: null });
      ansichtVertraege();
      $('#vTab1').scrollTop = 0;   // neue Zeile steht oben – gleich sichtbar machen
    };
    // Zeiträume prüfen: von/bis vorhanden, bis nicht vor von, keine Überschneidung; Lücken nur als Hinweis
    const pruefen = () => {
      const tag = d => Date.parse(d + 'T00:00:00Z') / 864e5;
      const name = v => `${v.versorger || 'ohne Versorger'} (${datumText(v.von)} – ${datumText(v.bis)})`;
      const fehler = [], hinweise = [], rot = new Set(), gelb = new Set();
      liste.forEach((v, i) => {
        if (!v.von || !v.bis) { fehler.push(`${v.versorger || 'Ein Vertrag'}: Bitte „von“ und „bis“ eintragen.`); rot.add(i); }
        else if (v.bis < v.von) { fehler.push(`${name(v)}: „bis“ liegt vor „von“.`); rot.add(i); }
      });
      const ok = liste.map((v, i) => ({ v, i })).filter(x => x.v.von && x.v.bis && x.v.bis >= x.v.von).sort((a, b) => a.v.von.localeCompare(b.v.von));
      for (let a = 0; a < ok.length; a++) for (let b = a + 1; b < ok.length; b++) {
        if (ok[b].v.von <= ok[a].v.bis) { fehler.push(`${name(ok[a].v)} und ${name(ok[b].v)} überschneiden sich.`); rot.add(ok[a].i); rot.add(ok[b].i); }
      }
      for (let a = 0; a + 1 < ok.length; a++) {
        const luecke = tag(ok[a + 1].v.von) - tag(ok[a].v.bis) - 1;
        if (luecke > 0 && ok[a + 1].v.von > ok[a].v.bis) { hinweise.push(`Lücke von ${luecke} Tag${luecke === 1 ? '' : 'en'} zwischen ${name(ok[a].v)} und ${name(ok[a + 1].v)}.`); gelb.add(ok[a + 1].i); }
      }
      inhalt.querySelectorAll('tbody tr[data-i]').forEach(tr => { const i = Number(tr.dataset.i); tr.classList.toggle('zeile-fehler', rot.has(i)); tr.classList.toggle('zeile-luecke', !rot.has(i) && gelb.has(i)); });
      $('#vPruefung').innerHTML = (fehler.length ? `<div class="pruef fehler"><b>Bitte korrigieren – so wird nicht gespeichert:</b><ul>${fehler.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '')
        + (hinweise.length ? `<div class="pruef luecke"><b>Hinweis:</b><ul>${hinweise.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '');
      return !fehler.length;
    };
    $('#vSpeichern').onclick = async () => {
      if (!uebernehmen()) return melden('Bitte die rot markierten Zahlen prüfen.', 'fehler');
      if (!pruefen()) return melden('Die Zeiträume überschneiden sich oder sind unvollständig – bitte prüfen.', 'fehler');
      liste.sort((a, b) => (a.von || '').localeCompare(b.von || ''));
      if (await speichern('Verträge gespeichert.')) ansichtVertraege();
    };
    // Fenster aufteilen: beide Tabellen scrollen in sich, zusammen genau bis zum unteren Fensterrand
    const aufteilen = () => {
      const t1 = $('#vTab1'), t2 = $('#vTab2'); if (!t1 || !t2) return;
      t1.style.maxHeight = t2.style.maxHeight = '';
      // zweite Kopfzeile unter der ersten festhalten
      const k1 = t1.querySelector('thead tr'), h1 = k1 ? k1.getBoundingClientRect().height : 0;
      t1.querySelectorAll('thead tr:nth-child(2) th').forEach(th => { th.style.top = h1 + 'px'; });
      if (window.innerWidth <= 700) return;
      const oben = t1.getBoundingClientRect().top + window.scrollY;
      const ende = inhalt.querySelector('section').getBoundingClientRect().bottom + window.scrollY;
      const h1t = t1.scrollHeight, h2t = t2.scrollHeight;
      const fest = (ende - oben) - h1t - h2t;                      // Knöpfe, Überschrift, Hinweise
      const frei = Math.max(320, window.innerHeight - oben - fest - 20);
      let a = frei / 2, b = frei / 2;
      if (h2t < b) { a += b - h2t; b = h2t; } else if (h1t < a) { b += a - h1t; a = h1t; }   // ungenutzten Platz der anderen geben
      t1.style.maxHeight = Math.round(a) + 'px'; t2.style.maxHeight = Math.round(b) + 'px';
      // Rest (Ränder, Abstände) nachmessen und gleichmäßig abziehen, damit die Seite selbst nicht scrollt
      const ueber = document.documentElement.scrollHeight - window.innerHeight;
      if (ueber > 0 && a + b - ueber >= 320) {
        const weg = ueber + 2;   // kleine Reserve gegen Rundung
        if (t1.clientHeight >= a - 1) a -= weg / 2; else b -= weg / 2;
        if (t2.clientHeight >= b - 1) b -= weg / 2; else a -= weg / 2;
        t1.style.maxHeight = Math.round(a) + 'px'; t2.style.maxHeight = Math.round(b) + 'px';
      }
    };
    inhalt.querySelectorAll('tbody input').forEach(i => { i.onchange = () => { uebernehmen(); pruefen(); aufteilen(); }; });
    pruefen();
    aufteilen();
    window.onresize = () => { clearTimeout(ui.vNeu); ui.vNeu = setTimeout(() => { if (ansicht() === 'vertraege') aufteilen(); }, 150); };
  }

  // ------------------------------------------------------------------ Photovoltaik: Tabelle
  const PV_FELDER = {   // Gruppe → Felder (Bezeichnung, Einheit, Einstellung)
    erhalt: { titel: 'Strombezug des Hauses', felder: [['ausPV', 'aus PV', 'kWh'], ['ausSpeicher', 'aus Speicher', 'kWh', 'speicher'], ['ausNetz', 'aus dem Netz', 'kWh']] },
    vergabe: { titel: 'Verwendung', felder: [['verbrauch', 'Verbrauch', 'kWh'], ['inSpeicher', 'in Speicher', 'kWh', 'speicher'], ['insNetz', 'ins Netz', 'kWh']] },
    wp: { nur: 'waermepumpe', titel: 'Wärmepumpe', felder: [['wpVerbrauch', 'Verbrauch WP', 'kWh'], ['wpWaerme', 'erzeugte Wärme', 'kWh'], ['altHeizVerbrauch', 'Verbrauch alte Heizung', 'kWh'], ['altHeizPreis', 'Preis alte Heizung', '€/kWh'], ['wirkungsgrad', 'Wirkungsgrad', '']] },
    auto: { nur: 'eauto', titel: 'Auto', felder: [['autoZuhause', 'zu Hause geladen', 'kWh'], ['autoLadesaeule', 'an Ladesäule', 'kWh'], ['kmStand', 'Kilometerstand', 'km'], ['dieselVerbrauch', 'Vergleich Diesel', 'l/100 km']] },
    kosten: { titel: 'Kosten und Preise', felder: [['kostenAnlage', 'Zahlung für die Anlage', '€'], ['kostenNetz', 'Kosten Netzbezug', '€'], ['kostenLadesaeule', 'Kosten Ladesäule', '€', 'eauto'], ['arbeitspreis', 'Strom-Arbeitspreis', '€/kWh'], ['grundpreis', 'Strom-Grundpreis', '€/Monat'], ['dieselpreis', 'Dieselpreis', '€/l', 'eauto'], ['einspeiseverguetung', 'Einspeisevergütung', '€'], ['einspeiseCent', 'Einspeisevergütung', 'ct/kWh']] }
  };
  const feldAn = f => !f[3] || E()[f[3]];
  const gruppeAn = g => !g.nur || E()[g.nur];

  function ansichtPV() {
    const v = R.pvVerlauf(daten);
    const js = [...new Set(v.map(x => x.j))];
    if (!js.length) js.push(new Date().getFullYear());
    if (!ui.pvJahr || !js.includes(ui.pvJahr)) ui.pvJahr = js[js.length - 1];
    const e = E(), j = ui.pvJahr;
    const sp = [   // Spalten der Monatstabelle
      ['Bezug', [['ausPV', 'aus PV'], ...(e.speicher ? [['ausSpeicher', 'aus Speicher']] : []), ['ausNetz', 'aus Netz']]],
      ['Verwendung', [['verbrauch', 'Verbrauch'], ...(e.speicher ? [['inSpeicher', 'in Speicher']] : []), ['insNetz', 'ins Netz'], ['r.autarkie', 'Autarkie']]],
      ...(e.waermepumpe ? [['Wärmepumpe', [['wpVerbrauch', 'Verbrauch'], ['wpWaerme', 'Wärme'], ['altHeizVerbrauch', 'alte Heiz.']]]] : []),
      ...(e.eauto ? [['Auto', [['r.autoGesamt', 'geladen'], ['autoZuhause', 'zu Hause'], ['autoLadesaeule', 'Ladesäule'], ['r.gefKm', 'km'], ['r.vb100', 'kWh/100km'], ['dieselpreis', 'Diesel €/l']]]] : []),
      ['Kosten €', [['kostenAnlage', 'Anlage'], ['kostenNetz', 'Netz'], ...(e.eauto ? [['kostenLadesaeule', 'Ladesäule']] : [])]],
      ['Einsparung €', [['r.eHaus', 'Haus'], ...(e.waermepumpe ? [['r.eWP', 'WP']] : []), ...(e.eauto ? [['r.eAuto', 'Auto']] : []), ['r.eEinsp', 'Einsp.V.'], ['r.eGesamt', 'Gesamt'], ['ergebnis', 'Ergebnis']]]
    ];
    // Dieselpreis: in den Summenzeilen der Durchschnitt der Monate mit Preis (nicht die Summe)
    const dieselMittel = jahr => {
      const w = Object.keys(daten.pv).filter(k => k.startsWith(jahr + '-')).map(k => Number(daten.pv[k].dieselpreis)).filter(x => x > 0);
      return w.length ? w.reduce((s, x) => s + x, 0) / w.length : null;
    };
    const wert = (x, f) => {
      if (f === 'dieselpreis') return fmt('diesel' in x ? x.diesel : Number(x.e.dieselpreis) > 0 ? Number(x.e.dieselpreis) : null, 3);
      const n = f.startsWith('r.') ? x.r[f.slice(2)] : f === 'ergebnis' ? x.ergebnis : x.e[f];
      if (f === 'r.autarkie') return pz(n);
      if (f.startsWith('r.e') || f === 'ergebnis' || f.startsWith('kosten')) return fmt(n, 2);
      if (f === 'r.vb100') return fmt(n, 1);
      return fmt(n, 1, 0);
    };
    // Spaltengruppen wie in Excel optisch trennen: eigene Farbe je Gruppe, kräftige Linie davor
    const GR = { 'Bezug': 'bezug', 'Verwendung': 'verw', 'Wärmepumpe': 'wp', 'Auto': 'auto', 'Kosten €': 'kosten', 'Einsparung €': 'einsp' };
    const kl = (t, i, f) => `gz g-${GR[t]}${i === 0 ? ' gs' : ''}${f === 'r.eGesamt' || f === 'ergebnis' ? ' stark' : ''}`;
    const zellen = (x, neg) => sp.map(([t, l]) => l.map(([f], i) => `<td class="zahl ${kl(t, i, f)} ${neg && f === 'ergebnis' && x.ergebnis < 0 ? 'neg' : ''}">${f === 'ergebnis' ? fmt(x.ergebnis, 2) : wert(x, f)}</td>`).join('')).join('');
    const kopf1 = sp.map(([t, l]) => `<th colspan="${l.length}" class="gk ${kl(t, 0)}">${t}</th>`).join('');
    const kopf2 = sp.map(([t, l]) => l.map(([f, tt], i) => `<th class="zahl ${kl(t, i, f)}">${tt}</th>`).join('')).join('');
    const ms = v.filter(x => x.j === j);
    const zeilen = R.MONATE.map((mn, i) => {
      const k = R.schluessel(j, i + 1), x = ms.find(y => y.k === k);
      return `<tr><th><a href="#pvmonat?m=${k}">${mn}</a></th>${x ? zellen(x, true) : `<td colspan="${sp.reduce((s, [, l]) => s + l.length, 0)}" class="leer gs"><a href="#pvmonat?m=${k}">erfassen</a></td>`}</tr>`;
    }).join('');
    const sj = R.pvJahr(v, j);
    const summe = ms.length ? `<tr><th>Gesamt ${j}</th>${zellen({ e: sj.e, r: sj.r, ergebnis: sj.ergebnis, diesel: dieselMittel(j) }, true)}</tr>` : '';
    const jahrZeilen = js.map(x => { const s = R.pvJahr(v, x); return `<tr><th><a href="#" data-j="${x}">${x}</a></th>${zellen({ e: s.e, r: s.r, ergebnis: s.ergebnis, diesel: dieselMittel(x) }, true)}</tr>`; }).join('');
    const a = R.amortisation(v);
    inhalt.innerHTML = `<section>
      <div class="kopfzeile"><h1>Photovoltaik ${jahresAuswahl('pJahr', j, js)}</h1><div class="knopfreihe"><a class="knopf" href="#referenz?j=${j}">Referenzwerte ${j}</a>${AU() && S.aktiv().quelle === 'onedrive' ? `<a class="knopf" href="#senec">${A().name}-Werte übernehmen …</a>` : ''}<a class="knopf haupt" href="#pvmonat?m=${vorschlagMonat()}">Monat erfassen</a></div></div>
      ${referenzHinweis()}
      <div class="kacheln">
        <div class="kachel" style="--farbe:${F.ergebnis}"><div class="k-titel">Amortisierung in</div><div class="k-wert">${R.dauerText(a.rest)}</div><div class="k-unter">${a.ab ? 'voraussichtlich ' + monatText(a.ab) : ''}</div></div>
        <div class="kachel" style="--farbe:${F.ergebnis}"><div class="k-titel">Gesamtzeit</div><div class="k-wert">${R.dauerText(a.gesamt)}</div><div class="k-unter">Ø Einsparung ${a.mittel ? eur(a.mittel) : '–'} je Monat (${a.monate} Monate)</div></div>
        <div class="kachel" style="--farbe:${F.anlage}"><div class="k-titel">Anlage / eingespart</div><div class="k-wert">${eur(a.einsparung)}</div><div class="k-unter">von ${eur(a.kosten)}</div></div>
      </div>
      <h2>Monate ${j}</h2>
      <div class="tabellenrahmen" id="pvMon"><table class="tabelle pv grp"><thead><tr><th></th>${kopf1}</tr><tr><th>Monat</th>${kopf2}</tr></thead><tbody>${zeilen}</tbody><tfoot>${summe}</tfoot></table></div>
      <h2>Alle Jahre</h2>
      <div class="tabellenrahmen" id="pvJahre"><table class="tabelle pv grp"><thead><tr><th></th>${kopf1}</tr><tr><th>Jahr</th>${kopf2}</tr></thead><tbody>${jahrZeilen}</tbody></table></div>
      <p class="hinweis">So wird die Einsparung gerechnet: Haus = (Verbrauch − Auto zu Hause) × Arbeitspreis + Grundpreis − anteilige Netzkosten; Wärmepumpe = alte Heizung × Wirkungsgrad × Preis − anteilige Netzkosten; Auto = gefahrene km × Diesel-l/100 km × Dieselpreis − anteilige Netzkosten − Ladesäule; dazu die Einspeisevergütung.</p>
      ${e.wallbox || e.eauto ? wallboxVergleich() : ''}
    </section>`;
    $('#pJahr').onchange = ev => { ui.pvJahr = Number(ev.target.value); ansichtPV(); };
    inhalt.querySelectorAll('[data-j]').forEach(x => { x.onclick = ev => { ev.preventDefault(); ui.pvJahr = Number(x.dataset.j); ansichtPV(); }; });
    const ausrichten = () => {
      // Monate und Alle Jahre: gleiche Spaltenbreiten, damit die Spalten genau übereinanderstehen
      const ts = ['#pvMon table', '#pvJahre table'].map(s => inhalt.querySelector(s)).filter(Boolean);
      // natürliche Breiten messen (Tabelle nicht auf 100 % gestreckt), dann auf die volle Breite verteilen
      ts.forEach(t => { const cg = t.querySelector('colgroup'); if (cg) cg.remove(); t.style.tableLayout = ''; t.style.width = 'auto'; });
      if (ts.length !== 2) ts.forEach(t => { t.style.width = ''; });
      if (ts.length === 2) {
        const b = ts.map(t => [...t.querySelectorAll('thead tr:nth-child(2) th')].map(th => th.getBoundingClientRect().width));
        const w = b[0].map((x, i) => Math.max(x, b[1][i] || 0) + 6);   // etwas Reserve (Ränder der Spaltengruppen, Rundung)
        const summe = w.reduce((s, x) => s + x, 0), passt = summe <= ts[0].parentElement.clientWidth + 1;
        ts.forEach(t => {
          const cg = document.createElement('colgroup');
          cg.innerHTML = w.map(x => `<col style="width:${passt ? (x / summe * 100).toFixed(3) + '%' : Math.ceil(x) + 'px'}">`).join('');
          t.prepend(cg); t.style.tableLayout = 'fixed';
          t.style.width = passt ? '' : Math.ceil(summe) + 'px';
        });
      }
      // Wallbox-Vergleich in sich scrollbar bis zum unteren Fensterrand, damit die Seite selbst nicht scrollen muss
      const wb = $('#pvWb');
      if (wb) {
        wb.style.maxHeight = '';
        if (window.innerWidth > 700) wb.style.maxHeight = Math.max(120, window.innerHeight - (wb.getBoundingClientRect().top + window.scrollY) - 18) + 'px';
      }
    };
    ausrichten();
    window.onresize = () => { clearTimeout(ui.pNeu); ui.pNeu = setTimeout(() => { if (ansicht() === 'pv') ausrichten(); }, 150); };
  }

  // ------------------------------------------------------------------ Referenzwerte je Jahr
  // Werte, die man ohne PV/Wärmepumpe/E-Auto bezahlt hätte – Grundlage der Einsparung und Amortisation.
  const REF_JAHR = [   // Feld, Bezeichnung, Einheit, Erklärung, nur bei Einstellung
    ['arbeitspreis', 'Strom-Arbeitspreis', '€/kWh', 'Was Strom auf dem öffentlichen Markt kostet (z. B. Check24-Vergleich).'],
    ['grundpreis', 'Strom-Grundpreis', '€/Monat', 'Grundpreis eines üblichen Stromtarifs.'],
    ['einspeiseCent', 'Einspeisevergütung', 'ct/kWh', 'Vergütung je eingespeister kWh laut Vertrag.'],
    ['altHeizPreis', 'Preis der alten Heizung', '€/kWh', 'Was die Wärme mit der früheren Heizung (z. B. Gas-Zentralheizung) je kWh kosten würde.', 'waermepumpe'],
    ['wirkungsgrad', 'Wirkungsgrad der alten Heizung', '', '1 = Vergleichsverbrauch wird unverändert übernommen.', 'waermepumpe'],
    ['dieselVerbrauch', 'Verbrauch des Vergleichsautos', 'l/100 km', 'Diesel, den ein vergleichbares Auto bräuchte.', 'eauto']
  ];
  const refFeldAn = f => !f[4] || E()[f[4]];
  const refJahr = j => (daten.referenz || {})[j] || null;
  /** Referenzwerte für einen Monat als Feldwerte (nur gesetzte) */
  function refWerte(j, m) {
    const r = refJahr(j); if (!r) return {};
    const w = {};
    REF_JAHR.forEach(([f]) => { if (typeof r[f] === 'number') w[f] = r[f]; });
    if (E().waermepumpe && Array.isArray(r.altHeizVerbrauch) && typeof r.altHeizVerbrauch[m - 1] === 'number') w.altHeizVerbrauch = r.altHeizVerbrauch[m - 1];
    return w;
  }
  /** Für ältere Datenbestände: Referenzwerte aus den erfassten PV-Monaten ableiten (letzter Wert des Jahres) */
  function referenzAbleiten() {
    if (daten.referenz) return;
    daten.referenz = {};
    Object.keys(daten.pv).sort().forEach(k => {
      const { j, m } = R.teile(k), e = daten.pv[k];
      const r = daten.referenz[j] = daten.referenz[j] || {};
      REF_JAHR.forEach(([f]) => { if (typeof e[f] === 'number' && (e[f] !== 0 || r[f] === undefined)) r[f] = e[f]; });
      if (typeof e.altHeizVerbrauch === 'number' && e.altHeizVerbrauch) { r.altHeizVerbrauch = r.altHeizVerbrauch || Array(12).fill(null); r.altHeizVerbrauch[m - 1] = e.altHeizVerbrauch; }
    });
  }
  /** Fehlen für das laufende Jahr die Referenzwerte? (wie Excel beim Öffnen der Datei) */
  function referenzFehlt() {
    if (!E().pv) return null;
    const j = new Date().getFullYear(), r = refJahr(j);
    return !r || REF_JAHR.filter(refFeldAn).some(([f]) => typeof r[f] !== 'number') ? j : null;
  }

  function referenzHinweis() {
    const j = referenzFehlt();
    return j ? `<div class="banner">Die Referenzwerte für ${j} fehlen noch – ohne sie stimmt die Amortisation nicht. <a class="knopf haupt" href="#referenz?j=${j}">Jetzt eintragen</a></div>` : '';
  }

  function ansichtReferenz() {
    const j = Number(param('j')) || new Date().getFullYear();
    const r = refJahr(j) || {}, v = refJahr(j - 1) || {};
    const wp = E().waermepumpe;
    const neu = !refJahr(j);
    const wert = f => (typeof r[f] === 'number' ? r[f] : (neu ? v[f] : undefined));
    const monatsWert = i => { const a = r.altHeizVerbrauch || (neu ? v.altHeizVerbrauch : null); return a ? a[i] : null; };
    const jahre = [...new Set([...Object.keys(daten.referenz || {}).map(Number), ...Object.keys(daten.pv).map(k => R.teile(k).j), new Date().getFullYear(), new Date().getFullYear() + 1])].sort();
    const monateDa = Object.keys(daten.pv).filter(k => R.teile(k).j === j).length;
    const plz = E().plz;
    inhalt.innerHTML = `<section class="mittel">
      <h1>Referenzwerte ${jahresAuswahl('rJahr', j, jahre)}</h1>
      <p class="hinweis">Mit diesen Werten wird gerechnet, was ohne Photovoltaik${wp ? ', Wärmepumpe' : ''}${E().eauto ? ', E-Auto' : ''} bezahlt worden wäre. Am Jahresanfang einmal eintragen.
        ${neu ? `<b>Für ${j} sind noch keine Werte gespeichert – vorgeschlagen sind die Werte von ${j - 1}.</b>` : ''}</p>
      <fieldset class="gruppe"><legend>Werte für ${j}</legend>
        ${REF_JAHR.filter(refFeldAn).map(([f, t, ein, hilfe]) => `<label class="feld ref-feld"><span>${t}<small>${hilfe}</small></span>
          <span class="mit-einheit"><input inputmode="decimal" data-r="${f}" value="${esc(eingabeWert(wert(f)))}"><i>${esc(ein)}</i></span>
          <span class="vorjahr">${typeof v[f] === 'number' ? `Vorjahr: ${fmt(v[f], 4, 0)}` : ''}</span></label>`).join('')}
        ${plz ? `<div class="knopfreihe"><button class="knopf" id="rCheck">Strompreise bei Check24 vergleichen</button><span class="hinweis">mit dem Hausverbrauch ${j - 1} (ohne Wärmepumpe und Auto)</span></div>` : '<p class="hinweis">Tipp: Mit Postleitzahl und Ort in den Einstellungen öffnet hier ein Knopf den Check24-Stromvergleich.</p>'}
      </fieldset>
      ${wp ? `<fieldset class="gruppe"><legend>Heizverbrauch zum Vergleich (je Monat, kWh)</legend>
        <p class="hinweis">Verbrauch der früheren Zentralheizung – oder eines vergleichbaren Hauses (z. B. Nachbar) im Vorjahr. Daraus wird die Einsparung der Wärmepumpe berechnet.</p>
        <div class="monatsraster">${R.MONATE.map((mn, i) => `<label class="feld"><span>${mn}</span><input inputmode="decimal" data-hm="${i}" value="${esc(eingabeWert(monatsWert(i)))}"></label>`).join('')}</div>
        <div class="knopfreihe"><span class="hinweis" id="rHSumme"></span>${v.altHeizVerbrauch ? '<button class="knopf" id="rHVorjahr">Werte vom Vorjahr übernehmen</button>' : ''}</div>
      </fieldset>` : ''}
      <div class="knopfreihe"><button class="knopf haupt gross" id="rSpeichern">Speichern</button><a class="knopf" href="#pv">Zur Photovoltaik</a></div>
      ${monateDa ? `<p class="hinweis">Beim Speichern werden die Werte in alle ${monateDa} bereits erfassten Monate von ${j} übernommen.</p>` : ''}
    </section>`;
    $('#rJahr').onchange = ev => { location.hash = '#referenz?j=' + ev.target.value; };
    const summe = () => { if (!$('#rHSumme')) return; const s = [...inhalt.querySelectorAll('[data-hm]')].map(i => zahlLesen(i.value)).filter(x => x !== null && !Number.isNaN(x)); $('#rHSumme').textContent = `Summe: ${fmt(R.summe(s))} kWh`; };
    inhalt.querySelectorAll('[data-hm]').forEach(i => { i.oninput = summe; }); summe();
    if ($('#rHVorjahr')) $('#rHVorjahr').onclick = () => { inhalt.querySelectorAll('[data-hm]').forEach(i => { i.value = eingabeWert(v.altHeizVerbrauch[Number(i.dataset.hm)]); }); summe(); };
    if ($('#rCheck')) $('#rCheck').onclick = () => {
      const s = R.pvJahr(R.pvVerlauf(daten), j - 1);
      const vb = Math.round(s.e.verbrauch - s.e.wpVerbrauch - s.e.autoZuhause);
      window.open('https://energie.check24.de/ergebnis/strom/?' + new URLSearchParams({ totalconsumption: vb, zipcode: plz, city: E().ort || '', pid: 24 }), '_blank', 'noopener');
    };
    $('#rSpeichern').onclick = async () => {
      const neuR = {}; let ok = true;
      inhalt.querySelectorAll('[data-r]').forEach(i => { const n = zahlLesen(i.value); i.classList.toggle('fehler', n === null || Number.isNaN(n)); if (n === null || Number.isNaN(n)) ok = false; else neuR[i.dataset.r] = n; });
      if (!ok) return melden('Bitte alle Werte ausfüllen (alle sind Pflicht).', 'fehler');
      // nicht angezeigte Felder (abgeschaltete Ausstattung) behalten
      Object.keys(r).forEach(f => { if (!(f in neuR) && f !== 'altHeizVerbrauch') neuR[f] = r[f]; });
      if (wp) {
        const a = [...inhalt.querySelectorAll('[data-hm]')].map(i => zahlLesen(i.value));
        if (a.some(x => Number.isNaN(x))) return melden('Bitte beim Heizverbrauch nur Zahlen eingeben.', 'fehler');
        neuR.altHeizVerbrauch = a;
      } else if (r.altHeizVerbrauch) neuR.altHeizVerbrauch = r.altHeizVerbrauch;
      daten.referenz = daten.referenz || {};
      daten.referenz[j] = neuR;
      // In die erfassten Monate des Jahres übernehmen; berechnete Netzkosten mit dem neuen Preis neu rechnen
      Object.keys(daten.pv).filter(k => R.teile(k).j === j).forEach(k => {
        const e = daten.pv[k];
        const vorher = e.ausNetz !== undefined && e.arbeitspreis !== undefined && e.grundpreis !== undefined ? Math.round((e.ausNetz * e.arbeitspreis + e.grundpreis) * 100) / 100 : null;
        const berechnet = !e.netzkostenHaendisch && (e.kostenNetz === undefined || (vorher !== null && Math.abs(vorher - e.kostenNetz) <= 0.011));
        Object.assign(e, refWerte(j, R.teile(k).m));
        if (berechnet && e.ausNetz !== undefined) e.kostenNetz = Math.round((e.ausNetz * e.arbeitspreis + e.grundpreis) * 100) / 100;
      });
      if (await speichern(`Referenzwerte ${j} gespeichert.`)) location.hash = '#pv';
    };
  }

  // ------------------------------------------------------------------ Photovoltaik: Monat erfassen
  function ansichtPVMonat() {
    const k = param('m') || vorschlagMonat();
    const vorhanden = !!daten.pv[k];
    const alt = daten.pv[k] || {};
    // Vorgaben aus dem letzten erfassten Monat (Preise, Wirkungsgrad …)
    const vorher = Object.keys(daten.pv).filter(x => x < k).sort().pop();
    const pv = vorher ? daten.pv[vorher] : {};
    const vorjahr = daten.pv[R.verschieben(k, -12)] || {};   // Referenzwert alte Heizung: gleicher Monat im Vorjahr
    const vorgabe = { wirkungsgrad: 1, dieselVerbrauch: pv.dieselVerbrauch || 8, einspeiseCent: pv.einspeiseCent || 8, arbeitspreis: pv.arbeitspreis, grundpreis: pv.grundpreis, altHeizPreis: pv.altHeizPreis,
      ...(E().eauto && dieselADAC && typeof dieselADAC[k] === 'number' ? { dieselpreis: dieselADAC[k] } : {}),   // Monatsdurchschnitt laut ADAC
      ...(E().waermepumpe && vorjahr.altHeizVerbrauch ? { altHeizVerbrauch: vorjahr.altHeizVerbrauch } : {}) };
    // Referenzwerte des Jahres haben Vorrang (wie in Excel: im Monatsformular gesperrt)
    const { j: kj, m: km } = R.teile(k);
    const ref = refWerte(kj, km);
    const e = { ...vorgabe, ...alt, ...ref };
    const opt = []; for (let i = -24; i <= 1; i++) opt.push(R.verschieben(vorschlagMonat(), i));
    if (!opt.includes(k)) opt.unshift(k);
    const gruppen = Object.entries(PV_FELDER).filter(([, g]) => gruppeAn(g)).map(([gk, g]) => `
      <fieldset class="gruppe farbig g-${{ erhalt: 'bezug', vergabe: 'verw', wp: 'wp', auto: 'auto', kosten: 'kosten' }[gk]}"><legend>${g.titel}</legend>
        ${g.felder.filter(feldAn).map(([f, t, ein]) => `<label class="feld"><span>${t}${f === 'kostenNetz' ? ' <small id="nkArt"></small>' : ''}${f in ref ? ` <a class="refhinweis" href="#referenz?j=${kj}" title="Referenzwert ${kj} – hier ändern">Referenz</a>` : ''}</span><span class="mit-einheit"><input inputmode="decimal" data-f="${f}" value="${esc(eingabeWert(e[f]))}" ${f in ref ? 'readonly class="ref"' : ''}><i>${esc(ein)}</i></span></label>`).join('')}
        ${gk === 'vergabe' ? '<div class="ergebniszeile" id="pvAut"></div>' : ''}
        ${gk === 'auto' ? '<div class="ergebniszeile" id="pvKm"></div>' : ''}
      </fieldset>`).join('');
    inhalt.innerHTML = `<section class="mittel">
      <h1>PV-Werte erfassen</h1>
      <label class="feld">Monat<select id="pvM">${opt.map(x => `<option value="${x}" ${x === k ? 'selected' : ''}>${monatText(x)}${daten.pv[x] ? ' ✓' : ''}</option>`).join('')}</select></label>
      ${E().wallbox ? '<p class="hinweis">„Zu Hause geladen“ wird beim Ablesen aus dem Wallbox-Zähler vorgeschlagen.</p>' : ''}
      <div class="gruppen">${gruppen}</div>
      <label class="feld">Bemerkung<textarea id="pvBem" rows="2">${esc(alt.bemerkung || '')}</textarea></label>
      <div class="ergebnisbox" id="pvErg"></div>
      <div class="knopfreihe"><button class="knopf haupt gross" id="pvSp">Speichern</button>${vorhanden ? '<button class="knopf gefahr" id="pvWeg">Monat löschen</button>' : ''}<a class="knopf" href="#pv">Zur Übersicht</a></div>
    </section>`;
    $('#pvM').onchange = ev => { location.hash = '#pvmonat?m=' + ev.target.value; };
    // Gespeicherte Netzkosten, die nicht zur Formel passen, gelten als von Hand eingetragen und werden nicht überschrieben
    const formel = alt.ausNetz !== undefined && alt.arbeitspreis !== undefined && alt.grundpreis !== undefined ? Math.round((alt.ausNetz * alt.arbeitspreis + alt.grundpreis) * 100) / 100 : null;
    let netzHaendisch = !!alt.netzkostenHaendisch || (alt.kostenNetz !== undefined && formel !== null && Math.abs(formel - alt.kostenNetz) > 0.011);
    const lesen = () => {
      const x = {}; let ok = true;
      inhalt.querySelectorAll('[data-f]').forEach(i => { const n = zahlLesen(i.value); i.classList.toggle('fehler', Number.isNaN(n)); if (Number.isNaN(n)) ok = false; else if (n !== null) x[i.dataset.f] = n; });
      return ok ? x : null;
    };
    const rechnen = (quelle) => {
      // Netzkosten = Netzbezug × Arbeitspreis + Grundpreis (wie im Excel-Formular), solange nicht von Hand eingetragen
      if (quelle && quelle.dataset.f === 'kostenNetz') netzHaendisch = quelle.value.trim() !== '';
      const x = lesen() || {};
      const nk = inhalt.querySelector('[data-f=kostenNetz]');
      if (!netzHaendisch && nk && x.ausNetz !== undefined && x.arbeitspreis !== undefined && x.grundpreis !== undefined) {
        nk.value = eingabeWert(Math.round((x.ausNetz * x.arbeitspreis + x.grundpreis) * 100) / 100);
        x.kostenNetz = zahlLesen(nk.value);
      }
      if ($('#nkArt')) $('#nkArt').textContent = netzHaendisch ? '(von Hand)' : '(berechnet)';
      const kmV = (() => { const ks = Object.keys(daten.pv).filter(y => y < k && daten.pv[y].kmStand).sort(); return ks.length ? daten.pv[ks[ks.length - 1]].kmStand : R.zahl(E().kmStart); })();
      const r = R.pvMonat(x, kmV);
      if ($('#pvAut')) $('#pvAut').innerHTML = `Autarkie <b>${pz(r.autarkie)}</b> · Bezug gesamt ${fmt(r.erhalt, 1)} kWh · Verwendung gesamt ${fmt(r.vergabe, 1)} kWh`;
      if ($('#pvKm')) $('#pvKm').innerHTML = `gefahren <b>${fmt(r.gefKm)} km</b> · ${fmt(r.vb100, 1)} kWh/100 km · geladen ${fmt(r.autoGesamt, 1)} kWh`;
      $('#pvErg').innerHTML = `<b>Einsparung ${eur(r.eGesamt)}</b> <span>Haus ${eur(r.eHaus)}${E().waermepumpe ? ' · WP ' + eur(r.eWP) : ''}${E().eauto ? ' · Auto ' + eur(r.eAuto) : ''} · Einspeisung ${eur(r.eEinsp)}</span>`;
    };
    inhalt.querySelectorAll('[data-f]').forEach(i => { i.oninput = () => rechnen(i); });
    rechnen();
    $('#pvSp').onclick = async () => {
      const x = lesen();
      if (!x) return melden('Bitte die rot markierten Felder prüfen.', 'fehler');
      const bem = $('#pvBem').value.trim();
      if (bem) x.bemerkung = bem;
      if (netzHaendisch) x.netzkostenHaendisch = true;
      // Felder, die in dieser Ausstattung nicht angezeigt werden, behalten
      Object.keys(alt).forEach(f => { if (!inhalt.querySelector(`[data-f="${f}"]`) && !(f in x) && f !== 'bemerkung' && f !== 'netzkostenHaendisch') x[f] = alt[f]; });
      daten.pv[k] = x;
      if (await speichern(`PV-Werte für ${monatText(k)} gespeichert.`)) location.hash = '#pv';
    };
    if ($('#pvWeg')) $('#pvWeg').onclick = async () => {
      if (!confirm(`Alle PV-Werte für ${monatText(k)} löschen?`)) return;
      delete daten.pv[k];
      if (await speichern('Monat gelöscht.')) location.hash = '#pv';
    };
  }

  // ------------------------------------------------------------------ Monatswerte aus der Cloud des Stromspeichers übernehmen (SENEC, 1KOMMA5°)
  // Ein Abruf-Programm am PC legt <anbieter>-monate.json in den OneDrive-App-Ordner (SENEC: werkzeuge\SENEC abrufen.cmd,
  // 1KOMMA5°: 1KOMMA5_abrufen.ps1). Welcher Anbieter, steht in den Einstellungen (einstellungen.pvAnbieter).
  // Leere Monate werden vorgeschlagen, abweichende Monate zeigt die Tabelle mit alt → neu; übernommen wird nur, was angehakt ist.
  const ANBIETER = {
    senec: { name: 'SENEC', datei: 'senec-monate.json', ablage: 'senec', abruf: 'am Windows-PC das Abrufprogramm <b>„SENEC abrufen“</b> starten (gehört zur App, wird nicht über das Internet verteilt)' },
    einskomma5: { name: '1KOMMA5°', datei: '1komma5-monate.json', ablage: 'einskomma5', abruf: 'am Windows-PC das Abrufprogramm <b>„1KOMMA5 abrufen“</b> starten (gehört zur App, wird nicht über das Internet verteilt)' }
  };
  /** gewählter Anbieter (Einstellungen → Ausstattung) oder null */
  const A = () => (daten && E().pv && ANBIETER[E().pvAnbieter]) || null;
  /**
   * Übernahme vom Anbieter auf diesem Gerät erlaubt? (Einstellung je Gerät und Datenbestand, nicht in den Daten:
   * z. B. „Daten Vater“ am PC des Sohnes nur ansehen, der Vater ruft an seinem PC selbst ab.) Vorgabe: an.
   */
  const anbieterSchluessel = () => 'verbrauch.anbieterUebernahme.' + (S.aktiv() ? S.aktiv().id : '');
  const anbieterAufGeraet = () => localStorage.getItem(anbieterSchluessel()) !== 'aus';
  const anbieterAufGeraetSetzen = an => { if (an) localStorage.removeItem(anbieterSchluessel()); else localStorage.setItem(anbieterSchluessel(), 'aus'); };
  /** Anbieter, dessen Werte hier übernommen werden dürfen, oder null */
  const AU = () => (A() && anbieterAufGeraet() ? A() : null);
  /** beim Anbieter gemerkte Werte: Wallbox zum Vergleich, abgelehnte Monate */
  const AD = () => daten[A().ablage] || {};
  const CLOUD_FELDER = [['ausPV', 'aus PV'], ['ausSpeicher', 'aus Speicher', 'speicher'], ['ausNetz', 'aus Netz'], ['verbrauch', 'Verbrauch'], ['inSpeicher', 'in Speicher', 'speicher'], ['insNetz', 'ins Netz'], ['wpVerbrauch', 'Verbrauch WP', 'waermepumpe']];
  let senecOffen = 0;   // abweichende, noch nicht entschiedene Monate (für den Hinweis auf Start- und PV-Seite)

  /**
   * Abruf-Datei des Anbieters suchen: im eigenen OneDrive-App-Ordner und in denen der anderen Datenbestände dieses Geräts
   * (z. B. „Daten Vater“ in der App, der 1KOMMA5°-Abruf lief aber am PC des Sohnes und liegt in dessen OneDrive). Die neueste zählt.
   */
  async function anbieterDatei(an) {
    const gefunden = [];
    const eigene = await window.OneDrive.dateiLesen(an.datei);
    if (eigene) gefunden.push(eigene);
    for (const x of S.profile().filter(y => y.quelle === 'onedrive' && y.id !== S.aktiv().id)) {
      try { const d = await window.OneDrive.dateiLesenBei(x.id, an.datei); if (d) gefunden.push({ ...d, von: x.name }); } catch (e) { /* dort nicht angemeldet / offline */ }
    }
    const zeit = d => (d.inhalt && d.inhalt.abgerufen) || d.geaendert || '';
    return gefunden.filter(d => d.inhalt && d.inhalt.monate).sort((a, b) => zeit(a) < zeit(b) ? 1 : -1)[0] || null;
  }

  /** Datei des Anbieters mit dem Datenbestand vergleichen: neue, abweichende (offen / früher abgelehnt) und gleiche Monate */
  function senecAuswerten(datei) {
    const monate = datei.inhalt.monate;
    // nur Felder, die eingeschaltet sind und die der Anbieter überhaupt liefert
    const felder = CLOUD_FELDER.filter(f => (!f[2] || E()[f[2]]) && Object.values(monate).some(s => s[f[0]] !== undefined));
    const gleich = (a, b) => a !== undefined && a !== null && Math.abs(a - b) <= 0.5;
    const abgelehnt = AD().abgelehnt || {};
    const kennung = s => felder.map(([f]) => s[f] === undefined ? '' : s[f]).join('|');
    const zeilen = Object.entries(monate).sort(([a], [b]) => a < b ? -1 : 1).map(([k, s]) => {
      const alt = daten.pv[k] || {};
      const leer = felder.every(([f]) => alt[f] === undefined || alt[f] === null);
      let art = leer ? 'neu' : felder.every(([f]) => s[f] === undefined || gleich(alt[f], s[f])) ? 'gleich' : 'abweichend';
      if (art === 'abweichend' && abgelehnt[k] === kennung(s)) art = 'abgelehnt';
      return { k, s, alt, art, kennung: kennung(s) };
    });
    // Wallbox-Verbrauch laut Anbieter: nur für den Vergleich mit dem eigenen Wallbox-Zähler gespeichert, nie in die Berechnung übernommen
    const wbDatei = Object.fromEntries(Object.entries(monate).filter(([, s]) => s.wallbox !== undefined).map(([k, s]) => [k, s.wallbox]));
    const wbAlt = AD().wallbox || {};
    const wbNeu = Object.keys(wbDatei).filter(k => wbAlt[k] !== wbDatei[k]).length;
    const nach = a => zeilen.filter(z => z.art === a);
    return { felder, gleich, zeilen, neu: nach('neu'), abw: nach('abweichend'), abgel: nach('abgelehnt'), gl: nach('gleich'), wbDatei, wbAlt, wbNeu };
  }

  /** Gewählte Monate übernehmen (Preise neuer Monate aus dem Vormonat, Netzkosten neu, wenn nicht von Hand) */
  function senecEintragen(a, wahl) {
    const ab = A().ablage;
    if (a.wbNeu) daten[ab] = { ...(daten[ab] || {}), wallbox: { ...a.wbAlt, ...a.wbDatei } };
    wahl.slice().sort().forEach(k => {
      const z = a.zeilen.find(y => y.k === k), alt = daten.pv[k] || {};
      const vorher = Object.keys(daten.pv).filter(x => x < k).sort().pop(), v = vorher ? daten.pv[vorher] : {};
      const vorgabe = daten.pv[k] ? {} : Object.fromEntries(['arbeitspreis', 'grundpreis', 'einspeiseCent', 'dieselVerbrauch', 'altHeizPreis', 'wirkungsgrad'].filter(f => v[f] !== undefined).map(f => [f, v[f]]));
      const formelAlt = alt.ausNetz !== undefined && alt.arbeitspreis !== undefined && alt.grundpreis !== undefined ? Math.round((alt.ausNetz * alt.arbeitspreis + alt.grundpreis) * 100) / 100 : null;
      const haendisch = !!alt.netzkostenHaendisch || (alt.kostenNetz !== undefined && formelAlt !== null && Math.abs(formelAlt - alt.kostenNetz) > 0.011);
      const x = { ...vorgabe, ...alt };
      a.felder.forEach(([f]) => { if (z.s[f] !== undefined) x[f] = z.s[f]; });
      if (!haendisch && x.ausNetz !== undefined && x.arbeitspreis !== undefined && x.grundpreis !== undefined) x.kostenNetz = Math.round((x.ausNetz * x.arbeitspreis + x.grundpreis) * 100) / 100;
      daten.pv[k] = x;
      if (daten[ab] && daten[ab].abgelehnt) delete daten[ab].abgelehnt[k];
    });
  }

  /**
   * Automatisch beim Laden (und kurz danach noch ein paar Mal, bis OneDrive den frischen Abruf hochgeladen hat):
   * neue Monate und Wallbox-Werte still übernehmen, für abweichende Monate nur einen Hinweis zeigen.
   */
  let senecLaeuft = false;
  async function senecAutomatisch() {
    await dieselAutomatisch();
    if (senecLaeuft ||!daten || !AU() || !S.aktiv() || S.aktiv().quelle !== 'onedrive' || !window.OneDrive || ansicht() === 'senec') return;
    senecLaeuft = true;
    try {
      const an = A();
      const profilVorher = S.aktiv().id;
      const datei = await anbieterDatei(an);
      if (!daten || A() !== an || S.aktiv().id !== profilVorher || !datei || !datei.inhalt || !datei.inhalt.monate) return;
      const a = senecAuswerten(datei);
      const vorher = senecOffen;
      senecOffen = a.abw.length;
      if (a.neu.length || a.wbNeu) {
        senecEintragen(a, a.neu.map(z => z.k));
        const t = a.neu.length ? an.name + ': ' + (a.neu.length === 1 ? monatText(a.neu[0].k) : a.neu.length + ' Monate') + ' übernommen.' : an.name + ': Wallbox-Werte aktualisiert.';
        if (await speichern(t) && ['start', 'pv'].includes(ansicht())) zeigen();
      } else if (vorher !== senecOffen && ['start', 'pv'].includes(ansicht())) zeigen();
    } catch (e) { /* offline oder keine Datei – egal */ }
    finally { senecLaeuft = false; }
  }
  /**
   * Dieselpreis (Monatsdurchschnitt laut ADAC) aus dieselpreise.json – die legt „Dieselpreis_abrufen.ps1“ am PC ab.
   * Nur mit E-Auto; eingetragen wird nur, wo noch kein Dieselpreis steht (eigene Werte bleiben unangetastet).
   */
  const DIESEL_MERKEN = 'verbrauch.dieselpreise';
  let dieselADAC = (() => { try { return JSON.parse(localStorage.getItem(DIESEL_MERKEN) || 'null'); } catch (e) { return null; } })();
  const dieselFehlt = p => p.dieselpreis === undefined || p.dieselpreis === null || p.dieselpreis === '';
  let dieselLaeuft = false;
  async function dieselAutomatisch() {
    if (dieselLaeuft || !daten || !E().eauto || !S.aktiv() || S.aktiv().quelle !== 'onedrive' || !window.OneDrive) return;
    dieselLaeuft = true;
    try {
      const profilVorher = S.aktiv().id;
      const datei = await anbieterDatei({ datei: 'dieselpreise.json' });
      if (!daten || S.aktiv().id !== profilVorher || !datei) return;
      dieselADAC = datei.inhalt.monate;
      try { localStorage.setItem(DIESEL_MERKEN, JSON.stringify(dieselADAC)); } catch (e) { /* egal */ }
      const neu = Object.keys(daten.pv).filter(k => dieselFehlt(daten.pv[k]) && typeof dieselADAC[k] === 'number').sort();
      if (!neu.length) return;
      neu.forEach(k => { daten.pv[k].dieselpreis = dieselADAC[k]; });
      if (await speichern(`Dieselpreis (ADAC) für ${neu.length === 1 ? monatText(neu[0]) : neu.length + ' Monate'} eingetragen.`) && ['start', 'pv', 'pvdia'].includes(ansicht())) zeigen();
    } catch (e) { /* offline oder keine Datei */ }
    finally { dieselLaeuft = false; }
  }
  function senecHinweis() {
    if (!senecOffen || !AU() || !['start', 'pv'].includes(ansicht())) return;
    inhalt.insertAdjacentHTML('afterbegin', `<p class="senec-hinweis">${A().name} liefert für ${senecOffen === 1 ? 'einen Monat' : senecOffen + ' Monate'} andere Werte als eingetragen. <a href="#senec">Ansehen und entscheiden</a></p>`);
  }

  async function ansichtSenec() {
    const an = A();
    if (an && !anbieterAufGeraet()) {
      inhalt.innerHTML = `<section class="mittel"><h1>${an.name}-Werte übernehmen</h1><p>Auf diesem Gerät werden für „${esc(S.aktiv().name)}“ keine Werte von ${an.name} übernommen.
        Einschalten in den <a href="#einstellungen">Einstellungen</a> unter „Ausstattung“: „Werte vom Anbieter auf diesem Gerät übernehmen“.</p><a class="knopf" href="#pv">Zurück</a></section>`; return;
    }
    if (!an) {
      inhalt.innerHTML = `<section class="mittel"><h1>Werte vom Stromspeicher übernehmen</h1><p>In den <a href="#einstellungen">Einstellungen</a> unter „Ausstattung“ ist kein Anbieter (SENEC oder 1KOMMA5°) ausgewählt.</p></section>`; return;
    }
    const n = an.name, titel = `${n}-Werte übernehmen`;
    inhalt.innerHTML = `<section><h1>${titel}</h1><p class="hinweis">Wird geladen …</p></section>`;
    const anleitung = `<p>So kommen die Werte hierher: ${an.abruf}.
      Das Programm holt alle abgeschlossenen Monate aus der ${n}-Cloud und legt sie im OneDrive ab. Danach diese Seite neu öffnen.</p>`;
    if (S.aktiv().quelle !== 'onedrive' || !window.OneDrive) {
      inhalt.innerHTML = `<section class="mittel"><h1>${titel}</h1><p>Das geht nur bei Datenbeständen im OneDrive.</p></section>`; return;
    }
    let datei;
    try { datei = await anbieterDatei(an); }
    catch (e) { inhalt.innerHTML = `<section class="mittel"><h1>${titel}</h1><p>Die ${n}-Datei konnte nicht gelesen werden: ${esc(e.message || '')}</p></section>`; return; }
    if (ansicht() !== 'senec') return;   // inzwischen woanders hin gewechselt
    if (!datei || !datei.inhalt || !datei.inhalt.monate) {
      inhalt.innerHTML = `<section class="mittel"><h1>${titel}</h1><p>Noch keine ${n}-Werte im OneDrive gefunden.</p>${anleitung}<a class="knopf" href="#pv">Zurück</a></section>`; return;
    }
    const a = senecAuswerten(datei);
    const alleZeigen = param('alle') === '1';
    const { felder, gleich, zeilen, neu, gl, wbNeu } = a;
    const abw = alleZeigen ? a.abw.concat(a.abgel).sort((x, y) => x.k < y.k ? -1 : 1) : a.abw;
    senecOffen = a.abw.length;
    const zelle = (z, f) => {
      const w = z.s[f];
      if (w === undefined) return '<td class="zahl">–</td>';
      if (z.art !== 'neu' && z.art !== 'gleich' && !gleich(z.alt[f], w)) return `<td class="zahl abw"><s>${z.alt[f] === undefined ? '–' : fmt(z.alt[f], 1)}</s><br><b>${fmt(w, 1)}</b></td>`;
      return `<td class="zahl">${fmt(w, 1)}</td>`;
    };
    const tabelle = (liste, an) => `<div class="tabellenrahmen"><table class="tabelle"><thead><tr><th></th><th>Monat</th>${felder.map(([, t]) => `<th class="zahl">${t}</th>`).join('')}</tr></thead>
      <tbody>${liste.map(z => `<tr><td><input type="checkbox" data-sm="${z.k}" ${an ? 'checked' : ''}></td><th>${monatText(z.k)}</th>${felder.map(([f]) => zelle(z, f)).join('')}</tr>`).join('')}</tbody></table></div>`;
    const abgerufen = datei.inhalt.abgerufen ? new Date(datei.inhalt.abgerufen).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) + ' Uhr' : '';
    inhalt.innerHTML = `<section>
      <div class="kopfzeile"><h1>${titel}</h1><div class="knopfreihe"><a class="knopf" href="#pv">Zurück</a></div></div>
      <p class="hinweis">Abgerufen ${abgerufen}${datei.von ? ` (Abruf-Datei aus dem OneDrive von „${esc(datei.von)}“)` : ''} · ${zeilen.length} Monat${zeilen.length === 1 ? '' : 'e'} von ${n} ·Werte in kWh. Übernommen werden nur angehakte Monate; alle anderen Angaben des Monats (Preise, Auto, Kosten …) bleiben erhalten, die Netzkosten werden wie beim Erfassen neu berechnet, sofern sie nicht von Hand eingetragen sind.</p>
      ${neu.length ? `<h2>Neue Monate (${neu.length})</h2><p class="hinweis">Noch nicht erfasst – zum Übernehmen vorgeschlagen.</p>${tabelle(neu, true)}` : ''}
      ${abw.length ? `<h2>Abweichende Monate (${abw.length})</h2><p class="hinweis">Durchgestrichen dein bisheriger Wert, darunter fett der ${n}-Wert. Anhaken, was ersetzt werden soll.
        Was du nicht anhakst, behält deinen Wert und wird nicht wieder vorgelegt – erst, wenn ${n} für den Monat einmal andere Zahlen liefert.</p>
        <div class="knopfreihe"><button class="knopf" id="snAlle">Alle abweichenden anhaken</button></div>${tabelle(abw, false)}` : ''}
      ${a.abgel.length && !alleZeigen ? `<p class="hinweis">${a.abgel.length === 1 ? 'Einen abweichenden Monat hast' : a.abgel.length + ' abweichende Monate hast'} du schon einmal abgelehnt (${a.abgel.map(z => monatText(z.k)).join(', ')}) – ${a.abgel.length === 1 ? 'er wird' : 'sie werden'} nicht mehr angezeigt. <a href="#senec?alle=1">Trotzdem anzeigen</a></p>` : ''}
      ${gl.length ? `<p class="hinweis">${gl.length === 1 ? '1 Monat stimmt' : gl.length + ' Monate stimmen'} bereits überein (Abweichung höchstens 0,5 kWh) und werden nicht angezeigt.</p>` : ''}
      ${wbNeu ? `<p class="hinweis">Dazu ${wbNeu} Monatswert${wbNeu === 1 ? '' : 'e'} der Wallbox laut ${n} – sie werden nur für den Vergleich mit deinem Wallbox-Zähler gespeichert (Photovoltaik → „Wallbox: Zähler und ${n}“), gerechnet wird weiter mit deinem Zählerwert.</p>` : ''}
      ${neu.length || abw.length ? '<div class="knopfreihe"><button class="knopf haupt gross" id="snUebernehmen">Angehakte Monate übernehmen</button></div>'
        : wbNeu ? `<p><b>Die Monatswerte sind bereits auf dem Stand von ${n}.</b></p><div class="knopfreihe"><button class="knopf haupt gross" id="snUebernehmen">Wallbox-Werte für den Vergleich speichern</button></div>`
        : `<p><b>Alles ist bereits auf dem Stand von ${n}.</b></p>`}
      ${anleitung}
    </section>`;
    const zaehlen = () => { const b = $('#snUebernehmen'); if (b && (neu.length || abw.length)) { const k = inhalt.querySelectorAll('[data-sm]:checked').length; b.textContent = k ? `Angehakte Monate übernehmen (${k})` : 'Nichts übernehmen – meine Werte behalten'; } };
    inhalt.querySelectorAll('[data-sm]').forEach(c => { c.onchange = zaehlen; });
    zaehlen();
    if ($('#snAlle')) $('#snAlle').onclick = () => { abw.forEach(z => { inhalt.querySelector(`[data-sm="${z.k}"]`).checked = true; }); zaehlen(); };
    if ($('#snUebernehmen')) $('#snUebernehmen').onclick = async () => {
      const wahl = [...inhalt.querySelectorAll('[data-sm]:checked')].map(c => c.dataset.sm).sort();
      // nicht angehakte abweichende Monate merken, damit sie nicht jedes Mal wieder vorgelegt werden
      const nein = abw.filter(z => !wahl.includes(z.k));
      if (!wahl.length && !wbNeu && !nein.length) return melden('Bitte mindestens einen Monat anhaken.', 'fehler');
      const ab = an.ablage;
      if (nein.length) { daten[ab] = daten[ab] || {}; daten[ab].abgelehnt = daten[ab].abgelehnt || {}; nein.forEach(z => { daten[ab].abgelehnt[z.k] = z.kennung; }); }
      senecEintragen(a, wahl);
      senecOffen = 0;
      const text = wahl.length ? `${wahl.length} Monat${wahl.length === 1 ? '' : 'e'} von ${n} übernommen.` : wbNeu ? `Wallbox-Werte von ${n} gespeichert.` : 'Gemerkt – deine Werte bleiben.';
      if (await speichern(text)) location.hash = '#pv';
    };
  }

  /** Wallbox: eigener Zähler (gerechnet wird damit) gegen den Wallbox-Wert des Anbieters – die letzten 12 Monate mit beiden Werten */
  function wallboxVergleich() {
    if (!A()) return '';
    const s = AD().wallbox || {}, n = A().name;
    if (!Object.keys(s).length) return '';
    const z = zaehler('wallbox');
    const eigen = k => { const v = z ? R.verbrauch(daten, z.id, k) : null; return v !== null && v !== undefined ? v : (daten.pv[k] && daten.pv[k].autoZuhause !== undefined ? daten.pv[k].autoZuhause : null); };
    const ms = Object.keys(s).filter(k => eigen(k) !== null).sort().slice(-12);
    if (!ms.length) return `<h2>Wallbox: Zähler und ${n}</h2><p class="hinweis">${n}-Werte sind da, aber für diese Monate fehlt noch dein Wallbox-Zählerstand.</p>`;
    const pzt = (a, b) => b ? fmt((a - b) / b * 100, 1) + ' %' : '–';
    let se = 0, ss = 0;
    const zeilen = ms.map(k => {
      const e = eigen(k), w = s[k], d = w - e; se += e; ss += w;
      return `<tr><th>${monatText(k)}</th><td class="zahl">${fmt(e, 1)}</td><td class="zahl">${fmt(w, 1)}</td><td class="zahl ${Math.abs(d) > Math.max(5, e * 0.05) ? 'abw' : ''}">${d > 0 ? '+' : ''}${fmt(d, 1)}</td><td class="zahl">${d > 0 ? '+' : ''}${pzt(w, e)}</td></tr>`;
    }).join('');
    const d = ss - se;
    return `<h2>Wallbox: Zähler und ${n}</h2>
      <p class="hinweis">Zum Vergleich, ob du später auf die ${n}-Werte umstellen kannst. Gerechnet wird weiter mit deinem Wallbox-Zähler. Abweichung = ${n} − Zähler; gelb hinterlegt, wenn ein Monat um mehr als 5 % (und mehr als 5 kWh) abweicht.</p>
      <div class="tabellenrahmen rollen" id="pvWb"><table class="tabelle"><thead><tr><th>Monat</th><th class="zahl">dein Zähler kWh</th><th class="zahl">${n} kWh</th><th class="zahl">Abweichung kWh</th><th class="zahl">Abweichung</th></tr></thead>
      <tbody>${zeilen}</tbody><tfoot><tr><th>${ms.length} Monat${ms.length === 1 ? '' : 'e'}</th><td class="zahl">${fmt(se, 1)}</td><td class="zahl">${fmt(ss, 1)}</td><td class="zahl">${d > 0 ? '+' : ''}${fmt(d, 1)}</td><td class="zahl">${d > 0 ? '+' : ''}${pzt(ss, se)}</td></tr></tfoot></table></div>`;
  }

  // ------------------------------------------------------------------ PV-Diagramme (wie Dash2)
  // Farben genau wie im Excel-Dashboard 2 (Makro „Diagramme_Dashboard_2“, Konstanten lngPV, lngASP …)
  const XF = {
    pv: '#fbad11', ausSpeicher: '#4081d0', ausNetz: '#a7a7a7', autarkie: '#bd4643',
    haus: '#f5750b', inSpeicher: '#1f4a7f', insNetz: '#7f7f7f',
    wpVerbrauch: '#76ae2c', wpWaerme: '#ff0000',
    zuhause: '#993300', ladesaeule: '#8f77ad', km: '#92d050',
    kAnlage: '#c00000', kNetz: '#9a9a9a', kLS: '#643969',
    eHaus: '#f5750b', eWP: '#76ae2c', eAuto: '#27c3bf', eEinsp: '#ffd85b', amortisierung: '#ff3300', diesel: '#8d8351'
  };
  function pvGruppen() {
    const e = E();
    const g = {
      erzeugung: { titel: 'Strombezug', kurz: 'Bezug', einheit: 'kWh', reihen: [['ausPV', 'aus PV', XF.pv], ...(e.speicher ? [['ausSpeicher', 'aus Speicher', XF.ausSpeicher]] : []), ['ausNetz', 'aus dem Netz', XF.ausNetz]], autarkie: true },
      verbrauch: { titel: 'Verwendung', kurz: 'Verw.', einheit: 'kWh', reihen: [['verbrauch', 'Verbrauch', XF.haus], ...(e.speicher ? [['inSpeicher', 'in Speicher', XF.inSpeicher]] : []), ['insNetz', 'ins Netz', XF.insNetz]], autarkie: true }
    };
    if (e.waermepumpe) g.wp = { titel: 'Wärmepumpe', kurz: 'WP', einheit: 'kWh', reihen: [['wpVerbrauch', 'Verbrauch WP', XF.wpVerbrauch], ['wpWaerme', 'erzeugte Wärme', XF.wpWaerme]], nebeneinander: true };
    if (e.eauto) g.auto = { titel: 'Auto', kurz: 'Auto', einheit: 'kWh', reihen: [['autoZuhause', 'Auto zu Hause', XF.zuhause], ['autoLadesaeule', 'Auto Ladesäule', XF.ladesaeule]], km: true };
    g.kosten = { titel: 'Kosten', kurz: 'Kosten', einheit: '€', reihen: [['kostenNetz', 'Kosten Netzbezug', XF.kNetz], ...(e.eauto ? [['kostenLadesaeule', 'Kosten Ladesäule', XF.kLS]] : []), ['kostenAnlage', 'Kosten Anlage', XF.kAnlage]] };
    g.ergebnis = { titel: 'Einsparung', kurz: 'Einsp.', einheit: '€', reihen: [['r.eHaus', 'Ergebnis Haus', XF.eHaus], ...(e.waermepumpe ? [['r.eWP', 'Ergebnis Wärmepumpe', XF.eWP]] : []), ...(e.eauto ? [['r.eAuto', 'Ergebnis Auto', XF.eAuto]] : []), ['r.eEinsp', 'Einspeisevergütung', XF.eEinsp]], ergebnis: true };
    return g;
  }
  function ansichtPVDia() {
    const v = R.pvVerlauf(daten);
    const gs = pvGruppen();
    // Mehrere Bereiche gleicher Einheit lassen sich zusammen zeigen (wie im Excel-Dashboard): je Bereich eine eigene Säule pro Monat
    ui.pvGruppen = (ui.pvGruppen || ['erzeugung']).filter(k => gs[k]);
    if (!ui.pvGruppen.length) ui.pvGruppen = ['erzeugung'];
    const gew = ui.pvGruppen.map(k => ({ k, ...gs[k] }));
    const einheit = gew[0].einheit;
    const js = [...new Set(v.map(x => x.j))];
    if (!ui.pvJahr || !js.includes(ui.pvJahr)) ui.pvJahr = js[js.length - 1];
    const aus = ui.pvAusL = ui.pvAusL || [];
    const mitAutarkie = gew.some(g => g.autarkie), mitKm = gew.some(g => g.km), mitErgebnis = gew.some(g => g.ergebnis);
    const kmAn = mitKm && !aus.includes('km'), autarkieAn = mitAutarkie && !aus.includes('autarkie') && !kmAn;   // rechts nur eine Achse
    const ergebnisAn = mitErgebnis && !aus.includes('ergebnis') && ui.pvZeit !== 'vergleich';
    // Dieselpreis (€/l) als Linie im Kosten-Diagramm wie in Excel; teilt sich die rechte Achse nicht mit der Amortisierung
    const mitDiesel = ui.pvGruppen.includes('kosten') && !!E().eauto, dieselAn = mitDiesel && !aus.includes('diesel') && !ergebnisAn;
    pvDiaMerken();
    const chip = (f, t, farbe, an, sperre) => `<label class="chip${sperre ? ' gesperrt' : ''}" style="--farbe:${farbe}" ${sperre ? `title="${sperre}"` : ''}><input type="checkbox" value="${f}" ${an ? 'checked' : ''} ${sperre ? 'disabled' : ''}> ${t}</label>`;
    inhalt.innerHTML = `<section>
      <h1>PV-Diagramme</h1>
      <div class="umschalter mehrfach">${Object.entries(gs).map(([k, x]) => `<button data-g="${k}" class="${ui.pvGruppen.includes(k) ? 'an' : ''}" title="${x.einheit === einheit ? 'Klick: Bereich hinzufügen oder entfernen' : 'Klick: zu diesem Bereich wechseln (andere Einheit)'}">${x.titel}</button>`).join('')}</div>
      <p class="hinweis-klein">Mehrere Bereiche mit gleicher Einheit (kWh oder €) lassen sich zusammen anzeigen: einfach weitere anklicken.</p>
      <div class="steuerung">
        <div class="chips">${gew.map(g => g.reihen.map(([f, t, farbe]) => chip(f, t, farbe, !aus.includes(f))).join('')).join('')}
          ${mitAutarkie ? chip('autarkie', 'Autarkie', XF.autarkie, autarkieAn, kmAn ? 'Bei eingeschalteter Kilometerlinie ist die rechte Achse belegt.' : '') : ''}
          ${mitKm ? chip('km', 'Kilometer', XF.km, kmAn) : ''}
          ${mitErgebnis ? chip('ergebnis', 'Amortisierung', XF.amortisierung, !aus.includes('ergebnis')) : ''}
          ${mitDiesel ? chip('diesel', 'Dieselpreis', XF.diesel, dieselAn, ergebnisAn ? 'Bei eingeschalteter Amortisierungslinie ist die rechte Achse belegt.' : '') : ''}</div>
        <div class="umschalter klein">${[['monate', 'Monate eines Jahres'], ['jahre', 'Alle Jahre'], ['vergleich', 'Monatsvergleich']].map(([k, t]) => `<button data-z="${k}" class="${k === ui.pvZeit ? 'an' : ''}">${t}</button>`).join('')}</div>
        ${ui.pvZeit === 'monate' ? `<label class="feld inline">Jahr ${jahresAuswahl('pdJahr', ui.pvJahr, js)}</label>` : ''}
        ${ui.pvZeit === 'vergleich' ? `<label class="feld inline">Monat <select id="pdMonat">${R.MONATE.map((m, i) => `<option value="${i + 1}" ${i + 1 === ui.pvMonat ? 'selected' : ''}>${m}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="dia-box gross dunkel" id="pdDia"></div>
    </section>`;
    inhalt.querySelectorAll('[data-g]').forEach(b => { b.onclick = () => {
      const k = b.dataset.g;
      if (gs[k].einheit !== einheit) ui.pvGruppen = [k];                                   // andere Einheit: wechseln
      else if (ui.pvGruppen.includes(k)) { if (ui.pvGruppen.length > 1) ui.pvGruppen = ui.pvGruppen.filter(x => x !== k); }
      else ui.pvGruppen = Object.keys(gs).filter(x => x === k || ui.pvGruppen.includes(x));   // Reihenfolge wie die Knöpfe
      ansichtPVDia();
    }; });
    inhalt.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => { ui.pvZeit = b.dataset.z; ansichtPVDia(); }; });
    inhalt.querySelectorAll('.chip input').forEach(c => { c.onchange = () => {
      ui.pvAusL = ui.pvAusL.filter(x => x !== c.value);
      if (!c.checked) ui.pvAusL.push(c.value);
      ansichtPVDia();
    }; });
    if ($('#pdJahr')) $('#pdJahr').onchange = ev => { ui.pvJahr = Number(ev.target.value); ansichtPVDia(); };
    if ($('#pdMonat')) $('#pdMonat').onchange = ev => { ui.pvMonat = Number(ev.target.value); ansichtPVDia(); };

    // Datenpunkte je Zeitraum: [{ name, e, r, ergebnis }]
    let punkte, titelZeit;
    if (ui.pvZeit === 'monate') {
      punkte = R.MONATE_KURZ.map((n, i) => { const x = v.find(y => y.k === R.schluessel(ui.pvJahr, i + 1)); return { name: n, ...(x || { e: null }) }; });
      titelZeit = `der einzelnen Monate ${ui.pvJahr}`;
    } else if (ui.pvZeit === 'jahre') {
      punkte = js.map(j => { const s = R.pvJahr(v, j); return { name: String(j), e: s.e, r: s.r, ergebnis: s.ergebnis }; });
      titelZeit = 'für alle Jahre';
    } else {
      punkte = js.map(j => { const x = v.find(y => y.k === R.schluessel(j, ui.pvMonat)); return { name: String(j), ...(x || { e: null }) }; });
      titelZeit = `für ${R.MONATE[ui.pvMonat - 1]}`;
    }
    const w = (p, f) => !p.e ? null : f.startsWith('r.') ? p.r[f.slice(2)] : p.e[f];
    // je Bereich ein eigener Stapel (Wärmepumpe: Balken nebeneinander); stapelText beschriftet die Säulen unter der Achse
    const reihen = [], stapelText = {};
    gew.forEach(g => g.reihen.filter(([f]) => !aus.includes(f)).forEach(([f, t, farbe]) => {
      const st = g.nebeneinander ? g.k + ':' + f : g.k;
      stapelText[st] = g.kurz;
      reihen.push({ name: t, farbe, werte: punkte.map(p => w(p, f)), stapel: st, einheit, nk: einheit === '€' ? 2 : 0 });
    }));
    if (autarkieAn) reihen.push({ name: 'Autarkie (%, Linie, Achse rechts)', typ: 'linie', achse: 'rechts', prozent: true, farbe: XF.autarkie, werte: punkte.map(p => p.e ? p.r.autarkie : null) });
    if (kmAn) reihen.push({ name: 'gefahrene km (Linie, Achse rechts)', typ: 'linie', achse: 'rechts', farbe: XF.km, einheit: 'km', werte: punkte.map(p => p.e ? p.r.gefKm : null) });
    if (dieselAn) reihen.push({ name: 'Dieselpreis (€/l, Linie, Achse rechts)', typ: 'linie', achse: 'rechts', beschriften: true, farbe: XF.diesel, einheit: '€/l', nk: 2, werte: punkte.map(p => p.e && p.e.dieselpreis ? p.e.dieselpreis : null) });
    if (ergebnisAn) reihen.push({ name: 'Amortisierung: Einsparung − Anlage kumuliert (€, Linie, Achse rechts)', typ: 'linie', achse: 'rechts', farbe: XF.amortisierung, einheit: '€', werte: punkte.map(p => p.e ? p.ergebnis : null) });
    const g = { titel: gew.map(x => x.titel).join(' und '), ergebnis: ergebnisAn, autarkie: autarkieAn, km: kmAn };
    // Diagramm in echter Pixelgröße zeichnen und so hoch machen, dass es ohne Scrollen ins Fenster passt
    const box = $('#pdDia');
    const malen = hoehe => {
      const cs = getComputedStyle(box);
      D.balken(box, {
        titel: `${g.titel} ${titelZeit}`, kategorien: punkte.map(p => p.name), einheit, hoehe, stapelText,
        breite: box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
        quelle: mitErgebnis ? 'erfasste PV-Monatswerte, gerechnet mit den Referenzwerten des Jahres' : 'erfasste PV-Monatswerte (Photovoltaik → Monat erfassen)',
        einheitRechts: g.autarkie ? 'Autarkie' : g.km ? 'km' : dieselAn ? '€/l' : g.ergebnis ? '€' : '', prozentRechts: !!g.autarkie, reihen,
        glanz: true, summen: true   // Aussehen wie das Excel-Dashboard: glänzende Balken, Gesamtwert über jeder Säule
      });
    };
    malen(320);
    if (window.innerWidth > 700) {
      const svg = box.querySelector('svg.dia');
      const rest = box.getBoundingClientRect().height - svg.getBoundingClientRect().height;   // Titel, Quelle, Legende, Innenabstand
      const unten = parseFloat(getComputedStyle(inhalt).paddingBottom) || 16;
      const frei = window.innerHeight - (box.getBoundingClientRect().top + window.scrollY) - rest - unten - 4;
      malen(Math.max(240, Math.floor(frei)));
    }
    window.onresize = () => { clearTimeout(ui.pdNeu); ui.pdNeu = setTimeout(() => { if (ansicht() === 'pvdia') ansichtPVDia(); }, 150); };
  }

  // ------------------------------------------------------------------ Einstellungen
  function ansichtEinstellungen() {
    const e = E(), p = S.aktiv(), od = S.onedriveMoeglich();
    const aus = [['pv', 'Photovoltaik-Anlage'], ['speicher', 'Stromspeicher'], ['waermepumpe', 'Wärmepumpe'], ['eauto', 'E-Auto'], ['wallbox', 'Wallbox mit eigenem Zähler'], ['einspeisezaehler', 'Einspeisezähler (Zweirichtungszähler)']];
    // Zeile nur zeigen, wenn der Zähler oben eingeschaltet ist (Daten bleiben erhalten)
    const zSchalter = z => z.art === 'einspeisung' ? `data-e="einspeisezaehler"` : z.art === 'wallbox' ? `data-e="wallbox"` : `data-zv="${esc(z.id)}"`;
    const zl = (daten.zaehler || []).map((z, i) => `<tr data-i="${i}" data-schalter='${zSchalter(z)}'>
      <td><input data-f="name" value="${esc(z.name)}"></td>
      <td><input data-f="einheit" value="${esc(z.einheit)}" class="kurz"></td>
      <td>${z.art === 'verbrauch' ? `<input data-f="vertragEinheit" value="${esc(z.vertragEinheit || z.einheit)}" class="kurz">` : ''}</td>
      <td><input data-f="nachkomma" type="number" min="0" max="4" value="${z.nachkomma || 0}" class="kurz"></td>
      <td><input data-f="farbe" type="color" value="${esc(z.farbe || '#888888')}"></td>
      <td>${{ verbrauch: 'Verbrauch', einspeisung: 'Einspeisung', wallbox: 'Wallbox' }[z.art]}</td></tr>`).join('');
    const wahlZaehler = (daten.zaehler || []).filter(z => z.art === 'verbrauch');
    inhalt.innerHTML = `<section class="mittel">
      <h1>Einstellungen</h1>
      <fieldset class="gruppe"><legend>Datenbestand</legend>
        <label class="feld">Name<input id="eName" value="${esc(p.name)}"></label>
        <p>Gespeichert: <b>${p.quelle === 'onedrive' ? 'im OneDrive (App-Ordner „Apps\\Verbrauch“)' : 'nur in diesem Browser'}</b></p>
        <div class="knopfreihe">
          ${p.quelle === 'onedrive' ? '<button class="knopf" id="eAbmelden">Abmelden</button>' : ''}
          <button class="knopf" id="eExport">Daten als Datei sichern</button>
          <button class="knopf" id="eImport">Daten aus Datei ersetzen …</button>
          ${p.quelle === 'onedrive' ? '<button class="knopf" id="eSicherungen">Sicherung wiederherstellen …</button>' : ''}
        </div>
        <div id="sicherungsListe" hidden></div>
      </fieldset>
      <fieldset class="gruppe"><legend>Weitere Datenbestände</legend>
        <p class="hinweis">Zum Beispiel für eine zweite Wohnung oder die Eltern: eigener Datenbestand mit eigener Microsoft-Anmeldung. Oben im Kopf lässt sich dann umschalten.</p>
        <ul class="liste">${S.profile().map(x => `<li>${esc(x.name)} <small>(${x.quelle === 'onedrive' ? 'OneDrive' : 'Browser'})</small> ${x.id === p.id ? '<b>aktiv</b>' : `<button class="mini" data-wechsel="${x.id}">öffnen</button> <button class="mini weg" data-weg="${x.id}" title="Aus dieser Liste entfernen – die Daten im OneDrive bleiben">✕</button>`}</li>`).join('')}</ul>
        <div class="zwei"><label class="feld">Neuer Datenbestand<input id="eNeuName" placeholder="z. B. Ferienwohnung"></label>
        <label class="feld">Speicherort<select id="eNeuQuelle">${od ? '<option value="onedrive">OneDrive</option>' : ''}<option value="browser">nur dieser Browser</option></select></label></div>
        <button class="knopf" id="eNeu">Hinzufügen</button>
      </fieldset>
      <fieldset class="gruppe"><legend>Ausstattung</legend>
        <p class="hinweis">Nur anhaken, was benötigt wird. Was ausgeschaltet ist, wird in Menü, Eingabe und Diagrammen ausgeblendet. Bereits erfasste Werte bleiben erhalten.</p>
        <div class="unterteil">Zähler</div>
        ${wahlZaehler.map(z => `<label class="haken"><input type="checkbox" data-zv="${esc(z.id)}" ${z.aus ? '' : 'checked'}> ${esc(z.name)}</label>`).join('')}
        <div class="unterteil">Haustechnik</div>
        ${aus.map(([k, t]) => `<label class="haken"><input type="checkbox" data-e="${k}" ${e[k] ? 'checked' : ''}> ${t}</label>`).join('')}
        <label class="feld" id="eAnbieterFeld">Monatswerte der PV-Anlage abrufen von<select id="eAnbieter">
          <option value="">– keinem (alles von Hand eintragen) –</option>
          ${Object.entries(ANBIETER).map(([k, x]) => `<option value="${k}" ${e.pvAnbieter === k ? 'selected' : ''}>${x.name}</option>`).join('')}
        </select><small class="hinweis">SENEC und 1KOMMA5° brauchen ein Abrufprogramm auf einem Windows-PC. Ohne dieses „keinem“ wählen und die Monatswerte von Hand eintragen.</small></label>
        <div id="eAbrufFeld"><label class="haken"><input type="checkbox" id="eAbruf" ${anbieterAufGeraet() ? 'checked' : ''}> Werte vom Anbieter auf diesem Gerät übernehmen</label>
          <p class="hinweis">Gilt nur für dieses Gerät und diesen Datenbestand. Ohne Haken kann man hier die Daten ansehen und von Hand ändern, aber es werden keine Werte vom Anbieter übernommen – z. B. wenn du die Daten eines anderen nur ansehen willst, der selbst abruft.</p></div>
        <label class="feld">Kilometerstand bei Beginn der Aufzeichnung (E-Auto)<input id="eKm" inputmode="decimal" value="${esc(eingabeWert(e.kmStart))}"></label>
        <div class="zwei"><label class="feld">Postleitzahl (für den Strompreisvergleich)<input id="ePlz" inputmode="numeric" value="${esc(e.plz || '')}"></label>
        <label class="feld">Ort<input id="eOrt" value="${esc(e.ort || '')}"></label></div>
        ${e.pv ? '<p><a href="#referenz">Referenzwerte je Jahr (Strompreis, alte Heizung, Diesel …)</a></p>' : ''}
      </fieldset>
      <fieldset class="gruppe"><legend>Zähler: Einheiten und Farben</legend>
        <div class="tabellenrahmen"><table class="tabelle eingabe"><thead><tr><th>Name</th><th>Einheit</th><th>Einheit Vertrag</th><th>Nachkomma</th><th>Farbe</th><th>Art</th></tr></thead><tbody>${zl}</tbody></table></div>
        <button class="knopf" id="eZNeu">Weiteren Zähler anlegen</button>
      </fieldset>
      <div class="knopfreihe"><button class="knopf haupt gross" id="eSpeichern">Einstellungen speichern</button></div>
      <p class="hinweis">Datenstand: ${daten.quelle ? 'übernommen aus „' + esc(daten.quelle) + '“' : ''} ${daten.geaendert ? '· zuletzt geändert ' + new Date(daten.geaendert).toLocaleString('de-DE') : ''}</p>
    </section>`;
    const uebernehmen = () => {
      inhalt.querySelectorAll('[data-e]').forEach(c => { e[c.dataset.e] = c.checked; });
      e.pvAnbieter = $('#eAnbieter').value;
      anbieterAufGeraetSetzen($('#eAbruf').checked);
      inhalt.querySelectorAll('[data-zv]').forEach(c => { const z = zaehler(c.dataset.zv); if (c.checked) delete z.aus; else z.aus = true; });
      const km = zahlLesen($('#eKm').value); e.kmStart = Number.isNaN(km) ? e.kmStart : km;
      e.plz = $('#ePlz').value.trim(); e.ort = $('#eOrt').value.trim();
      inhalt.querySelectorAll('tbody tr[data-i]').forEach(tr => {
        const z = daten.zaehler[Number(tr.dataset.i)];
        tr.querySelectorAll('[data-f]').forEach(i => {
          const f = i.dataset.f;
          if (f === 'nachkomma') z.nachkomma = Math.max(0, Math.min(4, Number(i.value) || 0));
          else z[f] = i.value.trim() || z[f];
        });
      });
      sonderZaehlerSicherstellen();
    };
    // ausgeschaltete Zähler in der Tabelle ausblenden – sofort beim An-/Abhaken
    const zeilenSicht = () => inhalt.querySelectorAll('tr[data-schalter]').forEach(tr => {
      const c = inhalt.querySelector(`input[type=checkbox][${tr.dataset.schalter}]`);
      tr.hidden = !!c && !c.checked;
    });
    // Anbieter-Auswahl nur bei PV-Anlage
    const anbieterSicht = () => {
      const pvAn = inhalt.querySelector('input[data-e="pv"]').checked;
      $('#eAnbieterFeld').hidden = !pvAn;
      $('#eAbrufFeld').hidden = !pvAn || !$('#eAnbieter').value;
    };
    inhalt.querySelector('input[data-e="pv"]').addEventListener('change', anbieterSicht);
    $('#eAnbieter').addEventListener('change', anbieterSicht);
    anbieterSicht();
    inhalt.querySelectorAll('[data-e], [data-zv]').forEach(c => c.addEventListener('change', zeilenSicht));
    zeilenSicht();
    $('#eSpeichern').onclick = async () => {
      uebernehmen();
      const name = $('#eName').value.trim();
      if (name && name !== p.name) { S.umbenennen(p.id, name); daten.name = name; }
      if (await speichern('Einstellungen gespeichert.')) { navAktualisieren(); ansichtEinstellungen(); senecOffen = 0; senecAutomatisch(); }
    };
    $('#eZNeu').onclick = () => {
      uebernehmen();
      const id = 'z' + (Math.max(0, ...daten.zaehler.filter(z => /^z\d+$/.test(z.id)).map(z => Number(z.id.slice(1)))) + 1);
      daten.zaehler.push({ id, name: 'Neuer Zähler', einheit: 'kWh', vertragEinheit: 'kWh', art: 'verbrauch', farbe: '#16a085', nachkomma: 0 });
      daten.vertraege[id] = [];
      ansichtEinstellungen();
    };
    if ($('#eAbmelden')) $('#eAbmelden').onclick = () => { if (confirm('Auf diesem Gerät für „' + p.name + '“ abmelden?')) { window.OneDrive.abmelden(); laden(); } };
    $('#eExport').onclick = () => {
      const b = new Blob([JSON.stringify(daten, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `verbrauch-daten_${(p.name || 'daten').replace(/[^\wäöüÄÖÜß-]+/g, '-')}_${heute()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#eImport').onclick = () => jsonEinlesen(false);
    if ($('#eSicherungen')) $('#eSicherungen').onclick = () => sicherungenZeigen(p);
    $('#eNeu').onclick = () => {
      const name = $('#eNeuName').value.trim();
      if (!name) return melden('Bitte einen Namen eingeben.', 'fehler');
      S.neuesProfil(name, $('#eNeuQuelle').value);
      location.hash = '#start';
      laden();
    };
    inhalt.querySelectorAll('[data-wechsel]').forEach(b => { b.onclick = () => { S.aktivieren(b.dataset.wechsel); location.hash = '#start'; laden(); }; });
    inhalt.querySelectorAll('[data-weg]').forEach(b => {
      b.onclick = () => {
        const x = S.profile().find(y => y.id === b.dataset.weg);
        if (!confirm(`„${x.name}“ aus der Liste dieses Geräts entfernen?` + (x.quelle === 'onedrive' ? '\nDie Daten im OneDrive bleiben erhalten.' : '\nACHTUNG: Die Daten liegen nur in diesem Browser und gehen verloren.'))) return;
        const aktiv = S.aktivId();
        S.entfernen(x.id); S.aktivieren(aktiv);
        navAktualisieren(); ansichtEinstellungen();
      };
    });
  }

  // ------------------------------------------------------------------ Start
  (async function start() {
    try {
      if (window.OneDrive && window.OneDrive.eingerichtet()) {
        const r = await window.OneDrive.rueckkehr();
        if (r === 'fenster') { document.body.innerHTML = '<p style="padding:2em">Angemeldet. Dieses Fenster schließt sich.</p>'; return; }
        if (r && r.profil) S.aktivieren(r.profil);
      }
    } catch (e) { melden(e.message, 'fehler'); }
    const p = S.aktiv();
    if (p) S.aktivieren(p.id);
    await laden();
    // SENEC: gleich prüfen und noch ein paar Mal, falls „SENEC abrufen“ gerade erst im Hintergrund läuft und OneDrive noch hochlädt
    [0, 45, 120, 300].forEach(s => setTimeout(senecAutomatisch, s * 1000));
  })();
})();
