import * as THREE from 'three';
import { LANE_CENTERS } from './road.js';
import { createTrafficVehicle, disposeVehicle } from './car.js';

const TRAFFIC_TYPES = ['sedan', 'sedan', 'suv', 'sports', 'van', 'truck'];
const SPAWN_Z = -210;
const DESPAWN_Z = 28;
const COIN_VALUE = 10;

/**
 * Manages recycled traffic vehicles, golden coin lines,
 * fair anti-wall spawning, Box3 collisions, and near-miss detection.
 */
export class TrafficManager {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.isMobile = isMobile;
    this.activeVehicles = [];
    this.vehiclePool = [];
    this.activeCoins = [];
    this.coinPool = [];

    this.spawnTimer = 0.8;
    this.coinTimer = 1.4;
    this.elapsedTime = 0;

    // Reusable bounding boxes (avoid GC allocations each frame)
    this.playerBox = new THREE.Box3();
    this.otherBox = new THREE.Box3();
    this.coinBox = new THREE.Box3();

    // Shared coin assets
    this.coinGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.14, 14);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinRingGeo = new THREE.TorusGeometry(0.42, 0.06, 6, 14);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xffd12a,
      emissive: 0xff9f0a,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.88,
    });
    this.coinRimMat = new THREE.MeshStandardMaterial({
      color: 0xfff3b0,
      emissive: 0xffb703,
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.9,
    });

    // Pre-warm coin pool
    const coinPoolSize = isMobile ? 16 : 24;
    for (let i = 0; i < coinPoolSize; i++) {
      this.coinPool.push(this.createCoinMesh());
    }
  }

  createCoinMesh() {
    const group = new THREE.Group();
    const disc = new THREE.Mesh(this.coinGeo, this.coinMat);
    const ring = new THREE.Mesh(this.coinRingGeo, this.coinRimMat);
    ring.position.z = 0.08;
    const ringBack = ring.clone();
    ringBack.position.z = -0.08;
    group.add(disc, ring, ringBack);
    group.visible = false;
    this.scene.add(group);
    return { group, active: false, bobOffset: Math.random() * Math.PI * 2 };
  }

  acquireVehicle(type) {
    // Reuse a matching type from pool if available
    const idx = this.vehiclePool.findIndex((v) => v.type === type);
    if (idx !== -1) {
      const v = this.vehiclePool.splice(idx, 1)[0];
      v.group.visible = true;
      return v;
    }
    const created = createTrafficVehicle(type);
    this.scene.add(created.group);
    return created;
  }

  releaseVehicle(v) {
    v.group.visible = false;
    this.vehiclePool.push(v);
  }

  acquireCoin() {
    const coin = this.coinPool.length > 0 ? this.coinPool.pop() : this.createCoinMesh();
    coin.active = true;
    coin.group.visible = true;
    return coin;
  }

  releaseCoin(coin) {
    coin.active = false;
    coin.group.visible = false;
    this.coinPool.push(coin);
  }

  /**
   * Checks whether a given lane is safe to spawn at spawnZ without
   * overlapping or forming an unnavigable wall across all 3 lanes.
   */
  isLaneClear(laneIndex, spawnZ, minGap = 24) {
    for (const v of this.activeVehicles) {
      if (v.lane === laneIndex && Math.abs(v.group.position.z - spawnZ) < minGap + v.length * 0.6) {
        return false;
      }
    }
    return true;
  }

  /**
   * Counts how many lanes already have a car near spawnZ.
   */
  getOccupiedLanesNear(z, band = 32) {
    const occupied = new Set();
    for (const v of this.activeVehicles) {
      if (Math.abs(v.group.position.z - z) < band) {
        occupied.add(v.lane);
      }
    }
    return occupied;
  }

  spawnWave(difficulty) {
    // Difficulty ranges from 0 -> 1 over distance
    const maxVehiclesInWave = Math.random() < 0.35 + difficulty * 0.35 ? 2 : 1;
    const occupied = this.getOccupiedLanesNear(SPAWN_Z, 30);

    // Strictly guarantee at least 1 open lane at all times!
    const availableLanes = [0, 1, 2].filter((lane) => !occupied.has(lane));
    if (availableLanes.length <= 1) {
      return;
    }

    // Shuffle available lanes
    for (let i = availableLanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [availableLanes[i], availableLanes[j]] = [availableLanes[j], availableLanes[i]];
    }

    const countToSpawn = Math.min(maxVehiclesInWave, availableLanes.length - 1);
    let openLane = availableLanes[countToSpawn]; // Guaranteed open lane for coins

    for (let i = 0; i < countToSpawn; i++) {
      const lane = availableLanes[i];
      const zOffset = SPAWN_Z - (i === 1 ? Math.random() * 14 : 0);
      if (!this.isLaneClear(lane, zOffset, 22)) continue;

      const type = TRAFFIC_TYPES[Math.floor(Math.random() * TRAFFIC_TYPES.length)];
      const vehicle = this.acquireVehicle(type);
      vehicle.lane = lane;
      vehicle.nearMissed = false;

      // Traffic speed (world units/s). Always noticeably slower than player cruise.
      const baseTrafficSpeed = (type === 'truck' || type === 'van') ? 13 : (type === 'sports' ? 21 : 17);
      vehicle.speed = baseTrafficSpeed + difficulty * 6 + Math.random() * 4;

      vehicle.group.position.set(LANE_CENTERS[lane], 0, zOffset);
      this.activeVehicles.push(vehicle);
    }

    // Optionally spawn a crisp line of golden coins in the guaranteed open lane
    if (this.coinTimer <= 0 && openLane !== undefined) {
      this.spawnCoinLine(openLane, SPAWN_Z - 6);
      this.coinTimer = 2.0 + Math.random() * 2.2;
    }
  }

  spawnCoinLine(lane, startZ) {
    const count = 3 + Math.floor(Math.random() * 3); // 3 to 5 coins
    const spacing = 4.6;
    for (let i = 0; i < count; i++) {
      const z = startZ - i * spacing;
      // Ensure coin never sits inside an existing traffic vehicle
      let blocked = false;
      for (const v of this.activeVehicles) {
        if (v.lane === lane && Math.abs(v.group.position.z - z) < v.length * 0.75 + 2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const coin = this.acquireCoin();
      coin.group.position.set(LANE_CENTERS[lane], 1.15, z);
      this.activeCoins.push(coin);
    }
  }

  /**
   * Updates traffic positions, coins, and checks collisions/near-misses.
   * Returns { crashed, coinsCollected, nearMisses }.
   */
  update(dt, playerSpeed, playerCar, difficulty, isPlaying = true) {
    this.elapsedTime += dt;
    let crashed = false;
    let coinsCollected = 0;
    let nearMisses = 0;

    // Spawn waves while playing
    if (isPlaying) {
      this.spawnTimer -= dt;
      this.coinTimer -= dt;

      if (this.spawnTimer <= 0) {
        this.spawnWave(difficulty);
        // Tighter wave interval as difficulty increases, always fair
        const minInterval = Math.max(0.68, 1.35 - difficulty * 0.62);
        const maxInterval = Math.max(1.0, 2.05 - difficulty * 0.85);
        this.spawnTimer = minInterval + Math.random() * (maxInterval - minInterval);
      }
    }

    // Build forgiving player collision box (excludes nitro flames & contact shadow)
    this.playerBox.setFromCenterAndSize(
      new THREE.Vector3(playerCar.group.position.x, 0.85, playerCar.group.position.z),
      new THREE.Vector3(1.52, 1.35, 3.85)
    );

    // Update active vehicles
    for (let i = this.activeVehicles.length - 1; i >= 0; i--) {
      const v = this.activeVehicles[i];
      const relSpeed = Math.max(4, playerSpeed - v.speed);
      v.group.position.z += relSpeed * dt;

      // Spin traffic wheels proportionally to their forward speed
      const wheelRot = v.speed * dt * 2.2;
      for (const w of v.wheels) {
        w.rotation.x -= wheelRot;
      }

      if (isPlaying && !crashed) {
        this.otherBox.setFromCenterAndSize(
          new THREE.Vector3(v.group.position.x, 0.9, v.group.position.z),
          new THREE.Vector3(v.width * 0.84, 1.5, v.length * 0.88)
        );

        if (this.playerBox.intersectsBox(this.otherBox)) {
          crashed = true;
        } else if (
          !v.nearMissed &&
          v.group.position.z > 2.2 &&
          v.group.position.z < 5.6 &&
          Math.abs(v.group.position.x - playerCar.group.position.x) < 3.1
        ) {
          v.nearMissed = true;
          nearMisses += 1;
        }
      }

      if (v.group.position.z > DESPAWN_Z) {
        this.activeVehicles.splice(i, 1);
        this.releaseVehicle(v);
      }
    }

    // Update coins (spin, bob, move at player speed, check pickup)
    for (let i = this.activeCoins.length - 1; i >= 0; i--) {
      const coin = this.activeCoins[i];
      coin.group.position.z += playerSpeed * dt;
      coin.group.rotation.y += dt * 3.4;
      coin.group.position.y = 1.15 + Math.sin(this.elapsedTime * 4.5 + coin.bobOffset) * 0.2;

      let collected = false;
      if (isPlaying && !crashed) {
        this.coinBox.setFromObject(coin.group);
        this.coinBox.expandByScalar(0.35);
        if (this.playerBox.intersectsBox(this.coinBox)) {
          collected = true;
          coinsCollected += 1;
        }
      }

      if (collected || coin.group.position.z > DESPAWN_Z) {
        this.activeCoins.splice(i, 1);
        this.releaseCoin(coin);
      }
    }

    return { crashed, coinsCollected, nearMisses, coinValue: COIN_VALUE };
  }

  reset() {
    while (this.activeVehicles.length > 0) {
      this.releaseVehicle(this.activeVehicles.pop());
    }
    while (this.activeCoins.length > 0) {
      this.releaseCoin(this.activeCoins.pop());
    }
    this.spawnTimer = 0.7;
    this.coinTimer = 1.1;
  }

  dispose() {
    this.reset();
    for (const v of this.vehiclePool) {
      this.scene.remove(v.group);
      disposeVehicle(v);
    }
    this.vehiclePool = [];

    for (const c of this.coinPool) {
      this.scene.remove(c.group);
    }
    this.coinPool = [];

    this.coinGeo.dispose();
    this.coinRingGeo.dispose();
    this.coinMat.dispose();
    this.coinRimMat.dispose();
  }
}
