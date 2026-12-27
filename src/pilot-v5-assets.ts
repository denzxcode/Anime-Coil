import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fetchAssetBuffer } from './asset-fetch';

export type ShrineV5PartName =
  | 'Pilot_JapaneseMaple'
  | 'Pilot_ToriiGate'
  | 'Pilot_StoneLantern'
  | 'Pilot_ShrineSection'
  | 'Pilot_FlagstoneStonework';

export interface FoxTexturePack {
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
  try {
    const buf = await fetchAssetBuffer(url);
    const gltf = await new GLTFLoader().parseAsync(buf, '');
    return { scene: gltf.scene, bytes: buf.byteLength };
  } catch {
    return undefined;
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
  private foxTextures: FoxTexturePack = {};
  private disposed = false;

  /**
   * Loads the shrine's north gate and the fox ultimate's noise texture.
   * The fox flipbook sheets and v5 meshes in public/ are not requested: nothing draws them.
   */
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
        loadTexture(`${base}vfx/pilot-v5/fox_erosion_noise.png`, false, true).then((noise) => {
          if (!noise || this.disposed) return false;
          this.foxTextures.erosionNoise = noise;
          return true;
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

  getFoxTextures(): FoxTexturePack {
    return this.foxTextures;
  }

  stats() {
    return {
      shrinePilotLoaded: Boolean(this.shrineRoot),
      shrineBytes: this.shrineBytes,
      foxNoiseLoaded: Boolean(this.foxTextures.erosionNoise),
    };
  }
}

export const pilotV5Assets = new PilotV5AssetCache();
