# Cellsibar (Powder Sandbox)

Built amazing stuff…and blow it up!

Pixel-Sandbox nach dem Vorbild von The Powder Toy (TPT): Pulver, Flüssigkeiten, Gase, Feststoffe, Elektronik, Logik, Kernphysik, Pflanzen. Die Welt hat feste 384 × 240 Pixel (`SimCanvas.tsx`), das Bild wird nur skaliert. Die Simulation läuft mit festen 60 Schritten pro Sekunde (`stepper.ts`), unabhängig von der Bildrate.

## Dateien (`src/sim`)

| Datei | Inhalt |
| --- | --- |
| `engine.ts` | Die Simulation (`Sim`): Pixelfelder, Schritt, Bewegung, Phasen, Logik, Bruch, Elektronik |
| `air.ts`, `reactions.ts`, `pipes.ts`, `render.ts` | Methoden von `Sim` für Luft, Reaktionen, Rohre und Darstellung (am Ende von `engine.ts` dem Prototyp zugewiesen; gemeinsame Tabellen exportiert `engine.ts`) |
| `compounds.ts` | Eigener Stoff je Verbindung des Valenzmodells (Dichte, Schmelz-/Siedepunkt, Zustand, Farbe aus Faustregeln) |
| `elements.ts` | Stoffdaten (Zustand, Dichte, Wärme, Reaktionen, Bruch-Klasse `breaks`) |
| `gasfield.ts` | Gase als Konzentrationsfeld (`GasField`, 2 × 2 Pixel je Zelle) |
| `thermo.ts` | Wärmekapazität, Schmelz-/Siedeparameter, Schüttwinkel (Repose), Brennstoffe |
| `logic.ts` | Regeln der Logik-Bauteile (IF, TIMR, DLAY, NOT, WIFI) |
| `exportState.ts` | Speichern/Laden (JSON, Felder als Base64), Umrechnung der Element-IDs über ihre Schlüssel |
| `worldgen.ts`, `warmup.ts`, `stepper.ts` | Weltgenerator, Vorwärmen der Code-Pfade, fester Zeittakt |

## Zustand je Pixel (Arrays in `Sim`)

`type`, `ctype` (16 Bit; gespeicherter Stoff, z. B. bei Clone), `temp`, `life`, `shade` (Streuung der Farbe und Festigkeit), `pvx`/`pvy` (Geschwindigkeit), `lat` (Schmelzwärme-Fortschritt), `wet` (Feuchte), `dmg` (Bruchschaden 0–255), Rohr (`pc`, `pcc`, `pct`, `ptr`, `pnext`, `pprev` = Kanal, `pdist` = Flussrichtung, `pvis` = sichtbar), Elektronik (`volt`, `thr`, `ew`, `ewOpen`).

## Systeme

- **Luft:** grobes Gitter, 8 × 8 Pixel je Zelle (`CELL`): Druck, Strömung, Temperatur (`hv`). Feststoffe sperren Zellen. Pulver und Flüssigkeit koppeln über Schleppkraft (`update`); ruhende Teilchen drücken die Luft nicht nach unten.
- **Schlafende Chunks:** Die Welt ist in 16 × 16-Blöcke geteilt. Ein Block ohne Veränderung schläft nach `QUIET` = 20 Schritten ein und kostet nichts, bis etwas ihn weckt (Bewegung, Luft mit Druck/Wind/Wärme, Temperaturgefälle, „lebendige“ Stoffe). Gas, Energie und reaktive Stoffe sind immer lebendig (`ALIVE`). Flüssigkeit zählt nur als lebendig, solange sie noch fällt, sinkt oder abfließen kann (`liquidUnsettled`).
- **Flüssigkeiten (`move`):** Fallen eine Zelle je Bild, danach diagonal, Kantenpixel laufen zur nächsten Abbruchkante, die oberste Zelle einer Säule gibt an die tiefste erreichbare Nachbarspalte ab (Pegelausgleich). Gleiche Stoffe tauschen nie Plätze; Schichtung folgt der Dichte (`canMove`). Auf ebener Fläche gibt es keinen Zufallsweg; ±1 Zelle Welligkeit bleibt stehen.
- **Pulver:** Schüttwinkel über `topple` (Repose, `thermo.ts`), feuchte Körner haften (`wetStep`).
- **Gas:** `GasField` rechnet Konzentration je Gasart (Auftrieb aus der Dichte, Diffusion, Druckausgleich, Kondensation, Verbrennung). Reaktive Gase werden an Flammen wieder zu Pixeln. Die Darstellung (`shadeAt`) blendet belegte Zellen aus, damit die Wolke bis an Flächen reicht.
- **Darstellung (`render`):** Eine Schleife über alle Pixel mit Schnellpfaden: leere Felder und schlichte Stoffe lesen fertig gepackte 32-Bit-Farben aus Tabellen. Flüssigkeiten färben nach Tiefe (`LTAB`, Index = Stoff · 128 + Tiefe; Tiefe = Zahl der Flüssigkeitspixel darüber, eine Rechnung je Pixel): heller Rand an der Oberfläche, nach unten einheitlich dunkler, kein Pixelrauschen. Der Verlauf ist lang: bis Tiefe `LDEEP` = 120 (halbe Standard-Welthöhe) wird es gleichmäßig dunkler (`k = 1 − 0,56 · (d/120)^0,75`). Wasser unter einem Block beginnt bei Tiefe 90 und ist damit sofort dunkel. Auch heiße Stoffe, Lava, Rohre, Logik, Strom und Risse laufen über Tabellen: Zusätze (Glut, Risse, Strom, Nässe) wirken auf die fertig gepackte Grundfarbe, Lava liest ihre Farbe aus einer Tabelle nach Temperatur (2 °C-Stufen) und Schattierung. Nur Feuer, Gase, Phasenwechsel-Teilchen, E-Wände und die Ansichten Hitze/Druck rechnen noch den allgemeinen Pfad.
- **Rohre (`PIPE`):** Wie in TPT trägt ein Rohrpixel ein Teilchen und reicht es weiter. Streifen (`pdist`) wachsen per Breitensuche von den Einlässen und bestimmen die Flussrichtung; nach dem Laden wachsen sie neu (Richtung sofort, Sichtbarkeit in ca. 100 Bildern). Wasser wird mit einer Geschwindigkeit je Wandnähe weitergereicht, 10 % mischen seitlich.
- **Bruch:** Belastung (`load`: Luftdruck an der Oberfläche) gegen Festigkeit (`strength`, `STR_T`, streut mit `shade`). Über 0,6 · Festigkeit wächst `dmg`; bei 255 bricht das Pixel (`breakPixel`), eine Rissfront setzt Schaden an den Nachbarn, `statics()` lässt nicht mehr verankerte Reststücke fallen. Materialklassen: spröde, zäh, faserig (`BREAK_CLS`). Nicht-explosive Stoffe werden mit einem gemeinsamen Faktor 2 skaliert, sodass ihre Rangfolge erhalten bleibt; Explosivstoffe behalten ihre bisherigen Zündschwellen.
- **Logik/Elektronik:** `netStep` löst Leitungen und Spannungen, `logicStep` die Bauteile; WIFI verbindet Pixel über Kanäle 0–99 (`wifiOn`).
- **Speichern:** `buildSnapshot`/`loadSnapshot`. Fehlende optionale Felder (`latent`, `wet`, `dmg`, `gas`) werden beim Laden ergänzt. Element-IDs werden über Schlüssel umgerechnet, damit neue Stoffe mitten in der Liste ältere Stände nicht verschieben.

## Tests

`npm run test:sim` baut `src/sim` und führt `tests/checks/*.cjs` aus (Rohre, WiFi, Clone/Gas, Bruch, Speicherstand, Ruhe der Flüssigkeiten, Schichtung, Gas an Flächen). `BENCH=1 npm run test:sim` zeigt zusätzlich die Messläufe in `tests/bench/` (Dammbruch, Pegelausgleich, Leistung ruhiger Blöcke, Bruchlast). `node tests/bench/szenen.cjs <build>` misst fünf Szenen in 384 × 240 (Weltgenerator, Holzbrand, Gaskammer, Wasser, leere Welt) als Zeit je Bild für `step` und `render`. Zufall: `rnd` in `engine.ts` ist ein eigenes xorshift32 (Startwert einmal aus `Math.random`, daher bleiben Tests mit festem `Math.random` deterministisch). Die Fußzeile zeigt nur FPS und Pixelzahl; der feste 60-Hz-Takt (`stepper.ts`) bleibt. Der Test bricht ab, wenn `engine.ts` unter 2000 Zeilen hat (Schutz vor überschriebener Datei).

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

## Elemente im Spiel

`src/sim/periodicelements.ts` legt für alle Elemente, die noch kein Reinstoff haben, einen Spielstoff an (86 neue; die 32 vorhandenen Reinstoffe wie Eisen = `METL`, Kupfer = `WIRE` behalten ihre abgestimmten Werte, Zuordnung in `ELEMENT_KEY`). Die neuen Stoffe stehen am Ende der Liste (233 von höchstens 255 IDs), damit alte IDs und Spielstände gültig bleiben. Zustand: Gas/Flüssigkeit aus dem Zustand bei 20 °C, feste Metalle `solid`, feste Nichtmetalle `powder`; Metalle leiten. Radioaktive Elemente zerfallen mit `decay` aus der Halbwertszeit (je 4 Größenordnungen kürzer ein Faktor 10 schneller, Obergrenze 0,01 je Bild). Schmelz-/Siedepunkte der schwersten Elemente sind Platzhalter (in der Beschreibung vermerkt). Auswahl über den Reiter „Elements“ (`PeriodicTable.tsx`, 18 Spalten, Lanthanoide und Actinoide darunter). Test: `tests/checks/elemente-im-spiel.cjs`.


## Valenzmodell (Reaktionen)
- `src/sim/valence.ts` (reine Funktionen, `reaction(symA, symB, solid)`): das elektronegativere Element ist das Anion, die Ladungen kommen aus den Oxidationsstufen (Oktettregel), die Formel aus c·nKat = a·nAn. Bindungsart nach ΔEN (ionisch > 1,7, polar 0,4–1,7, kovalent darunter). Reaktionswärme: Pauling-Bindungsenergie 96,5·ΔEN² je Bindung (jenseits ΔEN 1,9 flacher), Korrekturen für Übergangsmetalle, Ag/Hg, Stickstoff; Edelmetalle bilden kein Oxid. Zündtemperatur: Arrhenius/Evans-Polanyi, feste Metalle ab 0,4·Schmelztemperatur (Tammann). Werte sind Faustregeln: ΔHf der 21 Vergleichsstoffe liegt innerhalb ±50 % (`tests/checks/valenz.cjs`).
- Motor: `vreact` (zwischengespeichert je Stoffpaar) → `valenceReact` für Pixel-Nachbarn, `fieldReact` für Feldgase (Sauerstoff, Chlor, Wasserstoff; Gas liegt nur in freien Zellen, darum werden die Nachbarzellen abgesucht). Das Produkt ersetzt ein Edukt-Pixel, das andere verschwindet; ein Zehntel der Reaktionswärme heizt das Produkt (max. +1200 K), gasförmige Produkte erzeugen Druck.
- Bekannte Verbindungen behalten ihren Stoff (`KNOWN_PRODUCT`: NaCl → SALT, H₂O → WATR, CO₂, Fe₂O₃ → RUST, NH₃ → AMMO, SiO₂ → SAND). Alle anderen Paare werden eine von 7 Verbindungsklassen (OXID, HALD, SLFD, NTRD, HYDD, CRBD, MOLG), das Kation steht im `ctype` (erstarrt eine Schmelze, geht es verloren). Klassenwerte (Dichte, Schmelzpunkt) sind typisch, nicht je Verbindung gerechnet.
- Grenzen: Mehrstufenreaktionen und Katalyse fehlen, Stoffe wie Schwefel oder Magnesium mit eigenem Brennen (`flammable`) verbrennen weiter über den alten Weg.

## Periodensystem-Knopf, Pulver, Alkalimetalle
- **Oberfläche:** Der Reiter „Elements“ ist weg. Links in der Reiterleiste öffnet ein Atom-Knopf das Periodensystem als Panel über der Leiste (Esc, Klick daneben oder die Auswahl eines Elements schließen es). Felder sind rechteckig mit schrägem Knick links oben (`clip-path`), gefärbt nach Hauptgruppe (`KIND_COLOR`: Alkali-, Erdalkalimetalle, Übergangsmetalle, …), darunter eine Legende.
- **Pulver:** Alle neu angelegten Feststoffe des Periodensystems sind Pulver (`stateOf` in `periodicelements.ts`), auch Metalle (Leitfähigkeit bleibt). Die schon vorhandenen Stoffe (Eisen, Kupfer, Gold …) sind weiter feste Baustoffe, weil Wände, Leitungen und Schaltungen aus ihnen bestehen.
- **Alkali-/Erdalkalimetalle (`reactivity.ts`):** `WATER_RX` je Metall mit Reaktionsrate, Mindesttemperatur, Erwärmung, Zündwahrscheinlichkeit des Wasserstoffs und Druckstoß; Li < Na < K < Rb < Cs, Mg erst mit heißem Wasser, Ca/Sr/Ba gemäßigt. Das Metall wird zu Hydroxid (Alkali: Natronlauge-Stoff `CAUS`, Erdalkali: `OXID` mit Kation im ctype), ein Teil des Wassers zu Wasserstoff, das Wasser erhitzt sich. `AIR_RX`: unter der Zündtemperatur nur langsames Anlaufen (K schneller als Na, Mg passiviert), darüber Verbrennung; Rb, Cs und Fr zünden bei Raumtemperatur. Tests: `tests/checks/alkali.cjs`.
- **Stoffwerte:** `tests/checks/stoffwerte.cjs` prüft 58 Elemente und 25 Materialien (Dichte, Schmelz- und Siedepunkt) gegen Literaturwerte; die Siedepunkte von Ni, Y und Ir wurden korrigiert (`tools/gen-periodic.py`, `FIX`).

## Stoff-IDs (16 Bit), Masse, Verbindungen, Halbwertszeiten
- **16 Bit:** `type`, `ctype`, `pc`, `pcc` und die Strahlungsteilchen sind `Uint16Array` (bis 65000 Stoffe). Spielstände ab Version 2 speichern diese Felder als `uint16`; ältere (`uint8`) laden weiter und werden über die Schlüssel umgerechnet. Der Rohrhüllen-Marker im `ctype` ist jetzt 65000 (alte Stände: 250, wird beim Laden übersetzt).
- **Verbindungen (`compounds.ts`):** Jedes Paar, das das Valenzmodell bilden kann, ist ein eigener, versteckter Stoff (`X_<Kation>_<Anion>`, Name = Formel, z. B. MgCl₂; 1593 Stück). Dichte aus den Atomvolumina mit Packungsfaktor, Schmelzpunkt aus Ladungen und ΔEN (Netzwerk-Nitride/-Carbide höher), Molekülverbindungen aus Molmasse und Polarität; Zustand bei 20 °C folgt daraus. Bekannte Produkte (Salz, Wasser, CO₂, Rost, Ammoniak, Sand) bleiben. Die 7 Klassen (OXID …) bleiben für alte Stände und Erdalkali-Hydroxide.
- **Masse:** Zwei reagierende Pixel werden zu zwei Produkt-Pixeln (1 + 1 → 2); mit Feldgasen wird das Gas verbraucht und das Pixel umgewandelt. Reaktionen stehen in einer festen Tabelle Element × Element (`vreact`).
- **Halbwertszeiten:** aus NUBASE2020, auch für Z 104–118 (statt 10-s-Platzhalter). Prüfung: `tests/checks/halbwertszeiten.cjs` (37 Elemente).
- **Tests:** `tests/run.sh` übersetzt ohne `--ignoreConfig` (lief mit der installierten TypeScript-Version nicht mehr). Die Messläufe nutzen ungebündelte CommonJS-Module und sind dadurch bei Luft etwa 25 % langsamer als im Browser; gebündelt ist die Simulation gleich schnell oder schneller als vorher.

## Feuer wie im Powder Toy (`fireCfg.tpt`, wahlweise)
Nach `src/simulation/elements/FIRE.cpp`, `Simulation.cpp` und `Renderer.cpp` von The Powder Toy. Standard ist wieder das bisherige Feuer (`fireCfg.tpt = false`, Konvektion `airCfg.convect = 1`) mit der weichen Gasgrafik: Flammen sind Gaspixel, die Grafikkarte zeichnet sie als glühende Wolke mit Rauch. Das Powder-Toy-Feuer lässt sich mit dem Regler „Powder Toy fire“ zuschalten (dann `Hot air rises` auf 0 stellen, wie im Powder Toy).
- Bewegung (`update`): v = 0,2 · v + 0,9 · Wind · 3 − 0,1 (Loss, Advection, Gravity; Diffusion 0 → keine Zufallsbewegung). Endgeschwindigkeit in ruhiger Luft 0,125 px/Schritt. Rückwirkung je Flammenpixel: Luft ·(1 − 0,03 · ¼), + 0,04 · ¼ · v / 3, Druck + 0,001 (AirLoss, AirDrag, HotAir auf unsere 8-px-Zellen umgerechnet).
- Lebensdauer: gezeichnet 120–169, entzündet 180–259 Schritte (Kohle, Napalm, Zündschnur, Magnesium behalten ihre Sonderwerte; Gasflammen bleiben kurz, 28–67, sonst verdoppelt eine Gaswolke die Rechenzeit). Beim Erlöschen: Rückstand (Asche) aus der Brennstofftabelle, sonst unter 352 °C Rauch (Lebensdauer 250–269), heiß verschwindet sie.
- Ausbreitung: jeder Nachbar im 5 × 5-Umkreis fängt mit (Flammable + Druck · 10) / 1000 Feuer, nur wenn um die Flamme ein leeres Feld ist oder der Stoff explosiv ist. `TPT_FLAM` übernimmt die TPT-Werte (Holz/Öl/Pflanze 20, Gas 600, Nitro/C4 1000 …), sonst unser Wert · 40. Kein Setzen von Flammen in leere Zellen, kein Flackern, kein direkter Wärmeübertrag an einen Nachbarn mehr (nur noch die normale Wärmeleitung), kein dauernder Rauchausstoß.
- **Explosionsdruck:** Explosivstoffe erzeugen keinen direkten Druckimpuls; Flammen und Wärme bleiben. Normale thermische Druckänderungen durch Feuer bleiben bestehen.
- Darstellung (`updateFireLight`): Flammenpixel werden nicht gezeichnet. Jede Flamme addiert 31/256 ihrer Farbe (200-stufiger Verlauf nach Lebensdauer: schwarz → 0x60300F → 0xDFBF6F → 0xAF9F0F) in einen Feuerpuffer mit 4 × 4-px-Zellen; jede Zelle legt einen weichen 12 × 12-Lichtfleck (Gauß) additiv aufs Bild, danach wird der Puffer mit den Nachbarn verwischt und um 4 abgeschwächt (Nachglühen). Abweichungen: Helligkeit `fireCfg.light` 0,5 statt 1 und farberhaltendes Kappen statt je Kanal, sonst werden dichte Flammen unter dem vergrößerten Bild mit Bloom weiß. Feuer trägt nicht mehr zu Glühen und Gasschleier bei.
- Luft: `airCfg.convect` (Auftrieb warmer Luft, Boussinesq) jetzt 0 wie in TPT ohne „Ambient heat“; mit 1 schaukeln sich Aufwind und mitgezogene Flammen über großen Bränden auf.
- Messung (`tests/checks/feuer-luft.cjs`, prüft beide Modi): Flammenblock steigt 9,4 px in 60 Schritten (bisher 0,2), weht bei Wind 89 px mit (bisher 8), Aufwind über dem Holzfeuer 0,43, 706 Holzpixel verbrannt, 95 % der Flammen höchstens 55 px über dem Holz. Bench (`GPU_HAZE=1`): Holzbrand 12,7 → 13,1 ms (Schritt −1,3, Zeichnen +1,7), Gaskammer 11,5 → 8,8 ms.

## Feuer und Luft
Flammen bleiben am Ort und neigen sich nur bei kräftigem Wind; Rauch und heiße Gase steigen weiter. Regler in `airCfg` (im laufenden Spiel änderbar): `fireBuoy` = 0,1 (Anteil des Auftriebs bei der Zufallsbewegung im Gaszweig von `move`; Feuer ist keine Gasart des Felds, `GAS_OF[FIRE]` = −1), `fireLift` = 0,1 (Anteil der Auftriebskraft in `update`), `fireCouple` = 0,03 (Mitnahme durch den Wind, Gase 0,6), `fireDrag` = 0,006 · CFDS (Schleppkraft auf die Luft, vorher 0,04 · CFDS). Das Flackern ist senkrecht symmetrisch. `canMove` lässt Flammen in leere Luft auch nach unten (sonst sperrt die Dichteregel jede Abwärtsbewegung, und jede Zufallsbewegung wird zum Aufstieg). Die zufällige Ausbreitung in leere Nachbarzellen (`fireCfg.empty`) und das Anstecken (`fireCfg.spread`) bleiben. Test `tests/checks/feuer-luft.cjs`: Anstieg eines Flammenblocks 41,5 → 1,5 px, Versatz bei Wind 73 → 11 px, Aufwind über dem Holzfeuer 1,01 → 0,12, verbranntes Holz 759 → 748. (`hotAir` in `PHYS` wird nirgends gelesen.)

- Flamme gegen anderes Gas (vor allem Rauch): kein Dichtevorrang in `canMove` (Tausch mit 30 % in beide Richtungen). Vorher war die heiße Flamme leichter als Rauch und wurde durch die Rauchsäule über Sekunden nach oben sortiert.
- `airCfg.fireWalk` (0,3): Anteil der Schritte, in denen eine Flamme zufällig wandert. Bei bis zu 4 s Lebensdauer trug die Diffusion einzelne Flammen sonst 20 px hoch. Test: 95 % der Flammen höchstens 8 px über dem Holz (vorher 19).

## Grafik auf der Grafikkarte (`src/components/gfx.ts`)
- **Aufbau:** Die CPU zeichnet wie bisher das Farbbild (`Sim.render`, unverändert). `Gfx` lädt es zusammen mit `type`, `temp`, `ldep` (Flüssigkeitstiefe) und in der Strömungsansicht dem Luftgitter (`vx`/`vy`) als Texturen hoch; alle Effekte laufen in WebGL2-Shadern. Ohne WebGL2 bleibt es beim alten Canvas-2D-Weg; bei einem WebGL-Fehler schalten sich erst die Effekte, dann WebGL ab.
- **Durchgänge:** Leuchtanteile (½ Auflösung) → Weichzeichner (½ und ¼) = Bloom · Lichtausbreitung (¼ Auflösung, 8 Schritte je Bild, Feststoffe/Pulver werfen Schatten) · Szene in Weltauflösung · letzter Durchgang in 2 × Weltauflösung (Effekte aus: 1×), den Rest skaliert der Browser pixelgenau. Die Kosten hängen nicht von der Bildschirmgröße ab.
- **Effekte:** Bloom für Feuer, Lava, Funken, Lampen, Strahlung und alles über ~520 °C · Kanten-Schattierung (Licht von oben links) für Feststoffe und Pulver · Texturen nach Stoffklasse (`MAT`: Holzmaserung, Ziegelfugen, Metallglanz, Glasreflex, Steinkörnung; nur kalte Feststoffe) · Flüssigkeiten: Oberflächenglanz mit Welle, darunter wandernde Lichtmuster bis Tiefe 120, nach unten schwächer (nicht Lava) · Farbabstimmung, Vignette, Dithering · Bildwackeln bei Druckstößen (gemessen: Schießpulver ≈ 12, Nitro ≈ 100, C-4 ≈ 1000 Anstieg je Bild).
- **Tag/Nacht (N):** Nachts bleibt nur Selbstleuchten und das Licht der Quellen (mit Schatten); weich überblendet.
- **Strömungsansicht (4 / „W“):** Die Simulation zeichnet dafür die Normalansicht, der Shader legt bewegte Linien entlang der Luftgeschwindigkeit darüber (Farbe nach Tempo, nur in Luft/Gas).
- **Einstellungen:** Effekte (V), Nacht (N), Bildwackeln – alle im Zahnrad-Menü (rechte Leiste, Abschnitt „Graphics“), gespeichert in `localStorage` (`cellsibar.gfx`). Heat/Pressure zeigen das CPU-Bild ohne Effekte.
- **Schutz der Bildrate:** Fällt die Bildrate mit Effekten unter 55 FPS (nach 5 s Aufwärmen), werden die Effekte kurz ab- und wieder angeschaltet und verglichen; ist es ohne mehr als 15 % schneller, bleiben sie aus (Hinweis in der Statuszeile; höchstens zwei Messungen je Sitzung). Abschalten zum Testen: `localStorage['cellsibar.fxguard'] = '0'`.
- **Pinsel:** Umriss in der Stofffarbe unter dem Mauszeiger, auf einer eigenen 2D-Ebene über dem Bild (wie die Linien-/Kreisvorschau).
- **Messung** (Chromium ohne Grafikkarte, also Shader auf der CPU, 1000 × 700-Fenster, generierte Welt): vorher 60 FPS · Effekte aus 60 FPS · Effekte an 56 FPS. Mit echter Grafikkarte fallen die Shader praktisch nicht ins Gewicht.
- In der Entwicklung (`import.meta.env.DEV`) ist die laufende Simulation als `window.__sim()` erreichbar (für Browser-Tests).

## Gas-Schleier und Glühen auf der Grafikkarte
- `render.ts` `updateHaze()` ersetzt `updateGlow`/`updateGas`: ein gemeinsamer Durchlauf über das grobe Raster (GLOW=3) mit Nachschlagetabelle, Weichzeichnen nur bei Änderung. Ergebnis bitgleich zum alten Bild.
- Mit `sim.gpuHaze = true` (setzt `SimCanvas`, wenn WebGL2 läuft) mischt die CPU in der Ansicht `normal` Schleier und Glühen nicht mehr pro Pixel ein. `gfx.ts` (Programm `FS_COMPOSE`) lädt beide Raster als Texturen (RGBA16F/RGB16F, linear gefiltert) nur bei neuem `hazeVer` hoch und mischt sie ein; Schleier nur auf leeren Zellen und Gas (Zustand 3). Ohne WebGL2 bleibt der alte CPU-Weg.
- `airCfg.gasHalf` (Standard aus): ruhiges, kühles Gas bewegt sich nur jeden zweiten Schritt. Brachte im Benchmark keinen messbaren Gewinn.
- `Math.hypot` im Hauptschritt durch `Math.sqrt` ersetzt (deutlich schneller in V8).
- Benchmark: `GPU_HAZE=1 node tests/bench/szenen.cjs <build>`.

## Physik-Regler (`src/sim/tuning.ts`, `src/components/TuningPanel.tsx`)
- Zahnrad → Reiter „Physics tuning“: 22 Regler (Feuer jetzt mit den Powder-Toy-Werten: Schalter, Helligkeit, Schwerkraft, Geschwindigkeitserhalt, Mitnahme durch Wind, Schleppkraft, Druck, Lebensdauer; Luft zusätzlich „Hot air rises“) für Feuer, Gas, Luft und Pulver. Jeder schreibt direkt in `fireCfg`, `airCfg`, `gasPixels` oder `gasBurn`, die in jedem Schritt neu gelesen werden; die Wirkung ist sofort sichtbar und kostet keine Rechenzeit.
- Standardwerte kommen beim Laden aus den Objekten. Abweichungen werden in `localStorage` (`powder-tuning-v1`) gespeichert und von `loadTune()` in `App.tsx` vor dem ersten Schritt übernommen. „Reset all“ und je Regler ein Zurück-Knopf.
- Neuen Regler: eine Zeile in `SPECS` (Gruppe, Objekt, Schlüssel, Name, min, max, Schritt, Hinweis). Test: `tests/checks/regler.cjs`.

## Bekannte Reaktionen (Tabelle)
- `src/sim/knownreactions.ts`: ca. 190 literaturbekannte Element-Paare (Formel, ΔH in kJ/mol, Zündtemperatur, optional Mindestdruck `minP`, Rate, Produktstoff) und ca. 20 Paare, die nicht reagieren (`none`: Au/Pt+O, C+Cl, N+Halogene …). Die Tabelle gilt vor dem Valenzmodell (`vreact` in engine.ts); wo sie nichts weiß, rechnet `valence.ts`. Produkt ist, in dieser Reihenfolge: der in der Tabelle genannte Stoff, der eigene Verbindungsstoff (`compounds.ts`), sonst die Klasse (z. B. `MOLG` für XeF₄).
- Druckbedingungen: XeF₄ nur ab 5 atm, Haber-Bosch (NH₃) ab 100 atm; geprüft wird `1 + pres[cell]·P_ATM` in `valenceReact`.
- Kohlenstoff mit wenig Sauerstoff (weniger als zwei Sauerstoff-Nachbarn) verbrennt unvollständig zu CO (neues Gas `COXD`, −111 kJ/mol). Neue Gase: `COXD`, `SO2`, `HCL`, `H2S`.
- Da Gase Pixel sind, gilt die Tabelle auch für Gas + Gas (H₂ + Cl₂ → HCl, N₂ + H₂ → NH₃ unter Druck). Stöchiometrie wird nicht als Pixelzahl erzwungen (1 + 1 → 2).
- Test: `tests/checks/bekannte-reaktionen.cjs`.

## Abgerundete Flüssigkeiten (`gfx.ts`, letzter Durchgang)
- Im Bildschirm-Durchgang (`FS_FINAL`) wird jede Ecke eines Flüssigkeitspixels als Viertelkreis ausgeschnitten, wenn beide Nachbarn an dieser Ecke Luft, Gas oder Energie sind. Einzelne Tropfen werden so rund, Oberflächenkanten laufen aus; an Festkörpern, Pulver und anderen Flüssigkeiten bleibt die Kante eckig. Gilt für alle Flüssigkeiten (Wasser, Öl, Lava …).
- Die Fläche hinter der Ecke bekommt die Farbe des Nachbarpixels. Dafür liest der Durchgang `uType`/`uProp`.
- Der Bildschirmpuffer ist jetzt 4 × Weltgröße (bei Welten über 200 000 Pixel weiter 2 ×); Rundung nur ab 3 Bildschirmpixeln je Weltpixel und in der Normalansicht. Ohne WebGL2 (Canvas-Fallback) bleibt es eckig.
