import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DetailProfile } from './worlds/types';
import type { PilotVfxMeshes } from './ability-vfx-2';
import { getAnimeToonRamp } from './smooth-coil';

export type ShrinePartName =
  | 'Shrine_Torii'
  | 'Shrine_Haiden'
  | 'Shrine_Chozuya'
  | 'Shrine_Lantern'
  | 'Shrine_Wall'
  | 'Shrine_Maple';

export interface SakugaBlastMeshes {
  pillar?: THREE.BufferGeometry;
  shockRing?: THREE.BufferGeometry;
  nineTailPlume?: THREE.BufferGeometry;
  yutaponSlab?: THREE.BufferGeometry;
  // Individual v3.1 detonation meshes for Kairo (spirit), Pomu (skybreaker), and Shiro (purple)
  spiritBeam?: THREE.BufferGeometry;
  spiritPrismDome?: THREE.BufferGeometry;
  spiritShard?: THREE.BufferGeometry;
  skybreakerCloudCrown?: THREE.BufferGeometry;
  skybreakerShockCone?: THREE.BufferGeometry;
  skybreakerStarburst?: THREE.BufferGeometry;
  purpleEventHorizon?: THREE.BufferGeometry;
  purpleSpaceRift?: THREE.BufferGeometry;
  purpleGlassShard?: THREE.BufferGeometry;
}

export type PilotStats = {
  kitsuBase?: { triangles: number; draws: number; bytes: number };
  kitsuForm?: { triangles: number; draws: number; bytes: number };
  vfx?: { triangles: number; draws: number; bytes: number };
  shibuyaCorner?: { triangles: number; draws: number; bytes: number };
  shrineSection?: { triangles: number; draws: number; bytes: number };
  sakugaBlast?: { triangles: number; draws: number; bytes: number };
};

export const PILOT_BUDGET = {
  kitsuBase: { desktop: 5500, mobile: 3400 },
  kitsuForm: { desktop: 6200, mobile: 3800 },
  vfx: { desktop: 3200, mobile: 1800 },
  shibuyaCorner: { desktop: 4800, mobile: 3000 },
  shrineSection: { desktop: 5200, mobile: 3400 },
  sakugaBlast: { desktop: 3200, mobile: 1800 },
  ultimatesV3: { desktop: 5600, mobile: 2800 },
};

type PilotHeadAsset = {
  head: THREE.Group;
  outline: THREE.BufferGeometry;
  triangles: number;
  draws: number;
  bytes: number;
};

type PilotVfxAsset = {
  root: THREE.Group;
  meshes: PilotVfxMeshes;
  triangles: number;
  draws: number;
  bytes: number;
};

type PilotSakugaAsset = {
  root: THREE.Group;
  meshes: SakugaBlastMeshes;
  triangles: number;
  draws: number;
  bytes: number;
};

type PilotGroupAsset = {
  root: THREE.Group;
  triangles: number;
  draws: number;
  bytes: number;
};

function countGeometry(root: THREE.Object3D) {
  let triangles = 0;
  let draws = 0;
  root.traverse((o) => {
    if (o instanceof THREE.Camera || o instanceof THREE.Light || o instanceof THREE.SkinnedMesh) {
      throw new Error('Unexpected runtime node in pilot GLB');
    }
    if (!(o instanceof THREE.Mesh)) return;
    const pos = o.geometry.getAttribute('position');
    const norm = o.geometry.getAttribute('normal');
    if (!pos || !norm || pos.count !== norm.count) throw new Error(`Missing geometry normals on ${o.name}`);
    for (let i = 0; i < pos.array.length; i++) {
      if (!Number.isFinite(pos.array[i])) throw new Error(`Nonfinite vertex on ${o.name}`);
    }
    for (let i = 0; i < norm.count; i++) {
      const len2 = norm.getX(i) ** 2 + norm.getY(i) ** 2 + norm.getZ(i) ** 2;
      if (len2 < 0.5 || len2 > 1.5) throw new Error(`Non-unit normal on ${o.name}`);
    }
    o.geometry.computeBoundingBox();
    o.geometry.computeBoundingSphere();
    triangles += (o.geometry.index?.count ?? pos.count) / 3;
    draws++;
  });
  return { triangles, draws };
}

function disposeObject(root: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    geos.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

function buildHeadOutline(root: THREE.Group): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const pieces: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const batch = o.userData.batch;
    const isSil = o.userData.silhouette === true || (o.userData.silhouette === undefined && (batch === 'Hair' || batch === 'Skin' || batch === 'Fabric'));
    if (!isSil) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const offset = batch === 'Hair' ? 0.0085 : 0.007;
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
  if (!merged) throw new Error('Failed to build pilot head silhouette');
  merged.computeBoundingSphere();
  return merged;
}

/** Creates glowing translucent Fresnel chakra flame material for Nine-Tail ears & collar wisps. */
function createChakraEmissiveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float fresnel = pow(1.0 - ndv, 1.65);
        vec3 core = vec3(1.0, 0.94, 0.56);
        vec3 mid = vec3(1.0, 0.52, 0.12);
        vec3 rim = vec3(0.96, 0.18, 0.05);
        vec3 col = mix(core, mid, smoothstep(0.15, 0.72, 1.0 - ndv));
        col = mix(col, rim, fresnel * 0.75);
        float alpha = clamp(0.45 + fresnel * 0.52, 0.0, 0.95);
        gl_FragColor = vec4(col * 1.25, alpha);
      }
    `,
  });
}

/** Applies crisp anime 4-band cel-shaded MeshToonMaterial preserving embedded 1024px UV texture atlases! */
function stylizePilotHead(root: THREE.Group, transformed: boolean) {
  const oldMats = new Set<THREE.Material>();
  const mats = new Map<string, THREE.Material>();
  const gradientMap = getAnimeToonRamp();

  root.traverse((o) => {
    if (o.name === 'EyesPivot' || o.userData.previewEye) o.userData.previewEye = true;
    if (!(o instanceof THREE.Mesh)) return;
    const batch = (o.userData.batch as string) || 'Default';
    const oldMat = o.material as THREE.MeshStandardMaterial;
    oldMats.add(oldMat);

    // Special glowing Fresnel shader for Nine-Tail translucent chakra fox ears & flame wisps!
    if (o.userData.emissiveLayer || batch === 'Chakra') {
      let cmat = mats.get('Chakra');
      if (!cmat) {
        cmat = createChakraEmissiveMaterial();
        mats.set('Chakra', cmat);
      }
      o.material = cmat;
      o.geometry.userData.sharedLivingAsset = true;
      return;
    }

    const map = oldMat?.map ?? null;
    if (map) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      map.needsUpdate = true;
    }
    const key = `${batch}:${map ? map.uuid : 'vcol'}`;
    let mat = mats.get(key);
    if (!mat) {
      const isEyes = batch === 'Eyes';
      const hasVertexColors = !map && !!o.geometry.getAttribute('color');
      const emissiveIntensity = transformed
        ? batch === 'Hair' ? 0.34 : isEyes ? 0.55 : batch === 'Fabric' || batch === 'Metal' ? 0.22 : 0.08
        : batch === 'Hair' ? 0.14 : batch === 'Skin' ? 0.10 : isEyes ? 0.16 : 0.06;
      const m = new THREE.MeshToonMaterial({
        color: '#ffffff',
        map,
        gradientMap,
        vertexColors: hasVertexColors,
        transparent: isEyes,
        alphaTest: isEyes ? 0.18 : 0,
        depthWrite: !isEyes,
        polygonOffset: isEyes,
        polygonOffsetFactor: isEyes ? -2 : 0,
        emissive: transformed && batch === 'Hair' ? '#ff9d2e' : '#ffffff',
        emissiveMap: map,
        emissiveIntensity,
        side: batch === 'Skin' || batch === 'Fabric' ? THREE.DoubleSide : THREE.FrontSide,
      });
      if (hasVertexColors) {
        m.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
              totalEmissiveRadiance *= vColor.rgb;
            #endif`,
          );
        };
        m.customProgramCacheKey = () => `pilot-head-v3-vcol-${transformed ? 'form' : 'base'}-${batch}`;
      }
      mat = m;
      mats.set(key, mat);
    }
    o.castShadow = batch !== 'Eyes';
    o.material = mat;
    o.geometry.userData.sharedLivingAsset = true;
  });
  // Dispose old materials without disposing maps that were transferred to the new toon materials
  oldMats.forEach((m) => {
    const std = m as THREE.MeshStandardMaterial;
    if (std.map) std.map = null;
    m.dispose();
  });
}

/** Applies crisp cel-shaded materials for Shibuya & Crimson Torii architectural kits. */
function stylizePilotArchitecture(root: THREE.Group) {
  const oldMats = new Set<THREE.Material>();
  const mats = new Map<string, THREE.Material>();
  const gradientMap = getAnimeToonRamp();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const batch = (o.userData.batch as string) || 'Stone';
    oldMats.add(o.material as THREE.Material);
    let mat = mats.get(batch);
    if (!mat) {
      mat =
        batch === 'Windows'
          ? new THREE.MeshBasicMaterial({ vertexColors: true })
          : new THREE.MeshToonMaterial({ vertexColors: true, gradientMap });
      mats.set(batch, mat);
    }
    o.material = mat;
    o.geometry.userData.sharedLivingAsset = true;
  });
  oldMats.forEach((m) => m.dispose());
}

export async function loadPilotGLB(name: string, profile: DetailProfile): Promise<{ scene: THREE.Group; bytes: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const base = import.meta.env?.BASE_URL ?? '/';
    const response = await fetch(`${base}assets/pilot/${name}-${profile}.glb`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Pilot GLB ${name}-${profile} HTTP ${response.status}`);
    const buffer = await response.arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buffer, '');
    return { scene: gltf.scene, bytes: buffer.byteLength };
  } finally {
    clearTimeout(timer);
  }
}

export class PilotAssetCache {
  private pending = new Map<DetailProfile, Promise<boolean>>();
  private kitsuBase = new Map<DetailProfile, PilotHeadAsset>();
  private kitsuForm = new Map<DetailProfile, PilotHeadAsset>();
  private vfx = new Map<DetailProfile, PilotVfxAsset>();
  private sakuga = new Map<DetailProfile, PilotSakugaAsset>();
  private shibuyaCorner = new Map<DetailProfile, PilotGroupAsset>();
  private shrineSection = new Map<DetailProfile, PilotGroupAsset>();
  private disposed = false;

  readonly outlineMaterial = new THREE.MeshBasicMaterial({ color: '#1f1c29', side: THREE.BackSide });
  readonly formOutlineMaterial = new THREE.MeshBasicMaterial({ color: '#5c2010', side: THREE.BackSide });

  preload(profile: DetailProfile): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    let promise = this.pending.get(profile);
    if (!promise) {
      promise = Promise.all([
        this.loadHead('kitsu-v21', profile, false),
        this.loadHead('kitsu-form-v21', profile, true),
        this.loadVfx(profile),
        this.loadSakuga(profile),
        this.loadArchitecture('shibuya-corner-v21', profile, PILOT_BUDGET.shibuyaCorner[profile], this.shibuyaCorner),
        this.loadArchitecture('shrine-section-v22', profile, PILOT_BUDGET.shrineSection[profile], this.shrineSection),
      ])
        .then((results) => results.every(Boolean))
        .catch(() => false);
      this.pending.set(profile, promise);
    }
    return promise;
  }

  private async loadHead(name: string, profile: DetailProfile, transformed: boolean): Promise<boolean> {
    try {
      const { scene, bytes } = await loadPilotGLB(name, profile);
      const { triangles, draws } = countGeometry(scene);
      const budget = transformed ? PILOT_BUDGET.kitsuForm[profile] : PILOT_BUDGET.kitsuBase[profile];
      if (triangles > budget) throw new Error(`${name}-${profile} exceeded budget (${triangles} > ${budget})`);
      if (this.disposed) { disposeObject(scene); return false; }
      stylizePilotHead(scene, transformed);
      const outline = buildHeadOutline(scene);
      const asset: PilotHeadAsset = { head: scene, outline, triangles, draws, bytes };
      if (transformed) this.kitsuForm.set(profile, asset);
      else this.kitsuBase.set(profile, asset);
      return true;
    } catch (err) {
      console.warn(`Pilot head ${name}-${profile} unavailable; fallback active`, err);
      return false;
    }
  }

  private async loadVfx(profile: DetailProfile): Promise<boolean> {
    try {
      const { scene, bytes } = await loadPilotGLB('ability-vfx-v21', profile);
      const { triangles, draws } = countGeometry(scene);
      if (triangles > PILOT_BUDGET.vfx[profile]) throw new Error(`ability-vfx-v21-${profile} exceeded budget`);
      if (this.disposed) { disposeObject(scene); return false; }
      const meshes: PilotVfxMeshes = {};
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.userData.sharedLivingAsset = true;
        if (o.name === 'KiLanceMesh' || o.userData.vfxRole === 'kiLance') meshes.kiLance = o.geometry;
        if (o.name === 'FoxMantleMesh' || o.userData.vfxRole === 'foxMantle') meshes.foxMantle = o.geometry;
      });
      this.vfx.set(profile, { root: scene, meshes, triangles, draws, bytes });
      return true;
    } catch (err) {
      console.warn('Pilot VFX asset unavailable; fallback active', err);
      return false;
    }
  }

  private async loadSakuga(profile: DetailProfile): Promise<boolean> {
    try {
      const [{ scene, bytes }, ultRes] = await Promise.all([
        loadPilotGLB('fox-blast-v22', profile),
        loadPilotGLB('ultimates-v3', profile).catch(() => null),
      ]);
      const { triangles, draws } = countGeometry(scene);
      if (triangles > PILOT_BUDGET.sakugaBlast[profile]) throw new Error(`fox-blast-v22-${profile} exceeded budget`);
      if (this.disposed) {
        disposeObject(scene);
        if (ultRes) disposeObject(ultRes.scene);
        return false;
      }
      const meshes: SakugaBlastMeshes = {};
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.userData.sharedLivingAsset = true;
        if (o.name === 'SakugaPillarMesh' || o.userData.vfxRole === 'sakugaPillar') meshes.pillar = o.geometry;
        if (o.name === 'SakugaShockRingMesh' || o.userData.vfxRole === 'sakugaShockRing') meshes.shockRing = o.geometry;
        if (o.name === 'NineTailPlumeMesh' || o.userData.vfxRole === 'nineTailPlume') meshes.nineTailPlume = o.geometry;
        if (o.name === 'YutaponSlabMesh' || o.userData.vfxRole === 'yutaponSlab') meshes.yutaponSlab = o.geometry;
      });
      let totalTris = triangles;
      let totalDraws = draws;
      let totalBytes = bytes;
      if (ultRes) {
        const uStats = countGeometry(ultRes.scene);
        if (uStats.triangles <= PILOT_BUDGET.ultimatesV3[profile]) {
          ultRes.scene.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            o.geometry.userData.sharedLivingAsset = true;
            if (o.name === 'SpiritBeamMesh' || o.userData.vfxRole === 'spiritBeam') meshes.spiritBeam = o.geometry;
            if (o.name === 'SpiritPrismDomeMesh' || o.userData.vfxRole === 'spiritPrismDome') meshes.spiritPrismDome = o.geometry;
            if (o.name === 'SpiritShardMesh' || o.userData.vfxRole === 'spiritShard') meshes.spiritShard = o.geometry;
            if (o.name === 'SkybreakerCloudCrownMesh' || o.userData.vfxRole === 'skybreakerCloudCrown') meshes.skybreakerCloudCrown = o.geometry;
            if (o.name === 'SkybreakerShockConeMesh' || o.userData.vfxRole === 'skybreakerShockCone') meshes.skybreakerShockCone = o.geometry;
            if (o.name === 'SkybreakerStarburstMesh' || o.userData.vfxRole === 'skybreakerStarburst') meshes.skybreakerStarburst = o.geometry;
            if (o.name === 'PurpleEventHorizonMesh' || o.userData.vfxRole === 'purpleEventHorizon') meshes.purpleEventHorizon = o.geometry;
            if (o.name === 'PurpleSpaceRiftMesh' || o.userData.vfxRole === 'purpleSpaceRift') meshes.purpleSpaceRift = o.geometry;
            if (o.name === 'PurpleGlassShardMesh' || o.userData.vfxRole === 'purpleGlassShard') meshes.purpleGlassShard = o.geometry;
          });
          scene.add(ultRes.scene);
          totalTris += uStats.triangles;
          totalDraws += uStats.draws;
          totalBytes += ultRes.bytes;
        } else {
          disposeObject(ultRes.scene);
        }
      }
      this.sakuga.set(profile, { root: scene, meshes, triangles: totalTris, draws: totalDraws, bytes: totalBytes });
      return true;
    } catch (err) {
      console.warn('Pilot Sakuga blast asset unavailable; fallback active', err);
      return false;
    }
  }

  private async loadArchitecture(
    name: string,
    profile: DetailProfile,
    budget: number,
    target: Map<DetailProfile, PilotGroupAsset>,
  ): Promise<boolean> {
    try {
      const { scene, bytes } = await loadPilotGLB(name, profile);
      const { triangles, draws } = countGeometry(scene);
      if (triangles > budget) throw new Error(`${name}-${profile} exceeded budget (${triangles} > ${budget})`);
      if (this.disposed) { disposeObject(scene); return false; }
      stylizePilotArchitecture(scene);
      target.set(profile, { root: scene, triangles, draws, bytes });
      return true;
    } catch (err) {
      console.warn(`Pilot architecture ${name}-${profile} unavailable; fallback active`, err);
      return false;
    }
  }

  createKitsuHead(profile: DetailProfile): THREE.Group | undefined {
    const asset = this.kitsuBase.get(profile);
    if (!asset) return undefined;
    const clone = asset.head.clone(true);
    clone.userData.pilotAsset = 'kitsu-v21';
    return clone;
  }

  createKitsuOutline(profile: DetailProfile): THREE.Mesh | undefined {
    const asset = this.kitsuBase.get(profile);
    if (!asset) return undefined;
    const mesh = new THREE.Mesh(asset.outline, this.outlineMaterial);
    mesh.userData.sharedSilhouette = true;
    return mesh;
  }

  createKitsuFormHead(profile: DetailProfile): THREE.Group | undefined {
    const asset = this.kitsuForm.get(profile);
    if (!asset) return undefined;
    const clone = asset.head.clone(true);
    clone.userData.pilotAsset = 'kitsu-form-v21';
    return clone;
  }

  createKitsuFormOutline(profile: DetailProfile): THREE.Mesh | undefined {
    const asset = this.kitsuForm.get(profile);
    if (!asset) return undefined;
    const mesh = new THREE.Mesh(asset.outline, this.formOutlineMaterial);
    mesh.userData.sharedSilhouette = true;
    return mesh;
  }

  vfxMeshes(profile: DetailProfile): PilotVfxMeshes | undefined {
    return this.vfx.get(profile)?.meshes;
  }

  sakugaMeshes(profile: DetailProfile): SakugaBlastMeshes | undefined {
    return this.sakuga.get(profile)?.meshes;
  }

  shibuyaCornerPrototype(profile: DetailProfile): THREE.Group | undefined {
    return this.shibuyaCorner.get(profile)?.root;
  }

  shrinePart(profile: DetailProfile, part: ShrinePartName): THREE.Object3D | undefined {
    return this.shrineSection.get(profile)?.root.getObjectByName(part) ?? undefined;
  }

  stats(profile: DetailProfile): PilotStats {
    const pick = <T extends { triangles: number; draws: number; bytes: number }>(m: Map<DetailProfile, T>) => {
      const a = m.get(profile);
      return a ? { triangles: a.triangles, draws: a.draws, bytes: a.bytes } : undefined;
    };
    return {
      kitsuBase: pick(this.kitsuBase),
      kitsuForm: pick(this.kitsuForm),
      vfx: pick(this.vfx),
      shibuyaCorner: pick(this.shibuyaCorner),
      shrineSection: pick(this.shrineSection),
      sakugaBlast: pick(this.sakuga),
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const a of this.kitsuBase.values()) { disposeObject(a.head); a.outline.dispose(); }
    for (const a of this.kitsuForm.values()) { disposeObject(a.head); a.outline.dispose(); }
    for (const a of this.vfx.values()) disposeObject(a.root);
    for (const a of this.sakuga.values()) disposeObject(a.root);
    for (const a of this.shibuyaCorner.values()) disposeObject(a.root);
    for (const a of this.shrineSection.values()) disposeObject(a.root);
    this.outlineMaterial.dispose();
    this.formOutlineMaterial.dispose();
    this.kitsuBase.clear();
    this.kitsuForm.clear();
    this.vfx.clear();
    this.sakuga.clear();
    this.shibuyaCorner.clear();
    this.shrineSection.clear();
  }
}

export const pilotAssets = new PilotAssetCache();
export function preloadPilotAssets(profile: DetailProfile) {
  return pilotAssets.preload(profile);
}
if (import.meta.hot) import.meta.hot.dispose(() => pilotAssets.dispose());
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) pilotAssets.dispose();
  });
}
