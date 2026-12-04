# Oktoberrevolution – Definitive Edition (Update 152)

Das Spiel bleibt **eine einzige, offline lauffähige HTML-Datei** (`Oktoberrevolution_152.html`). Damit der Code
wartbar bleibt, liegt der Quelltext zerlegt in `src/` und wird per Skript wieder zusammengesetzt.

```
python3 tools/build.py          # baut Oktoberrevolution_152.html aus src/
```

Die Originaldatei (Update 151) liegt unverändert in `orig/`. Der Build mit unverändertem `src/` ist inhaltsgleich zu ihr
(geprüft, nur Leerzeilen weichen ab).

## Aufbau von `src/`

| Datei | Inhalt |
|---|---|
| `00-head.html`, `10-fonts.css`, `20-style.css`, `30-tbx.css` | Kopf, eingebettete Schrift, Grundstil, Tastenlayout |
| `35-polish.css` | **neu:** Oberflächen-Politur, Regisseur-Markierungen, Entscheidungsfenster |
| `40-body.html` | alle Bildschirme (Titel, Feldzug, Briefing, HUD, Pause, …) |
| `50-game.js` | das eigentliche Spiel (WebGL2-Renderer, Klangerzeugung, Welt, Missionen, Einheiten, Menüs, Strategiekarte) |
| `60-gfx.js` | **neu:** Grafik+ |
| `65-audio.js` | **neu:** Klang+ |
| `70-director.js` | **neu:** Einsatz-Regisseur (dynamische Missionen) |
| `90-credits.js` | Abspann |

Die neuen Module hängen nur an den vorhandenen Andockstellen (`G.hk.*`, `E.post`, `A._i()`); fehlt etwas davon, läuft das Spiel
wie vorher weiter.

## Was neu ist

**Fehler behoben**
- Im Nachbearbeitungs-Shader hatte ein `//` mitten in der Zeile die komplette Filmkurve/Farbkorrektur auskommentiert. Jetzt sauber getrennt
  und über `E.post` steuerbar.
- Alle Menüs hatten seitlich 0 px Rand (eine spätere `safe-area`-Regel überschrieb das Padding): Texte klebten am Bildschirmrand.
- Zwei wirkungslose Selbstzuweisungen entfernt (`T.si = T.si`, `P.moving = P.moving`).

**Grafik+** (`60-gfx.js`, `35-polish.css`)
- Farbgrading je Zeitalter (1917–20 warm, Kiel 1918 kalt, 1941–45 entsättigt, Kuba satt/warm, Korea gedämpft, Kurdistan staubig) und je Wetter, Filmkorn.
- Treffer, Explosionen und niedrige Gesundheit verziehen/entsättigen das Bild (chromatische Abweichung, Betäubung); roter Pulsrand bei < 30 % Gesundheit.
- Wetterebene über dem 3D-Bild: Regen mit Linsenringen, Schnee, Staub, Laub, Funken im Titelbild.
- Kräftigere Explosionen: Funkenregen, Staubring der Druckwelle, aufsteigende Rauchsäule, Lichtblitz.
- Oberfläche: weiche Bildschirmübergänge, Titelanimation, Hover-/Druck-Rückmeldung, dünne Scrollleisten, Kartenrand.
- Einstellung **EFFEKTE: VOLL / DEZENT / AUS** (Einstellungen → Spiel).

**Klang+** (`65-audio.js`)
- Explosionen räumlich (Laufzeit, Stereolage, Trümmerregen, Tieftöner); bei Nähe werden Musik und Umgebung abgesenkt, der Klang wird dumpf, ein Pfeifton im Ohr klingt nach.
- Schüsse mit Feld-Echo und Hülsenklirren; Schritte knirschen im Schnee und spritzen im Regen.
- Herzschlag, Atmen und gedämpfter Klang bei niedriger Gesundheit; Regenbett mit fernem Donner.
- Die Musik folgt dem Gefecht: voll besetzt bei Feindkontakt, sparsamer in Ruhe.
- Neue Geräusche: Funkknacken, Nachschubkiste, Verband, Querschläger, Warnsirene.

**Dynamische Missionen: Einsatz-Regisseur** (`70-director.js`)
Der Regisseur bewertet laufend Druck und Lage (eigene Gesundheit, Verluste, Gegner in der Nähe, Kampferfolge) und löst passende Ereignisse aus.
Wer dominiert, bekommt härtere Lagen; wer ins Hintertreffen gerät, bekommt Hilfe (Nachschub, Verstärkung).
- **Hinterhalt** vor oder neben dem Spieler · **Gegenstoß**, nachdem ein Sektor genommen wurde · **Artillerieschlag** mit rotem Ring und Vorwarnung
- **Nachschubkiste** · **Verwundeten bergen** (schließt sich dem Trupp an) · **Offizier ausschalten** (Gegner geraten ins Wanken) · **MG-Nest** (Beutekiste)
- **Verstärkung**, wenn es eng wird · **Wetterumschwung** mitten im Einsatz · Funksprüche je Zeitalter
- **Entscheidungen mit Folgen** (Tasten `1` / `2` oder antippen): Gefangene aufnehmen oder weiterziehen, Entlastungsangriff oder Stellung halten
- Markierungen mit Entfernung im HUD, Bilanz „Lagen gemeistert“ und kleiner EP-Bonus auf dem Ergebnisbildschirm
- Gilt für alle Angriffs- und Verteidigungsmissionen der Kampagne (nicht für die Sandkasten-Karten mit 999 Reserve und nicht für die Strategiekarte).
  In der Freien Welt wechselt das Wetter mit Regenschauern.

## Testen

Benötigt Node mit `playwright` (Chromium, WebGL über SwiftShader):

```
node tools/smoke.js   Oktoberrevolution_152.html out title,open,m0   # Start + Konsolenfehler + Screenshots
node tools/screens.js Oktoberrevolution_152.html out                 # alle Bildschirme fotografieren
node tools/events.js  Oktoberrevolution_152.html out 2               # jedes Regisseur-Ereignis erzwingen
node tools/soak.js    Oktoberrevolution_152.html 200 0 37            # alle Missionen ohne Bild durchspielen
node tools/openworld.js Oktoberrevolution_152.html out               # Freie Welt mehrere Minuten
node tools/stress.js  Oktoberrevolution_152.html out                 # echter Ton, Tod, Explosionen, Ergebnisbildschirm
node tools/audiotest.js Oktoberrevolution_152.html                   # alle Geräusche offline rendern und messen
```

Für Entwickler in der Browserkonsole: `__okt.director.force('ambush')` (auch `supply`, `wounded`, `officer`, `mgnest`, `barrage`, `counter`, `reinf`, `weather`, `radio`, `decision`),
`__okt.director.summary()`, `__okt.gfx.setLevel(0..2)`.
