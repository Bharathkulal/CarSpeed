import * as THREE from 'three';

const WALL_COLORS = [0xece2ce, 0xe8d5c2, 0xd8e2d2, 0xf2eee4, 0xdce4ee, 0xe3d6be];
const ROOF_COLOR = 0xa8472e;

function pick(arr, seed) {
  return arr[Math.abs(Math.floor(seed)) % arr.length];
}

/**
 * Generates:
 * 1) Real mapped OpenStreetMap building footprints extruded with accurate orientation & height.
 * 2) Decorative coastal Karnataka Mangalore-tiled village houses & compound walls beside roads
 *    across ALL mapped villages (including Gudde Angadi, Bidkal Katte, Basruru, Kundapura, etc.),
 *    never overlapping roads or existing mapped footprints.
 */
export class BuildingGenerator {
  constructor(buildings, roadGraph, scene, places = []) {
    this.scene = scene;
    this.places = places;
    this.group = new THREE.Group();
    this.group.name = 'buildings-group';
    this.scene.add(this.group);
    this.colliders = [];
    this.mappedCount = 0;
    this.proceduralCount = 0;

    this.mats = {
      tileRoof: new THREE.MeshStandardMaterial({ color: ROOF_COLOR, roughness: 0.82, side: THREE.DoubleSide }),
      flatRoof: new THREE.MeshStandardMaterial({ color: 0x6f757d, roughness: 0.9, side: THREE.DoubleSide }),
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
      roof.position.y = b.height + 0.05;
      this.group.add(roof);

      this.colliders.push({
        x: b.center.x,
        z: b.center.z,
        radius: Math.max(2.6, Math.min(b.width, b.depth) * 0.45),
      });
      this.mappedCount++;
    });
  }

  createVillageHouse(seed) {
    const g = new THREE.Group();
    const w = 6.2 + (seed % 3) * 1.1;
    const d = 5.4 + (seed % 2) * 1.2;
    const h = seed % 5 === 0 ? 5.6 : 3.3;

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
   * Distributes decorative village houses evenly around EVERY mapped village hub
   * so no town/village looks bare when explored or fast-traveled to.
   */
  buildProceduralVillageHouses(roadGraph, mappedBuildings) {
    const hubs = [{ name: 'Origin', x: 0, z: 0 }, ...this.places];
    const perHubLimit = 10;
    const hubCounts = new Map();

    for (let i = 0; i < roadGraph.segments.length; i += 4) {
      const s = roadGraph.segments[i];
      if (s.tier < 1) continue;
      const mx = (s.ax + s.bx) * 0.5;
      const mz = (s.az + s.bz) * 0.5;

      // Match nearest village hub within 650m
      let hub = null;
      let bestD = 650;
      for (const h of hubs) {
        const d = Math.hypot(mx - h.x, mz - h.z);
        if (d < bestD) {
          bestD = d;
          hub = h;
        }
      }
      if (!hub) continue;
      const count = hubCounts.get(hub.name) || 0;
      if (count >= perHubLimit) continue;

      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      if (len < 6) continue;
      const nx = -(s.bz - s.az) / len;
      const nz = (s.bx - s.ax) / len;
      const side = i % 2 === 0 ? 1 : -1;
      const dist = s.halfWidth + 9.5 + (i % 3) * 2.0;
      const hx = mx + nx * side * dist;
      const hz = mz + nz * side * dist;

      if (roadGraph.isNearRoad(hx, hz, 5.5)) continue;

      let overlaps = false;
      for (const b of mappedBuildings) {
        if (Math.hypot(hx - b.center.x, hz - b.center.z) < b.radius + 9) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      for (const c of this.colliders) {
        if (Math.hypot(hx - c.x, hz - c.z) < c.radius + 11) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      const { group: h, radius } = this.createVillageHouse(i + this.proceduralCount);
      h.position.set(hx, 0, hz);
      h.rotation.y = side === 1 ? s.heading - Math.PI * 0.5 : s.heading + Math.PI * 0.5;
      this.group.add(h);
      this.colliders.push({ x: hx, z: hz, radius: radius * 0.85 });
      hubCounts.set(hub.name, count + 1);
      this.proceduralCount++;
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
