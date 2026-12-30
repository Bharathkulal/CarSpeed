import * as THREE from 'three';

export const LANE_WIDTH = 3.8;
export const LANE_CENTERS = [-LANE_WIDTH, 0, LANE_WIDTH];
export const ROAD_WIDTH = LANE_WIDTH * 3 + 1.8; // 13.2 including shoulders
export const SEGMENT_LENGTH = 36;
export const SEGMENT_COUNT = 9; // 324 units of seamless highway
export const TOTAL_ROAD_LENGTH = SEGMENT_LENGTH * SEGMENT_COUNT;
export const RECYCLE_Z = 48; // Behind camera cutoff

/**
 * Procedurally paints a crisp, slightly weathered asphalt canvas texture
 * so the highway feels rich without needing external image assets.
 */
function createAsphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Base dark asphalt
  ctx.fillStyle = '#262b35';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tire wear bands down the three lanes
  const wearPositions = [110, 256, 402];
  for (const cx of wearPositions) {
    const grad = ctx.createLinearGradient(cx - 58, 0, cx + 58, 0);
    grad.addColorStop(0, 'rgba(18, 22, 28, 0)');
    grad.addColorStop(0.5, 'rgba(16, 19, 24, 0.45)');
    grad.addColorStop(1, 'rgba(18, 22, 28, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 58, 0, 116, 512);
  }

  // Fine stone aggregate noise
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 28 + Math.floor(Math.random() * 34);
    const alpha = 0.25 + Math.random() * 0.35;
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, ${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Endless 3-lane highway built from recycled road segments.
 */
export class RoadManager {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.isMobile = isMobile;
    this.segments = [];
    this.asphaltTexture = createAsphaltTexture();

    // Shared materials
    this.roadMat = new THREE.MeshStandardMaterial({
      map: this.asphaltTexture,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0x3b8c47,
      roughness: 0.98,
      metalness: 0.0,
    });
    this.grassDarkMat = new THREE.MeshStandardMaterial({
      color: 0x2f753a,
      roughness: 0.98,
      metalness: 0.0,
    });
    this.lineWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
    this.lineAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    this.curbRedMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.7 });
    this.curbWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    this.railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.7 });
    this.postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.5 });

    // Shared geometries
    this.roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, SEGMENT_LENGTH);
    this.roadGeo.rotateX(-Math.PI / 2);

    this.shoulderGrassGeo = new THREE.PlaneGeometry(110, SEGMENT_LENGTH);
    this.shoulderGrassGeo.rotateX(-Math.PI / 2);

    this.edgeLineGeo = new THREE.PlaneGeometry(0.24, SEGMENT_LENGTH);
    this.edgeLineGeo.rotateX(-Math.PI / 2);

    this.dashGeo = new THREE.PlaneGeometry(0.2, 4.4);
    this.dashGeo.rotateX(-Math.PI / 2);

    this.curbGeo = new THREE.BoxGeometry(0.45, 0.14, 3.0);
    this.railBeamGeo = new THREE.BoxGeometry(0.18, 0.28, SEGMENT_LENGTH);
    this.railPostGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);

    this.initSegments();
  }

  initSegments() {
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const seg = this.createSegment(i);
      seg.position.z = RECYCLE_Z - SEGMENT_LENGTH * 0.5 - i * SEGMENT_LENGTH;
      this.scene.add(seg);
      this.segments.push(seg);
    }
  }

  createSegment(index) {
    const group = new THREE.Group();

    // Main asphalt road surface
    const asphalt = new THREE.Mesh(this.roadGeo, this.roadMat);
    asphalt.receiveShadow = true;
    group.add(asphalt);

    // Wide grass plains on both sides (subtle alternating stripe for speed perception)
    const gMat = index % 2 === 0 ? this.grassMat : this.grassDarkMat;
    for (const side of [-1, 1]) {
      const grass = new THREE.Mesh(this.shoulderGrassGeo, gMat);
      grass.position.set(side * (ROAD_WIDTH * 0.5 + 55), -0.05, 0);
      grass.receiveShadow = !this.isMobile;
      group.add(grass);
    }

    // Solid outer shoulder lines
    const edgeOffset = ROAD_WIDTH * 0.5 - 0.55;
    for (const side of [-1, 1]) {
      const line = new THREE.Mesh(this.edgeLineGeo, side === -1 ? this.lineAmberMat : this.lineWhiteMat);
      line.position.set(side * edgeOffset, 0.02, 0);
      group.add(line);
    }

    // Dashed white lane dividers between lanes 0-1 and 1-2
    const dividerOffsets = [-LANE_WIDTH * 0.5, LANE_WIDTH * 0.5];
    const dashStep = 9.0;
    for (const dx of dividerOffsets) {
      for (let z = -SEGMENT_LENGTH * 0.5 + 4.5; z < SEGMENT_LENGTH * 0.5; z += dashStep) {
        const dash = new THREE.Mesh(this.dashGeo, this.lineWhiteMat);
        dash.position.set(dx, 0.02, z);
        group.add(dash);
      }
    }

    // Red & white rumble curbs
    const curbOffset = ROAD_WIDTH * 0.5 + 0.16;
    const curbCount = SEGMENT_LENGTH / 3.0;
    for (let c = 0; c < curbCount; c++) {
      const z = -SEGMENT_LENGTH * 0.5 + 1.5 + c * 3.0;
      const mat = c % 2 === 0 ? this.curbRedMat : this.curbWhiteMat;
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(this.curbGeo, mat);
        curb.position.set(side * curbOffset, 0.05, z);
        group.add(curb);
      }
    }

    // Steel highway guardrails & posts
    const railOffset = ROAD_WIDTH * 0.5 + 1.15;
    const postStep = this.isMobile ? 9.0 : 6.0;
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(this.railBeamGeo, this.railMat);
      beam.position.set(side * railOffset, 0.62, 0);
      beam.receiveShadow = !this.isMobile;
      group.add(beam);

      for (let z = -SEGMENT_LENGTH * 0.5 + 3; z < SEGMENT_LENGTH * 0.5; z += postStep) {
        const post = new THREE.Mesh(this.railPostGeo, this.postMat);
        post.position.set(side * railOffset, 0.36, z);
        group.add(post);
      }
    }

    return group;
  }

  /**
   * Advances road segments toward +Z and recycles any segment past the camera.
   * Returns an array of { segment, index, recycled } callbacks if external objects attach to segments.
   */
  update(deltaZ) {
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      seg.position.z += deltaZ;
      if (seg.position.z - SEGMENT_LENGTH * 0.5 > RECYCLE_Z) {
        seg.position.z -= TOTAL_ROAD_LENGTH;
      }
    }
  }

  reset() {
    for (let i = 0; i < this.segments.length; i++) {
      this.segments[i].position.z = RECYCLE_Z - SEGMENT_LENGTH * 0.5 - i * SEGMENT_LENGTH;
    }
  }

  dispose() {
    for (const seg of this.segments) {
      this.scene.remove(seg);
    }
    this.asphaltTexture.dispose();
    this.roadMat.dispose();
    this.grassMat.dispose();
    this.grassDarkMat.dispose();
    this.lineWhiteMat.dispose();
    this.lineAmberMat.dispose();
    this.curbRedMat.dispose();
    this.curbWhiteMat.dispose();
    this.railMat.dispose();
    this.postMat.dispose();
    this.roadGeo.dispose();
    this.shoulderGrassGeo.dispose();
    this.edgeLineGeo.dispose();
    this.dashGeo.dispose();
    this.curbGeo.dispose();
    this.railBeamGeo.dispose();
    this.railPostGeo.dispose();
  }
}
