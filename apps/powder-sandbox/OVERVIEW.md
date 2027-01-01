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
- **Bruch:** Belastung (`load`: Luftdruck an der Oberfläche) gegen Festigkeit (`strength`, `STR_T`, streut mit `shade`). Über 0,6 · Festigkeit wächst `dmg`; bei 255 bricht das Pixel (`breakPixel`), eine Rissfront setzt Schaden an den Nachbarn, `statics()` lässt nicht mehr verankerte Reststücke fallen. Materialklassen: spröde, zäh, faserig (`BREAK_CLS`).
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

## Feuer und Luft (1:1 nach dem Powder Toy, `src/sim/fire.ts`)
Quelle: `FIRE.cpp`, `WATR.cpp`, `CO2.cpp`, `O2.cpp`, `H2.cpp`, `COAL.cpp`, `SMKE.cpp`, `WOOD.cpp` und `Simulation.cpp` (Wärmeleitung, Luftkopplung, Lebensdauer) aus dem Repository The-Powder-Toy/The-Powder-Toy. Einheiten: °C statt Kelvin, Pixel, Simulationsschritte; Luftzellen sind bei uns 8 statt 4 Pixel groß (CFDS = 4 / CELL, Flächengrößen mit CFDS²).
- **Flamme = Gaspixel** (FIRE) mit Lebensdauer 120–169 (neu) bzw. 180–259 (aus Brennstoff), −1 je Schritt. Bei Lebensende kälter als 352 °C (625 K) wird sie zu Rauch (250–269 Schritte), sonst verschwindet sie. Keine Asche, keine Holzkohle, keine Glutkörper.
- **Zündung:** jede Flamme prüft das 5×5-Umfeld. Brennbarer Nachbar (Flammbarkeit F, Tausendstel, `FLAM` in fire.ts: Holz 20, Pflanze 20, Staub 10, Öl 20, Methan 600, Schießpulver 600, Nitroglyzerin 1000 …) fängt mit (F + 10 · Druck) / 1000 je Schritt Feuer und WIRD selbst zur Flamme (422 °C + F/2). Voraussetzung: die Flamme hat ein leeres Nachbarpixel – oder der Stoff ist explosiv. Von selbst zünden: Holz ab 600 °C, Pflanzen/Methan 300 °C, Schießpulver/Nitroglyzerin/Wachs 400 °C (Flamme behält dabei ihre Temperatur).
- **Wärme:** mit Wahrscheinlichkeit 88/250 gleicht die Flamme sich mit der Luftzelle (4 %) und dann mit allen 8 Nachbarn auf die Mischtemperatur an (alle Wärmekapazitäten 1). Keine Strahlung auf Entfernung.
- **Löschen:** Wasser, Salzwasser und CO₂ in den 8 Nachbarn löschen die Flamme sofort (das Löschmittel verschwindet mit 1/30). Sauerstoff im 5×5-Umfeld wird zur Flamme (+0…99 °C), Wasserstoff ebenso (Flamme 2200 °C).
- **Kohle:** nur von Flammen angesteckt (1/500 je Schritt und Flamme), brennt dann 99 Schritte (`life` 1…99), setzt dabei jeden Schritt eine Flamme in ein Nachbarpixel und wird zuletzt selbst zur Flamme.
- **Bewegung** (`fireMove`): v = 0,2 · v + 0,9 · Luftgeschwindigkeit der Zelle − 0,1 (Auftrieb); Teilchen ohne Gleitkommaposition rücken mit der Wahrscheinlichkeit des Bruchteils ein Pixel weiter; blockiert weicht die Flamme schräg aus (Falldown 1). Die Luft nimmt 0,04 · CFDS² der Teilchengeschwindigkeit auf (97 % bleiben), der Druck steigt je Flamme um 4 · 0,001 · CFDS² (HotAir). Zellgrößen-Anpassung mit CFDS², damit die Rückkopplung Luft → Flamme → Luft je Zelle wie im Powder Toy kleiner als 1 bleibt (mit linearem CFDS schaukelte sich die Strömung auf).
- **Nicht übernommen:** Plasma (PLSM) gibt es bei uns nicht (FIRE ≥ 2500 °C bleibt Flamme); die Bits `tmp` für O₂/H₂-Mischflammen fehlen; Thermit, Lava und die Legacy-Heizung wirken über unsere eigenen Regeln.
- Entfernt: Glutkörper, Luftmangel/Ruß, T⁴-Abkühlung, Strahlung auf Entfernung, die Regler für Flammen (jetzt 13 Regler).
- Tests: `tests/checks/feuer-luft.cjs` (Flammbarkeit, Lebensdauer, Zündrate F/1000, Holzstapel, keine Asche, Löschen, Aufstieg, Kohle).

## Leben (`src/sim/life.ts`)
- **Palette (Leben):** nur Baumsamen (TREE), Gras (GRAS), Weizensamen (WSED) und Dorfbewohner (VILG). Alle alten Lebensstoffe sowie Holz und Pflanze sind `hidden` (bleiben für alte Spielstände bestehen). Neue versteckte Stoffe: WHET/WRIP (Weizen grün/reif), LEAF, BWOD (Rinde), PLNK, HWAL, HROF, HBED, HDOR (Haus).
- **Bäume:** Baumsamen auf feuchtem Boden plant einen Bauplan (`planTree`, Arten Eiche/Kiefer/Birke/Zypresse/Strauch: Stamm mit Verjüngung und Wurzelanlauf, Neigung, Äste, Krone aus LEAF). `growTrees` setzt 3 Zellen alle 2 Schritte (max. 20 gleichzeitig; trocken = ×0,75). Fehlt Holz im Umkreis 8, sterben Blätter; nach Abbau stürzt Ungestütztes ein (`collapseIfUnsupported`, BFS ≤ 2500 Zellen → DPLT).
- **Gras:** breitet sich auf feuchtem Boden aus, Halmhöhe 1–3 in `ctype`, Blumen = Pixel mit Schatten ≥ 235 (rot/gelb/weiß/lila/rosa). **Weizen:** WSED keimt auf nassem Boden → WHET-Säule → WRIP reift von oben nach unten.
- **Dorfbewohner:** Agenten (nicht gespeichert) mit 3 VILG-Pixeln (Füße/Körper/Kopf), alle `VTICK`=4 Schritte gelöscht und neu gezeichnet (`sim.vdraw` unterscheidet Zeichnen vom Malen des Nutzers). Zufallsgang mit leichtem Zug zu Holz, Stufen ≤ 2 Pixel; Luft, Wasser (1 Pixel tief), Weizen, Türen, Betten und andere Dorfbewohner sind passierbar. Aktionen in Reichweite: Holz abbauen (1 Holz = 6 Blöcke), Wasser aufnehmen und auf trockenen Sand kippen, Weizen ernten und neu säen, Weizen auf nassem Pulver säen, in leeres Bett legen (3 %/Tick, 20–60 s). Ab 42 Blöcken: Haus auf freier flacher Fläche (Plattform, Wände mit Türen auf beiden Seiten, Dach, Bett; ein Block je Tick). Tod durch Feuer/Lava/Hitze/Kälte/Verschüttung. Nach dem Laden werden Dorfbewohner aus VILG-Pixeln neu aufgebaut (Inventar geht verloren).
- Test: `tests/checks/leben.cjs`.

## Werkzeuge: Rückgängig, Auswahl, Vorlagen, Speicherplätze
- **Rückgängig/Wiederholen** (`sim/history.ts`, Strg+Z / Strg+Y bzw. Strg+Shift+Z): vor jedem Pinselstrich, jeder Linie/jedem Kreis, Einfügen, Ausschneiden, Löschen, Leeren und Welt-Erzeugen wird ein Schnappschuss der Pixel-Arrays gemacht (Stoff, ctype, shade, Temperatur, life, Feuchte, Schaden, Rohr-/Elektrik-Daten, Bewohner). Höchstens `MAX_UNDO` = 10 Schritte (~3 MB je Schritt bei 384×240). Luft, Gas und Strahlung werden nicht zurückgesetzt (gleichen sich selbst an), laufendes Baumwachstum bricht ab. Import/Größenänderung leeren den Verlauf.
- **Auswahl** (`sim/clipboard.ts`, Werkzeug S): Rechteck ziehen; Strg+C kopieren, Strg+X ausschneiden, Entf löschen, Strg+A alles, Strg+V Einfügemodus mit Vorschau unter dem Mauszeiger (Klick setzt, Shift+Klick ersetzt das ganze Rechteck, Esc/Rechtsklick beendet). R dreht 90°, M spiegelt links/rechts, Shift+M oben/unten. Bewohner und Rohre (Verbindungen hängen an Positionen) werden nicht mitkopiert.
- **Bibliothek** (Ordner-Knopf, `components/Library.tsx`, `sim/store.ts`): Speicherplätze (max. 12) und Vorlagen liegen in IndexedDB (gzip, mit Vorschaubild). Laden/Überschreiben/Löschen mit Bestätigungsklick; „File“ lädt einen Platz als Datei herunter (Teilen), „Export/Import file“ wie E/I. Vorlagen speichern Stoffe per Schlüssel statt ID und überstehen Änderungen der Elementliste.
- Test: `tests/checks/werkzeuge.cjs`.

## Einstellungen und Luftart
- Zahnrad → vier Reiter: **Graphics** (Effekte, Nacht, Bildwackeln), **World** (Format, Auflösung), **Air** (Luftart), **Physics** (Regler).
- **Luftart** (`Controls.airMode`, gespeichert in `localStorage` `cellsibar.air`): *Automatic* (GPU-Euler, sonst CPU), *GPU air (Euler)*, *CPU air (classic)*, *Pressure & wind off*. Der Wechsel passiert im laufenden Spiel in `SimCanvas` (GPU-Luft wird neu angelegt bzw. zerstört, startet aus dem CPU-Spiegel). `?air=cpu` in der Adresse erzwingt weiterhin die CPU-Luft. Die Statuszeile der Einstellungen zeigt, welche Luft wirklich rechnet.
- **Druck und Wind aus** (`airCfg.off`): `Sim.step()` ruft statt Luftlöser `airOff()` auf (`air.ts`): Druck und Strömung werden jeden Schritt auf 0 gesetzt, nur die Lufttemperatur gleicht sich per Wärmeleitung aus (sonst bliebe Wärme stehen). `blast()` und der Rohr-Sog schreiben dann keinen Druck. Druckabhängiges (Bruch, Sensoren, Siedepunkt) sieht überall 1 atm. Test: `tests/checks/luft-aus.cjs`.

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
- Zahnrad → Reiter „Physics tuning“: 22 Regler für Feuer, Gas, Luft und Pulver. Jeder schreibt direkt in `fireCfg`, `airCfg`, `gasPixels` oder `gasBurn`, die in jedem Schritt neu gelesen werden; die Wirkung ist sofort sichtbar und kostet keine Rechenzeit.
- Standardwerte kommen beim Laden aus den Objekten. Abweichungen werden in `localStorage` (`powder-tuning-v1`) gespeichert und von `loadTune()` in `App.tsx` vor dem ersten Schritt übernommen. „Reset all“ und je Regler ein Zurück-Knopf.
- Neuen Regler: eine Zeile in `SPECS` (Gruppe, Objekt, Schlüssel, Name, min, max, Schritt, Hinweis). Test: `tests/checks/regler.cjs`.

## Touch, Klang und Offline
- **Touch:** ein Finger malt wie die Maus; zwei Finger zoomen (Pinch) und verschieben die Ansicht, egal welches Werkzeug aktiv ist; ein zweiter Finger verwirft den angefangenen Strich bzw. die Form. 
- **Verdampfen** erzeugt keinen Druck mehr (Verdrängung nur über Dampfteilchen/Gasfeld).
- **Klang** (`components/sound.ts`): komplett im Browser erzeugt (Web Audio, gefiltertes Rauschen), keine Dateien, kein Netz – bleibt offline nutzbar. Ebenen: Feuerknistern, Rauchzischen, Knall bei Drucksprung, Rieseln/Plätschern beim Malen; Knopf zum Stummschalten (gemerkt im Browser).
- **Offline:** die ganze Simulation läuft im Browser; nach dem ersten Laden braucht das Spiel kein Netz. Regel für neue Funktionen: keine Netz-Abhängigkeit zur Laufzeit.
- **Plan Klang (nächste Schritte):** Lautstärkeregler, Klangebenen je Stoff (Lava brodelt, Säure zischt, Glas klirrt beim Bruch), räumlicher Klang (Stereo nach Position), optional Service Worker, damit auch der erste Start offline geht.

## Grafik-Rückfallkette: WebGPU → WebGL2 → Canvas 2D
- `components/gfx-gpu.ts`: alle Durchgänge von `gfx.ts` (Compose, Bloom, Licht, Szene, Final) als WGSL. `initWebGPU()` holt Adapter/Gerät und übersetzt alle Pipelines **bevor** ein Canvas-Kontext angelegt wird (ein Canvas kann nur einen Kontexttyp haben); schlägt etwas fehl, nimmt `SimCanvas` WebGL2, danach Canvas 2D. `canvas.dataset.gfx` zeigt den aktiven Weg (`webgpu`/`webgl2`/`2d`).
- Geprüft per Bildvergleich WebGL2 ↔ WebGPU (Normal, Nacht, Strömung, Wärme): gleiche Bilder.
- **Luft als Compute-Shader: bewusst nicht umgesetzt.** Das Luftgitter hat nur 48 × 30 Zellen; der Luftschritt kostet selbst bei einer Explosion ≈ 0,5 ms je Bild (von ≈ 3 ms), eine GPU-Auslagerung samt Rückleseverzögerung brächte keinen Gewinn, würde die Teilchen-Kopplung (Druck/Wärme-Quellen, Wandkarte) und die deterministischen Tests aufweichen. Sinnvoll erst bei feinerem Luftgitter oder GPU-eigenen Feldern (z. B. Pixel-Wärmeleitung).

## GPU-Luft: kompressibles Strömungsmodell (`components/airgpu.ts`)
- Mit WebGPU rechnet die Luft als **Euler-Gleichungen für ein ideales Gas** (Dichte, Impuls, Energie je Zelle; Rusanov-Fluss, MUSCL/Minmod, Heun) im Compute-Shader. Ohne WebGPU oder mit `?air=cpu` bleibt die bisherige CPU-Luft (`air.ts`).
- **Druck wird nie direkt erzeugt.** Jede "Druckquelle" (Flamme, Staub, Explosion, Gasprodukte, Poren) ist Wärme in der Luft (ΔT = Menge·T0, ideales Gas); Druck folgt aus Zustandsgleichung und Strömung. Das CPU-Delta dP wird auf der GPU als Energie bei konstanter Dichte angewendet, nie als Masse – dadurch kann die Luft nicht mehr aus dem Nichts Masse aufbauen und auf Maximaldruck kollabieren.
- Ergibt sich von selbst: Druckwellen mit Schallgeschwindigkeit, Reflexion und Beugung an Wänden, Unterdruck im Explosionskern, Druckaufbau beim Erhitzen geschlossener Räume (ΔP/P = ΔT/T), Ausgleich über Öffnungen, Masse- und Energieerhaltung. Dazu: Auftrieb (nur gegenüber der Umgebung, kein gleichmäßiges Steigen), Windwirkung auf Teilchen symmetrisch skaliert (Ausgabe u·VEL, Eingabe der Teilchenbewegung ×INK = 0,25, damit fallender Sand die Luft nicht überschallschnell antreibt), Wärmeleitung, Bremsung durch Pulver/Flüssigkeit (aus `airCfg.porous*`), offener Weltrand.
- **Zeitschritt:** Teilschritte je Bild aus der größten Wellengeschwindigkeit (heißeste Zelle, schnellste Strömung), CFL ≤ 0,3, höchstens 72; Temperatur ≤ 3500 °C, Dichte/Geschwindigkeit begrenzt → die Rechnung läuft nicht über.
- **Kopplung mit den Teilchen:** Teilchen lesen/ändern weiter `pres/vx/vy/hv`. CPU-Änderungen seit dem letzten Abgleich gehen als Delta zur GPU (Druck = Masse bei gleicher Temperatur, ΔT = Energie, Δv = Impuls); das Ergebnis kommt 1–2 Bilder später zurück und wird als GPU-Entwicklung auf die CPU-Werte addiert, eigene CPU-Änderungen gehen nie verloren. Läuft die GPU langsamer als die Simulation, wird die Zeit über mehr Teilschritte nachgeholt.
- **Wände/Poren:** Wandkarte (`block`) und Pulver-/Flüssigkeitsanteile je Zelle werden jedes Bild hochgeladen; frei gewordene Zellen starten als Umgebungsluft.
- Browser-Prüfung (Software-GPU): geschlossener Raum Überdruck ≈ 0,7–0,8 atm bei +300 K (ideal 1,0 minus Wärmeverlust), offener Raum gleicht aus, Pulverexplosion stabil (0 ungültige Werte, 51 Teilschritte, 1400 °C).

## Sandbox, tutorial and handbook
- **No start screen, no campaign, no players**: the game opens directly in the sandbox (everything available, the simple mode shows 8 popular materials per category). Save slot: the last used profile's `<id>.sandbox` slot if present (keeps old worlds), else `local.sandbox`.
- **Tutorial** (`src/game/tutorial.ts`, `components/Tutorial.tsx`): 8 short steps in the top-left card – three reactions (oil + fire, water + lava, gunpowder + fire; measured by pixel counts, parts count one after another and stay done) and five tools (line, brush size, undo, pause, heat view). Progress/skip state in `localStorage` `cellsibar.tutorial`; Skip button; restart in the handbook. Measuring runs about twice a second only while the tutorial is active.
- **Handbook** (`components/Help.tsx`, key H or ?): table of contents with jump links, chapters (start, drawing, materials, physics, selection, saving, settings, reactions), keyboard shortcuts and a searchable **material lexicon** generated from `ELEMENTS` (key, state, melt/boil, description, Use button).
- **World edges** (gear → World → Edges; `Sim.openEdges`, `localStorage` `cellsibar.edges`): floor, side walls and ceiling are **closed by default** (matter and diffuse gas stop at the edge; before, the edge was open by accident for falling matter). Open = whatever crosses the edge leaves the world. Air/pressure edges are unchanged (open).
- **Worlds** (gear → Worlds tab, `components/Worlds.tsx`, list in `localStorage` `cellsibar.worlds.v1`): several self-saving worlds (each has its own autosave `world.<id>.sandbox`, last material and recents); new, open, rename, delete; "Delete current save" empties the open world and removes its autosave. The first world is the old save slot. Named snapshots/files stay in the Library.
- **Zoom** only works while the magnifier tool is active (wheel, pinch). Loose fire (`FIRE`) lives 60–89 frames; fuels burn 2.5× longer than before (`BURN_SCALE` in fire.ts).
- **Zoom** only works while the magnifier tool is active (wheel, pinch). Loose fire (`FIRE`) lives 60–89 frames; fuels burn 2.5× longer, long burners (base ≥ 200 frames: oil, wood, wax, tar…) another 5× (`BURN_SCALE`, `BURN_LONG` in fire.ts). Tutorial buttons blink yellow (`data-tid` → `data-hl`).

## Simple and expert mode, glow
- **Expert button** (bottom bar, saved in the browser): off = short list of popular materials (8 per category, rest behind "More"), no periodic table, no select/copy/paste block; on = everything as before. All material buttons have one fixed size. Campaign shows a hidden category as soon as one of its materials is unlocked.
- Sound and music can also be switched under the gear (Graphics tab).
- **Glow by phase** (`glowTemp` in render.ts): a solid starts dull-red about 250 °C below its melting point and is orange at the melting point; hotter liquids go yellow to white. Materials that boil below 520 °C (water, oil, acid, mercury) never glow. Overall glow and bloom were weakened so neighbours stay visible.

## Smooth shapes (graphics)
- Gear → Graphics → **Smooth shapes** (Off / Light / Strong, default Strong; saved in the browser). The final pass (`FS_FINAL` in gfx.ts and gfx-gpu.ts) rounds pixel corners into curves and turns staircases into straight lines. Method: like the pixel-art scalers (Scale2x/xBR) it works on the material ids, not on colours – each screen point looks at the 4×4 surrounding cells, weights them with a gaussian, the material with the largest field wins (no bias, so straight edges stay exactly where they were and the net material change is ~0). The core of each cell (±0.3) is never changed, so lines and single pixels survive. `SMOOTH` (gfx.ts): Light = sigma 0.6, Strong = sigma 0.8. Only solids, powders, liquids and empty cells are rounded; gas and fire stay soft.
- The canvas is rendered 6× the world (4×/3×/2× for large worlds, `smoothK`) so the curves have room; this costs some GPU time. The simulation is unchanged, the cursor and selection stay pixel exact. WebGL2 version tested for shape in a headless browser; the WebGPU version is the same maths in WGSL but could not be run here.

## City Destroy – Bauteil-Modelle (`src/city/`, noch nicht im Spiel eingebunden)
- **Maßstab 1 px = 1 m:** Geschoss 5 px (1 Decke + 4 Licht), Tür 1×2, Wände 1 px, Fahrspur 4 px, Gehweg 2 px.
- `legend.ts`: Zeichen → Stadtstoff (`key`), vorläufiges vorhandenes Element (`fallback`), Farbe, Brennbarkeit. `parts.ts`: 68 Textraster-Bauteile (25 detaillierte Raumvorlagen: Wohnen, Büros, Technik, Lager, Laden; Treppenhaus-Zellen mit Lauf, Podest und Deckenöffnung; Aufzugsschacht mit Seil und Kabine) (Räume, Fahrzeuge, Treppen, Schächte, Dächer, Balkone, Läden, Straßen, Brücken, Park, Tankstelle, Kirche, Schornstein, Wasserturm, U-Bahn, Halle, Rampen).
- `types.ts`: 8 Rezepte (Altbau, Plattenbau, Büro, Glasturm, Lager, Parkhaus, Kaufhaus, Misch). `assemble.ts`: `assemble(recipe, seed)` baut daraus deterministisch ein Gebäude (Skelett, Kern, Räume, Dach).
- Test: `tests/checks/stadt-modelle.cjs` (Raster, Legende, Determinismus, Fundament, keine schwebenden Teile, Brennstoffanteil).
- **Möbel-Sprites** (`src/city/furniture.ts`): jedes Möbel ist ein eigenes Sprite aus mehreren Materialien (Sofa: Rahmen/Armlehnen + Kissen, Regal: Seitenwände + Bretter + Bücher in 3 Farben, Schreibtisch + Monitor + Stuhl, Bett mit Kissen/Decke/Matratze …). Raumvorlagen werden mit `compose()` aus Sprites gebaut; neue Textur-Zeichen `1–9 0 = *` in `legend.ts`.
- **Hochaufgelöste Möbel** (`src/city/hires.ts`): Simulation bleibt 1 px = 1 m, Möbel werden zusätzlich mit 4×4 Unterpixeln je Weltpixel gezeichnet (nur Darstellung). 15 Sprites von Hand (Sofa, Regale mit einzelnen Büchern, Schreibtisch, Monitor, Stuhl, Bett, Pflanze, TV, Schrank, Kühlschrank), der Rest wird hochgerechnet (runde Ecken bei Polstern). `renderRGBA()` gibt Textur je Material (Holzmaserung, Gewebe, gebürsteter Stahl, Glasreflex) plus Kontur und Lichtkante. `assemble()` liefert dazu `props` (Möbel mit Weltpixel-Position und Spiegelung).
- **City Destroy, roher Modus:** Knopf mit Gebäude-Symbol in der Seitenleiste (Seed-Feld wie beim Weltgenerator). Welt 1600×320 px (`src/city/worldgen.ts`: Schichten, Gebäude, Querstraßen, Park, Fluss mit Brücke, Tankstelle, Kirche, Wasserturm, Schornstein, U-Bahn). Seitenscrollen: Mausrad, A/D, Pfeile, Schieberegler, mittlere Maustaste, zwei Finger; Strg+Rad = Pinselgröße. „Exit city“ lädt die Sandbox-Welt wieder; die Stadt wird nicht automatisch gespeichert.
- **Einsturz** (`src/city/collapse.ts`): Stützweg je Feststoff (nach oben kostenlos, seitwärts/hängend 1; Schutt über der Straße trägt nicht) – mehr als 8 Schritte über dem Aufbauwert heißt Absturz. Eine Gebäudezeile versagt ganz, wenn weniger als 55 % der Tragglieder übrig sind.
- **Nur der sichtbare Ausschnitt rechnet** (`sim.setWindow`): sein Rand ist Wand für Stoff und Druck.
- **Scharfe Möbel** (`src/city/overlay.ts`), **dünne Bodenschichten** (`worldgen.ts`), **Aufprallstaub** (`sim.impactDust`, grau/hellbraun, löst sich auf).
- **Eigene Stadtregeln** (nur `sim.city`; die Sandbox bleibt beim normalen Bruch): Tragglieder 2× stabiler; Trümmer werden 3× weniger vom Wind mitgerissen; Zerfall zu Pulver stößt große, sich ausbreitende Staubwolken aus; alle Stadtstoffe brennen lange und heizen nach (`cityBurn`), erlöschen unter 200 °C; langsame Brandhitze baut keinen Raumdruck auf; breite Gebäude stürzen abschnittsweise.
- **Aussehen:** eigene Stadtfarben mit Struktur, die mit dem Trümmerteil wandern (`look.ts`), Abendhimmel mit Skyline, Innenwände, kleine Häuser (`houses.ts`), Werbetafeln, Dachaufbauten.
- In der Stadt addiert sich der Explosionsdruck je Sprengstoffpixel und Flammen unter 250 °C erlöschen.
- Tests: `tests/checks/stadt-welt.cjs`. Offen: Spielziel und UI.

## Hauptbildschirm und City-Destroy-Spiel
- `src/App.tsx`: Menü mit zwei Modi. `src/Sandbox.tsx`: Sandbox wie vor City Destroy (plus „Main menu“).
- `src/city/CityGame.tsx`: eigener Modus ohne Sandbox-Oberfläche und Tastenkürzel; Tippen = Waffe, Ziehen/Rad = verschieben; Leiste unten mit Waffen, Sichtfiltern und vollständigen Einstellungen.
- `src/city/score.ts`: 1 Punkt je zerstörtem Gebäudepixel. `src/city/weapons.ts`: 10 Waffen zum Freikaufen (Stand in localStorage `cellsibar.city`).
- `src/city/arsenal.ts` (eigene Animation je Waffe) mit gepixelten Bildern in `art.ts` (halber Meter je Bildpunkt).
- `src/city/matter.ts`: Feuer und Rauch sind echte Pixel der Simulation (Explosionsrauch = SMKE mit ctype 1, `sim.cloudStep`), Druckstoß je Waffe direkt in der Luft; in der Stadt klingt starker Druck schneller ab.
- Druckwellen ab Druck 40 rollen als Front (`shockFront`) ungeschwächt bis zum Weltrand und warten außerhalb des Ausschnitts; der Fensterrand schluckt die Luftwelle. Atombombe mit Rauchkuppel. Waffen sind überall setzbar.
- Selbst fliegen (`flight.ts`, `Cockpit.tsx`): Kampfjet (Kanone, Raketen) und Bomber (Bomben, Riesenbombe); WASD/Pfeile, Leertaste, E, Q = Täuschkörper, Esc = Ausstieg; gepixeltes Cockpit mit Hebeln und Schaltern, Kamera folgt.
- Ebenen in `CityGame.tsx`: Welt, Möbel, fast weißer Rauch, Angriffe, zweistufiges Glühen. `CityToolbar.tsx` (Waffen nach Gruppen, Sichtfilter Normal/Heat/Pressure/Wind, Zahnrad), `CitySettings.tsx` (Grafik/Ton, Stadt, Luft, Physik-Regler).
- Stadtbrand: nur Möbel brennen (selten entzündet, ~450–550 °C, nach rund 20 s Asche). Zeichnen und Einsturzprüfung laufen nur um den sichtbaren Ausschnitt.
- Kampfeinheiten sind gepixelt (`src/sim/soldier-art.ts`, `vehicle-art.ts`). Regeln: `combat-types.ts` (Werte), `combat-ai.ts` (Sicht, Gehör, Deckung, Moral, Klettern, Ausweichen, Zielwahl, Trupps, Befehle, Sanitäter, Pionier, Nachschub, Flaggen), `combat-world.ts` (Krater, Trümmer, Feuer, Rauch, Druck als echte Stoffe), `warfare.ts` (Ablauf und Zeichnen).
- Keine Healthbars: Verwundete humpeln und kriechen, beschädigte Fahrzeuge rauchen und brennen und verlieren Kette oder Waffe. Explosionen beschädigen das Gelände je nach Materialfestigkeit. Befehle (Attack/Hold/Retreat/Waypoint), Flaggen und Nachschubkisten liegen im Units-Panel.
- Wege: `src/sim/combat-path.ts` (Stehhöhe über die Standfläche, Klettern, Ducken, Sprünge, Wegsuche; Laub hält nicht auf). Panzer brechen durch Mauerreste. `desert-worldgen.ts` baut ein zerfallenes Wüstendorf; Rückwände, Türpfosten und Stämme sind nur Kulisse.

- Gefechtsregeln: Gepanzerte Ziele (Panzer, Artillerie, Bunker, Hubschrauber, Jet, Bomber) verwundet nur schwere Munition (Rakete, Granate des Panzers, Artillerie, Bombe) und die Pionierladung; Sanitäter werden nicht beschossen. Einheiten werden nur mit dem Pinsel im Toolbar-Reiter „Units“ abgesetzt.
- Lange Karten (breiter als 2,6 : 1, z. B. Wüste) füllen die Höhe und werden seitlich gescrollt (Leiste, Pfeiltasten, Shift+Mausrad, zwei Finger). Neue oder gelöschte Welten starten wieder im Standardformat.
- Soldaten: entgegenkommende Kameraden gehen aneinander vorbei, ohne Sichtkontakt rücken angreifende Truppen auf den nächsten Gegner vor und suchen bei Stillstand einen Umweg.
- Trupps: Soldaten werden nur als Trupp abgesetzt (`SQUADS`), Fahrzeuge einzeln. Jeder Trupp nimmt eigene Befehle an (Banner über dem Trupp antippen), „Bunker“ besetzt einen Bunker (ein Trupp je Bunker), Pioniere bauen feste Sandsackstellungen. Schüsse streuen je Waffe (Scharfschützen nicht), Soldaten verwundet nur ein direkter Treffer oder Sprengmunition. Absetzen über den Toolbar-Reiter (Spalte Team 1, Spalte Team 2); im Reiter schwebt über jedem Trupp ein Fünfeck-Banner zum Antippen.
- Bunker fallen auch durch Gewehrtreffer von vorn in die Sichtspalte. Zielpunkte werden mit dünner Linie zum Trupp angezeigt. „Merge“ verteilt den angetippten Trupp auf andere eigene Trupps (zuerst in Lücken).

- Merge auch für Fahrzeuge (außer Bunker): Das Fahrzeug schließt sich dem nächsten anderen Trupp an und folgt dessen Befehlen.
- Sprengmunition im Gefecht erzeugt keinen Luftdruck.
- Sandbox: Gebäude-Knopf in der Seitenleiste erzeugt eine scrollbare Stadt (1200×320) mit dem Seed. Gebäudefarben werden nicht mitgespeichert.
- Sandsäcke: jeder Fußsoldat baut bei „Halten“ oder unter Beschuss (ohne natürliche Deckung) seinen eigenen, im Trupp abwechselnd nach links und rechts; bei Bedrohung wechseln alle auf die abgewandte Seite des Sacks.
- Verwundete: Bei ≤ 1/3 Leben bricht ein Soldat zusammen (wird nicht beschossen, verblutet in ~10 s, höchstens 2 Wiederbelebungen); Sanitäter tragen ihn aus der Gefahr und pflegen ihn gesund.
- Feuerraten: Gewehr 2,5/s, MG 10/s (Schaden je Sekunde wie zuvor); Gewehrkugeln sind unsichtbar, nur Mündungsfeuer.
- Aufmerksamkeit: Wer angreift oder angegriffen wird, weckt alle in der Nähe: unbegrenzte Sicht/Reichweite, auf Distanz sehr ungenau.
- Bunker: Bauwerk ohne Banner, Ausrichtung beim Setzen (◀/▶), schießt nicht selbst; 4 Soldaten darin schießen nur nach vorn, der Rest steht dahinter; nur beim Befehl „Bunker“ besetzt.
- Angetipptes Banner: nächster Klick ist der Zielpunkt, nichts wird abgesetzt.
- Panzer und Artillerie neigen sich am Hang.
- Jeder Soldat hat eine eigene Zieldauer (kein Gleichschritt); Kugeln fliegen durch Kameraden; MG-Schaden deutlich höher.
- Schlacht-Modus: „Start battle“ stellt zwei Armeen, Bunker und drei Flaggen auf; Punktestand oben; Team 2 wird vom Computer befehligt. „Artillery strike“: 6 Granaten auf den Klickpunkt, 30 s Nachladezeit.
- Neue Truppen: Flammentrupp (kurze Reichweite, echtes Feuer), Mörsertrupp (Bogenfeuer), Fliegerabwehr (Lenkraketen nur gegen Fluggeräte), Jeep (schnell, MG).
- Drei weitere Soldaten: Fallschirmjäger (springen über dem Klickpunkt ab, MPi), Schildträger (Schild hält Kugeln und Flammen-Treffer von vorn ab, Pistole), Offizier (Soldaten in seiner Nähe zielen schneller und genauer).
