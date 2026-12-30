import * as THREE from 'three';

/**
 * Generates smooth circular asphalt intersection aprons at shared road nodes
 * to eliminate cracks/gaps between connected roads and add subtle junction signs.
 */
export function buildJunctionMeshes(junctions, sharedMaterials) {
  const group = new THREE.Group();
  const signPostGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.3, 6);
  const signBoardGeo = new THREE.OctahedronGeometry(0.32, 0);
  const signMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.6 });

  let signsPlaced = 0;

  for (const j of junctions) {
    if (j.maxTier < 0) continue; // Skip pure footway intersections
    const r = j.maxWidth * 0.55 + 0.35;
    const discGeo = new THREE.CircleGeometry(r, 12);
    discGeo.rotateX(-Math.PI / 2);

    const mat = j.maxTier === 0 ? sharedMaterials.dirt : sharedMaterials.asphalt;
    const disc = new THREE.Mesh(discGeo, mat);
    disc.position.set(j.x, 0.055 + Math.max(0, j.maxTier) * 0.012, j.z);
    disc.receiveShadow = true;
    group.add(disc);

    // Place simple junction warning marker at major 3+ way intersections near core
    if (j.edges.length >= 3 && j.maxTier >= 2 && signsPlaced < 35 && Math.hypot(j.x, j.z) < 2800) {
      const pole = new THREE.Mesh(signPostGeo, poleMat);
      pole.position.set(j.x + r + 1.1, 1.15, j.z + r + 0.6);
      group.add(pole);

      const board = new THREE.Mesh(signBoardGeo, signMat);
      board.scale.set(1.1, 1.1, 0.25);
      board.position.set(j.x + r + 1.1, 2.35, j.z + r + 0.6);
      group.add(board);
      signsPlaced++;
    }
  }

  return group;
}
