/**
 * Navigable Road Graph + fast spatial-grid lookup for 700+ real OSM roads.
 * Powers:
 *  - Exact junction detection (using OSM nodeIds when available + quantized coordinate fallback)
 *  - Fast surface queries (is car on asphalt/dirt/off-road?)
 *  - Nearest valid road lookup for spawn & reset-to-road
 *  - AI traffic graph traversal
 */

const CELL_SIZE = 48; // metres per spatial grid bucket

function nodeKey(road, i) {
  if (road.nodeIds && road.nodeIds[i]) {
    return `n_${road.nodeIds[i]}`;
  }
  const p = road.points[i];
  return `q_${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`;
}

function distSqToSeg(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const c1 = vx * wx + vz * wz;
  if (c1 <= 0) return { dSq: wx * wx + wz * wz, cx: ax, cz: az };
  const c2 = vx * vx + vz * vz;
  if (c2 <= c1) {
    const dx = px - bx;
    const dz = pz - bz;
    return { dSq: dx * dx + dz * dz, cx: bx, cz: bz };
  }
  const t = c1 / c2;
  const cx = ax + t * vx;
  const cz = az + t * vz;
  return { dSq: (px - cx) ** 2 + (pz - cz) ** 2, cx, cz };
}

export class RoadGraph {
  constructor(roads) {
    this.roads = roads;
    this.nodes = new Map(); // key -> { id, x, z, maxWidth, maxTier, edges: [] }
    this.junctions = [];
    this.segments = [];
    this.grid = new Map(); // "gx,gz" -> segment indices[]

    this.build();
  }

  build() {
    for (let rIdx = 0; rIdx < this.roads.length; rIdx++) {
      const road = this.roads[rIdx];
      if (!road.points || road.points.length < 2) continue;

      for (let i = 0; i < road.points.length; i++) {
        const p = road.points[i];
        const key = nodeKey(road, i);
        let node = this.nodes.get(key);
        if (!node) {
          node = { id: key, x: p.x, z: p.z, maxWidth: 0, maxTier: -1, edges: [], roadRefs: 0 };
          this.nodes.set(key, node);
        }
        node.maxWidth = Math.max(node.maxWidth, road.style.width);
        node.maxTier = Math.max(node.maxTier, road.style.tier);
        node.roadRefs += 1;

        if (i > 0 && road.style.drivable) {
          const prevKey = nodeKey(road, i - 1);
          const prevNode = this.nodes.get(prevKey);
          const len = Math.hypot(p.x - prevNode.x, p.z - prevNode.z);
          if (len > 0.2 && prevKey !== key) {
            prevNode.edges.push({ to: key, len, roadIdx: rIdx });
            if (!road.oneway) {
              node.edges.push({ to: prevKey, len, roadIdx: rIdx });
            }
          }
        }

        if (i > 0 && road.style.drivable) {
          const a = road.points[i - 1];
          const b = p;
          const segIdx = this.segments.length;
          this.segments.push({
            ax: a.x,
            az: a.z,
            bx: b.x,
            bz: b.z,
            width: road.style.width,
            halfWidth: road.style.width * 0.5,
            shoulder: road.style.shoulder,
            surface: road.style.surface,
            tier: road.style.tier,
            type: road.style.type,
            roadId: road.id,
            name: road.name,
            heading: Math.atan2(b.x - a.x, b.z - a.z),
            surfaceY: 0.08 + Math.max(0, road.style.tier) * 0.012,
          });
          this.insertSegmentIntoGrid(segIdx, a.x, a.z, b.x, b.z);
        }
      }
    }

    for (const node of this.nodes.values()) {
      if (node.edges.length >= 3 || node.roadRefs >= 2) {
        this.junctions.push(node);
      }
    }
  }

  insertSegmentIntoGrid(segIdx, ax, az, bx, bz) {
    const minGX = Math.floor(Math.min(ax, bx) / CELL_SIZE);
    const maxGX = Math.floor(Math.max(ax, bx) / CELL_SIZE);
    const minGZ = Math.floor(Math.min(az, bz) / CELL_SIZE);
    const maxGZ = Math.floor(Math.max(az, bz) / CELL_SIZE);

    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const k = `${gx},${gz}`;
        let bucket = this.grid.get(k);
        if (!bucket) {
          bucket = [];
          this.grid.set(k, bucket);
        }
        bucket.push(segIdx);
      }
    }
  }

  /**
   * Returns surface query info near (x, z) using the spatial grid.
   */
  querySurface(x, z) {
    const gx = Math.floor(x / CELL_SIZE);
    const gz = Math.floor(z / CELL_SIZE);

    let bestDistSq = Infinity;
    let bestSeg = null;
    let bestClosestX = x;
    let bestClosestZ = z;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = this.grid.get(`${gx + ox},${gz + oz}`);
        if (!bucket) continue;
        for (const idx of bucket) {
          const s = this.segments[idx];
          const res = distSqToSeg(x, z, s.ax, s.az, s.bx, s.bz);
          if (res.dSq < bestDistSq) {
            bestDistSq = res.dSq;
            bestSeg = s;
            bestClosestX = res.cx;
            bestClosestZ = res.cz;
          }
        }
      }
    }

    if (!bestSeg) {
      return { onRoad: false, surface: 'grass', dist: Infinity, seg: null, cx: x, cz: z };
    }

    const dist = Math.sqrt(bestDistSq);
    const onRoad = dist <= bestSeg.halfWidth + 0.35;
    const onShoulder = !onRoad && dist <= bestSeg.halfWidth + bestSeg.shoulder + 0.6;
    return {
      onRoad,
      onShoulder,
      surface: onRoad ? bestSeg.surface : onShoulder ? 'soil' : 'grass',
      dist,
      seg: bestSeg,
      cx: bestClosestX,
      cz: bestClosestZ,
    };
  }

  isNearRoad(x, z, extraMargin = 0) {
    const q = this.querySurface(x, z);
    if (!q.seg) return false;
    return q.dist < q.seg.halfWidth + q.seg.shoulder + extraMargin;
  }

  /**
   * Finds the nearest valid driveable road point & heading to target (x, z).
   * Falls back to global segment scan if far from grid cells.
   */
  findNearestValidRoad(tx = 0, tz = 0) {
    return this.findNearestDriveableRoad(tx, tz);
  }

  findNearestDriveableRoad(tx = 0, tz = 0) {
    const local = this.querySurface(tx, tz);
    if (local.seg && local.dist < 140) {
      return {
        x: local.cx,
        z: local.cz,
        heading: local.seg.heading,
        name: local.seg.name,
        roadId: local.seg.roadId,
        type: local.seg.type,
        width: local.seg.width,
        surface: local.seg.surface,
        surfaceY: local.seg.surfaceY ?? 0.08,
        distFromCenterline: 0,
      };
    }

    let bestDistSq = Infinity;
    let best = null;
    for (const s of this.segments) {
      const res = distSqToSeg(tx, tz, s.ax, s.az, s.bx, s.bz);
      if (res.dSq < bestDistSq) {
        bestDistSq = res.dSq;
        best = {
          x: res.cx,
          z: res.cz,
          heading: s.heading,
          name: s.name,
          roadId: s.roadId,
          type: s.type,
          width: s.width,
          surface: s.surface,
          surfaceY: s.surfaceY ?? 0.08,
          distFromCenterline: 0,
        };
      }
    }
    if (!best) {
      throw new Error('No driveable road segments available in map dataset.');
    }
    return best;
  }

  /**
   * Selects a wide, connected, clearly visible paved road near the origin (Gudde Angadi–Bidkal Katte)
   * and places the car directly on its centerline facing along the road tangent.
   */
  findSafeSpawnPoint(targetX = 0, targetZ = 0) {
    let bestScore = -Infinity;
    let best = null;

    for (const s of this.segments) {
      if (s.tier < 1 || s.surface !== 'asphalt') continue;
      const mx = (s.ax + s.bx) * 0.5;
      const mz = (s.az + s.bz) * 0.5;
      const segLen = Math.hypot(s.bx - s.ax, s.bz - s.az);
      if (segLen < 12) continue;
      const dist = Math.hypot(mx - targetX, mz - targetZ);
      if (dist > 1400) continue;

      const score = s.tier * 120 + Math.min(segLen, 60) - dist * 0.25;
      if (score > bestScore) {
        bestScore = score;
        best = {
          x: mx,
          z: mz,
          heading: s.heading,
          name: s.name,
          roadId: s.roadId,
          type: s.type,
          width: s.width,
          surface: s.surface,
          surfaceY: s.surfaceY ?? 0.08,
          distFromCenterline: 0,
        };
      }
    }

    return best || this.findNearestDriveableRoad(targetX, targetZ);
  }

  getDefaultSpawn() {
    return this.findSafeSpawnPoint(0, 0);
  }
}
