# Partikel und Flüssigkeiten unter Druck

- Druckgefälle wirken von hohem zu niedrigem Druck, auch bei Unterdruck. Gleichförmiger Druck erzeugt keinen gerichteten Schub.
- Blockierte Nachbarzellen spiegeln den lokalen Druck: Kräfte werden nicht durch Wände hindurch abgetastet.
- Leichte Materie reagiert stärker; extreme Beschleunigung ist begrenzt, bevor die bestehende Geschwindigkeitsgrenze greift.
- Pulver und Flüssigkeiten koppeln standardmäßig relativ und begrenzt an die Luft. Mitbewegte Teilchen verstärken den Wind nicht selbst.
- Kontaktstöße berücksichtigen beide Geschwindigkeiten und Massen. Nur die schließende Normalkomponente wird übertragen; Impuls bleibt erhalten, Energie nimmt nicht zu.
- Flüssigkeiten bevorzugen beim blockierten Ausweichen ihre Bewegungsrichtung. Pixelaustausch und Dichteschichtung bleiben erhalten; keine kompressible Flüssigkeitsdichte.
- Der Ruhe-Schnellpfad überspringt Teilchen nicht mehr, wenn lokaler Wind oder ein Druckgefälle anliegt.
- GPU-Luft verwendet die Summe der zweidimensionalen Wellengeschwindigkeiten. Bei Rückstau bleibt CFL ≤ 0,3 und das Budget ≤ 72 Teilschritte; überzählige Simulationszeit wird verworfen statt instabil nachgeholt. Dies kann bei langsamer GPU die Luftentwicklung verlangsamen.

## Prüfungen

`tests/checks/druck-bewegung.cjs` prüft Druckrichtung, Unterdruck, Wandschutz, Dichteabhängigkeit, Beschleunigungsgrenzen, Kontaktimpulse, Ruheaktivierung, Windkopplung, Flüssigkeitsmenge und GPU-Zeitbudget.

Echter Browser-/WebGPU-Lauf mit Softwareadapter: absichtlich 12 CPU-Schritte vor dem ersten GPU-Abgleich; danach 25 erfolgreiche Abgleiche, 1056 Wasserpixel unverändert, alle geprüften Druck- und Geschwindigkeitswerte endlich.

Wasser-Leistungsszene (384×240, GPU_HAZE=1, N=60, zwei abwechselnde Läufe): vorher 25,81–26,31 ms Simulation, nachher 14,46–14,50 ms. Szenen entwickeln sich unterschiedlich; kein allgemeines Leistungsversprechen.

Bekannter Altbefund: Die Materialklassen-Erwartung in `br.cjs` schlägt auch im unveränderten main fehl (GLAS und WOOD brechen im kurzen Versuch beide nicht). Bruchregeln und diese Erwartung wurden nicht geändert. Feuer-/CO₂-Prüfung besteht mit unveränderter Gasbewegung. Die zufallsabhängige Rohrprüfung verwendet jetzt eine feste Zufallsfolge (4242); unveränderte und neue Version erfüllen dabei dieselben unveränderten Schwellen.

Nicht Bestandteil: Feuerdarstellung, frühere Grafik-PRs, Bruch-Neuentwurf oder thermische Energiegrenzen.
