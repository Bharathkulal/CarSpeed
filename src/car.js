import * as THREE from 'three';

/**
 * Shared low-poly materials and helper builders so cars look sharp
 * and reuse GPU resources without leaks.
 */
const sharedMaterials = {
  tire: new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.9, metalness: 0.05 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xd0d7e2, roughness: 0.25, metalness: 0.85 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0x13263d,
    roughness: 0.12,
    metalness: 0.75,
  }),
  trimDark: new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.7, metalness: 0.3 }),
  headlight: new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xfff0b3,
    emissiveIntensity: 1.4,
    roughness: 0.1,
  }),
  taillight: new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.18, metalness: 0.9 }),
  contactShadow: new THREE.MeshBasicMaterial({
    color: 0x05080f,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  }),
};

const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12);
wheelGeo.rotateZ(Math.PI / 2);

const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 8);
rimGeo.rotateZ(Math.PI / 2);

const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.32, 6);
hubGeo.rotateZ(Math.PI / 2);

const shadowGeo = new THREE.PlaneGeometry(1, 1);
shadowGeo.rotateX(-Math.PI / 2);

function createWheel(x, y, z, scale = 1) {
  const wheelGroup = new THREE.Group();
  const tire = new THREE.Mesh(wheelGeo, sharedMaterials.tire);
  const rim = new THREE.Mesh(rimGeo, sharedMaterials.rim);
  const hub = new THREE.Mesh(hubGeo, sharedMaterials.trimDark);
  tire.castShadow = false;
  rim.castShadow = false;
  wheelGroup.add(tire, rim, hub);
  wheelGroup.position.set(x, y, z);
  wheelGroup.scale.setScalar(scale);
  return wheelGroup;
}

function addContactShadow(parent, width, length) {
  const shadow = new THREE.Mesh(shadowGeo, sharedMaterials.contactShadow);
  shadow.scale.set(width * 1.15, 1, length * 1.08);
  shadow.position.set(0, 0.03, 0);
  parent.add(shadow);
  return shadow;
}

/**
 * Creates the player's sleek low-poly sports car facing -Z.
 * Returns { group, bodyGroup, wheels, nitroFlames, brakeLightMat, size }.
 */
export function createPlayerCar() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f, // Vibrant neon orange-red sports paint
    roughness: 0.22,
    metalness: 0.65,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x00c8ff, // Electric neon blue racing stripe / trim
    emissive: 0x006b99,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.55,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2626,
    emissive: 0xff1111,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });

  // Lower chassis
  const lowerChassis = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.42, 4.45), sharedMaterials.trimDark);
  lowerChassis.position.set(0, 0.48, 0);
  lowerChassis.castShadow = true;
  lowerChassis.receiveShadow = true;
  bodyGroup.add(lowerChassis);

  // Main painted body
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.48, 4.25), primaryMat);
  mainBody.position.set(0, 0.72, 0.05);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);

  // Sloped front hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.26, 1.55), primaryMat);
  hood.position.set(0, 0.88, -1.25);
  hood.rotation.x = 0.14;
  hood.castShadow = true;
  bodyGroup.add(hood);

  // Center racing stripe (neon cyan)
  const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 1.65), accentMat);
  hoodStripe.position.set(0, 1.02, -1.22);
  hoodStripe.rotation.x = 0.14;
  bodyGroup.add(hoodStripe);

  // Front splitter & bumper lip
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.12, 0.42), sharedMaterials.trimDark);
  splitter.position.set(0, 0.34, -2.14);
  bodyGroup.add(splitter);

  const frontAccent = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.05, 0.12), accentMat);
  frontAccent.position.set(0, 0.35, -2.32);
  bodyGroup.add(frontAccent);

  // Side skirts with cyan accent line
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 2.5), sharedMaterials.trimDark);
    skirt.position.set(side * 0.99, 0.38, 0.02);
    bodyGroup.add(skirt);

    const skirtGlow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.2), accentMat);
    skirtGlow.position.set(side * 1.05, 0.37, 0.02);
    bodyGroup.add(skirtGlow);

    // Side air intake accent
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.55), sharedMaterials.trimDark);
    intake.position.set(side * 0.94, 0.72, 0.65);
    bodyGroup.add(intake);

    // Wing mirrors
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.12), primaryMat);
    mirrorStem.position.set(side * 0.96, 1.04, -0.52);
    bodyGroup.add(mirrorStem);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.18), primaryMat);
    mirrorCap.position.set(side * 1.06, 1.08, -0.5);
    bodyGroup.add(mirrorCap);
  }

  // Cabin / greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.46, 1.9), sharedMaterials.glass);
  cabin.position.set(0, 1.18, 0.22);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Sleek painted roof panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 1.15), primaryMat);
  roof.position.set(0, 1.44, 0.32);
  roof.castShadow = true;
  bodyGroup.add(roof);

  // Roof racing stripe
  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 1.16), accentMat);
  roofStripe.position.set(0, 1.5, 0.32);
  bodyGroup.add(roofStripe);

  // Rear deck slope
  const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.28, 1.05), primaryMat);
  rearDeck.position.set(0, 0.98, 1.55);
  rearDeck.rotation.x = -0.1;
  rearDeck.castShadow = true;
  bodyGroup.add(rearDeck);

  // Rear diffuser
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.22, 0.28), sharedMaterials.trimDark);
  diffuser.position.set(0, 0.38, 2.15);
  bodyGroup.add(diffuser);

  // Sporty GT Rear Spoiler
  const wingGeo = new THREE.BoxGeometry(2.08, 0.08, 0.38);
  const wing = new THREE.Mesh(wingGeo, primaryMat);
  wing.position.set(0, 1.42, 1.95);
  wing.rotation.x = 0.12;
  wing.castShadow = true;
  bodyGroup.add(wing);

  const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.04, 0.08), accentMat);
  wingEdge.position.set(0, 1.45, 2.12);
  bodyGroup.add(wingEdge);

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.2), sharedMaterials.trimDark);
    strut.position.set(side * 0.62, 1.24, 1.92);
    bodyGroup.add(strut);

    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.44), sharedMaterials.trimDark);
    endplate.position.set(side * 1.04, 1.42, 1.95);
    bodyGroup.add(endplate);
  }

  // Headlights (front = -Z)
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.12), sharedMaterials.headlight);
    hl.position.set(side * 0.66, 0.72, -2.1);
    bodyGroup.add(hl);
  }

  // Aggressive full-width LED tail light bar (rear = +Z, clearly visible from chase cam)
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.1, 0.08), brakeLightMat);
  tailBar.position.set(0, 0.86, 2.18);
  bodyGroup.add(tailBar);

  for (const side of [-1, 1]) {
    const tailPod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.1), brakeLightMat);
    tailPod.position.set(side * 0.66, 0.86, 2.18);
    bodyGroup.add(tailPod);
  }

  // Twin exhaust pipes & nitro flames
  const nitroFlames = [];
  const flameOuterGeo = new THREE.ConeGeometry(0.18, 1.4, 8);
  flameOuterGeo.rotateX(Math.PI / 2);
  flameOuterGeo.translate(0, 0, 0.7);
  const flameInnerGeo = new THREE.ConeGeometry(0.09, 0.85, 8);
  flameInnerGeo.rotateX(Math.PI / 2);
  flameInnerGeo.translate(0, 0, 0.42);

  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x00d4ff,
    transparent: true,
    opacity: 0.9,
  });
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
  });

  for (const xPos of [-0.42, 0.42]) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.22, 8).rotateX(Math.PI / 2),
      sharedMaterials.chrome
    );
    pipe.position.set(xPos, 0.42, 2.25);
    bodyGroup.add(pipe);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(xPos, 0.42, 2.34);
    const outer = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    const inner = new THREE.Mesh(flameInnerGeo, flameInnerMat);
    flameGroup.add(outer, inner);
    flameGroup.visible = false;
    bodyGroup.add(flameGroup);
    nitroFlames.push(flameGroup);
  }

  // Wheels
  const wheels = [
    createWheel(-0.96, 0.38, -1.32, 1.0),
    createWheel(0.96, 0.38, -1.32, 1.0),
    createWheel(-0.98, 0.4, 1.36, 1.05),
    createWheel(0.98, 0.4, 1.36, 1.05),
  ];
  for (const w of wheels) {
    root.add(w);
  }

  addContactShadow(root, 2.0, 4.45);

  return {
    group: root,
    bodyGroup,
    wheels,
    nitroFlames,
    brakeLightMat,
    size: new THREE.Vector3(1.9, 1.5, 4.35),
  };
}

/**
 * Traffic vehicle definitions & color palettes.
 */
const TRAFFIC_PALETTES = {
  sedan: [0x2b7de9, 0xd8dfe8, 0x3b4454, 0x20a090, 0xf2c94c, 0xc0392b],
  suv: [0x2c3e50, 0x1e8449, 0xe8edf2, 0x7d3c98, 0x99a3a4, 0xd35400],
  sports: [0x00b4d8, 0xfbbf24, 0xe11d48, 0x10b981, 0x8b5cf6],
  van: [0xf1f5f9, 0x38bdf8, 0xf59e0b, 0x64748b],
  truck: [0xe2e8f0, 0x0284c7, 0xdc2626, 0xca8a04],
};

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Creates a procedural low-poly traffic vehicle facing -Z.
 */
export function createTrafficVehicle(type = 'sedan') {
  const group = new THREE.Group();
  const color = randomFrom(TRAFFIC_PALETTES[type] || TRAFFIC_PALETTES.sedan);
  const paintMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.35,
    metalness: 0.45,
  });

  const wheels = [];
  let width = 1.9;
  let length = 4.3;

  if (type === 'sedan') {
    width = 1.88;
    length = 4.25;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 4.2), paintMat);
    base.position.set(0, 0.62, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.52, 2.05), sharedMaterials.glass);
    cabin.position.set(0, 1.14, 0.12);
    cabin.castShadow = true;
    group.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 1.55), paintMat);
    roof.position.set(0, 1.42, 0.15);
    group.add(roof);

    wheels.push(
      createWheel(-0.92, 0.36, -1.28, 0.94),
      createWheel(0.92, 0.36, -1.28, 0.94),
      createWheel(-0.92, 0.36, 1.28, 0.94),
      createWheel(0.92, 0.36, 1.28, 0.94)
    );
  } else if (type === 'suv') {
    width = 2.04;
    length = 4.65;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.72, 4.6), paintMat);
    base.position.set(0, 0.78, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.62, 2.85), sharedMaterials.glass);
    cabin.position.set(0, 1.42, 0.35);
    cabin.castShadow = true;
    group.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.12, 2.65), paintMat);
    roof.position.set(0, 1.76, 0.35);
    group.add(roof);

    wheels.push(
      createWheel(-0.98, 0.42, -1.42, 1.1),
      createWheel(0.98, 0.42, -1.42, 1.1),
      createWheel(-0.98, 0.42, 1.42, 1.1),
      createWheel(0.98, 0.42, 1.42, 1.1)
    );
  } else if (type === 'sports') {
    width = 1.94;
    length = 4.25;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.46, 4.2), paintMat);
    base.position.set(0, 0.54, 0);
    base.castShadow = true;
    group.add(base);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 1.8), sharedMaterials.glass);
    cabin.position.set(0, 0.96, 0.18);
    group.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.2), paintMat);
    roof.position.set(0, 1.2, 0.25);
    group.add(roof);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.28), sharedMaterials.trimDark);
    spoiler.position.set(0, 1.06, 1.92);
    group.add(spoiler);

    wheels.push(
      createWheel(-0.94, 0.36, -1.3, 0.95),
      createWheel(0.94, 0.36, -1.3, 0.95),
      createWheel(-0.94, 0.36, 1.3, 0.98),
      createWheel(0.94, 0.36, 1.3, 0.98)
    );
  } else if (type === 'van') {
    width = 2.08;
    length = 5.0;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.55, 4.95), paintMat);
    body.position.set(0, 1.16, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.62, 0.16), sharedMaterials.glass);
    windshield.position.set(0, 1.42, -2.42);
    group.add(windshield);

    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.48, 1.2), sharedMaterials.glass);
    sideWin.position.set(0, 1.46, -1.55);
    group.add(sideWin);

    wheels.push(
      createWheel(-1.0, 0.4, -1.62, 1.06),
      createWheel(1.0, 0.4, -1.62, 1.06),
      createWheel(-1.0, 0.4, 1.58, 1.06),
      createWheel(1.0, 0.4, 1.58, 1.06)
    );
  } else {
    // Box Truck
    width = 2.3;
    length = 6.9;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.55, 1.9), paintMat);
    cab.position.set(0, 1.25, -2.35);
    cab.castShadow = true;
    group.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.65, 0.16), sharedMaterials.glass);
    windshield.position.set(0, 1.52, -3.26);
    group.add(windshield);

    const cargoMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.65,
      metalness: 0.1,
    });
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.35, 4.75), cargoMat);
    cargo.position.set(0, 1.78, 1.05);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    group.add(cargo);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.29, 0.28, 4.76),
      new THREE.MeshStandardMaterial({ color, roughness: 0.4 })
    );
    stripe.position.set(0, 1.65, 1.05);
    group.add(stripe);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 6.2), sharedMaterials.trimDark);
    frame.position.set(0, 0.56, 0.1);
    group.add(frame);

    wheels.push(
      createWheel(-1.06, 0.45, -2.25, 1.18),
      createWheel(1.06, 0.45, -2.25, 1.18),
      createWheel(-1.08, 0.45, 1.35, 1.18),
      createWheel(1.08, 0.45, 1.35, 1.18),
      createWheel(-1.08, 0.45, 2.55, 1.18),
      createWheel(1.08, 0.45, 2.55, 1.18)
    );
  }

  for (const w of wheels) {
    group.add(w);
  }

  // Headlights & Taillights
  const frontZ = -length / 2;
  const rearZ = length / 2;
  const lightOffsetX = width * 0.34;
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.1), sharedMaterials.headlight);
    hl.position.set(side * lightOffsetX, 0.72, frontZ + 0.02);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.1), sharedMaterials.taillight);
    tl.position.set(side * lightOffsetX, 0.76, rearZ - 0.02);
    group.add(tl);
  }

  addContactShadow(group, width, length);

  return {
    group,
    wheels,
    type,
    width,
    length,
    paintMat,
  };
}

/**
 * Dispose a Three.js hierarchy safely (skipping shared geometries/materials managed globally).
 */
export function disposeVehicle(vehicle) {
  if (!vehicle || !vehicle.group) return;
  if (vehicle.paintMat) {
    vehicle.paintMat.dispose();
  }
}
