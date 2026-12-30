import * as THREE from 'three';

const WALL_COLORS = [0xece2ce, 0xe8d5c2, 0xd8e2d2, 0xf2eee4, 0xdce4ee, 0xe3d6be];
const ROOF_COLOR = 0xa8472e; // Coastal Karnataka Mangalore clay tile terracotta

function pick(arr, seed) {
  return arr[Math.abs(Math.floor(seed)) % arr.length];
}

/**
 * Generates:
 * 1) Real mapped OpenStreetMap building footprints extruded with accurate orientation & height.
 * 2) Subtle decorative village-style Mangalore-tiled houses & compound walls beside roads
 *    where NO mapped footprint already exists (clearly procedural scenery).
 */
export class BuildingGenerator {
  constructor(buildings, roadGraph, scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.colliders = []; // { x, z, radius }

    this.mats = {
      tileRoof: new THREE.MeshStandardMaterial({ color: ROOF_COLOR, roughness: 0.82 }),
      flatRoof: new THREE.MeshStandardMaterial({ color: 0x6f757d, roughness: 0.9 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1e354d, roughness: 0.18, metalness: 0.65 }),
      door: new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.8 }),
      compound: new THREE.MeshStandardMaterial({ color: 0xdfd3be, roughness: 0.92 }),
      coping: new THREE.MeshStandardMaterial({ color: 0x8f4d3a, roughness: 0.9 }),
      walls: WALL_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86 })),
    };

    this.buildMappedFootprints(buildings || []);
    this.buildProceduralVillageHouses(roadGraph, buildings || []);
  }

  buildMappedFootprints(buildings) {
    buildings.forEach((b, i) => {
      if (!b.points || b.points.length < 3) return;
      const shape = new THREE.Shape();
      shape.moveTo(b.points[0].x, -b.points[0].z);
      for (let k = 1; k < b.points.length; k++) {
        shape.lineTo(b.points[k].x, -b.points[k].z);
      }
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: b.height, bevelEnabled: false });
      extrudeGeo.rotateX(-Math.PI / 2);

      const mesh = new THREE.Mesh(extrudeGeo, pick(this.mats.walls, i));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      const isFlat = b.type === 'apartments' || b.type === 'commercial' || b.type === 'train_station' || b.levels >= 2;
      const roofGeo = new THREE.ShapeGeometry(shape);
      roofGeo.rotateX(-Math.PI / 2);
      const roof = new THREE.Mesh(roofGeo, isFlat ? this.mats.flatRoof : this.mats.tileRoof);
      roof.position.y = b.height + 0.04;
      this.group.add(roof);

      this.colliders.push({
        x: b.center.x,
        z: b.center.z,
        radius: Math.max(2.6, Math.min(b.width, b.depth) * 0.45),
      });
    });
  }

  createVillageHouse(seed) {
    const g = new THREE.Group();
    const w = 6.2 + (seed % 3) * 1.1;
    const d = 5.4 + (seed % 2) * 1.2;
    const h = seed % 5 === 0 ? 5.6 : 3.2;

    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pick(this.mats.walls, seed));
    wall.position.y = h * 0.5;
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.2, 4), this.mats.tileRoof);
    roof.rotation.y = Math.PI * 0.25;
    roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    roof.position.y = h + 1.05;
    roof.castShadow = true;
    g.add(roof);

    // Door & windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.0, 0.12), this.mats.door);
    door.position.set(0, 1.0, d * 0.5 + 0.03);
    g.add(door);
    for (const wx of [-w * 0.28, w * 0.28]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.1), this.mats.glass);
      win.position.set(wx, 1.65, d * 0.5 + 0.03);
      g.add(win);
    }

    // Compound wall with open gate
    const cw = w + 3.0;
    const cd = d + 2.8;
    const back = new THREE.Mesh(new THREE.BoxGeometry(cw, 1.15, 0.22), this.mats.compound);
    back.position.set(0, 0.575, -cd * 0.5);
    g.add(back);
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, cd), this.mats.compound);
      sw.position.set(side * cw * 0.5, 0.575, 0);
      g.add(sw);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.55, 0.42), this.mats.coping);
      pillar.position.set(side * cw * 0.18, 0.77, cd * 0.5);
      g.add(pillar);
    }

    return { group: g, radius: Math.max(cw, cd) * 0.46 };
  }

  /**
   * Places decorative Mangalore-tiled houses strictly beside roads within the starting corridor,
   * never overlapping any road or existing mapped building footprint.
   */
  buildProceduralVillageHouses(roadGraph, mappedBuildings) {
    let placed = 0;
    const maxHouses = 65;

    for (let i = 0; i < roadGraph.segments.length && placed < maxHouses; i += 9) {
      const s = roadGraph.segments[i];
      if (s.tier < 1) continue;
      const mx = (s.ax + s.bx) * 0.5;
      const mz = (s.az + s.bz) * 0.5;
      if (Math.hypot(mx, mz) > 2200) continue;

      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      if (len < 6) continue;
      const nx = -(s.bz - s.az) / len;
      const nz = (s.bx - s.ax) / len;
      const side = i % 2 === 0 ? 1 : -1;
      const dist = s.halfWidth + 10.5 + (i % 3) * 2.2;
      const hx = mx + nx * side * dist;
      const hz = mz + nz * side * dist;

      if (roadGraph.isNearRoad(hx, hz, 6.2)) continue;

      let overlaps = false;
      for (const b of mappedBuildings) {
        if (Math.hypot(hx - b.center.x, hz - b.center.z) < b.radius + 9) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      for (const c of this.colliders) {
        if (Math.hypot(hx - c.x, hz - c.z) < c.radius + 10.5) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      const { group: h, radius } = this.createVillageHouse(i + placed);
      h.position.set(hx, 0, hz);
      h.rotation.y = side === 1 ? s.heading - Math.PI * 0.5 : s.heading + Math.PI * 0.5;
      this.group.add(h);
      this.colliders.push({ x: hx, z: hz, radius: radius * 0.85 });
      placed++;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    Object.values(this.mats).forEach((m) => {
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m.dispose();
    });
  }
}
