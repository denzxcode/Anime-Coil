import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { WorldBuilder } from "../src/worlds/builder.ts";
import { shibuya } from "../src/worlds/shibuya.ts";
import { buildEnvironment } from "../src/environments.ts";
import { pilotV5Assets } from "../src/pilot-v5-assets.ts";
import { RADIUS } from "../src/simulation.ts";

test("Shibuya streetlights remain outside the collision arena",()=>{
  const b=new WorldBuilder("mobile");shibuya(b);b.finish();
  const lamps=b.landmarks.filter(g=>g.name.startsWith("street-light-"));
  assert.equal(lamps.length,12);
  for(const lamp of lamps){
    const bounds=new THREE.Box3().setFromObject(lamp);
    assert.ok(Math.hypot(Math.max(bounds.min.x,Math.min(0,bounds.max.x)),Math.max(bounds.min.z,Math.min(0,bounds.max.z)))>RADIUS+6);
  }
  b.dispose();
});

test("Shrine uses fast pre-baked flagstone map, zero point lights, and stays well under draw/tri budgets", () => {
  const env = buildEnvironment("shrine", "desktop");
  let pointLights = 0;
  env.group.traverse((o) => {
    if (o instanceof THREE.PointLight) pointLights++;
  });
  assert.equal(pointLights, 0, "Shrine should not inject runtime PointLights");
  const floorGrp = env.group.getObjectByName("shrine-kyoto-courtyard-floor-group");
  assert.ok(floorGrp, "Shrine courtyard floor group should exist");
  let floorMesh: THREE.Mesh | undefined;
  floorGrp.traverse((o) => {
    if (o instanceof THREE.Mesh && !floorMesh) floorMesh = o;
  });
  assert.ok(floorMesh, "Shrine courtyard floor mesh should exist");
  assert.ok(floorMesh.material instanceof THREE.MeshBasicMaterial, "Shrine floor should use fast pre-baked MeshBasicMaterial");
  assert.ok(floorMesh.material.map, "Shrine floor should carry pre-baked flagstone texture");
  assert.ok(env.stats.drawCalls <= 75, `Shrine base drawCalls ${env.stats.drawCalls}`);
  assert.ok(env.stats.triangles <= 40000, `Shrine base triangles ${env.stats.triangles}`);
  env.dispose();
});

test("Shrine North Threshold real GLB clears playable radius >= RADIUS + 6 and stays under draw/tri budgets", async () => {
  Object.assign(globalThis, { self: globalThis, createImageBitmap: async () => ({ width: 512, height: 512, close() {} }) });
  const bytes = await readFile(new URL("../public/assets/pilot-v5/shrine-north-pilot.glb", import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const required = [
    "Pilot_JapaneseMaple",
    "Pilot_ToriiGate",
    "Pilot_StoneLantern",
    "Pilot_ShrineSection",
    "Pilot_FlagstoneStonework",
  ] as const;
  for (const name of required) {
    assert.ok(root.getObjectByName(name), `Missing ${name} in shrine-north-pilot.glb`);
  }

  // Temporarily supply real loaded GLB into pilotV5Assets and verify full buildEnvironment('shrine') passes clearance!
  const cache = pilotV5Assets as unknown as { shrineRoot?: THREE.Group };
  const prevRoot = cache.shrineRoot;
  cache.shrineRoot = root;
  try {
    for (const profile of ["desktop", "mobile"] as const) {
      const env = buildEnvironment("shrine", profile);
      const torii0 = env.landmarks.find((g) => g.name === "shrine-torii-0");
      assert.ok(torii0, "shrine-torii-0 landmark should exist");
      const b = torii0.userData.bounds as { min: number[]; max: number[] };
      const nearest = Math.hypot(
        Math.max(b.min[0], Math.min(0, b.max[0])),
        Math.max(b.min[2], Math.min(0, b.max[2])),
      );
      assert.ok(nearest >= RADIUS + 6, `shrine-torii-0 nearest ${nearest.toFixed(2)} must clear ${RADIUS + 6}`);
      assert.ok(env.stats.drawCalls <= (profile === "desktop" ? 95 : 80), `Shrine+${profile} draws ${env.stats.drawCalls}`);
      assert.ok(env.stats.triangles <= (profile === "desktop" ? 60000 : 45000), `Shrine+${profile} tris ${env.stats.triangles}`);
      env.dispose();
    }
  } finally {
    cache.shrineRoot = prevRoot;
  }
});
