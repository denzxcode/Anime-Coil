export type MapId = "shibuya" | "shrine";
export interface MapDefinition {
  id: MapId;
  name: string;
  shortName: string;
  inspiration: string;
  description: string;
  sky: string;
  ground: string;
  accent: string;
  ambient: string;
  sun: string;
  intensity: number;
  sunIntensity: number;
  rimIntensity: number;
  groundLight: string;
  sunDirection: readonly [number, number, number];
  fog: number;
  atmosphere: "rain" | "embers";
  preview: { camera: readonly [number, number, number]; focus: readonly [number, number, number] };
}
export const MAPS: MapDefinition[] = [
  {
    id: "shibuya",
    name: "Shibuya After Dark",
    shortName: "Shibuya",
    inspiration: "NEO-TOKYO CROSSING",
    description: "Rain-slicked midnight crossing framed by neon signage and skyline towers.",
    sky: "#141d31",
    ground: "#243145",
    accent: "#9d7eff",
    ambient: "#b4c3f5",
    sun: "#dfd0f8",
    intensity: 1.42,
    sunIntensity: 1.05,
    rimIntensity: 0.78,
    groundLight: "#3b4c68",
    sunDirection: [-35, 60, 25],
    fog: 0.00135,
    atmosphere: "rain",
    preview: { camera: [205, 175, 315], focus: [0, 21, -50] },
  },
  {
    id: "shrine",
    name: "Crimson Torii Courtyard",
    shortName: "Torii",
    inspiration: "ECLIPSE SANCTUARY",
    description: "Elevated moonlit shrine courtyard ringed by vermilion torii gates and floating lanterns.",
    sky: "#161224",
    ground: "#1e2332",
    accent: "#ee6b5b",
    ambient: "#c9b3d6",
    sun: "#ffddb8",
    intensity: 1.38,
    sunIntensity: 1.08,
    rimIntensity: 0.85,
    groundLight: "#3e2e3d",
    sunDirection: [32, 58, -28],
    fog: 0.00145,
    atmosphere: "embers",
    preview: { camera: [195, 162, 285], focus: [0, 18, -32] },
  },
];
export const getMap = (id: MapId) => MAPS.find((m) => m.id === id) ?? MAPS[0];
export interface MapStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
const VALID_MAP_IDS = new Set<string>(MAPS.map((m) => m.id));
export function loadMap(storage?: MapStorage): MapId {
  try {
    const id = storage?.getItem("anime-coil-map");
    if (id && VALID_MAP_IDS.has(id)) return id as MapId;
    if (id && id !== "shibuya") saveMap("shibuya", storage);
    return "shibuya";
  } catch {
    return "shibuya";
  }
}
export function saveMap(id: MapId, storage?: MapStorage) {
  try {
    storage?.setItem("anime-coil-map", id);
  } catch {
    /* Selection still works without storage. */
  }
}
