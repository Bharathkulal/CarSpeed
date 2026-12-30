import * as THREE from 'three';
import { buildJunctionMeshes } from './JunctionGenerator.js';

function createAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#30343c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 34 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${s},${s + 2},${s + 5},0.32)`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDirtRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9c6344'; // Authentic coastal Karnataka red laterite soil
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(130,72,44,0.35)' : 'rgba(182,126,88,0.28)';
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRibbon(points, width, y, offset = 0) {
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
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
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
 * Generates merged, ultra-fast road geometry for all 777+ real OSM roads,
 * plus wet-road PBR updates, puddles, junctions, electric poles & streetlights.
 */
export class RoadGenerator {
  constructor(roads, roadGraph, scene) {
    this.scene = scene;
    this.roads = roads;
    this.roadGraph = roadGraph;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.asphaltTex = createAsphaltTexture();
    this.dirtTex = createDirtRoadTexture();

    this.materials = {
      asphalt: new THREE.MeshStandardMaterial({
        map: this.asphaltTex,
        roughness: 0.9,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      dirt: new THREE.MeshStandardMaterial({
        map: this.dirtTex,
        roughness: 0.96,
        metalness: 0.0,
      }),
      shoulder: new THREE.MeshStandardMaterial({
        color: 0x8f5b3f,
        roughness: 0.98,
      }),
      edgeWhite: new THREE.MeshBasicMaterial({ color: 0xecf0f1 }),
      centerYellow: new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
      puddle: new THREE.MeshStandardMaterial({
        color: 0x4b6a88,
        roughness: 0.06,
        metalness: 0.78,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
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

      const baseLift = 0.05 + Math.max(0, s.tier) * 0.012;
      if (s.drivable) {
        shoulderGeos.push(buildRibbon(pts, s.width + s.shoulder * 2, baseLift - 0.03));
      }

      if (s.surface === 'asphalt') {
        asphaltGeos.push(buildRibbon(pts, s.width, baseLift));
      } else {
        dirtGeos.push(buildRibbon(pts, s.width, baseLift));
      }

      if (s.tier >= 2 && s.surface === 'asphalt') {
        const edgeOff = s.width * 0.5 - 0.28;
        edgeGeos.push(buildRibbon(pts, 0.12, baseLift + 0.016, edgeOff));
        edgeGeos.push(buildRibbon(pts, 0.12, baseLift + 0.016, -edgeOff));
      }

      if (s.doubleLine) {
        centerGeos.push(buildRibbon(pts, 0.12, baseLift + 0.018, 0.14));
        centerGeos.push(buildRibbon(pts, 0.12, baseLift + 0.018, -0.14));
      } else if (s.centerMark) {
        // Dashed center line
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 4) continue;
          const steps = Math.floor(len / 8);
          for (let k = 0; k < steps; k++) {
            const t0 = (k * 8 + 1) / len;
            const t1 = Math.min(1, (k * 8 + 4.5) / len);
            if (t1 <= t0) continue;
            edgeGeos.push(
              buildRibbon(
                [
                  { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 },
                  { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 },
                ],
                0.13,
                baseLift + 0.018
              )
            );
          }
        }
      }

      // Collect streetlight & puddle positions near village core for fast rendering
      if (s.tier >= 1 && s.surface === 'asphalt') {
        let accum = 0;
        let nextLamp = 18;
        let side = 1;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 0.5) continue;
          if (Math.hypot(a.x, a.z) < 2600 && streetlightPositions.length < 220) {
            while (nextLamp < accum + len && streetlightPositions.length < 220) {
              const t = (nextLamp - accum) / len;
              const nx = -(b.z - a.z) / len;
              const nz = (b.x - a.x) / len;
              streetlightPositions.push({
                x: a.x + (b.x - a.x) * t + nx * side * (s.width * 0.5 + s.shoulder + 0.4),
                z: a.z + (b.z - a.z) * t + nz * side * (s.width * 0.5 + s.shoulder + 0.4),
                angle: Math.atan2(b.x - a.x, b.z - a.z),
                side,
              });
              side *= -1;
              nextLamp += s.tier >= 3 ? 42 : 68;
            }
          }
          // Rain puddles scattered along core roads
          if (i % 7 === 0 && Math.hypot(a.x, a.z) < 1800 && puddleGeos.length < 180) {
            const pg = new THREE.CircleGeometry(1.1 + Math.random() * 1.1, 8);
            pg.rotateX(-Math.PI / 2);
            pg.translate(a.x + (Math.random() - 0.5) * s.width * 0.4, baseLift + 0.025, a.z + (Math.random() - 0.5) * s.width * 0.4);
            puddleGeos.push(pg);
          }
          accum += len;
        }
      }
    }

    const addMerged = (geos, mat, receiveShadow = true) => {
      const m = mergeGeometriesSimple(geos);
      if (!m) return;
      const mesh = new THREE.Mesh(m, mat);
      mesh.receiveShadow = receiveShadow;
      this.group.add(mesh);
    };

    addMerged(shoulderGeos, this.materials.shoulder, true);
    addMerged(asphaltGeos, this.materials.asphalt, true);
    addMerged(dirtGeos, this.materials.dirt, true);
    addMerged(edgeGeos, this.materials.edgeWhite, false);
    addMerged(centerGeos, this.materials.centerYellow, false);
    addMerged(puddleGeos, this.materials.puddle, false);

    // Junction aprons + signs
    this.group.add(buildJunctionMeshes(this.roadGraph.junctions, this.materials));

    // Instanced streetlights for great performance
    if (streetlightPositions.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 5.8, 6);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.5 });
      const bulbGeo = new THREE.BoxGeometry(0.55, 0.14, 0.25);

      const poles = new THREE.InstancedMesh(poleGeo, poleMat, streetlightPositions.length);
      const bulbs = new THREE.InstancedMesh(bulbGeo, this.materials.lampBulb, streetlightPositions.length);
      const dummy = new THREE.Object3D();

      streetlightPositions.forEach((lp, i) => {
        dummy.position.set(lp.x, 2.9, lp.z);
        dummy.rotation.set(0, lp.angle, 0);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lp.x - Math.cos(lp.angle) * lp.side * 0.5, 5.8, lp.z + Math.sin(lp.angle) * lp.side * 0.5);
        dummy.updateMatrix();
        bulbs.setMatrixAt(i, dummy.matrix);
      });
      poles.instanceMatrix.needsUpdate = true;
      bulbs.instanceMatrix.needsUpdate = true;
      this.group.add(poles, bulbs);
    }
  }

  /**
   * Adjusts road surface wetness (roughness, color darkening, puddles) dynamically!
   */
  setWetness(wetness = 0) {
    const w = Math.max(0, Math.min(1, wetness));
    this.materials.asphalt.roughness = 0.9 - w * 0.68;
    this.materials.asphalt.metalness = 0.05 + w * 0.28;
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
