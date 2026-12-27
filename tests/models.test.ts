import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CHARACTERS } from "../src/simulation.ts";
import { createHead, createHeadOutline } from "../src/models.ts";
import { UnifiedNormalHeadCache } from "../src/normal-head-assets.ts";
import { MAPS } from "../src/maps.ts";
import { buildEnvironment } from "../src/environments.ts";

for (const character of CHARACTERS) {
  test(`${character.name} head outline is a shared, finite black silhouette`, () => {
    const head = createHead(character.id);
    const outlineA = createHeadOutline(character.id);
    const outlineB = createHeadOutline(character.id);

    assert.equal(outlineA.geometry, outlineB.geometry);
    assert.equal(outlineA.material, outlineB.material);
    assert.equal((outlineA.material as THREE.MeshBasicMaterial).color.getHexString(), "25232c");
    assert.equal((outlineA.material as THREE.MeshBasicMaterial).side, THREE.BackSide);
    assert.ok(outlineA.geometry.attributes.position.count > 0);
    outlineA.geometry.computeBoundingBox();
    assert.ok(outlineA.geometry.boundingBox!.min.y > 1, "silhouette should frame the hairstyle, not the face");
    for (const value of outlineA.geometry.attributes.position.array)
      assert.ok(Number.isFinite(value));

    let sharedDisposed = 0;
    head.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      part.geometry.addEventListener("dispose", () => sharedDisposed++);
      (part.material as THREE.Material).addEventListener("dispose", () => sharedDisposed++);
    });
    // Renderer-owned clones can be detached without disposing the cached shape.
    outlineA.removeFromParent();
    outlineB.removeFromParent();
    assert.equal(sharedDisposed, 0);
  });
}

test("cached heads merge fixed parts while keeping per-instance eyes animated", () => {
  for (const character of CHARACTERS) {
    const first = createHead(character.id), second = createHead(character.id);
    const meshes: THREE.Mesh[] = [], secondMeshes: THREE.Mesh[] = [];
    const eyes: THREE.Group[] = [], secondEyes: THREE.Group[] = [];
    first.traverse(part => {
      if (part instanceof THREE.Mesh) meshes.push(part);
      if (part instanceof THREE.Group && part.userData.previewEye) eyes.push(part);
    });
    second.traverse(part => {
      if (part instanceof THREE.Mesh) secondMeshes.push(part);
      if (part instanceof THREE.Group && part.userData.previewEye) secondEyes.push(part);
    });
    assert.ok(meshes.length <= 16, `${character.id} should use at most 16 head draws`);
    assert.equal(eyes.length, 1);
    assert.notEqual(eyes[0], secondEyes[0], "blink transforms belong to each head instance");
    eyes[0].scale.y = .1;
    assert.equal(secondEyes[0].scale.y, 1);
    assert.equal(meshes.length, secondMeshes.length);
    for (let i = 0; i < meshes.length; i++)
      assert.equal(meshes[i].geometry, secondMeshes[i].geometry, "head clones should share batched geometry");
  }
});

test("Shiro blindfold curves across the face and wraps toward both temples", () => {
  const head = createHead("eclipse");
  let band: THREE.Mesh | undefined;
  head.traverse((part) => {
    if (part instanceof THREE.Mesh && part.userData.blindfold) band = part;
  });
  assert.ok(band, "Gojo model should have a dedicated blindfold mesh");
  const positions = band!.geometry.attributes.position;
  let centerDepth = -Infinity, edgeDepth = Infinity;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    if (Math.abs(x) < 0.01) centerDepth = Math.max(centerDepth, z);
    if (Math.abs(x) > 0.9) edgeDepth = Math.min(edgeDepth, z);
  }
  assert.ok(centerDepth > edgeDepth, "the band should follow the curved face instead of being flat");
  assert.ok(positions.count > 300, "the curved band should be smoothly segmented");
});




test("map disposal leaves cached head silhouette geometry and material alive", () => {
  const outline = createHeadOutline("ember");
  let geometryDisposals = 0, materialDisposals = 0;
  outline.geometry.addEventListener("dispose", () => geometryDisposals++);
  (outline.material as THREE.Material).addEventListener("dispose", () => materialDisposals++);
  for (const map of MAPS) buildEnvironment(map.id).dispose();
  assert.equal(geometryDisposals, 0);
  assert.equal(materialDisposals, 0);
  assert.ok(outline.geometry.attributes.position.count > 0);
});

test("unified VRoid anime roster heads load cleanly with integrated collars, outlines, and independent blink pivots", async () => {
  Object.assign(globalThis, { self: globalThis, createImageBitmap: async () => ({ width: 512, height: 512, close() {} }) });
  const names: Record<string, string> = { ember: "kitsu", nova: "kairo", cloud: "pomu", eclipse: "shiro" };
  const cache = new UnifiedNormalHeadCache(async (id, profile) => {
    const n = names[id];
    const bytes = await readFile(new URL(`../public/assets/heads/${n}/${n}-head-${profile}.glb`, import.meta.url));
    return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "")).scene;
  });
  for (const id of ["nova", "cloud", "eclipse"] as const) {
    for (const profile of ["desktop", "mobile"] as const) {
      assert.equal(await cache.preload(id, profile), true, `${id}/${profile} should preload`);
      const a = cache.create(id, profile)!;
      const b = cache.create(id, profile)!;
      assert.equal(a.userData.integratedCollar, true);
      assert.equal(a.userData.vroidAnimeV2, true);
      const eyesA = a.getObjectByName("EyesPivot")!;
      const eyesB = b.getObjectByName("EyesPivot")!;
      assert.ok(eyesA && eyesA.userData.previewEye);
      eyesA.scale.y = 0.08;
      assert.equal(eyesB.scale.y, 1);
      const outline = cache.outline(id, profile)!;
      assert.equal(outline.userData.sharedSilhouette, true);
      assert.ok(outline.geometry.attributes.position.count > 0);
      const st = cache.stats(id, profile)!;
      assert.ok(st.triangles <= (profile === "desktop" ? 5000 : 3500), `${id}/${profile} tris ${st.triangles}`);
    }
  }
  cache.dispose();
});
