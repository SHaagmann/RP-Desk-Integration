# RP Desk Integration

Mit **RP Desk für Stream Deck** öffnest du Akten, wechselst zwischen freigegebenen Charakteren und setzt Zeitmarken. Die Beta 0.1.0-beta.1 enthält 16 Tasten für **Windows 11 x64** und **Stream Deck Desktop ab 7.1**.

**Für Live-Daten brauchst du RPHub mit Adapter.** Die geprüfte [öffentliche RP-Desk-Seite](https://shaagmann.github.io/RPHub/) lief bei der Entwicklung noch mit Version 2.7. Dieses Repository enthält die Anpassung für [RPHub 60e2ca64](https://github.com/SHaagmann/RPHub/tree/60e2ca64c41b61b518e15d434d9cc22e9ef3c4fa) als Patch. Du kannst sie lokal testen. Ohne Adapter funktionieren das Öffnen der Seite, die Anleitung und die lokale Dienstuhr.

## Einrichtung

1. Lade das Artefakt **RP-Desk-0.1.0-beta.1-win-x64** aus einem erfolgreichen [Windows-Build](https://github.com/SHaagmann/RP-Desk-Integration/actions/workflows/windows.yml) herunter und entpacke es dauerhaft. Alternativ erstelle es mit den Befehlen unten.
2. Öffne im entpackten Ordner PowerShell und starte `.\install-host.ps1`. Prüfe den Herausgeber und bestätige die Kopplung mit `JA`. Der Helfer läuft im aktuellen Benutzerkonto. Der Beta-Build ist unsigniert.
3. Aktiviere in `chrome://extensions` oder `edge://extensions` den Entwicklermodus. Wähle **Entpackte Erweiterung laden** und den Ordner `extension`.
4. Öffne `com.shaagmann.rp-desk.streamDeckPlugin` per Doppelklick und bestätige die Installation in Stream Deck.
5. [Starte das angepasste RPHub](docs/setup.md). In **Tool-Einstellungen → Stream Deck** wählst du den aktiven Charakter, ggf. weitere Charaktere sowie die gewünschten Module. Klicke **Stream Deck Integration aktivieren**.
6. Öffne im selben Tab das Erweiterungsmenü und wähle den passenden Standort. Erlaube den Zugriff auf diese Website. Ziehe in Stream Deck unter **RP Desk** zuerst **Verbindung** und **Aktiver Charakter** auf zwei Tasten.

![Freigabe von Profilen und Modulen in RP Desk mit synthetischen Testdaten](docs/permissions.png)

## Tasten belegen

| Tasten | Verhalten |
| --- | --- |
| RP Desk öffnen, Verbindung | Öffnen die gewählte Startseite bzw. die Einrichtungshilfe. Die Verbindungstaste zeigt den Status und die letzte Aktualisierung. |
| Modul öffnen, Aktiver Charakter, Charakter wechseln | Springen zum gewählten Modul, zur Charakterübersicht oder zum ausdrücklich gewählten Profil. Für die beiden Charaktertasten das Modul Charaktere freigeben. |
| Offene Akten, Akte öffnen, Offene Aufgaben, Nächste Frist | Zeigen Zähler oder Restzeit und öffnen die jeweilige Ansicht bzw. eine bestimmte Akte. Überfällige Fristen bleiben sichtbar. |
| Zeitmarke | Legt pro Druck einen Timeline-Eintrag mit dem konfigurierten Text und der lokalen Uhrzeit an. |
| Schnellnotiz, Vorlage kopieren | Öffnen den Dialog bzw. kopieren die unveränderte Vorlage im fokussierten Tab. Offene Platzhalter bleiben erhalten. |
| Dienstzeit | Startet und pausiert die gemeinsame lokale Uhr. Ein Neustart des Plugins setzt sie zurück. |
| Nächste Rate, Lagerbestand, Minigolf | Zeigen die nächste Rate, die Menge eines Artikels bzw. die erste unvollständige Bahn der gewählten Runde. Der Druck öffnet das Modul. |

![Tastenkonfiguration für eine Zeitmarke mit simulierter Verbindung](docs/inspector.png)

Eine feste Charakterbindung verhindert eine Aktion auf einem anderen Profil. Den Titel kannst du mit einem kurzen Alias überschreiben. Für Akten, Vorlagen und Lagerartikel findest du die passenden IDs direkt im Browser unter **IDs für die Tastenbelegung nachschlagen**. Inhalte und Artikelbezeichnungen bleiben dort.

## Probleme beheben

- **Einrichten** bedeutet, dass der Helfer oder die Kopplung fehlt. Installiere den Host und starte Stream Deck neu.
- **Adapter prüfen** erscheint bei fehlender oder inkompatibler Browser-Anbindung. Prüfe den Tab und die Version. Warte bei einem PWA-Update die Aktivierung ab und lade die Seite neu.
- **Gesperrt** oder **Freigabe fehlt** erfordert einen sichtbaren und freigegebenen Bereich und das richtige Profil. Nach jedem Neuladen erneut aktivieren und verbinden.
- **Konflikt** erfordert eine Prüfung offener Eingaben. Bei Änderungen in einem anderen Tab sichere eigene Entwürfe vor dem Neuladen. **Speicher prüfen** weist auf einen Speicherfehler hin.
- Bei **Unklar** zuerst in die Timeline schauen. Das Plugin wiederholt den Auftrag nach einem Timeout nicht. **Offline** und **Veraltet** sperren Befehle an RP Desk.

## Datenschutz, Update und Entfernung

Die Anbindung ist standardmäßig aus. **Deck trennen** widerruft die Freigabe. RP Desk behält die Datenhoheit. Die Verbindung läuft lokal über Native Messaging und eine Windows-Pipe, ohne Spielzugriff, StateV-Abfragen oder Telemetrie. [Sicherheitsmodell und Datengrenzen](docs/security.md)

Für Updates erst trennen und Browser und Stream Deck schließen. Aktualisiere den entpackten Ordner, führe das Installationsskript erneut aus, lade die Erweiterung neu und öffne das neue Plugin-Paket. Zum Schlüsselwechsel verwende `.\install-host.ps1 -Rotate`. Zur Entfernung lösche Plugin und Erweiterung, beende beide Programme und starte `.\uninstall-host.ps1`. Das Skript entfernt den Helfer, die Registrierung und das Schlüsselmaterial. RP-Desk-Daten bleiben erhalten.

## Aus dem Quellcode bauen

Benötigt werden Node.js 24 mit npm und das .NET 10 SDK. Im Repository ausführen

```sh
npm ci
npm run lint
npm test
dotnet run --project native/TransportTests
npm run package
npm run validate
npm run test:sdk
```

`npm run package` führt TypeScript-Prüfung, Build, Elgato-Prüfung, Paketierung und Veröffentlichung des eigenständig lauffähigen Windows-Helfers im lokalen Ausgabeordner aus. Der vollständige Installationsordner liegt unter `dist/RP-Desk`. Für das Plugin allein genügt `npm run pack`.

[Architektur](docs/architecture.md) · [Kompatibilität und Teststand](docs/release-compatibility.md)
