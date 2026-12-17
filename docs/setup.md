# RP Desk mit Adapter starten

Für die lokale Variante brauchst du Git, Node.js 24 und für den hier verwendeten statischen Webserver Python 3. Führe die folgenden Befehle in PowerShell im entpackten Paket oder im Plugin-Checkout aus. Der Zielordner `RPHub-Deck` muss neu sein.

```powershell
git clone https://github.com/SHaagmann/RPHub.git ..\RPHub-Deck
git -C ..\RPHub-Deck switch --detach 60e2ca64c41b61b518e15d434d9cc22e9ef3c4fa
node scripts/apply-rphub.mjs ..\RPHub-Deck
Set-Location ..\RPHub-Deck
node --test
py -m http.server 4173 --bind 127.0.0.1
```

Der Patch prüft Commit und Arbeitsverzeichnis. Er fügt den Integrationsadapter, Prüfcode und Tests hinzu und aktualisiert Anwendung, Changelog und Offline-Cache. Der Server liefert nur die statische Website. Du kannst ihn mit Strg+C beenden.

1. Öffne [localhost:4173](http://localhost:4173/) im Browser mit der Erweiterung. Wähle dieselbe Adresse in den Einstellungen der Taste **RP Desk öffnen**.
2. Lege zum Testen einen fiktiven Charakter an. Der lokale Browser-Speicher ist getrennt von GitHub Pages. Ein Umzug erfordert einen bewussten Export und Import über die vorhandenen Backup-Funktionen. Sichere vorhandene Daten zuerst.
3. Wähle unter **Tool-Einstellungen** die gewünschten Charaktere und Module und aktiviere die Integration. Öffne das Erweiterungsmenü und wähle **localhost:4173 verbinden**.
4. Zum Wechsel des Tabs zuerst trennen, dann im neuen Tab erneut freigeben und verbinden. Neuladen beendet die Freigabe. Das Öffnen einer Adresse per Taste wählt keinen Tab automatisch aus.

Für die Pages-Variante müssen die durch das Skript erzeugten Änderungen zuerst im RPHub-Projekt geprüft und unter `https://shaagmann.github.io/RPHub/` bereitgestellt werden. Nach einem PWA-Update erst die Aktivierung abwarten und dann neu laden. Bei direktem Start über `file://` bleibt die Live-Verbindung ausgeschaltet.
