import * as THREE from 'three';

/**
 * Generates smooth circular asphalt intersection aprons at shared road nodes
 * to eliminate cracks/gaps between connected roads and add subtle junction signs.
 */
export function buildJunctionMeshes(junctions, sharedMaterials, places = []) {
  const group = new THREE.Group();
  group.name = 'junctions-group';
  const signPostGeo = new THREE.CylinderGeometry(0.055, 0.065, 2.5, 6);
  const signBoardGeo = new THREE.OctahedronGeometry(0.36, 0);
  const signMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.6 });

  let signsPlaced = 0;

  const isNearVillage = (x, z, radius = 950) => {
    if (Math.hypot(x, z) < radius) return true;
    for (const pl of places) {
      if (Math.hypot(x - pl.x, z - pl.z) < radius * 0.7) return true;
    }
    return false;
  };

  for (const j of junctions) {
    if (j.maxTier < 0) continue;
    const r = j.maxWidth * 0.56 + 0.45;
    const discGeo = new THREE.CircleGeometry(r, 14);
    discGeo.rotateX(-Math.PI / 2);

    const mat = j.maxTier === 0 ? sharedMaterials.dirt : sharedMaterials.asphalt;
    const disc = new THREE.Mesh(discGeo, mat);
    disc.position.set(j.x, 0.088 + Math.max(0, j.maxTier) * 0.012, j.z);
    disc.receiveShadow = true;
    group.add(disc);

    if (j.edges.length >= 3 && j.maxTier >= 2 && signsPlaced < 80 && isNearVillage(j.x, j.z, 900)) {
      const pole = new THREE.Mesh(signPostGeo, poleMat);
      pole.position.set(j.x + r + 1.15, 1.25, j.z + r + 0.6);
      group.add(pole);

      const board = new THREE.Mesh(signBoardGeo, signMat);
      board.scale.set(1.1, 1.1, 0.25);
      board.position.set(j.x + r + 1.15, 2.55, j.z + r + 0.6);
      group.add(board);
      signsPlaced++;
    }
  }

  return group;
}
