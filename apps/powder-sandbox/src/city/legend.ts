/**
 * City Destroy – Bauteilmodelle: Maßstab und Zeichenlegende.
 * 1 Pixel = 1 m. Jede Wand und jede Decke ist 1 px dick.
 * Modelle sind Text-Raster (ein Zeichen je Pixel, Zeile 0 = oben); die Zeichen stehen in LEGEND.
 * `key` ist der endgültige Stoff der Stadtpalette, `fallback` ein vorhandener Stoff, solange der City-Stoff noch nicht in elements.ts steht.
 */
export const SCALE = {
  /** Geschosshöhe: 1 px Decke + 4 px lichte Höhe (Tür 2 px hoch) */
  storey: 5, clear: 4, slab: 1, wall: 1,
  door: { w: 1, h: 2 }, windowH: 1, parapet: 1,
  /** Straßen: Fahrbahn zweispurig 8 px, Hauptstraße 16 px, Gehweg je 2 px, Bordstein 1 px */
  lane2: 8, lane4: 16, sidewalk: 2,
  /** Raumbreiten */
  roomMin: 4, roomMax: 8,
  /** Schichten unter der Oberfläche */
  bedrock: 20, soil: 12, ballast: 1, asphalt: 1,
} as const;

export interface Mat { key: string; fallback: string; name: string; color: [number, number, number]; burn?: 'none' | 'low' | 'mid' | 'high' }
export const LEGEND: Record<string, Mat> = {
  '.': { key: '', fallback: '', name: 'empty', color: [24, 28, 36] },
  // Tragwerk und Hülle
  '#': { key: 'RCON', fallback: 'CNCR', name: 'reinforced concrete', color: [150, 150, 150], burn: 'none' },
  'X': { key: 'PCON', fallback: 'CNCR', name: 'prestressed concrete', color: [170, 170, 175], burn: 'none' },
  'B': { key: 'BRCK', fallback: 'BRCK', name: 'brick', color: [168, 82, 58], burn: 'none' },
  'T': { key: 'TIMB', fallback: 'WOOD', name: 'timber beam / deck', color: [150, 105, 60], burn: 'high' },
  'S': { key: 'BEAM', fallback: 'STEL', name: 'steel beam / column', color: [90, 100, 120], burn: 'none' },
  'G': { key: 'PANE', fallback: 'GLAS', name: 'window glass', color: [150, 200, 230], burn: 'none' },
  'C': { key: 'CURT', fallback: 'GLAS', name: 'glass-aluminium facade', color: [120, 170, 200], burn: 'none' },
  'A': { key: 'ALUM', fallback: 'ALUM', name: 'aluminium / sheet metal', color: [190, 195, 200], burn: 'none' },
  'z': { key: 'TILE', fallback: 'BRCK', name: 'roof tile', color: [190, 90, 60], burn: 'none' },
  'u': { key: 'BITU', fallback: 'ASPH', name: 'bitumen roofing', color: [40, 40, 45], burn: 'high' },
  'i': { key: 'INSU', fallback: 'PLST', name: 'mineral wool', color: [230, 215, 120], burn: 'none' },
  'e': { key: 'ELEC', fallback: 'PLST', name: 'electronics', color: [60, 160, 90], burn: 'mid' },
  // Innenausbau
  'D': { key: 'DOOR', fallback: 'WOOD', name: 'wooden door', color: [120, 80, 40], burn: 'mid' },
  'd': { key: 'SDOR', fallback: 'STEL', name: 'steel door', color: [110, 120, 140], burn: 'none' },
  'y': { key: 'DRYW', fallback: 'PLST', name: 'plasterboard partition', color: [225, 225, 215], burn: 'low' },
  'c': { key: 'CARP', fallback: 'PLST', name: 'carpet', color: [90, 60, 110], burn: 'mid' },
  'l': { key: 'FLOR', fallback: 'WOOD', name: 'parquet / planks', color: [175, 130, 80], burn: 'high' },
  // Einrichtung
  'o': { key: 'LITE', fallback: 'GLAS', name: 'ceiling light', color: [250, 240, 170], burn: 'none' },
  'I': { key: 'CERA', fallback: 'BRCK', name: 'sanitary ceramic', color: [235, 238, 240], burn: 'none' },
  'v': { key: 'SCRN', fallback: 'GLAS', name: 'screen / TV', color: [70, 110, 150], burn: 'low' },
  // Möbel-Texturen (je eigenes Material, damit Sofa, Regal, Schreibtisch usw. scharf unterscheidbar sind)
  '1': { key: 'UPH1', fallback: 'WOOD', name: 'sofa frame / dark blue upholstery', color: [40, 70, 130], burn: 'mid' },
  '2': { key: 'UPH2', fallback: 'WOOD', name: 'light blue cushion', color: [95, 140, 210], burn: 'mid' },
  '3': { key: 'UPH3', fallback: 'WOOD', name: 'orange chair fabric', color: [205, 95, 50], burn: 'mid' },
  '4': { key: 'WDRK', fallback: 'WOOD', name: 'dark wood (desk, wardrobe, shelf sides)', color: [95, 60, 35], burn: 'high' },
  '5': { key: 'WDLT', fallback: 'WOOD', name: 'light wood (boards, tables)', color: [205, 165, 110], burn: 'high' },
  '6': { key: 'BKRD', fallback: 'WOOD', name: 'red books', color: [175, 40, 45], burn: 'high' },
  '7': { key: 'BKBL', fallback: 'WOOD', name: 'blue books', color: [50, 85, 165], burn: 'high' },
  '8': { key: 'BKGN', fallback: 'WOOD', name: 'green books', color: [60, 135, 75], burn: 'high' },
  '9': { key: 'STLF', fallback: 'STEL', name: 'steel furniture frame / legs', color: [160, 170, 180], burn: 'none' },
  '0': { key: 'LINE', fallback: 'WOOD', name: 'white linen / paper board', color: [240, 240, 232], burn: 'mid' },
  '=': { key: 'BLCK', fallback: 'PLST', name: 'black bezel / plastic', color: [30, 32, 38], burn: 'low' },
  '*': { key: 'POT', fallback: 'BRCK', name: 'clay pot', color: [185, 100, 60], burn: 'none' },
  'F': { key: 'FURN', fallback: 'WOOD', name: 'furniture', color: [135, 95, 55], burn: 'high' },
  's': { key: 'FABR', fallback: 'WOOD', name: 'upholstery / textile', color: [190, 80, 90], burn: 'mid' },
  'p': { key: 'PAPR', fallback: 'WOOD', name: 'paper / files', color: [235, 235, 220], burn: 'high' },
  'b': { key: 'BOOK', fallback: 'WOOD', name: 'books', color: [200, 160, 90], burn: 'high' },
  'm': { key: 'MATT', fallback: 'WOOD', name: 'mattress', color: [210, 200, 235], burn: 'mid' },
  'k': { key: 'KITC', fallback: 'METL', name: 'kitchen appliance', color: [200, 200, 205], burn: 'low' },
  'x': { key: 'FURN', fallback: 'WOOD', name: 'pallet / crate', color: [165, 125, 70], burn: 'high' },
  'Y': { key: 'PLST', fallback: 'PLST', name: 'plastic goods', color: [220, 130, 40], burn: 'mid' },
  // Technik
  'q': { key: 'WPIP', fallback: 'PIPE', name: 'water pipe / sprinkler', color: [70, 130, 200], burn: 'none' },
  'Q': { key: 'GPIP', fallback: 'PIPE', name: 'gas pipe', color: [230, 200, 60], burn: 'none' },
  'g': { key: 'GCYL', fallback: 'STEL', name: 'gas cylinder', color: [220, 60, 50], burn: 'none' },
  'O': { key: 'OILT', fallback: 'OIL', name: 'heating-oil tank', color: [80, 60, 30], burn: 'high' },
  'W': { key: 'WTNK', fallback: 'WATR', name: 'water tank', color: [60, 110, 220], burn: 'none' },
  'H': { key: 'HVAC', fallback: 'ALUM', name: 'ventilation duct', color: [170, 175, 180], burn: 'none' },
  'E2': { key: '', fallback: '', name: '', color: [0, 0, 0] },
  // Stadt und Gelände
  'a': { key: 'ASPH', fallback: 'ASPH', name: 'asphalt', color: [55, 55, 60], burn: 'low' },
  'M': { key: 'MARK', fallback: 'CNCR', name: 'road marking', color: [235, 235, 235], burn: 'none' },
  'P': { key: 'PAVE', fallback: 'CNCR', name: 'paving slab', color: [185, 180, 170], burn: 'none' },
  'K': { key: 'KERB', fallback: 'CNCR', name: 'kerb', color: [140, 140, 140], burn: 'none' },
  'R': { key: 'BALL', fallback: 'GRVL', name: 'ballast', color: [120, 115, 105], burn: 'none' },
  'E': { key: 'DIRT', fallback: 'CLAY', name: 'soil', color: [120, 85, 55], burn: 'none' },
  'L': { key: 'ROCK', fallback: 'STNE', name: 'bedrock', color: [95, 95, 100], burn: 'none' },
  'r': { key: 'GRAS', fallback: 'GRAS', name: 'grass', color: [70, 150, 60], burn: 'high' },
  'n': { key: 'LEAF', fallback: 'LEAF', name: 'foliage', color: [50, 130, 50], burn: 'high' },
  'N': { key: 'TIMB', fallback: 'WOOD', name: 'tree trunk', color: [110, 75, 40], burn: 'high' },
  'w': { key: 'WATR', fallback: 'WATR', name: 'water', color: [60, 110, 200], burn: 'none' },
  'V': { key: 'CARB', fallback: 'STEL', name: 'car body', color: [200, 60, 60], burn: 'none' },
  'f': { key: 'TANK', fallback: 'BENZ', name: 'fuel (car / pump)', color: [235, 190, 60], burn: 'high' },
  'Z': { key: 'CABR', fallback: 'STEL', name: 'bridge cable', color: [200, 200, 210], burn: 'none' },
  'J': { key: 'LAMP', fallback: 'STEL', name: 'lamp post / pole', color: [100, 105, 110], burn: 'none' },
  'j': { key: 'BNCH', fallback: 'WOOD', name: 'bench / fence', color: [140, 100, 60], burn: 'high' },
  'U': { key: 'FLWR', fallback: 'LEAF', name: 'flower bed', color: [220, 90, 140], burn: 'high' },
  'h': { key: 'BEAM', fallback: 'STEL', name: 'steel truss', color: [100, 108, 128], burn: 'none' },
};
delete (LEGEND as Record<string, Mat>)['E2'];
