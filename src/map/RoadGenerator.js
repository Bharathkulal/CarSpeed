import * as THREE from 'three';
import { buildJunctionMeshes } from './JunctionGenerator.js';

function createAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  // Rich dark charcoal asphalt with crisp aggregate contrast against grass
  ctx.fillStyle = '#2d323b';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle dual tire track wear
  for (const cx of [74, 182]) {
    const grad = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
    grad.addColorStop(0, 'rgba(18,20,24,0)');
    grad.addColorStop(0.5, 'rgba(15,17,22,0.34)');
    grad.addColorStop(1, 'rgba(18,20,24,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 28, 0, 56, 256);
  }

  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 32 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgba(${s},${s + 2},${s + 6},0.36)`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDirtRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a36442'; // Coastal Karnataka red laterite soil
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(128,68,40,0.38)' : 'rgba(196,138,96,0.3)';
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an UPWARD-FACING (+Y normal, CCW winding) road ribbon BufferGeometry.
 * Exported so automated tests can verify triangle count & upward face normals directly!
 */
export function buildRibbonGeometry(points, width, y, offset = 0) {
  const half = width * 0.5;
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  let lenAcc = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    if (i > 0) lenAcc += Math.hypot(p.x - prev.x, p.z - prev.z);

    const cx = p.x + nx * offset;
    const cz = p.z + nz * offset;
    pos.push(cx - nx * half, y, cz - nz * half, cx + nx * half, y, cz + nz * half);
    norm.push(0, 1, 0, 0, 1, 0);
    uv.push(0, lenAcc * 0.14, 1, lenAcc * 0.14);

    if (i < points.length - 1) {
      const a = i * 2;
      // VERIFIED CCW UPWARD WINDING: (a+1 - a) x (a+2 - a) = (0, +1, 0)
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

function mergeGeometriesSimple(geos) {
  if (geos.length === 0) return null;
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const idx = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vOff * 3);
    norm.set(g.attributes.normal.array, vOff * 3);
    uv.set(g.attributes.uv.array, vOff * 2);
    const gi = g.index.array;
    for (let k = 0; k < gi.length; k++) {
      idx[iOff + k] = gi[k] + vOff;
    }
    vOff += g.attributes.position.count;
    iOff += gi.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

/**
 * Generates merged, clearly visible upward-facing road meshes for ALL real OSM roads,
 * plus wet-road PBR updates, puddles, junctions, and streetlights across every village!
 */
export class RoadGenerator {
  constructor(roads, roadGraph, scene, places = []) {
    this.scene = scene;
    this.roads = roads;
    this.roadGraph = roadGraph;
    this.places = places;
    this.group = new THREE.Group();
    this.group.name = 'roads-group';
    this.scene.add(this.group);
    this.renderedRoadCount = 0;

    this.asphaltTex = createAsphaltTexture();
    this.dirtTex = createDirtRoadTexture();

    this.materials = {
      asphalt: new THREE.MeshStandardMaterial({
        map: this.asphaltTex,
        roughness: 0.86,
        metalness: 0.06,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      dirt: new THREE.MeshStandardMaterial({
        map: this.dirtTex,
        roughness: 0.95,
        metalness: 0.0,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      shoulder: new THREE.MeshStandardMaterial({
        color: 0x945d3f,
        roughness: 0.98,
        side: THREE.DoubleSide,
      }),
      edgeWhite: new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide }),
      centerYellow: new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide }),
      puddle: new THREE.MeshStandardMaterial({
        color: 0x4b6a88,
        roughness: 0.06,
        metalness: 0.78,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      lampBulb: new THREE.MeshStandardMaterial({
        color: 0xfff3cc,
        emissive: 0xffd27d,
        emissiveIntensity: 0.15,
        roughness: 0.25,
      }),
    };

    this.build();
  }

  isNearAnyVillage(x, z, r = 900) {
    if (Math.hypot(x, z) < r) return true;
    for (const pl of this.places) {
      if (Math.hypot(x - pl.x, z - pl.z) < r * 0.72) return true;
    }
    return false;
  }

  build() {
    const asphaltGeos = [];
    const dirtGeos = [];
    const shoulderGeos = [];
    const edgeGeos = [];
    const centerGeos = [];
    const puddleGeos = [];
    const streetlightPositions = [];

    const sorted = [...this.roads].sort((a, b) => a.style.tier - b.style.tier);

    for (const road of sorted) {
      const s = road.style;
      const pts = road.points;
      if (pts.length < 2) continue;

      this.renderedRoadCount++;
      // Consistent vertical layering above terrain (Y = 0.00)
      const baseLift = 0.08 + Math.max(0, s.tier) * 0.012;
      if (s.drivable) {
        shoulderGeos.push(buildRibbonGeometry(pts, s.width + s.shoulder * 2, baseLift - 0.04));
      }

      if (s.surface === 'asphalt') {
        asphaltGeos.push(buildRibbonGeometry(pts, s.width, baseLift));
      } else {
        dirtGeos.push(buildRibbonGeometry(pts, s.width, baseLift));
      }

      // Solid white edge lines for major/secondary/tertiary roads
      if (s.tier >= 2 && s.surface === 'asphalt') {
        const edgeOff = s.width * 0.5 - 0.26;
        edgeGeos.push(buildRibbonGeometry(pts, 0.14, baseLift + 0.025, edgeOff));
        edgeGeos.push(buildRibbonGeometry(pts, 0.14, baseLift + 0.025, -edgeOff));
      }

      if (s.doubleLine) {
        centerGeos.push(buildRibbonGeometry(pts, 0.13, baseLift + 0.028, 0.15));
        centerGeos.push(buildRibbonGeometry(pts, 0.13, baseLift + 0.028, -0.15));
      } else if (s.surface === 'asphalt' && s.tier >= 1) {
        // Dashed center markings on all paved town & residential roads!
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 4) continue;
          const step = s.tier >= 2 ? 8 : 10;
          const steps = Math.floor(len / step);
          for (let k = 0; k < steps; k++) {
            const t0 = (k * step + 1) / len;
            const t1 = Math.min(1, (k * step + 4.5) / len);
            if (t1 <= t0) continue;
            edgeGeos.push(
              buildRibbonGeometry(
                [
                  { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 },
                  { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 },
                ],
                0.13,
                baseLift + 0.026
              )
            );
          }
        }
      }

      // Collect streetlight & puddle positions near EVERY mapped village (not just origin!)
      if (s.tier >= 1 && s.surface === 'asphalt') {
        let accum = 0;
        let nextLamp = 20;
        let side = 1;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 0.5) continue;
          if (this.isNearAnyVillage(a.x, a.z, 850) && streetlightPositions.length < 420) {
            while (nextLamp < accum + len && streetlightPositions.length < 420) {
              const t = (nextLamp - accum) / len;
              const nx = -(b.z - a.z) / len;
              const nz = (b.x - a.x) / len;
              streetlightPositions.push({
                x: a.x + (b.x - a.x) * t + nx * side * (s.width * 0.5 + s.shoulder + 0.45),
                z: a.z + (b.z - a.z) * t + nz * side * (s.width * 0.5 + s.shoulder + 0.45),
                angle: Math.atan2(b.x - a.x, b.z - a.z),
                side,
              });
              side *= -1;
              nextLamp += s.tier >= 3 ? 44 : 72;
            }
          }
          if (i % 6 === 0 && this.isNearAnyVillage(a.x, a.z, 700) && puddleGeos.length < 320) {
            const pg = new THREE.CircleGeometry(1.1 + Math.random() * 1.1, 8);
            pg.rotateX(-Math.PI / 2);
            pg.translate(a.x + (Math.random() - 0.5) * s.width * 0.35, baseLift + 0.032, a.z + (Math.random() - 0.5) * s.width * 0.35);
            puddleGeos.push(pg);
          }
          accum += len;
        }
      }
    }

    const addMerged = (geos, mat, name, receiveShadow = true) => {
      const m = mergeGeometriesSimple(geos);
      if (!m) return;
      const mesh = new THREE.Mesh(m, mat);
      mesh.name = name;
      mesh.receiveShadow = receiveShadow;
      mesh.renderOrder = name === 'road-markings' ? 2 : name === 'road-asphalt' ? 1 : 0;
      this.group.add(mesh);
    };

    addMerged(shoulderGeos, this.materials.shoulder, 'road-shoulders', true);
    addMerged(asphaltGeos, this.materials.asphalt, 'road-asphalt', true);
    addMerged(dirtGeos, this.materials.dirt, 'road-dirt', true);
    addMerged(edgeGeos, this.materials.edgeWhite, 'road-markings', false);
    addMerged(centerGeos, this.materials.centerYellow, 'road-centerlines', false);
    addMerged(puddleGeos, this.materials.puddle, 'road-puddles', false);

    // Junction aprons + warning signs
    this.group.add(buildJunctionMeshes(this.roadGraph.junctions, this.materials, this.places));

    // Instanced streetlights
    if (streetlightPositions.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.075, 0.115, 6.0, 6);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.5 });
      const bulbGeo = new THREE.BoxGeometry(0.58, 0.15, 0.28);

      const poles = new THREE.InstancedMesh(poleGeo, poleMat, streetlightPositions.length);
      const bulbs = new THREE.InstancedMesh(bulbGeo, this.materials.lampBulb, streetlightPositions.length);
      const dummy = new THREE.Object3D();

      streetlightPositions.forEach((lp, i) => {
        dummy.position.set(lp.x, 3.0, lp.z);
        dummy.rotation.set(0, lp.angle, 0);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lp.x - Math.cos(lp.angle) * lp.side * 0.55, 6.0, lp.z + Math.sin(lp.angle) * lp.side * 0.55);
        dummy.updateMatrix();
        bulbs.setMatrixAt(i, dummy.matrix);
      });
      poles.instanceMatrix.needsUpdate = true;
      bulbs.instanceMatrix.needsUpdate = true;
      this.group.add(poles, bulbs);
    }
  }

  setWetness(wetness = 0) {
    const w = Math.max(0, Math.min(1, wetness));
    this.materials.asphalt.roughness = 0.86 - w * 0.65;
    this.materials.asphalt.metalness = 0.06 + w * 0.28;
    const tint = 1 - w * 0.34;
    this.materials.asphalt.color.setRGB(tint, tint, tint * 1.04);
    this.materials.puddle.opacity = w * 0.68;
  }

  setStreetlightsOn(amount = 0) {
    this.materials.lampBulb.emissiveIntensity = 0.15 + amount * 3.0;
  }

  dispose() {
    this.scene.remove(this.group);
    this.asphaltTex.dispose();
    this.dirtTex.dispose();
    Object.values(this.materials).forEach((m) => m.dispose());
  }
}
