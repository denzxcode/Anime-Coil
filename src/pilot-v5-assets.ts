import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ShrineV5PartName =
  | 'Pilot_JapaneseMaple'
  | 'Pilot_ToriiGate'
  | 'Pilot_StoneLantern'
  | 'Pilot_ShrineSection'
  | 'Pilot_FlagstoneStonework';

export interface FoxUltV5Meshes {
  nineTailVortex?: THREE.BufferGeometry;
  machBellShock?: THREE.BufferGeometry;
  yutaponDebris?: THREE.BufferGeometry;
}

export interface FoxFlipbookPack {
  blast8x8?: THREE.Texture;
  blast6x6?: THREE.Texture;
  smoke6x6?: THREE.Texture;
  erosionNoise?: THREE.Texture;
}

function loadTexture(url: string, srgb: boolean, wrapRepeat = false): Promise<THREE.Texture | undefined> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapT = wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(undefined),
    );
  });
}

async function loadGLB(url: string): Promise<{ scene: THREE.Group; bytes: number } | undefined> {
  if (typeof fetch === 'undefined') return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return undefined;
    const buf = await res.arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buf, '');
    return { scene: gltf.scene, bytes: buf.byteLength };
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Preserves real Poly Haven / ambientCG CC0 PBR textures while tuning alpha-cutout & Kyoto twilight readability. */
function preparePbrPilotScene(root: THREE.Group) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.userData.sharedLivingAsset = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      if (m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.anisotropy = 4;
        m.map.needsUpdate = true;
      }
      if (m.normalMap) {
        m.normalMap.anisotropy = 4;
      }
      // Momiji autumn foliage alpha-cutout cards: crisp cutout, double-sided, zero transparency sorting artifacts!
      if (m.name.includes('Momiji') || o.name.includes('Momiji')) {
        m.transparent = false;
        m.alphaTest = 0.42;
        m.side = THREE.DoubleSide;
        m.roughness = 0.58;
        m.metalness = 0.0;
        m.emissive.set('#6e1b0a');
        m.emissiveIntensity = 0.22;
      } else if (m.name.includes('Shoji') || m.name.includes('LanternFire')) {
        m.emissiveIntensity = Math.max(m.emissiveIntensity, 1.35);
      } else {
        // Gentle warm-twilight bounce lift so real PBR surfaces never crush dark in WebGL without an HDRI
        m.envMapIntensity = 0.85;
      }
      m.needsUpdate = true;
    }
  });
}

class PilotV5AssetCache {
  private pending?: Promise<boolean>;
  private shrineRoot?: THREE.Group;
  private shrineBytes = 0;
  private foxMeshes: FoxUltV5Meshes = {};
  private foxTextures: FoxFlipbookPack = {};
  private disposed = false;

  preload(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (!this.pending) {
      const base = import.meta.env?.BASE_URL ?? '/';
      this.pending = Promise.all([
        loadGLB(`${base}assets/pilot-v5/shrine-north-pilot.glb`).then((res) => {
          if (!res || this.disposed) return false;
          preparePbrPilotScene(res.scene);
          this.shrineRoot = res.scene;
          this.shrineBytes = res.bytes;
          return true;
        }),
        loadGLB(`${base}assets/pilot-v5/fox-ult-v5-meshes.glb`).then((res) => {
          if (!res || this.disposed) return false;
          res.scene.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            o.geometry.userData.sharedLivingAsset = true;
            if (o.name.includes('FoxNineTailVortex')) this.foxMeshes.nineTailVortex = o.geometry;
            if (o.name.includes('FoxMachBellShock')) this.foxMeshes.machBellShock = o.geometry;
            if (o.name.includes('FoxYutaponDebris')) this.foxMeshes.yutaponDebris = o.geometry;
          });
          return true;
        }),
        Promise.all([
          loadTexture(`${base}vfx/pilot-v5/fox_blast_8x8_2048.png`, true, false),
          loadTexture(`${base}vfx/pilot-v5/fox_blast_6x6_1024.png`, true, false),
          loadTexture(`${base}vfx/pilot-v5/fox_smoke_6x6_1024.png`, true, false),
          loadTexture(`${base}vfx/pilot-v5/fox_erosion_noise.png`, false, true),
        ]).then(([b8, b6, s6, en]) => {
          if (this.disposed) return false;
          this.foxTextures.blast8x8 = b8;
          this.foxTextures.blast6x6 = b6;
          this.foxTextures.smoke6x6 = s6;
          this.foxTextures.erosionNoise = en;
          return Boolean(b8 || b6);
        }),
      ])
        .then((r) => r.some(Boolean))
        .catch(() => false);
    }
    return this.pending;
  }

  shrinePart(name: ShrineV5PartName): THREE.Object3D | undefined {
    return this.shrineRoot?.getObjectByName(name) ?? undefined;
  }

  hasShrinePilot(): boolean {
    return Boolean(this.shrineRoot);
  }

  getFoxMeshes(): FoxUltV5Meshes {
    return this.foxMeshes;
  }

  getFoxTextures(): FoxFlipbookPack {
    return this.foxTextures;
  }

  stats() {
    return {
      shrinePilotLoaded: Boolean(this.shrineRoot),
      shrineBytes: this.shrineBytes,
      foxMeshesLoaded: Boolean(this.foxMeshes.nineTailVortex),
      foxBlast8x8Loaded: Boolean(this.foxTextures.blast8x8),
      foxBlast6x6Loaded: Boolean(this.foxTextures.blast6x6),
      foxSmoke6x6Loaded: Boolean(this.foxTextures.smoke6x6),
    };
  }
}

export const pilotV5Assets = new PilotV5AssetCache();
