# Partikel und Flüssigkeiten unter Druck

- Druckgefälle wirken von hohem zu niedrigem Druck, auch bei Unterdruck. Gleichförmiger Druck erzeugt keinen gerichteten Schub.
- Blockierte Nachbarzellen spiegeln den lokalen Druck: Kräfte werden nicht durch Wände hindurch abgetastet.
- Leichte Materie reagiert stärker; extreme Beschleunigung ist begrenzt, bevor die bestehende Geschwindigkeitsgrenze greift.
- Pulver und Flüssigkeiten koppeln standardmäßig relativ und begrenzt an die Luft. Mitbewegte Teilchen verstärken den Wind nicht selbst.
- Kontaktstöße berücksichtigen beide Geschwindigkeiten und Massen. Nur die schließende Normalkomponente wird übertragen; Impuls bleibt erhalten, Energie nimmt nicht zu.
- Flüssigkeiten bevorzugen beim blockierten Ausweichen ihre Bewegungsrichtung. Pixelaustausch und Dichteschichtung bleiben erhalten; keine kompressible Flüssigkeitsdichte.
- Poröse kohäsive Pulver nehmen kompatible Flüssigkeit abhängig von Benetzbarkeit und Sättigung auf; nicht aufgenommene Flüssigkeit bleibt als Partikel erhalten. Schmelzen werden nicht als Feuchte gespeichert.
- Die Festigkeitswerte aller Materialien sind global halbiert; relative Materialklassen und ihr Bruchverhalten bleiben erhalten.
- Luftdruck wird an offenen Seiten-, Decken- und Bodenrändern abgeführt. Geschlossene Ränder reflektieren den Normalfluss, und geschlossene Luftkammern behalten ihre Druckbilanz.
- Die Kernspaltungswirkung nutzt den Energievergleich von rund 200 MeV je Spaltung bzw. 80 TJ/kg gegenüber 4,6 MJ/kg TNT. Die Anzeige-/Gameplay-Druckskalierung komprimiert das Verhältnis mit der vierten Wurzel und bleibt innerhalb des Drucklimits.
- Powder Toy ergänzt bei einer Plutoniumspaltung lokal `10 * CFDS` Druckeinheiten; das ist eine qualitative Gameplay-Referenz, keine SI-Umrechnung.
- Toolbar- und Containergrößenänderungen skalieren nur die Darstellung; Simulations- und Luftsolverzustand bleiben erhalten.
- Der Ruhe-Schnellpfad überspringt Teilchen nicht mehr, wenn lokaler Wind oder ein Druckgefälle anliegt.
- GPU-Luft verwendet die Summe der zweidimensionalen Wellengeschwindigkeiten. Bei Rückstau bleibt CFL ≤ 0,3 und das Budget ≤ 72 Teilschritte; überzählige Simulationszeit wird verworfen statt instabil nachgeholt. Dies kann bei langsamer GPU die Luftentwicklung verlangsamen.

## Prüfungen

`tests/checks/druck-bewegung.cjs` prüft Druckrichtung, Unterdruck, Wandschutz, Dichteabhängigkeit, Beschleunigungsgrenzen, Kontaktimpulse, Ruheaktivierung, Windkopplung, Flüssigkeitsmenge und GPU-Zeitbudget.

Echter Browser-/WebGPU-Lauf mit Softwareadapter: absichtlich 12 CPU-Schritte vor dem ersten GPU-Abgleich; danach 25 erfolgreiche Abgleiche, 1056 Wasserpixel unverändert, alle geprüften Druck- und Geschwindigkeitswerte endlich.

Wasser-Leistungsszene (384×240, GPU_HAZE=1, N=60, zwei abwechselnde Läufe): vorher 25,81–26,31 ms Simulation, nachher 14,46–14,50 ms. Szenen entwickeln sich unterschiedlich; kein allgemeines Leistungsversprechen.

Bekannter Altbefund: Die Materialklassen-Erwartung in `br.cjs` schlägt auch im unveränderten main fehl (GLAS und WOOD brechen im kurzen Versuch beide nicht). Bruchregeln und diese Erwartung wurden nicht geändert. Feuer-/CO₂-Prüfung besteht mit unveränderter Gasbewegung. Die zufallsabhängige Rohrprüfung verwendet jetzt eine feste Zufallsfolge (4242); unveränderte und neue Version erfüllen dabei dieselben unveränderten Schwellen.

Nicht Bestandteil: Feuerdarstellung, frühere Grafik-PRs, Bruch-Neuentwurf oder thermische Energiegrenzen.

## Ursache des Karomusters / Kollapses bei Sprengungen (Rückstau)

Bei langsamer GPU stauen sich Bilder auf (`frames > 1`). Die alte Schrittwahl teilte die aufgestaute Zeit auf höchstens 72 Teilschritte; war das Budget zu klein, wurde der Zeitschritt größer als die CFL-Grenze → Rusanov/MUSCL schwingt schachbrettartig auf, Druck springt auf ±Grenze, Temperatur kippt überall auf Mindest-/Höchstwert. Messung (Harness, 80×28 Pixel C4 im geschlossenen Kasten, Rückstau 3 Bilder je Schritt): alt Karo-Maß 1,93, 12 000 Extremzellen, Mitteltemperatur −214 °C; neu Karo-Maß ≤ 0,01, keine Extremzellen. Neue Schrittwahl: `airTimeStep` mit 2D-Wellengeschwindigkeit (2c + u), dt nie über der Sicherheitsgrenze, überzählige Zeit wird verworfen.

## Brenntemperatur und Brenndauer je Stoff

`flameT(sid)` (Flammentemperatur) und `burnFrames(sid, r)` (Brenndauer in Schritten, ±25 % gestreut) in `sim/fire.ts`: Gase und leichte Flüssigkeiten flackern kurz (≈ 80–130), Öl ≈ 260, Holz ≈ 420, Wachs ≈ 520; Stoffe ohne Eintrag: 140 + (1 − Entzündlichkeit) · 240. Test: `tests/checks/brenndauer.cjs`.
