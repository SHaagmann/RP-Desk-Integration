# ADR 1 · Lokale Kopplung

Für die Beta entstehen zuerst der gemeinsame Nachrichtenvertrag und der Adapter mit synthetischen Tests, dann Transport, Tasten, Inspector und das Windows-Paket. Grundlage ist RPHub 60e2ca64, 76 Tests bestanden vor dem Umbau. Die Integrationsdateien und der Patch bleiben in diesem Repository.

Der Benutzer wählt einen Tab und gibt Charaktere und Module nur für diese Sitzung frei. Der isolierte Inhaltscode akzeptiert ein enges Nachrichtenformat. Die aktuelle Webseite kann Webnachrichten imitieren. Darum gelangen weder Systembefehle noch Anmeldeinformationen in diesen Kanal. Vorlagen kopiert ausschließlich RP Desk selbst. Die App liefert nur für freigegebene Module aggregierte Werte und IDs für die Tastenauswahl.

Der MV3-Worker verbindet den Tab über Native Messaging mit RPDeskHost. Eine zweite Betriebsart desselben Programms dient dem Node-Plugin als Pipe-Server. So bleiben SID-Prüfung, DPAPI und die gegenseitige Challenge-Response in .NET. Das Plugin startet diesen Helfer ohne Shell. Es gibt keinen Netzwerkdienst, keine Warteschlange und keine weitere Datenbank.

RPHub ist allein für Änderungen zuständig. Für Zeitmarken prüft der Adapter unter dem vorhandenen Web Lock erneut Revision, Profil, Formulare und Modulrechte. Er speichert die ergänzte Kopie über writeSnapshot vor Übernahme in die laufende App. Andere Tabs pausieren über den vorhandenen Storage-Vergleich. Eine Anfrage ohne Antwort wird nicht wiederholt. Ein neuer Snapshot ist Voraussetzung für die nächste Taste.
