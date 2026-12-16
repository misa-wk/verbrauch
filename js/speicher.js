/*
 * Profile und Speicherorte.
 *  Ein Profil = ein Datenbestand (z. B. „Unsere Daten“, „Daten Vater“).
 *  Quelle „onedrive“: Datei verbrauch-daten.json im OneDrive-App-Ordner des angemeldeten Kontos.
 *  Quelle „browser“: nur in diesem Browser (zum Ausprobieren oder solange OneDrive nicht eingerichtet ist).
 */
(function (global) {
  'use strict';
  const S_PROFILE = 'verbrauch.profile', S_AKTIV = 'verbrauch.aktiv', S_DATEN = 'verbrauch.daten.';
  const fehler = (name, text) => Object.assign(new Error(text), { name });
  const OD = () => global.OneDrive;

  const lesen = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };

  const Speicher = {
    onedriveMoeglich: () => !!(OD() && OD().eingerichtet()),
    profile: () => lesen(S_PROFILE, []),
    profileSetzen(l) { localStorage.setItem(S_PROFILE, JSON.stringify(l)); },
    aktivId: () => localStorage.getItem(S_AKTIV),
    aktiv() { const l = Speicher.profile(); return l.find(p => p.id === Speicher.aktivId()) || l[0] || null; },
    aktivieren(id) {
      localStorage.setItem(S_AKTIV, id);
      const p = Speicher.aktiv();
      if (p && OD()) OD().profilSetzen(p.id);
    },
    neuesProfil(name, quelle) {
      const l = Speicher.profile();
      const id = 'p' + Date.now().toString(36);
      l.push({ id, name, quelle });
      Speicher.profileSetzen(l);
      Speicher.aktivieren(id);
      return id;
    },
    umbenennen(id, name) { Speicher.profileSetzen(Speicher.profile().map(p => p.id === id ? { ...p, name } : p)); },
    entfernen(id) {
      const p = Speicher.profile().find(x => x.id === id);
      if (p && p.quelle === 'onedrive' && OD()) { OD().profilSetzen(id); OD().abmelden(); }
      localStorage.removeItem(S_DATEN + id);
      Speicher.profileSetzen(Speicher.profile().filter(x => x.id !== id));
      const rest = Speicher.profile();
      if (rest.length) Speicher.aktivieren(rest[0].id); else localStorage.removeItem(S_AKTIV);
    },

    /** Braucht das aktive Profil eine Anmeldung? */
    anmeldungNoetig() { const p = Speicher.aktiv(); return !!p && p.quelle === 'onedrive' && !OD().angemeldet(); },

    async laden() {
      const p = Speicher.aktiv();
      if (!p) throw fehler('KeinProfil', 'Noch kein Profil angelegt.');
      if (p.quelle === 'onedrive') { OD().profilSetzen(p.id); return OD().laden(); }
      const t = localStorage.getItem(S_DATEN + p.id);
      if (!t) throw fehler('KeineDatei', 'Für dieses Profil sind noch keine Daten vorhanden.');
      return JSON.parse(t);
    },
    async speichern(daten) {
      const p = Speicher.aktiv();
      const text = JSON.stringify(daten, null, 1);
      if (p.quelle === 'onedrive') return OD().speichern(text);
      localStorage.setItem(S_DATEN + p.id, text);
    },
    async neuerStand() {
      const p = Speicher.aktiv();
      return !!p && p.quelle === 'onedrive' && OD().neuerStand();
    },
    ortText() {
      const p = Speicher.aktiv();
      if (!p) return '';
      return p.quelle === 'onedrive' ? 'OneDrive' : 'nur dieser Browser';
    }
  };
  global.Speicher = Speicher;
})(window);
