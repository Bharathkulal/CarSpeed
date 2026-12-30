import * as THREE from 'three';

function createGrassTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4c7e42';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const laterite = Math.random() < 0.08;
    ctx.fillStyle = laterite
      ? `rgba(146,84,54,${0.12 + Math.random() * 0.16})`
      : `rgba(${56 + Math.floor(Math.random() * 40)},${108 + Math.floor(Math.random() * 44)},${48 + Math.floor(Math.random() * 26)},0.32)`;
    ctx.fillRect(x, y, 4 + Math.random() * 5, 4 + Math.random() * 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(160, 160);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStreamRibbon(pts, width, y) {
  const half = width * 0.5;
  const pos = [];
  const norm = [];
  const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    pos.push(p.x - nx * half, y, p.z - nz * half, p.x + nx * half, y, p.z + nz * half);
    norm.push(0, 1, 0, 0, 1, 0);
    if (i < pts.length - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * Generates the flat metric ground plane (explicitly noting no DEM elevation data)
 * plus real OSM rivers, streams, wetlands, forests, water bodies, and landuse zones.
 */
export class TerrainGenerator {
  constructor(terrainFeatures, scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.grassTex = createGrassTexture();
    this.mats = {
      grass: new THREE.MeshStandardMaterial({ map: this.grassTex, roughness: 0.96 }),
      water: new THREE.MeshStandardMaterial({ color: 0x26799e, roughness: 0.14, metalness: 0.35 }),
      wetland: new THREE.MeshStandardMaterial({ color: 0x4b7f58, roughness: 0.9 }),
      forest: new THREE.MeshStandardMaterial({ color: 0x2d5e31, roughness: 0.95 }),
      recreation: new THREE.MeshStandardMaterial({ color: 0x5ea348, roughness: 0.92 }),
      industrial: new THREE.MeshStandardMaterial({ color: 0x8b7e74, roughness: 0.94 }),
      hill: new THREE.MeshStandardMaterial({ color: 0x3b6944, roughness: 0.98, flatShading: true }),
    };

    this.build(terrainFeatures || []);
  }

  build(features) {
    // Expansive ground plane covering full merged OSM extent
    const groundGeo = new THREE.PlaneGeometry(32000, 32000);
    groundGeo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(groundGeo, this.mats.grass);
    ground.receiveShadow = true;
    this.group.add(ground);

    for (const f of features) {
      if (f.geomType === 'Polygon' && f.points.length >= 3) {
        const shape = new THREE.Shape();
        shape.moveTo(f.points[0].x, -f.points[0].z);
        for (let i = 1; i < f.points.length; i++) {
          shape.lineTo(f.points[i].x, -f.points[i].z);
        }
        shape.closePath();

        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);

        let mat = this.mats.wetland;
        let y = 0.02;
        if (f.kind === 'water' || f.kind === 'beach') {
          mat = f.kind === 'beach' ? this.mats.industrial : this.mats.water;
          y = 0.016;
        } else if (f.kind === 'forest' || f.kind === 'wood') {
          mat = this.mats.forest;
        } else if (f.kind === 'recreation_ground') {
          mat = this.mats.recreation;
        } else if (f.kind === 'industrial') {
          mat = this.mats.industrial;
        }

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = y;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      } else if (f.geomType === 'LineString' && f.points.length >= 2) {
        const w = f.kind === 'river' ? 22 : f.kind === 'stream' ? 5.5 : 8;
        const geo = buildStreamRibbon(f.points, w, 0.018);
        const mesh = new THREE.Mesh(geo, this.mats.water);
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
    }

    // Subtle distant Western Ghats backdrop hills far outside the road network
    const hillGeo = new THREE.ConeGeometry(1, 1, 7);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const dist = 7500 + (i % 3) * 1400;
      const h = 160 + (i % 5) * 70;
      const r = 900 + (i % 4) * 320;
      const hill = new THREE.Mesh(hillGeo, this.mats.hill);
      hill.scale.set(r, h, r * 0.8);
      hill.position.set(Math.cos(a) * dist, h * 0.35, Math.sin(a) * dist);
      this.group.add(hill);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.grassTex.dispose();
    Object.values(this.mats).forEach((m) => m.dispose());
  }
}
