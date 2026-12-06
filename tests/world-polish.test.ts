import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { WorldBuilder } from "../src/worlds/builder.ts";
import { shibuya } from "../src/worlds/shibuya.ts";
import { buildEnvironment } from "../src/environments.ts";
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
