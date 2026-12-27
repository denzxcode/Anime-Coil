import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HairReviewCache, HAIR_NAMES } from './hair-review-assets';
import { kitsuHeads } from './kitsu-head';
import { getAnimeToonRamp } from './smooth-coil';
import { CHARACTERS, type CharacterId } from './simulation';
import type { DetailProfile } from './worlds/types';

type VroidAsset = {
  head: THREE.Group;
  outline: THREE.BufferGeometry;
  triangles: number;
  draws: number;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
};

const VROID_BUDGET: Record<DetailProfile, number> = { desktop: 6000, mobile: 4000 };

function findVroidRoot(scene: THREE.Group): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  scene.traverse((o) => {
    if (!found && o.userData?.vroidAnimeV2) found = o;
  });
  return found;
}

function validateVroidHead(root: THREE.Group, profile: DetailProfile) {
  let triangles = 0;
  let draws = 0;
  let hasEyesPivot = false;
  root.traverse((o) => {
    if (o instanceof THREE.Camera || o instanceof THREE.Light || o instanceof THREE.SkinnedMesh) {
      throw new Error('Unexpected runtime node in VRoid anime head');
    }
    if (o.name === 'EyesPivot' || o.userData.previewEye) {
      o.userData.previewEye = true;
      hasEyesPivot = true;
    }
    if (!(o instanceof THREE.Mesh)) return;
    const pos = o.geometry.getAttribute('position');
    const norm = o.geometry.getAttribute('normal');
    if (!pos || !norm || pos.count !== norm.count) throw new Error(`Missing normals on ${o.name}`);
    for (let i = 0; i < pos.array.length; i++) {
      if (!Number.isFinite(pos.array[i])) throw new Error(`Nonfinite vertex on ${o.name}`);
    }
    for (let i = 0; i < norm.count; i++) {
      const len2 = norm.getX(i) ** 2 + norm.getY(i) ** 2 + norm.getZ(i) ** 2;
      if (len2 < 0.5 || len2 > 1.5) throw new Error(`Invalid normal on ${o.name}`);
    }
    o.geometry.computeBoundingBox();
    o.geometry.computeBoundingSphere();
    triangles += (o.geometry.index?.count ?? pos.count) / 3;
    draws++;
  });
  if (!hasEyesPivot) throw new Error('Missing EyesPivot on VRoid anime head');
  if (triangles > VROID_BUDGET[profile] || draws === 0 || draws > 16) {
    throw new Error(`VRoid head out of budget (${triangles} tris, ${draws} draws)`);
  }
  return { triangles: Math.round(triangles), draws };
}

function stylizeVroidHead(root: THREE.Group) {
  const oldMats = new Set<THREE.Material>();
  const mats = new Map<string, THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const gradientMap = getAnimeToonRamp();

  root.traverse((o) => {
    if (o.name === 'EyesPivot' || o.userData.previewEye) o.userData.previewEye = true;
    if (!(o instanceof THREE.Mesh)) return;
    const batch = (o.userData.batch as string) || 'Default';
    const oldMat = o.material as THREE.MeshStandardMaterial;
    oldMats.add(oldMat);
    const map = oldMat?.map ?? null;
    if (map) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      map.needsUpdate = true;
      textures.add(map);
    }
    const key = `${batch}:${map ? map.uuid : 'flat'}`;
    let mat = mats.get(key);
    if (!mat) {
      const isEyes = batch === 'Eyes';
      const isEyeWhite = batch === 'EyeWhite';
      const emissiveIntensity =
        batch === 'Hair' ? 0.08
          : batch === 'Skin' ? 0.09
            : isEyes ? 0.14
              : isEyeWhite ? 0.12
                : batch === 'Hat' ? 0.05
                  : 0.04;
      mat = new THREE.MeshToonMaterial({
        color: '#ffffff',
        map,
        gradientMap,
        transparent: isEyes,
        alphaTest: isEyes ? 0.18 : 0,
        depthWrite: !isEyes,
        polygonOffset: isEyes,
        polygonOffsetFactor: isEyes ? -2 : 0,
        emissive: '#ffffff',
        emissiveMap: map,
        emissiveIntensity,
        side: batch === 'Skin' || batch === 'Fabric' || batch === 'Hat' ? THREE.DoubleSide : THREE.FrontSide,
      });
      mats.set(key, mat);
    }
    o.castShadow = !isEyesBatch(batch);
    o.material = mat;
    o.geometry.userData.sharedLivingAsset = true;
  });

  oldMats.forEach((m) => {
    const std = m as THREE.MeshStandardMaterial;
    if (std.map) std.map = null;
    m.dispose();
  });
  return { materials: new Set(mats.values()), textures };
}

function isEyesBatch(batch: string) {
  return batch === 'Eyes' || batch === 'EyeWhite';
}

function buildVroidOutline(root: THREE.Group): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const pieces: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const batch = o.userData.batch as string | undefined;
    const isSil =
      o.userData.silhouette === true ||
      (o.userData.silhouette === undefined && (batch === 'Hair' || batch === 'Skin' || batch === 'Fabric' || batch === 'Hat'));
    if (!isSil) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const offset = batch === 'Hair' || batch === 'Hat' ? 0.0085 : 0.0065;
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(
        i,
        pos.getX(i) + norm.getX(i) * offset,
        pos.getY(i) + norm.getY(i) * offset,
        pos.getZ(i) + norm.getZ(i) * offset,
      );
    }
    const expanded = g.toNonIndexed();
    g.dispose();
    for (const key of Object.keys(expanded.attributes)) {
      if (key !== 'position' && key !== 'normal') expanded.deleteAttribute(key);
    }
    pieces.push(expanded);
  });
  const merged = mergeGeometries(pieces, false);
  pieces.forEach((g) => g.dispose());
  if (!merged) throw new Error('Missing VRoid anime head outline');
  merged.computeBoundingSphere();
  return merged;
}

function disposeObject(root: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    geos.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      mats.add(m);
      for (const v of Object.values(m)) {
        if (v instanceof THREE.Texture) texs.add(v);
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  texs.forEach((t) => t.dispose());
}

export type NormalHeadLoader = (id: CharacterId, profile: DetailProfile) => Promise<THREE.Group>;

async function fetchNormalHeadGLB(id: CharacterId, profile: DetailProfile): Promise<THREE.Group> {
  const name = HAIR_NAMES[id].toLowerCase();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${import.meta.env?.BASE_URL ?? '/'}assets/heads/${name}/${name}-head-${profile}.glb`, {
      signal: controller.signal,
    });
    if (!response.ok) throw Error(`Head HTTP ${response.status}`);
    return (await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')).scene;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Unified character head cache:
 * - Loads VRoid-unified anime heads (MeshToonMaterial + 4-band cel ramp + integrated coil collar)
 * - Seamlessly falls back to legacy HairReviewCache when older assets are supplied.
 */
export class UnifiedNormalHeadCache {
  private vroidAssets = new Map<string, VroidAsset>();
  private legacyCache: HairReviewCache;
  private pending = new Map<string, Promise<boolean>>();
  private disposed = false;
  readonly outlineMaterial = new THREE.MeshBasicMaterial({ color: '#25232c', side: THREE.BackSide });

  constructor(private loader: NormalHeadLoader = fetchNormalHeadGLB) {
    this.legacyCache = new HairReviewCache(loader);
  }

  preload(id: CharacterId, profile: DetailProfile): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    const key = `${id}|${profile}`;
    let promise = this.pending.get(key);
    if (!promise) {
      promise = this.loader(id, profile)
        .then(async (scene) => {
          if (this.disposed) {
            disposeObject(scene);
            return false;
          }
          const vroidRoot = findVroidRoot(scene);
          if (vroidRoot) {
            try {
              const stats = validateVroidHead(scene, profile);
              if (this.disposed) {
                disposeObject(scene);
                return false;
              }
              const { materials, textures } = stylizeVroidHead(scene);
              const outline = buildVroidOutline(scene);
              scene.userData.integratedCollar = true;
              scene.userData.vroidAnimeV2 = true;
              this.vroidAssets.set(key, {
                head: scene,
                outline,
                triangles: stats.triangles,
                draws: stats.draws,
                materials,
                textures,
              });
              return true;
            } catch (err) {
              disposeObject(scene);
              console.warn(`VRoid head ${id}/${profile} validation failed`, err);
              return false;
            }
          }
          // Legacy sculpted hair-review asset path
          const legacyLoader = new HairReviewCache(async () => scene);
          const ok = await legacyLoader.preload(id, profile);
          legacyLoader.dispose();
          if (ok && !this.disposed) {
            return this.legacyCache.preload(id, profile);
          }
          return false;
        })
        .catch(() => false);
      this.pending.set(key, promise);
    }
    return promise;
  }

  create(id: CharacterId, profile: DetailProfile): THREE.Group | undefined {
    const vroid = this.vroidAssets.get(`${id}|${profile}`);
    if (vroid) {
      const clone = vroid.head.clone(true);
      clone.userData.integratedCollar = true;
      clone.userData.vroidAnimeV2 = true;
      return clone;
    }
    return this.legacyCache.create(id, profile);
  }

  outline(id: CharacterId, profile: DetailProfile): THREE.Mesh | undefined {
    const vroid = this.vroidAssets.get(`${id}|${profile}`);
    if (vroid) {
      const mesh = new THREE.Mesh(vroid.outline, this.outlineMaterial);
      mesh.userData.sharedSilhouette = true;
      return mesh;
    }
    return this.legacyCache.outline(id, profile);
  }

  stats(id: CharacterId, profile: DetailProfile) {
    const vroid = this.vroidAssets.get(`${id}|${profile}`);
    if (vroid) return { triangles: vroid.triangles, draws: vroid.draws };
    return this.legacyCache.stats(id, profile);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    for (const a of this.vroidAssets.values()) {
      a.head.traverse((o) => {
        if (o instanceof THREE.Mesh) geos.add(o.geometry);
      });
      geos.add(a.outline);
      a.materials.forEach((m) => mats.add(m));
      a.textures.forEach((t) => texs.add(t));
    }
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
    this.outlineMaterial.dispose();
    this.vroidAssets.clear();
    this.legacyCache.dispose();
  }
}

/** Approved sculpted heads; immutable resources are shared across all instances. */
export const normalHeads = new UnifiedNormalHeadCache();

export async function preloadNormalHeads(profile: DetailProfile) {
  const ready = await Promise.all(CHARACTERS.map((c) => normalHeads.preload(c.id, profile)));
  // Retain Kitsu's approved previous head when its revised asset cannot load.
  if (!ready[CHARACTERS.findIndex((c) => c.id === 'ember')]) await kitsuHeads.preload(profile);
  return ready.every(Boolean);
}

if (import.meta.hot) import.meta.hot.dispose(() => normalHeads.dispose());
if (typeof window !== 'undefined') window.addEventListener('pagehide', (event) => {
  if (!event.persisted) normalHeads.dispose();
});
