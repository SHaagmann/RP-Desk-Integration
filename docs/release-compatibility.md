# Kompatibilität der Beta 0.1.0-beta.1

| Komponente | Stand |
| --- | --- |
| Stream Deck | Windows 11 x64, Desktop ab 7.1, SDK 3, Node 24, Manifest 0.1.0.1 |
| Entwicklung | Node 24, npm-Lockfile, @elgato/streamdeck 3.0.8, CLI 1.10.7, TypeScript 5.9.3 |
| Browser | Chrome oder Edge ab Chromium 116 mit Native Messaging und entpackter MV3-Erweiterung |
| Host | .NET 10 win-x64, eigenständige EXE, pro Windows-Benutzer gekoppelt |
| RPHub | [60e2ca64](https://github.com/SHaagmann/RPHub/commit/60e2ca64c41b61b518e15d434d9cc22e9ef3c4fa) plus Adapter, lokaler Stand 2.8, Backup 1, Schema 4 |
| Vertrag | Protokoll 1 in `extension/protocol.js`, gemeinsames Testbeispiel in `tests/fixtures/v1.json` |

Das Skript kopiert denselben Vertrag und dieselben Testdaten in den RPHub-Checkout. Die V1-Erweiterung `choices` liefert begrenzte ID-Listen und Zusatzanzeigen. Die optionale Bestätigung `unresolved` weist auf offene Platzhalter hin. Der Kanal transportiert keine Vorlagentexte.

## Funktionsumfang

- **MUSS RP-01 bis RP-06** sind implementiert. Die Prüfung am physischen Gerät steht aus.
- **SOLL RP-07 und RP-08** sind implementiert. Die Zwischenablage benötigt einen fokussierten Tab und eine Browserfreigabe. Die Dienstzeit läuft nur während der Plugin-Sitzung.
- **SPÄTER RP-09** bleibt außerhalb dieser Beta. Dazu gehören zusätzliche Änderungen wie Minigolf-Schläge, Aufgabenabschluss und weitere Direktlinks.

## Teststand

| Fälle | Prüfung und Ergebnis |
| --- | --- |
| T01–T03 | 76 bestehende Tests vor dem Patch. Im lokalen Chromium-Test kam der Aufgabenstand nach dem Abhaken innerhalb von zwei Sekunden an. Profilauswahl und Zähler wurden mit Testdaten geprüft. |
| T04–T09 | Vier zusätzliche RPHub-Tests prüfen die Profildaten, doppelte Anfragen, Revisionen, versteckte Module, fehlgeschlagene Speicherung und Tab-Konflikte. Vitest simuliert verlorene Bestätigungen. |
| T10–T12 | Tests mit simulierter Uhr und Browser-API prüfen Verbindungsabbruch, Tab-Auswahl, Neuverbindung, Origin und Schema. .NET-Tests prüfen Längen, ungültige Daten und wechselseitige Pipe-Authentisierung. |
| T13–T14 | Backup- und StateV-Tests sowie Prüfung der übertragenen Felder mit synthetischen Testdaten. |
| T15 | Lokales Chromium mit altem 2.7-Cache, aktiviertem neuem Service Worker und anschließendem Offline-Neuladen lud 2.8 mit Adapter. Auf GitHub Pages wurde nur der bisherige Stand geprüft. |
| T16 | Windows-CI prüft den echten win-x64-Helfer mit DPAPI, Schlüsseltausch, Origin-Prüfung und Übertragung in beiden Richtungen. Der SDK-Test simuliert die Stream-Deck-Anwendung über einen lokalen WebSocket. Ein vollständiger Chrome-/Edge- und Gerätetest steht aus. |

Das Elgato-Manifest basiert auf der mit der CLI ausgelieferten Vorlage. Der interaktive Assistent benötigte unter Linux die Windows-Registry. Die entpackte Erweiterung konnte im verwalteten Testbrowser nicht geladen werden. Die beiden Screenshots zeigen die lokale RP-Desk-Oberfläche und den Inspector mit synthetischen Daten.

## Offener Test am Gerät

1. Installiere auf Windows 11 die Komponenten des gleichen Builds. Prüfe in Chrome und Edge getrennt die ID `djlcabfjgfahjmlfgmebadpibdoanimd` und die einmalige Kopplung.
2. Benutze zwei fiktive Charaktere. Gib Charaktere, Akten, Aufgaben, Fristen, Timeline und Notizen frei. Wähle genau einen Tab.
3. Belege mindestens die Tasten für aktiven Charakter, Akten, Aufgaben und Zeitmarke. Prüfe Navigation, den Aufgabenwechsel innerhalb von zwei Sekunden und genau eine Zeitmarke pro Druck.
4. Wechsle das Profil bei fester Bindung. Prüfe die Ablehnung, verstecke ein Tool und widerrufe die Freigabe. Kontrolliere, dass die Auswahl und Live-Anzeigen verschwinden.
5. Prüfe Schnellnotiz und Kopieren einer Vorlage mit offenen Platzhaltern im fokussierten Tab. Teste den laufenden Timer und die optionalen Anzeigen.
6. Schließe den Tab, beende den Erweiterungsworker und starte Stream Deck neu. Prüfe die Sperre bei Verbindungsverlust und verbinde erneut. Während der Unterbrechung gedrückte Tasten dürfen keine spätere Änderung auslösen.
7. Protokolliere Datum, Build, Browser- und Desktop-Versionen, Gerät sowie Ergebnisse je Aktion ohne personenbezogene Daten.
