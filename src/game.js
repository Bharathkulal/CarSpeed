import * as THREE from 'three';
import { createPlayerCar } from './car.js';
import { RoadManager, LANE_CENTERS } from './road.js';
import { EnvironmentManager } from './environment.js';
import { TrafficManager } from './traffic.js';

export const GAME_STATES = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  GAMEOVER: 'GAMEOVER',
};

const STORAGE_KEYS = {
  HIGH_SCORE: 'highway_rush_3d_high_score',
  BEST_DISTANCE: 'highway_rush_3d_best_distance',
  BEST_COINS: 'highway_rush_3d_best_coins',
  SOUND_ENABLED: 'highway_rush_3d_sound',
};

/**
 * Lightweight procedural Web Audio synthesizer (no external sound files required).
 */
class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.nitroGain = null;
    this.nitroFilter = null;
    this.coinStreak = 0;
    this.lastCoinTime = 0;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setupLoops() {
    if (!this.ctx) return;

    // Smooth low sports-engine hum
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 65;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();

    this.engineOsc = osc;
    this.engineFilter = filter;
    this.engineGain = gain;

    // Nitro rushing air noise
    const bufLen = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = 950;
    nFilter.Q.value = 0.9;

    const nGain = this.ctx.createGain();
    nGain.gain.value = 0.0;

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start();

    this.nitroFilter = nFilter;
    this.nitroGain = nGain;
  }

  updateContinuous(speedRatio, isPlaying, isNitro) {
    if (!this.ctx || !this.engineGain || !this.nitroGain) return;
    const now = this.ctx.currentTime;

    if (!this.enabled || !isPlaying) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const targetFreq = 62 + speedRatio * 125 + (isNitro ? 36 : 0);
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(220 + speedRatio * 340 + (isNitro ? 320 : 0), now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.032 + speedRatio * 0.025, now, 0.08);
    this.nitroGain.gain.setTargetAtTime(isNitro ? 0.085 : 0.0, now, 0.06);
  }

  playCoin() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCoinTime < 0.9) {
      this.coinStreak = Math.min(8, this.coinStreak + 1);
    } else {
      this.coinStreak = 0;
    }
    this.lastCoinTime = now;

    const baseFreq = 720 + this.coinStreak * 65;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.48, now + 0.09);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playNearMiss() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.18);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playCrash() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const bufLen = Math.floor(this.ctx.sampleRate * 0.45);
    const buffer = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.28));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.4);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  playClick() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.05);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

/**
 * Checks if WebGL is supported before creating the renderer.
 */
export function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

/**
 * Main game controller for HIGHWAY RUSH 3D.
 */
export class HighwayRushGame {
  constructor(container, ui) {
    this.container = container;
    this.ui = ui;

    // Detect smaller / mobile devices to simplify graphics gracefully
    this.isMobile =
      window.innerWidth <= 820 ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

    this.state = GAME_STATES.MENU;
    this.rafId = null;
    this.lastTime = 0;
    this.elapsedTime = 0;
    this.isDisposed = false;

    // Persisted records
    this.highScore = Number(localStorage.getItem(STORAGE_KEYS.HIGH_SCORE)) || 0;
    this.bestDistance = Number(localStorage.getItem(STORAGE_KEYS.BEST_DISTANCE)) || 0;
    this.bestCoins = Number(localStorage.getItem(STORAGE_KEYS.BEST_COINS)) || 0;
    const savedSound = localStorage.getItem(STORAGE_KEYS.SOUND_ENABLED);
    this.sound = new SoundEngine();
    this.sound.enabled = savedSound === null ? true : savedSound === 'true';

    // Controls state
    this.input = {
      accel: false,
      brake: false,
      nitro: false,
    };

    // Player & scoring state
    this.laneIndex = 1; // Starts in the middle lane
    this.targetX = LANE_CENTERS[1];
    this.currentSpeed = 28; // World units/sec
    this.baseCruiseSpeed = 30;
    this.distance = 0; // Meters
    this.coins = 0;
    this.score = 0;
    this.nitro = 100;
    this.isNitroActive = false;
    this.topSpeedKmh = 0;
    this.nearMissCount = 0;
    this.screenShake = 0;
    this.carTilt = 0;
    this.carYaw = 0;
    this.crashTimer = 0;
    this.newRecord = false;

    // Particle pool (crash sparks & nitro sparks)
    this.particles = [];
    this.particleGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);

    this.initScene();
    this.bindEvents();
    this.ui.setSoundIcon(this.sound.enabled);
    this.ui.updateMenuStats({
      highScore: this.highScore,
      bestDistance: this.bestDistance,
      bestCoins: this.bestCoins,
    });
    this.ui.showScreen(GAME_STATES.MENU);

    // Expose gentle debug/status info cleanly on window without hurting production
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  initScene() {
    this.scene = new THREE.Scene();

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.2, 460);
    this.camera.position.set(0, 4.4, 9.6);
    this.camera.lookAt(0, 1.3, -18);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isMobile ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.container.appendChild(this.renderer.domElement);

    // Build world modules
    this.environment = new EnvironmentManager(this.scene, this.isMobile);
    this.road = new RoadManager(this.scene, this.isMobile);
    this.traffic = new TrafficManager(this.scene, this.isMobile);
    this.playerCar = createPlayerCar();
    this.playerCar.group.position.set(LANE_CENTERS[1], 0, 0);
    this.scene.add(this.playerCar.group);
  }

  bindEvents() {
    this.onResize = () => this.handleResize();
    this.onVisibility = () => {
      if (document.hidden && this.state === GAME_STATES.PLAYING) {
        this.pauseGame();
      }
    };
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  handleResize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /* ==================== CONTROLS ==================== */

  steerLeft() {
    if (this.state !== GAME_STATES.PLAYING) return;
    if (this.laneIndex > 0) {
      this.laneIndex -= 1;
      this.targetX = LANE_CENTERS[this.laneIndex];
      this.carTilt = 0.22;
    }
  }

  steerRight() {
    if (this.state !== GAME_STATES.PLAYING) return;
    if (this.laneIndex < 2) {
      this.laneIndex += 1;
      this.targetX = LANE_CENTERS[this.laneIndex];
      this.carTilt = -0.22;
    }
  }

  setAccel(active) {
    this.input.accel = active;
  }

  setBrake(active) {
    this.input.brake = active;
  }

  setNitro(active) {
    this.input.nitro = active;
  }

  toggleSound() {
    this.sound.enabled = !this.sound.enabled;
    localStorage.setItem(STORAGE_KEYS.SOUND_ENABLED, String(this.sound.enabled));
    this.ui.setSoundIcon(this.sound.enabled);
    if (this.sound.enabled) {
      this.sound.unlock();
      this.sound.playClick();
    }
  }

  /* ==================== STATE TRANSITIONS ==================== */

  startGame() {
    this.sound.unlock();
    this.sound.playClick();
    this.resetRun();
    this.state = GAME_STATES.PLAYING;
    this.ui.showScreen(GAME_STATES.PLAYING);
  }

  restartGame() {
    this.sound.unlock();
    this.sound.playClick();
    this.resetRun();
    this.state = GAME_STATES.PLAYING;
    this.ui.showScreen(GAME_STATES.PLAYING);
  }

  pauseGame() {
    if (this.state !== GAME_STATES.PLAYING) return;
    this.sound.playClick();
    this.state = GAME_STATES.PAUSED;
    this.input.accel = false;
    this.input.brake = false;
    this.input.nitro = false;
    this.ui.updatePauseStats(this.distance, this.coins);
    this.ui.showScreen(GAME_STATES.PAUSED);
  }

  resumeGame() {
    if (this.state !== GAME_STATES.PAUSED) return;
    this.sound.unlock();
    this.sound.playClick();
    this.state = GAME_STATES.PLAYING;
    this.lastTime = performance.now();
    this.ui.showScreen(GAME_STATES.PLAYING);
  }

  togglePause() {
    if (this.state === GAME_STATES.PLAYING) {
      this.pauseGame();
    } else if (this.state === GAME_STATES.PAUSED) {
      this.resumeGame();
    }
  }

  goToMenu() {
    this.sound.playClick();
    this.resetRun();
    this.state = GAME_STATES.MENU;
    this.ui.updateMenuStats({
      highScore: this.highScore,
      bestDistance: this.bestDistance,
      bestCoins: this.bestCoins,
    });
    this.ui.showScreen(GAME_STATES.MENU);
  }

  resetRun() {
    this.laneIndex = 1;
    this.targetX = LANE_CENTERS[1];
    this.playerCar.group.position.set(LANE_CENTERS[1], 0, 0);
    this.playerCar.bodyGroup.rotation.set(0, 0, 0);
    this.playerCar.bodyGroup.position.set(0, 0, 0);
    this.setNitroFlamesVisible(false);

    this.currentSpeed = 28;
    this.baseCruiseSpeed = 30;
    this.distance = 0;
    this.coins = 0;
    this.score = 0;
    this.nitro = 100;
    this.isNitroActive = false;
    this.topSpeedKmh = 0;
    this.nearMissCount = 0;
    this.screenShake = 0;
    this.carTilt = 0;
    this.carYaw = 0;
    this.crashTimer = 0;
    this.newRecord = false;

    this.input.accel = false;
    this.input.brake = false;
    this.input.nitro = false;

    this.road.reset();
    this.environment.reset();
    this.traffic.reset();
    this.clearParticles();
    this.ui.setNitroEffect(false);
    this.updateHUD();
  }

  triggerGameOver() {
    this.state = GAME_STATES.GAMEOVER;
    this.isNitroActive = false;
    this.setNitroFlamesVisible(false);
    this.ui.setNitroEffect(false);
    this.ui.triggerFlash('crash');
    this.screenShake = 1.0;
    this.crashTimer = 0;
    this.sound.playCrash();
    this.spawnCrashBurst(this.playerCar.group.position.x, 0.9, -1.2);

    const roundedScore = Math.floor(this.score);
    const roundedDist = Math.floor(this.distance);

    if (roundedScore > this.highScore) {
      this.highScore = roundedScore;
      this.newRecord = true;
      localStorage.setItem(STORAGE_KEYS.HIGH_SCORE, String(this.highScore));
    }
    if (roundedDist > this.bestDistance) {
      this.bestDistance = roundedDist;
      localStorage.setItem(STORAGE_KEYS.BEST_DISTANCE, String(this.bestDistance));
    }
    if (this.coins > this.bestCoins) {
      this.bestCoins = this.coins;
      localStorage.setItem(STORAGE_KEYS.BEST_COINS, String(this.bestCoins));
    }

    this.ui.showGameOver({
      score: roundedScore,
      highScore: this.highScore,
      distance: roundedDist,
      coins: this.coins,
      topSpeed: Math.round(this.topSpeedKmh),
      nearMisses: this.nearMissCount,
      newRecord: this.newRecord,
    });
  }

  /* ==================== PARTICLES ==================== */

  spawnCrashBurst(x, y, z) {
    const colors = [0xff6b1a, 0xffd12a, 0x00d4ff, 0xf8fafc, 0x334155];
    const count = this.isMobile ? 16 : 28;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x + (Math.random() - 0.5) * 1.4, y + (Math.random() - 0.5) * 0.6, z);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 14,
        vy: 3 + Math.random() * 9,
        vz: (Math.random() - 0.5) * 14,
        life: 0.75 + Math.random() * 0.6,
        maxLife: 1.35,
      });
    }
  }

  spawnNitroSpark() {
    if (this.particles.length > (this.isMobile ? 22 : 40)) return;
    const mat = new THREE.MeshBasicMaterial({
      color: Math.random() > 0.35 ? 0x00d4ff : 0xffffff,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(this.particleGeo, mat);
    const side = Math.random() > 0.5 ? 0.42 : -0.42;
    mesh.position.set(
      this.playerCar.group.position.x + side + (Math.random() - 0.5) * 0.16,
      0.42,
      2.6
    );
    mesh.scale.setScalar(0.55);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * 2.2,
      vy: 0.5 + Math.random() * 1.4,
      vz: 12 + Math.random() * 8,
      life: 0.25 + Math.random() * 0.12,
      maxLife: 0.37,
    });
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.1, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;
      p.mat.opacity = Math.max(0, p.life / p.maxLife);
    }
  }

  clearParticles() {
    while (this.particles.length > 0) {
      const p = this.particles.pop();
      this.scene.remove(p.mesh);
      p.mat.dispose();
    }
  }

  setNitroFlamesVisible(visible) {
    for (const flame of this.playerCar.nitroFlames) {
      flame.visible = visible;
    }
  }

  /* ==================== MAIN LOOP ==================== */

  loop(now) {
    if (this.isDisposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));

    // Clamp delta time so tab switches never teleport cars
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsedTime += dt;

    if (this.state === GAME_STATES.MENU) {
      this.updateMenuShowcase(dt);
    } else if (this.state === GAME_STATES.PLAYING) {
      this.updatePlaying(dt);
    } else if (this.state === GAME_STATES.GAMEOVER) {
      this.updateGameOver(dt);
    }

    this.sound.updateContinuous(
      Math.min(1, Math.max(0, (this.currentSpeed - 18) / 56)),
      this.state === GAME_STATES.PLAYING,
      this.isNitroActive
    );

    this.renderer.render(this.scene, this.camera);
  }

  updateMenuShowcase(dt) {
    // Scenic animated highway cruise behind the main menu
    const demoSpeed = 24;
    const dz = demoSpeed * dt;
    this.road.update(dz);
    this.environment.update(dz, dt);

    // Gently weave/glide the hero sports car for visual flair
    this.playerCar.group.position.x = Math.sin(this.elapsedTime * 0.65) * 0.35;
    this.playerCar.bodyGroup.rotation.z = Math.cos(this.elapsedTime * 0.65) * 0.025;
    this.playerCar.bodyGroup.position.y = Math.sin(this.elapsedTime * 6) * 0.015;

    for (const w of this.playerCar.wheels) {
      w.rotation.x -= demoSpeed * dt * 2.2;
    }

    // Orbit showcase camera smoothly behind & slightly to the side of the car
    const camAngle = Math.sin(this.elapsedTime * 0.28) * 0.42;
    const targetCamX = Math.sin(camAngle) * 7.6;
    const targetCamZ = 6.2 + Math.cos(camAngle) * 3.1;
    const targetCamY = 3.1 + Math.sin(this.elapsedTime * 0.4) * 0.25;

    this.camera.position.lerp(new THREE.Vector3(targetCamX, targetCamY, targetCamZ), dt * 3);
    this.camera.lookAt(0, 1.05, -2.5);
    this.camera.fov += (54 - this.camera.fov) * dt * 4;
    this.camera.updateProjectionMatrix();
  }

  updatePlaying(dt) {
    // Gradually ramp difficulty over distance (caps around 1.0 near 2200 m)
    const difficulty = Math.min(1, this.distance / 2200);
    this.baseCruiseSpeed = 30 + difficulty * 22;

    // Nitro handling
    if (this.input.nitro && this.nitro > (this.isNitroActive ? 1 : 12)) {
      this.isNitroActive = true;
      this.nitro = Math.max(0, this.nitro - 28 * dt);
    } else {
      this.isNitroActive = false;
      this.nitro = Math.min(100, this.nitro + 9.5 * dt);
    }

    // Target speed curve
    let targetSpeed = this.baseCruiseSpeed;
    if (this.isNitroActive) {
      targetSpeed = this.baseCruiseSpeed + 26;
    } else if (this.input.accel) {
      targetSpeed = this.baseCruiseSpeed + 13;
    } else if (this.input.brake) {
      targetSpeed = Math.max(15, this.baseCruiseSpeed - 15);
    }

    const accelRate = this.isNitroActive ? 5.2 : this.input.brake ? 6.5 : 3.2;
    this.currentSpeed += (targetSpeed - this.currentSpeed) * Math.min(1, dt * accelRate);

    // Move road & scenery
    const dz = this.currentSpeed * dt;
    this.road.update(dz);
    this.environment.update(dz, dt);

    // Update distance & score
    this.distance += dz * 0.85;
    this.score = this.distance + this.coins * 10 + this.nearMissCount * 25;

    const kmh = this.currentSpeed * 3.1;
    if (kmh > this.topSpeedKmh) this.topSpeedKmh = kmh;

    // Smooth lateral lane movement + body roll/yaw feel
    const prevX = this.playerCar.group.position.x;
    const lerpFactor = Math.min(1, dt * 11.5);
    this.playerCar.group.position.x += (this.targetX - prevX) * lerpFactor;

    const dx = this.playerCar.group.position.x - prevX;
    const desiredRoll = THREE.MathUtils.clamp(-dx * 0.55, -0.18, 0.18);
    const desiredYaw = THREE.MathUtils.clamp(-dx * 0.65, -0.22, 0.22);
    this.carTilt += (desiredRoll - this.carTilt) * Math.min(1, dt * 12);
    this.carYaw += (desiredYaw - this.carYaw) * Math.min(1, dt * 12);

    this.playerCar.bodyGroup.rotation.z = this.carTilt;
    this.playerCar.bodyGroup.rotation.y = this.carYaw;
    this.playerCar.bodyGroup.rotation.x = this.isNitroActive
      ? -0.025
      : this.input.brake
        ? 0.022
        : 0;
    this.playerCar.bodyGroup.position.y = Math.sin(this.elapsedTime * 14) * 0.012;

    // Brighten brake lights when slowing down
    this.playerCar.brakeLightMat.emissiveIntensity = this.input.brake ? 3.2 : 0.9;

    // Spin wheels
    const wheelSpin = this.currentSpeed * dt * 2.35;
    for (const w of this.playerCar.wheels) {
      w.rotation.x -= wheelSpin;
    }

    // Nitro exhaust flames & spark trail
    this.setNitroFlamesVisible(this.isNitroActive);
    this.ui.setNitroEffect(this.isNitroActive);
    if (this.isNitroActive) {
      const flicker = 0.85 + Math.random() * 0.55;
      for (const f of this.playerCar.nitroFlames) {
        f.scale.set(0.9 + Math.random() * 0.25, 0.9 + Math.random() * 0.25, flicker);
      }
      if (Math.random() < 0.7) this.spawnNitroSpark();
    }

    // Traffic & coins update
    const result = this.traffic.update(dt, this.currentSpeed, this.playerCar, difficulty, true);
    if (result.coinsCollected > 0) {
      this.coins += result.coinsCollected;
      this.nitro = Math.min(100, this.nitro + result.coinsCollected * 3.5);
      this.sound.playCoin();
    }
    if (result.nearMisses > 0) {
      this.nearMissCount += result.nearMisses;
      this.nitro = Math.min(100, this.nitro + result.nearMisses * 5);
      this.sound.playNearMiss();
      this.ui.showToast('NEAR MISS  +25');
    }

    this.updateParticles(dt);

    // Smooth third-person chase camera with dynamic FOV & subtle shake
    const targetFov = this.isNitroActive ? 74 : 61 + (this.currentSpeed - 28) * 0.16;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
    this.camera.updateProjectionMatrix();

    const shakeAmp = this.isNitroActive ? 0.08 : 0;
    const shakeX = (Math.random() - 0.5) * shakeAmp;
    const shakeY = (Math.random() - 0.5) * shakeAmp;

    const camTargetX = this.playerCar.group.position.x * 0.68 + shakeX;
    const camTargetY = (this.isNitroActive ? 4.05 : 4.35) + shakeY;
    const camTargetZ = this.isNitroActive ? 8.9 : 9.6;

    this.camera.position.x += (camTargetX - this.camera.position.x) * Math.min(1, dt * 6.5);
    this.camera.position.y += (camTargetY - this.camera.position.y) * Math.min(1, dt * 6.5);
    this.camera.position.z += (camTargetZ - this.camera.position.z) * Math.min(1, dt * 5);
    this.camera.lookAt(this.playerCar.group.position.x * 0.45, 1.35, -19);

    this.updateHUD();

    if (result.crashed) {
      this.triggerGameOver();
    }
  }

  updateGameOver(dt) {
    this.crashTimer += dt;
    this.screenShake = Math.max(0, this.screenShake - dt * 2.2);
    this.updateParticles(dt);

    // Slight dramatic knockback tilt on player car
    this.playerCar.bodyGroup.rotation.z += (0.14 - this.playerCar.bodyGroup.rotation.z) * dt * 4;
    this.playerCar.bodyGroup.rotation.x += (-0.08 - this.playerCar.bodyGroup.rotation.x) * dt * 4;

    // Gentle camera pull-back + decaying impact shake
    const sx = (Math.random() - 0.5) * this.screenShake * 0.7;
    const sy = (Math.random() - 0.5) * this.screenShake * 0.7;
    this.camera.position.x += (this.playerCar.group.position.x * 0.6 + 2.4 - this.camera.position.x) * dt * 2 + sx;
    this.camera.position.y += (5.2 - this.camera.position.y) * dt * 2 + sy;
    this.camera.position.z += (11.8 - this.camera.position.z) * dt * 2;
    this.camera.lookAt(this.playerCar.group.position.x * 0.6, 1.1, -3);
  }

  updateHUD() {
    this.ui.updateHUD({
      score: Math.floor(this.score),
      best: Math.max(this.highScore, Math.floor(this.score)),
      distance: Math.floor(this.distance),
      coins: this.coins,
      speedKmh: Math.round(this.currentSpeed * 3.1),
      nitro: Math.round(this.nitro),
      nitroActive: this.isNitroActive,
    });
  }

  dispose() {
    this.isDisposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);

    this.clearParticles();
    this.particleGeo.dispose();
    this.road.dispose();
    this.environment.dispose();
    this.traffic.dispose();
    this.sound.dispose();

    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }
  }
}
