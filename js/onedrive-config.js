/* Einstellungen der OneDrive-Anbindung. Die Anwendungs-ID ist kein Geheimnis: Sie benennt nur die App, ein Zugriff geht erst nach Anmeldung.
   Leer = OneDrive noch nicht eingerichtet; dann speichert die App nur im Browser dieses Geräts. */
window.ONEDRIVE_CONFIG = {
  appId: '636e8e8c-02d4-446d-8f93-df1a736f5491',   // „Anwendungs-ID (Client)“ aus der App-Registrierung „Verbrauch“ bei Microsoft
  anmeldung: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/',   // nur private Microsoft-Konten
  graph: 'https://graph.microsoft.com/v1.0/me/drive/special/approot'       // nur der eigene App-Ordner im OneDrive
};
