import * as THREE from 'three';
import { ROAD_WIDTH, SEGMENT_LENGTH, SEGMENT_COUNT, TOTAL_ROAD_LENGTH, RECYCLE_Z } from './road.js';

/**
 * Generates a bright, crisp daytime sky dome gradient with a warm horizon glow.
 */
function createSkyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#1357b8');   // Rich zenith blue
  grad.addColorStop(0.28, '#2b82e3');  // Clear midday sky
  grad.addColorStop(0.46, '#7ac6f5');  // Soft cyan sky
  grad.addColorStop(0.55, '#d5f0ff');  // Hazy bright horizon
  grad.addColorStop(0.62, '#c8e9d6');  // Ground bounce mist
  grad.addColorStop(1.0, '#5a9966');   // Beneath horizon

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Daytime environment: sky dome, sun, clouds, mountains, trees, bushes, streetlights, and lighting.
 */
export class EnvironmentManager {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.isMobile = isMobile;
    this.propSegments = [];
    this.clouds = [];
    this.mountains = [];
    this.lights = [];

    this.initSharedAssets();
    this.initLighting();
    this.initSkyAndFog();
    this.initClouds();
    this.initPropSegments();
  }

  initSharedAssets() {
    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.95 });
    this.pineDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e6b3a, roughness: 0.9 });
    this.pineLightMat = new THREE.MeshStandardMaterial({ color: 0x2d8a4e, roughness: 0.9 });
    this.leafMat = new THREE.MeshStandardMaterial({ color: 0x3ea646, roughness: 0.85 });
    this.leafWarmMat = new THREE.MeshStandardMaterial({ color: 0x66b83f, roughness: 0.85 });
    this.bushMat = new THREE.MeshStandardMaterial({ color: 0x2c7d3b, roughness: 0.92 });
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x7c8796, roughness: 0.95 });

    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 });
    this.lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff5d1 });

    this.mountainNearMat = new THREE.MeshStandardMaterial({ color: 0x4b7f78, roughness: 0.98, flatShading: true });
    this.mountainFarMat = new THREE.MeshStandardMaterial({ color: 0x6c9eb5, roughness: 0.98, flatShading: true });
    this.snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.9, flatShading: true });

    this.cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.86,
    });

    this.trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 6);
    this.pineCone1Geo = new THREE.ConeGeometry(1.6, 3.2, 7);
    this.pineCone2Geo = new THREE.ConeGeometry(1.2, 2.8, 7);
    this.roundCanopyGeo = new THREE.DodecahedronGeometry(1.5, 0);
    this.bushGeo = new THREE.DodecahedronGeometry(0.75, 0);
    this.rockGeo = new THREE.DodecahedronGeometry(0.9, 0);
    this.mountainGeo = new THREE.ConeGeometry(1, 1, 5);
    this.snowGeo = new THREE.ConeGeometry(0.36, 0.36, 5);
  }

  initLighting() {
    // Crisp ambient fill so shadows never go pitch black
    const ambient = new THREE.AmbientLight(0xdcf0ff, 0.55);
    this.scene.add(ambient);
    this.lights.push(ambient);

    // Sky-to-grass bounce hemisphere light
    const hemi = new THREE.HemisphereLight(0x87ceff, 0x3b8c47, 0.72);
    this.scene.add(hemi);
    this.lights.push(hemi);

    // Warm midday sunlight casting crisp shadows along the highway
    const sun = new THREE.DirectionalLight(0xfff4d6, 1.85);
    sun.position.set(28, 46, 22);
    sun.castShadow = true;

    const shadowSize = this.isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 140;
    const d = this.isMobile ? 28 : 42;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;

    this.scene.add(sun);
    this.lights.push(sun);
    this.sunLight = sun;
  }

  initSkyAndFog() {
    const horizonColor = 0xccecff;
    this.scene.background = new THREE.Color(horizonColor);
    this.scene.fog = new THREE.Fog(horizonColor, 75, 290);

    // Sky dome
    this.skyTexture = createSkyTexture();
    const skyGeo = new THREE.SphereGeometry(380, 20, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTexture,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // Glowing daytime sun disc in the distance
    const sunGeo = new THREE.CircleGeometry(22, 24);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xfff8d6,
      fog: false,
      transparent: true,
      opacity: 0.95,
    });
    this.sunDisc = new THREE.Mesh(sunGeo, sunMat);
    this.sunDisc.position.set(85, 110, -290);
    this.sunDisc.lookAt(0, 0, 0);
    this.scene.add(this.sunDisc);

    // Sun halo
    const haloGeo = new THREE.CircleGeometry(48, 24);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffeeb3,
      fog: false,
      transparent: true,
      opacity: 0.25,
    });
    this.sunHalo = new THREE.Mesh(haloGeo, haloMat);
    this.sunHalo.position.set(86, 110, -295);
    this.sunHalo.lookAt(0, 0, 0);
    this.scene.add(this.sunHalo);
  }

  initClouds() {
    const count = this.isMobile ? 8 : 14;
    const puffGeo = new THREE.DodecahedronGeometry(1, 1);

    for (let i = 0; i < count; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(Math.random() * 3);
      for (let p = 0; p < puffs; p++) {
        const mesh = new THREE.Mesh(puffGeo, this.cloudMat);
        const s = 5 + Math.random() * 5;
        mesh.scale.set(s * 1.4, s * 0.65, s * 0.95);
        mesh.position.set((p - puffs * 0.5) * 6.2, (Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 3.5);
        cloud.add(mesh);
      }

      cloud.position.set(
        (Math.random() - 0.5) * 260,
        42 + Math.random() * 36,
        -40 - Math.random() * 240
      );
      cloud.userData.driftSpeed = 1.6 + Math.random() * 2.4;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
    this.cloudPuffGeo = puffGeo;
  }

  createPineTree(scale = 1) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(this.trunkGeo, this.trunkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = !this.isMobile;
    tree.add(trunk);

    const lower = new THREE.Mesh(this.pineCone1Geo, this.pineDarkMat);
    lower.position.y = 3.2;
    lower.castShadow = !this.isMobile;
    tree.add(lower);

    const upper = new THREE.Mesh(this.pineCone2Geo, this.pineLightMat);
    upper.position.y = 4.9;
    upper.castShadow = !this.isMobile;
    tree.add(upper);

    tree.scale.setScalar(scale);
    return tree;
  }

  createRoundTree(scale = 1, warm = false) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(this.trunkGeo, this.trunkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = !this.isMobile;
    tree.add(trunk);

    const canopy = new THREE.Mesh(this.roundCanopyGeo, warm ? this.leafWarmMat : this.leafMat);
    canopy.position.y = 3.1;
    canopy.scale.set(1.1, 0.95, 1.1);
    canopy.castShadow = !this.isMobile;
    tree.add(canopy);

    tree.scale.setScalar(scale);
    return tree;
  }

  createStreetlight(side) {
    const group = new THREE.Group();

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7.6, 6), this.poleMat);
    pole.position.y = 3.8;
    group.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.14), this.poleMat);
    arm.position.set(-side * 1.1, 7.55, 0);
    group.add(arm);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.36), this.poleMat);
    head.position.set(-side * 2.0, 7.52, 0);
    group.add(head);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.26), this.lampGlowMat);
    bulb.position.set(-side * 2.0, 7.42, 0);
    group.add(bulb);

    return group;
  }

  createMountain(height, radius, far = false) {
    const group = new THREE.Group();
    const peak = new THREE.Mesh(this.mountainGeo, far ? this.mountainFarMat : this.mountainNearMat);
    peak.scale.set(radius, height, radius);
    peak.position.y = height * 0.45;
    peak.rotation.y = Math.random() * Math.PI;
    group.add(peak);

    if (height > 26) {
      const snow = new THREE.Mesh(this.snowGeo, this.snowCapMat);
      snow.scale.set(radius * 1.03, height * 1.0, radius * 1.03);
      snow.position.y = height * 0.775;
      snow.rotation.y = peak.rotation.y;
      group.add(snow);
    }

    return group;
  }

  initPropSegments() {
    const edgeX = ROAD_WIDTH * 0.5;
    const treesPerSide = this.isMobile ? 2 : 4;

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const seg = new THREE.Group();
      seg.position.z = RECYCLE_Z - SEGMENT_LENGTH * 0.5 - i * SEGMENT_LENGTH;

      // Streetlights alternating cleanly on both sides
      for (const side of [-1, 1]) {
        const lamp = this.createStreetlight(side);
        lamp.position.set(side * (edgeX + 2.4), 0, side === -1 ? -8 : 8);
        seg.add(lamp);
      }

      // Roadside trees
      for (const side of [-1, 1]) {
        for (let t = 0; t < treesPerSide; t++) {
          const zPos = -SEGMENT_LENGTH * 0.5 + (t + 0.3 + Math.random() * 0.45) * (SEGMENT_LENGTH / treesPerSide);
          const xDist = edgeX + 6.5 + Math.random() * 20;
          const scale = 0.85 + Math.random() * 0.7;
          const isPine = Math.random() > 0.42;
          const tree = isPine
            ? this.createPineTree(scale)
            : this.createRoundTree(scale, Math.random() > 0.55);
          tree.position.set(side * xDist, 0, zPos);
          tree.rotation.y = Math.random() * Math.PI * 2;
          seg.add(tree);
        }

        // Bushes near guardrail
        const bushCount = this.isMobile ? 1 : 2;
        for (let b = 0; b < bushCount; b++) {
          const bush = new THREE.Mesh(this.bushGeo, this.bushMat);
          bush.position.set(
            side * (edgeX + 3.8 + Math.random() * 4.5),
            0.35,
            (Math.random() - 0.5) * SEGMENT_LENGTH * 0.9
          );
          const bs = 0.7 + Math.random() * 0.7;
          bush.scale.set(bs * 1.25, bs * 0.75, bs);
          seg.add(bush);
        }

        // Occasional roadside rocks
        if (Math.random() > 0.45) {
          const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
          rock.position.set(
            side * (edgeX + 5 + Math.random() * 14),
            0.3,
            (Math.random() - 0.5) * SEGMENT_LENGTH * 0.85
          );
          rock.scale.set(0.7 + Math.random() * 0.9, 0.5 + Math.random() * 0.4, 0.7 + Math.random() * 0.8);
          rock.rotation.y = Math.random() * Math.PI;
          seg.add(rock);
        }

        // Scenic mountains in the background
        const nearMtn = this.createMountain(
          18 + Math.random() * 20,
          16 + Math.random() * 12,
          false
        );
        nearMtn.position.set(
          side * (44 + Math.random() * 26),
          -1,
          (Math.random() - 0.5) * SEGMENT_LENGTH
        );
        seg.add(nearMtn);

        if (!this.isMobile && i % 2 === 0) {
          const farMtn = this.createMountain(
            36 + Math.random() * 28,
            26 + Math.random() * 18,
            true
          );
          farMtn.position.set(
            side * (78 + Math.random() * 28),
            -2,
            (Math.random() - 0.5) * SEGMENT_LENGTH
          );
          seg.add(farMtn);
        }
      }

      this.scene.add(seg);
      this.propSegments.push(seg);
    }
  }

  update(deltaZ, dt) {
    // Recycle scenery segments in lockstep with road
    for (let i = 0; i < this.propSegments.length; i++) {
      const seg = this.propSegments[i];
      seg.position.z += deltaZ;
      if (seg.position.z - SEGMENT_LENGTH * 0.5 > RECYCLE_Z) {
        seg.position.z -= TOTAL_ROAD_LENGTH;
      }
    }

    // Gentle cloud drift
    for (const cloud of this.clouds) {
      cloud.position.x += cloud.userData.driftSpeed * dt;
      if (cloud.position.x > 160) {
        cloud.position.x = -160;
      }
    }
  }

  reset() {
    for (let i = 0; i < this.propSegments.length; i++) {
      this.propSegments[i].position.z = RECYCLE_Z - SEGMENT_LENGTH * 0.5 - i * SEGMENT_LENGTH;
    }
  }

  dispose() {
    for (const seg of this.propSegments) this.scene.remove(seg);
    for (const cloud of this.clouds) this.scene.remove(cloud);
    for (const light of this.lights) this.scene.remove(light);
    this.scene.remove(this.skyDome, this.sunDisc, this.sunHalo);

    this.skyTexture.dispose();
    this.skyDome.geometry.dispose();
    this.skyDome.material.dispose();
    this.sunDisc.geometry.dispose();
    this.sunDisc.material.dispose();
    this.sunHalo.geometry.dispose();
    this.sunHalo.material.dispose();
    this.cloudPuffGeo.dispose();

    const mats = [
      this.trunkMat,
      this.pineDarkMat,
      this.pineLightMat,
      this.leafMat,
      this.leafWarmMat,
      this.bushMat,
      this.rockMat,
      this.poleMat,
      this.lampGlowMat,
      this.mountainNearMat,
      this.mountainFarMat,
      this.snowCapMat,
      this.cloudMat,
    ];
    for (const m of mats) m.dispose();

    const geos = [
      this.trunkGeo,
      this.pineCone1Geo,
      this.pineCone2Geo,
      this.roundCanopyGeo,
      this.bushGeo,
      this.rockGeo,
      this.mountainGeo,
      this.snowGeo,
    ];
    for (const g of geos) g.dispose();
  }
}
