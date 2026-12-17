/*
 * OneDrive-Zugriff ohne eigenen Server (übernommen aus der Abrechnungs-App, erweitert um mehrere Profile).
 *  - Anmeldung beim privaten Microsoft-Konto (OAuth 2.0, Authorization Code mit PKCE). Das Passwort sieht nur Microsoft.
 *  - Berechtigung „Files.ReadWrite.AppFolder“: nur der eigene App-Ordner (OneDrive\Apps\<App-Name>), nicht das übrige OneDrive.
 *  - Jedes Profil („Unsere Daten“, „Daten Vater“) hat seine eigene Anmeldung – so kann ein Gerät beide Konten nutzen.
 */
(function (global) {
  'use strict';
  const CFG = global.ONEDRIVE_CONFIG || {};
  const UMFANG = 'Files.ReadWrite.AppFolder offline_access';
  const DATEI = 'verbrauch-daten.json';
  const S_ANFRAGE = 'verbrauch.anfrage', KANAL = 'verbrauch-anmeldung';
  const ZIEL = location.origin + location.pathname.replace(/index\.html$/, '');

  const fehler = (name, text) => Object.assign(new Error(text), { name });
  const b64url = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const zufall = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

  let profil = 'standard';
  const sToken = (p = profil) => 'verbrauch.zugang.' + p;

  // ---------- Schlüssel (je Profil) ----------
  const dauerhaft = () => !!localStorage.getItem(sToken());
  const tokenLesen = (p = profil) => { try { return JSON.parse(localStorage.getItem(sToken(p)) || sessionStorage.getItem(sToken(p))); } catch (e) { return null; } };
  function tokenSetzen(t, merken, p = profil) {
    const k = sToken(p);
    const wo = merken === undefined ? (localStorage.getItem(k) ? localStorage : sessionStorage) : (merken ? localStorage : sessionStorage);
    localStorage.removeItem(k); sessionStorage.removeItem(k);
    if (t) wo.setItem(k, JSON.stringify(t));
  }
  async function tokenHolen(felder, merken, p = profil) {
    let r;
    try {
      r = await fetch(CFG.anmeldung + 'token', { method: 'POST', body: new URLSearchParams({ client_id: CFG.appId, scope: UMFANG, ...felder }) });
    } catch (e) { throw fehler('NetzFehler', 'Keine Internetverbindung.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status >= 500 || r.status === 429) throw fehler('NetzFehler', 'Die Microsoft-Anmeldung ist gerade nicht erreichbar.');
      throw fehler('AnmeldungFehler', 'Die Anmeldung ist abgelaufen.');
    }
    const alt = tokenLesen(p) || {};
    tokenSetzen({ zugriff: j.access_token, bis: Date.now() + (j.expires_in - 120) * 1000, erneuern: j.refresh_token || alt.erneuern }, merken, p);
    return j.access_token;
  }
  const laufend = {};   // laufende Erneuerung je Profil
  async function zugriff(erzwingen, p = profil) {
    const t = tokenLesen(p);
    if (!t) throw fehler('AnmeldungFehler', 'Bitte anmelden.');
    if (!erzwingen && t.zugriff && t.bis > Date.now()) return t.zugriff;
    if (!t.erneuern) throw fehler('AnmeldungFehler', 'Die Anmeldung ist abgelaufen.');
    laufend[p] = laufend[p] || tokenHolen({ grant_type: 'refresh_token', refresh_token: t.erneuern }, undefined, p).finally(() => { delete laufend[p]; });
    return laufend[p];
  }

  // ---------- Anmeldung ----------
  async function anfrage(art, merken) {
    const pruef = zufall(48), status = art + '.' + profil + '.' + zufall(16);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pruef));
    const adresse = CFG.anmeldung + 'authorize?' + new URLSearchParams({ client_id: CFG.appId, response_type: 'code', redirect_uri: ZIEL,
      response_mode: 'fragment', scope: UMFANG, state: status, code_challenge: b64url(hash), code_challenge_method: 'S256', prompt: 'select_account' });
    return { adresse, daten: { pruef, status, merken: !!merken, profil } };
  }
  async function einloesen(antwort, a) {
    if (!a || antwort.get('state') !== a.status) throw fehler('AnmeldungFehler', 'Die Anmeldung passt nicht zu dieser Seite. Bitte noch einmal anmelden.');
    if (antwort.get('error')) throw fehler('AnmeldungFehler', antwort.get('error') === 'access_denied' ? 'Die Anmeldung wurde abgebrochen.' : 'Microsoft meldet: ' + (antwort.get('error_description') || antwort.get('error')));
    profil = a.profil;
    await tokenHolen({ grant_type: 'authorization_code', code: antwort.get('code'), redirect_uri: ZIEL, code_verifier: a.pruef }, a.merken);
  }
  async function anmelden(merken) {
    const a = await anfrage('seite', merken);
    sessionStorage.setItem(S_ANFRAGE, JSON.stringify(a.daten));
    location.assign(a.adresse);
  }
  /** Erneut anmelden in einem zweiten Fenster – die offene Seite bleibt stehen */
  function anmeldenImFenster() {
    const w = global.open('', '_blank');
    if (!w) return Promise.reject(fehler('AnmeldungFehler', 'Der Browser hat das Anmeldefenster blockiert. Bitte Fenster für diese Seite erlauben.'));
    return anfrage('fenster', dauerhaft()).then(a => new Promise((ok, err) => {
      const kanal = new BroadcastChannel(KANAL);
      const ende = setTimeout(() => { kanal.close(); err(fehler('AnmeldungFehler', 'Die Anmeldung wurde nicht abgeschlossen.')); }, 5 * 60000);
      kanal.onmessage = ev => {
        const antwort = new URLSearchParams(ev.data);
        if (antwort.get('state') !== a.daten.status) return;
        clearTimeout(ende); kanal.close();
        einloesen(antwort, a.daten).then(ok, err);
      };
      w.location.href = a.adresse;
    }));
  }
  /** Rückkehr von der Microsoft-Seite. Ergebnis: '' | 'fenster' | { profil } */
  async function rueckkehr() {
    const antwort = new URLSearchParams(location.hash.slice(1));
    const status = antwort.get('state');
    if (!status || !(antwort.get('code') || antwort.get('error'))) return '';
    history.replaceState(null, '', ZIEL);
    if (status.startsWith('fenster.')) {
      const k = new BroadcastChannel(KANAL); k.postMessage(antwort.toString());
      setTimeout(() => { k.close(); global.close(); }, 300);
      return 'fenster';
    }
    let a = null; try { a = JSON.parse(sessionStorage.getItem(S_ANFRAGE)); } catch (e) { /* keine Anfrage */ }
    sessionStorage.removeItem(S_ANFRAGE);
    await einloesen(antwort, a);
    return { profil: a.profil };
  }

  // ---------- Dateien im App-Ordner ----------
  const pfad = p => ':/' + p.split('/').map(encodeURIComponent).join('/');
  async function graph(adresse, opt = {}, zweiterVersuch, p = profil) {
    const schluessel = await zugriff(zweiterVersuch, p);
    let r;
    try { r = await fetch(adresse.startsWith('http') ? adresse : CFG.graph + adresse, { cache: 'no-store', ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + schluessel } }); }
    catch (e) { throw fehler('NetzFehler', 'OneDrive ist nicht erreichbar. Bitte die Internetverbindung prüfen.'); }
    if (r.status === 401 && !zweiterVersuch) return graph(adresse, opt, true, p);
    if (r.status === 401) throw fehler('AnmeldungFehler', 'Die Anmeldung ist abgelaufen.');
    return r;
  }
  const pruefen = (r, was) => { if (!r.ok) throw new Error(`${was} (OneDrive-Fehler ${r.status}).`); return r; };
  async function eintrag(p, prof = profil) {
    const r = await graph(pfad(p), {}, false, prof);
    if (r.status === 404) return null;
    return pruefen(r, `„${p}“ konnte nicht gelesen werden`).json();
  }
  async function inhalt(e) {
    let r;
    try { r = await fetch(e['@microsoft.graph.downloadUrl'], { cache: 'no-store' }); }
    catch (x) { throw fehler('NetzFehler', 'OneDrive ist nicht erreichbar. Bitte die Internetverbindung prüfen.'); }
    return pruefen(r, `„${e.name}“ konnte nicht geladen werden`);
  }
  const schreiben = (p, text, kopf) => graph(pfad(p) + ':/content', { method: 'PUT', body: text, headers: { 'Content-Type': 'application/json', ...kopf } });

  // ---------- Sicherungen: die 10 neuesten bleiben, ältere werden gelöscht (OneDrive-Papierkorb) ----------
  const SICHERUNG = 'verbrauch-daten_', ANZAHL_SICHERUNGEN = 10;
  const zeitstempel = () => { const d = new Date(), z = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`; };
  async function sicherungenListe() {
    const namen = [];
    let adresse = pfad('sicherungen') + ':/children?$select=name&$top=200';
    while (adresse) {
      const r = await graph(adresse);
      if (r.status === 404) return [];
      const j = await pruefen(r, 'Die Sicherungen konnten nicht gelesen werden').json();
      j.value.forEach(e => namen.push(e.name));
      adresse = j['@odata.nextLink'] || null;
    }
    return namen.filter(n => n.startsWith(SICHERUNG) && n.endsWith('.json')).sort().reverse();   // neueste zuerst
  }
  async function aufraeumen() {
    for (const n of (await sicherungenListe()).slice(ANZAHL_SICHERUNGEN)) await graph(pfad('sicherungen/' + n), { method: 'DELETE' });
  }

  let stand = null, geladenerText = null;

  global.OneDrive = {
    eingerichtet: () => !!CFG.appId,
    profilSetzen(id) { if (id !== profil) { profil = id; stand = null; geladenerText = null; } },
    angemeldet: () => !!tokenLesen(),
    anmelden, anmeldenImFenster, rueckkehr,
    abmelden() { tokenSetzen(null); stand = null; geladenerText = null; },
    async laden() {
      const e = await eintrag(DATEI);
      if (!e) { stand = 'neu'; throw fehler('KeineDatei', 'Im OneDrive-App-Ordner liegt noch keine Datendatei.'); }
      const text = await (await inhalt(e)).text();
      stand = e.cTag; geladenerText = text;
      return JSON.parse(text);
    },
    async neuerStand() {
      if (!stand || stand === 'neu') return false;
      const e = await eintrag(DATEI);
      return !!e && e.cTag !== stand;
    },
    async speichern(text) {
      const e = await eintrag(DATEI);
      if (stand === 'neu' && e) throw fehler('KonfliktFehler', 'Ein anderes Gerät hat inzwischen gespeichert.');
      if (stand !== 'neu' && (!stand || !e || e.cTag !== stand)) throw fehler('KonfliktFehler', 'Ein anderes Gerät hat inzwischen gespeichert.');
      if (geladenerText) {   // erste Speicherung nach dem Öffnen: bisherige Fassung sichern (wie die Backup-Dateien der Excel-Tabelle)
        pruefen(await schreiben(`sicherungen/${SICHERUNG}${zeitstempel()}.json`, geladenerText), 'Die Sicherung konnte nicht angelegt werden');
        geladenerText = null;
        try { await aufraeumen(); } catch (x) { /* Aufräumen darf das Speichern nicht verhindern */ }
      }
      const r = await schreiben(DATEI, text, e ? { 'If-Match': e.eTag } : {});
      if (r.status === 412 || r.status === 409) throw fehler('KonfliktFehler', 'Ein anderes Gerät hat inzwischen gespeichert.');
      stand = (await pruefen(r, 'Speichern fehlgeschlagen').json()).cTag;
    },
    /** Beliebige JSON-Datei im App-Ordner lesen (z. B. senec-monate.json vom Abruf-Programm); null, wenn es sie nicht gibt */
    async dateiLesen(name) {
      const e = await eintrag(name);
      if (!e) return null;
      return { inhalt: JSON.parse(await (await inhalt(e)).text()), geaendert: e.lastModifiedDateTime };
    },
    /** Dieselbe Datei aus dem App-Ordner eines anderen Datenbestands dieses Geräts (z. B. 1KOMMA5°-Abruf am PC des Sohnes für die Daten des Vaters); null, wenn dort nicht angemeldet oder nicht vorhanden */
    async dateiLesenBei(prof, name) {
      if (!tokenLesen(prof)) return null;
      const e = await eintrag(name, prof);
      if (!e) return null;
      return { inhalt: JSON.parse(await (await inhalt(e)).text()), geaendert: e.lastModifiedDateTime };
    },
    /** Sicherungen zum Wiederherstellen: Namen, neueste zuerst */
    sicherungen: () => sicherungenListe(),
    async sicherungLaden(name) {
      const e = await eintrag('sicherungen/' + name);
      if (!e) throw new Error(`Die Sicherung „${name}“ gibt es nicht mehr.`);
      return JSON.parse(await (await inhalt(e)).text());
    },
    /** Jetzigen Stand als Sicherung ablegen (vor dem Wiederherstellen – so lässt es sich rückgängig machen) */
    async sichern(text) {
      pruefen(await schreiben(`sicherungen/${SICHERUNG}${zeitstempel()}.json`, text), 'Die Sicherung konnte nicht angelegt werden');
      geladenerText = null;
      try { await aufraeumen(); } catch (x) { /* egal */ }
    },
    async konfliktSichern(name, text) { pruefen(await schreiben('sicherungen/' + name, text), 'Die eigene Fassung konnte nicht gesichert werden'); }
  };
})(window);
