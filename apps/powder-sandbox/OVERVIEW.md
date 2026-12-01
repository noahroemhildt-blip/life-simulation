# Cellsibar (Powder Sandbox)

Built amazing stuff…and blow it up!

Pixel-Sandbox nach dem Vorbild von The Powder Toy (TPT): Pulver, Flüssigkeiten, Gase, Feststoffe, Elektronik, Logik, Kernphysik, Pflanzen. Die Welt hat feste 384 × 240 Pixel (`SimCanvas.tsx`), das Bild wird nur skaliert. Die Simulation läuft mit festen 60 Schritten pro Sekunde (`stepper.ts`), unabhängig von der Bildrate.

## Dateien (`src/sim`)

| Datei | Inhalt |
| --- | --- |
| `engine.ts` | Die Simulation (`Sim`): Pixelfelder, Schritt, Bewegung, Reaktionen, Rohre, Logik, Bruch, Luft |
| `elements.ts` | Stoffdaten (Zustand, Dichte, Wärme, Reaktionen, Bruch-Klasse `breaks`) |
| `gasfield.ts` | Gase als Konzentrationsfeld (`GasField`, 2 × 2 Pixel je Zelle) |
| `thermo.ts` | Wärmekapazität, Schmelz-/Siedeparameter, Schüttwinkel (Repose), Brennstoffe |
| `logic.ts` | Regeln der Logik-Bauteile (IF, TIMR, DLAY, NOT, WIFI) |
| `exportState.ts` | Speichern/Laden (JSON, Felder als Base64), Umrechnung der Element-IDs über ihre Schlüssel |
| `worldgen.ts`, `warmup.ts`, `stepper.ts` | Weltgenerator, Vorwärmen der Code-Pfade, fester Zeittakt |

## Zustand je Pixel (Arrays in `Sim`)

`type`, `ctype` (gespeicherter Stoff, z. B. bei Clone), `temp`, `life`, `shade` (Streuung der Farbe und Festigkeit), `pvx`/`pvy` (Geschwindigkeit), `lat` (Schmelzwärme-Fortschritt), `wet` (Feuchte), `dmg` (Bruchschaden 0–255), Rohr (`pc`, `pcc`, `pct`, `ptr`, `pnext`, `pprev` = Kanal, `pdist` = Flussrichtung, `pvis` = sichtbar), Elektronik (`volt`, `thr`, `ew`, `ewOpen`).

## Systeme

- **Luft:** grobes Gitter, 8 × 8 Pixel je Zelle (`CELL`): Druck, Strömung, Temperatur (`hv`). Feststoffe sperren Zellen. Pulver und Flüssigkeit koppeln über Schleppkraft (`update`); ruhende Teilchen drücken die Luft nicht nach unten.
- **Schlafende Chunks:** Die Welt ist in 16 × 16-Blöcke geteilt. Ein Block ohne Veränderung schläft nach `QUIET` = 20 Schritten ein und kostet nichts, bis etwas ihn weckt (Bewegung, Luft mit Druck/Wind/Wärme, Temperaturgefälle, „lebendige“ Stoffe). Gas, Energie und reaktive Stoffe sind immer lebendig (`ALIVE`). Flüssigkeit zählt nur als lebendig, solange sie noch fällt, sinkt oder abfließen kann (`liquidUnsettled`).
- **Flüssigkeiten (`move`):** Fallen eine Zelle je Bild, danach diagonal, Kantenpixel laufen zur nächsten Abbruchkante, die oberste Zelle einer Säule gibt an die tiefste erreichbare Nachbarspalte ab (Pegelausgleich). Gleiche Stoffe tauschen nie Plätze; Schichtung folgt der Dichte (`canMove`). Auf ebener Fläche gibt es keinen Zufallsweg; ±1 Zelle Welligkeit bleibt stehen.
- **Pulver:** Schüttwinkel über `topple` (Repose, `thermo.ts`), feuchte Körner haften (`wetStep`).
- **Gas:** `GasField` rechnet Konzentration je Gasart (Auftrieb aus der Dichte, Diffusion, Druckausgleich, Kondensation, Verbrennung). Reaktive Gase werden an Flammen wieder zu Pixeln. Die Darstellung (`shadeAt`) blendet belegte Zellen aus, damit die Wolke bis an Flächen reicht.
- **Darstellung (`render`):** Eine Schleife über alle Pixel mit Schnellpfaden: leere Felder und schlichte Stoffe lesen fertig gepackte 32-Bit-Farben aus Tabellen. Flüssigkeiten färben nach Tiefe (`LTAB`, Index = Stoff · 40 + Tiefe; Tiefe = Zahl der Flüssigkeitspixel darüber, eine Rechnung je Pixel): heller Rand an der Oberfläche, nach unten einheitlich dunkler, kein Pixelrauschen. Wasser unter einem Block beginnt bei Tiefe 20 und ist damit sofort dunkel. Auch heiße Stoffe, Lava, Rohre, Logik, Strom und Risse laufen über Tabellen: Zusätze (Glut, Risse, Strom, Nässe) wirken auf die fertig gepackte Grundfarbe, Lava liest ihre Farbe aus einer Tabelle nach Temperatur (2 °C-Stufen) und Schattierung. Nur Feuer, Gase, Phasenwechsel-Teilchen, E-Wände und die Ansichten Hitze/Druck rechnen noch den allgemeinen Pfad.
- **Rohre (`PIPE`):** Wie in TPT trägt ein Rohrpixel ein Teilchen und reicht es weiter. Streifen (`pdist`) wachsen per Breitensuche von den Einlässen und bestimmen die Flussrichtung; nach dem Laden wachsen sie neu (Richtung sofort, Sichtbarkeit in ca. 100 Bildern). Wasser wird mit einer Geschwindigkeit je Wandnähe weitergereicht, 10 % mischen seitlich.
- **Bruch:** Belastung (`load`: Luftdruck an der Oberfläche) gegen Festigkeit (`strength`, `STR_T`, streut mit `shade`). Über 0,6 · Festigkeit wächst `dmg`; bei 255 bricht das Pixel (`breakPixel`), eine Rissfront setzt Schaden an den Nachbarn, `statics()` lässt nicht mehr verankerte Reststücke fallen. Materialklassen: spröde, zäh, faserig (`BREAK_CLS`).
- **Logik/Elektronik:** `netStep` löst Leitungen und Spannungen, `logicStep` die Bauteile; WIFI verbindet Pixel über Kanäle 0–99 (`wifiOn`).
- **Speichern:** `buildSnapshot`/`loadSnapshot`. Fehlende optionale Felder (`latent`, `wet`, `dmg`, `gas`) werden beim Laden ergänzt. Element-IDs werden über Schlüssel umgerechnet, damit neue Stoffe mitten in der Liste ältere Stände nicht verschieben.

## Tests

`npm run test:sim` baut `src/sim` und führt `tests/checks/*.cjs` aus (Rohre, WiFi, Clone/Gas, Bruch, Speicherstand, Ruhe der Flüssigkeiten, Schichtung, Gas an Flächen). `BENCH=1 npm run test:sim` zeigt zusätzlich die Messläufe in `tests/bench/` (Dammbruch, Pegelausgleich, Leistung ruhiger Blöcke, Bruchlast). Der Test bricht ab, wenn `engine.ts` unter 2000 Zeilen hat (Schutz vor überschriebener Datei).

## Regeln für Änderungen

- Ausrichtung an TPT, wo es sinnvoll ist.
- Das Schüttwinkel-System (`topple`, `thermo.ts`) nur auf ausdrücklichen Wunsch ändern.
- Gase bleiben im `GasField`.
- Vor jedem Pull Request `npm run test:sim` ausführen.

## Periodensystem (Daten)

`src/sim/periodicdata.ts` (erzeugt von `tools/gen-periodic.py`) hält die Messwerte aller 118 Elemente aus [Periodic-Table-JSON](https://github.com/Bowserinator/Periodic-Table-JSON) (CC BY-SA 3.0, Daten aus Wikipedia). `src/sim/periodic.ts` leitet daraus ab: Zustand bei 20 °C, Valenzelektronen (äußere s/p-Elektronen; d-/f-Block: s plus nicht gefüllte d/f), übliche Oxidationsstufen, Dichte je Zustand (Gase auf 20 °C umgerechnet, fehlende Zustände aus Atomvolumen geschätzt), Wärmeleitfähigkeit (Faustregel je Gruppe, Gas aus kinetischer Gastheorie), spezifische Wärmekapazität (sonst Dulong-Petit) und Halbwertszeit. Jedes Element nennt in `est`, welche Felder geschätzt sind. Die Halbwertszeiten stammen aus dem Gedächtnis und müssen vor Gebrauch geprüft werden; ab Ordnungszahl 104 steht ein Platzhalter von 10 s. Test: `tests/checks/periodensystem.cjs`.

## Druckstrahl, Wirbel und Rückprall

- **Strahlbildung (`airCfg.jet`, `jetRef`):** Im freien Raum (keine Wand im 5×5-Feld) wird bei schneller Strömung der Anteil der Druckkraft quer zur Strömungsrichtung abgeschwächt (Stärke `jet` 0,9, voll ab Geschwindigkeit `jetRef` 0,8). Ein Druckstoß aus einem Rohr behält so seine Richtung. Nahe Wänden bleibt die Querkraft voll, damit Rohre Kurven durchlaufen. Messung (Rohr, Mündung, Höchstdruck bei Radius 12 Zellen): Halbwertswinkel 43° → 30°, Druck vorn unverändert (1,04 → 1,12), bei 60° von 29 % auf 20 % des Werts vorn; Dauerstrahl 51° → 27°.
- **Wirbel (`airCfg.swirl` 2):** Verstärkung der Wirbelstärke-Korrektur (Vorticity Confinement) auf das Doppelte; Scherschichten am Strahlrand rollen deutlicher zu Wirbeln auf. Höhere Werte (ab 6) rauschen auf Zellengröße.
- **Wand (`airCfg.wallRest`, `wallSlip`):** Standard 0: klassische Randbedingung, der Rückprall der Luft entsteht durch den Druckaufbau an der Wand. `wallRest` > 0 schaltet einen expliziten Rückprall (Normalkomponente umgekehrt, Komponente entlang der Wand bleibt) ein; er schwächt aber Druckstöße im Rohr (0,6: etwa ein Drittel weniger) und ist deshalb aus.
- **Schräger Stoß von Teilchen (`bounceOff`, `wallNormal`):** Ab Geschwindigkeit 1,2 prallen Teilchen an festen Flächen nach Einfallswinkel = Ausfallswinkel ab. Die Flächennormale kommt aus den Feststoff-Nachbarn im Radius 2 (auch Schrägen). Normalkomponente wird mit Rückprallfaktor umgekehrt (Gas 0,55, Pulver 0,28, Flüssigkeit 0,12, bei kleiner Normalgeschwindigkeit weniger), die Komponente entlang der Fläche bleibt: bei streifendem Einfall fast ungebremst, bei senkrechtem durch Reibung stärker gebremst. Langsame Berührungen (Teilchen liegt auf) laufen über die alte einfache Regel, das Schüttwinkel-System bleibt unberührt.
- Tests: `tests/checks/druckstrahl.cjs`, `tests/checks/abprallen.cjs`; Messungen: `tests/bench/strahl.cjs`, `strahl-puls.cjs`, `rohr-knick.cjs`.


## Luftschritt: Tempo und Wärmeausdehnung
- `updateAir`/`airStep` laufen etwa doppelt so schnell wie vorher (`tests/bench/luft-zeit.cjs`: 3,0 → 1,5 ms je Schritt in einer 960 × 544-Welt mit Rohrstrahl): 3×3-Gewichte ausgerollt, `sqrt` statt `hypot`, Wandzahl im 5×5-Umfeld (`airNb`) nur noch beim Beschriften der Luft statt je Zelle und Schritt, Druckbilanz nur wenn es geschlossene Räume gibt (`airClosed`), und Zellen unter `SPARSE_Q` = 0,02 klingen nur ab (Zeilenspannen `airSpans`, je Stufe um deren Reichweite erweitert).
- `netStep` scannt nicht mehr jedes Bild alle Pixel: ohne Batterie/Funke/Logik/WiFi (`NETSRC`, `netHot`) nur alle 16 Schritte.
- Wärmeausdehnung (`airCfg.thermal`, `thermalPressure`): steigt `hv` einer Zelle, steigt ihr Druck um ΔT/T (ideales Gas bei festem Volumen), sinkt `hv`, sinkt er. Geschlossene Räume behalten den Druckaufbau (die Quelle liegt vor der Erhaltungsbilanz), offene gleichen ihn über die Strömung aus. Folge: Feuer in einer geschlossenen Kammer treibt den Druck auf rund 0,9 atm.
