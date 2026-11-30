import { buildOBB } from './physics';
import { DEFAULT_LOADOUT, getVehicleById } from './vehicles';
import { getLevel, TAILGATE_LOT_PATTERN } from './levels';
import {
  drawLightbar,
  drawProceduralVehicle,
  drawVehicleDecals,
  drawVehicleUnderglow,
  getTreeCanopySprite,
  getVehicleTopDownSprite
} from './spriteManager';

const NPC_VEHICLE_IDS = ['lion_cruiser', 'commuter_beater', 'compact_hatch', 'muscle_coupe', 'campus_suv'];
const LANDMARK_IDS = new Set(['b_fayard', 'b_union', 'b_uc', 'b_oaks', 'b_sims', 'b_garrett', 'b_pottle', 'b_tinsley']);
// 1 = translucent trees (so you can see your car underneath), 0 = normal solid trees
const TREE_TRANSLUCENT_TOGGLE = 1;
const TREE_TRANSLUCENT_ALPHA = 0.55; // Adjust opacity when toggle is 1 (0.0 to 1.0)

// Southeastern Louisiana University Official Palette
const COLORS = {
  seluGreen: '#00573D',
  seluDarkGreen: '#003626',
  seluGold: '#FFC72C',
  seluGoldGlow: 'rgba(255, 199, 44, 0.45)',
  grassFallback: '#6b9e58',
  stallLegal: '#10B981',
  stallIllegal: '#EF4444'
};

// Southeastern Hangtag Permit Colors
const PERMIT_COLORS = {
  freshman: '#703d2a',   // Brown
  upperclass: '#e3e12c', // Golden / Dark Yellow
  faculty: '#DC2626',    // Red
  resident: '#721226',   // Dark Burgundy
  commuter: '#e3e12c',
  visitor: '#10B981'
};

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = ((yi > y) !== (yj > y)) &&
      (x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// Precompute cumulative arc lengths so AI agents can be placed by distance along a polyline
function buildPath(points, closed) {
  const pts = points.map(([x, y]) => ({ x, y }));
  if (closed) pts.push(pts[0]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  return { pts, cum, total: cum[cum.length - 1] || 1, closed };
}

function samplePath(path, d) {
  const { pts, cum, total, closed } = path;
  d = closed ? ((d % total) + total) % total : Math.max(0, Math.min(total, d));
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid; else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const segLen = cum[hi] - cum[lo] || 1;
  const t = (d - cum[lo]) / segLen;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

// Place a traffic car on its lane loop, heading along the chord through it so corners turn smoothly
function placeOnPath(tc) {
  const p = samplePath(tc.path, tc.dist);
  const back = samplePath(tc.path, tc.dist - 10);
  const front = samplePath(tc.path, tc.dist + 10);
  tc.x = p.x;
  tc.y = p.y;
  tc.heading = (Math.atan2(front.y - back.y, front.x - back.x) * 180) / Math.PI;
  tc.obb = buildOBB(tc.x, tc.y, (tc.heading * Math.PI) / 180, tc.length, tc.width, tc.id);
}

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // Both camera modes follow the car; static mode keeps north up.
    this.camera = {
      mode: 'dynamic',
      x: 9248.7,
      y: 9788.8,
      zoom: 1.65,
      shake: 0,
      heading: null,
      rotation: 0,
      viewRadius: 750
    };

    this.parkedCarColors = [
      '#1e293b', '#2563eb', '#dc2626', '#f1f5f9',
      '#0f766e', '#b45309', '#475569', '#334155', '#7c2d12'
    ];

    this.tilesZ19 = new Map();
    this.tilesZ17 = new Map();
    this.treeTilesZ19 = new Map();
    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = 512;
    this.offscreenCanvas.height = 512;
    this.offscreenCtx = this.offscreenCanvas.getContext('2d', { willReadFrequently: true });

    this.map = null;
    this.occupiedStalls = [];
    this.occupiedStallIds = new Set();
    this.flashingCarId = null;
    this.flashTimer = 0;

    // Spatial hash grid for trees
    this.treeGrid = new Map();
    this.playerLoadout = { ...DEFAULT_LOADOUT };

    this.pedestrians = [];
    this.trafficCars = [];
    this.oneWaySegments = [];
    this.oneWayArrows = [];
    this.allTrafficSegments = [];
    this.stallRuleCache = new Map();
    this.allStallsFlat = [];
    this.tireTracks = [];
    this.sparks = [];
    this.leaves = [];

    // Weather (Level 3 "Rainy Exam Day Panic")
    this.weather = {
      raining: false,
      drops: [],
      splashes: [],
      lightning: 0,
      nextLightning: 8
    };
    this.onLightning = null; // App hooks thunder audio here

    // --- DEBUG OVERLAY & LEVEL EDITOR TOGGLES ---
    this.showDebugOverlay = false;
    this.editorMode = false;
    this.selectedStallId = null;
    this.selectedStallIds = new Set();
    this.selectionBox = null; // { x1, y1, x2, y2 } in canvas pixels

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      if (e.key === '=' || e.key === '=') {
        this.showDebugOverlay = !this.showDebugOverlay;
        console.log(`[Debug Overlay] ${this.showDebugOverlay ? 'ENABLED' : 'DISABLED'}`);
      }
    });
  }

  setPlayerLoadout(loadout) {
    if (loadout) {
      this.playerLoadout = { ...DEFAULT_LOADOUT, ...loadout };
    }
  }

  initEntities(map, difficulty = 1, spawnPoint = null) {
    this.map = map;
    this.tireTracks = [];
    this.sparks = [];
    this.leaves = [];
    this.occupiedStalls = [];
    this.occupiedStallIds.clear();

    const sx = spawnPoint?.x ?? map?.spawn?.x ?? 9248.7;
    const sy = spawnPoint?.y ?? map?.spawn?.y ?? 9788.8;
    this.camera.x = sx;
    this.camera.y = sy;
    this.camera.heading = null;

    const level = getLevel(difficulty);
    this.weather.raining = difficulty !== 0 && Boolean(level.rain);
    this.night = difficulty !== 0 && Boolean(level.night);
    this.nightLamps = [];
    this.weather.drops = [];
    this.weather.splashes = [];
    this.weather.lightning = 0;
    this.weather.nextLightning = 6 + Math.random() * 6;

    // Populate spatial hash grid for trees
    this.treeGrid.clear();
    if (map && map.trees) {
      for (const t of map.trees) {
        const gx = Math.floor(t.x / 128);
        const gy = Math.floor(t.y / 128);
        const key = `${gx}_${gy}`;
        if (!this.treeGrid.has(key)) this.treeGrid.set(key, []);
        this.treeGrid.get(key).push(t);
      }
    }

    const occupancyRate = difficulty === 0 ? 0.0 : level.occupancy;

    if (map && map.lots) {
      for (const lot of map.lots) {
        if (!lot.stalls) continue;
        // Game Day: tailgaters take every stall in the stadium-side lots
        const isTailgateLot = difficulty !== 0 && level.gameDay && TAILGATE_LOT_PATTERN.test(lot.name || '');
        if (this.night && lot.polygon?.length >= 3) {
          // A street lamp over each lot so you can find them in the dark
          let lx = 0, ly = 0;
          for (const [px, py] of lot.polygon) { lx += px; ly += py; }
          this.nightLamps.push({ x: lx / lot.polygon.length, y: ly / lot.polygon.length });
        }
        for (let i = 0; i < lot.stalls.length; i++) {
          const stall = lot.stalls[i];
          const cx = stall.x;
          const cy = stall.y;

          if (Math.hypot(cx - sx, cy - sy) < 65) continue;

          const hash = Math.abs(Math.sin(stall.x * 12.9898 + stall.y * 78.233 + difficulty * 7.13) * 43758.5453) % 1;
          if (isTailgateLot || (hash < occupancyRate && i % 4 !== 0)) {
            const color = this.parkedCarColors[Math.floor(hash * 100) % this.parkedCarColors.length];
            const angleRad = ((stall.angle || 0) * Math.PI) / 180;
            const carLength = Math.min(29.0, stall.height * 0.78);
            const carWidth = Math.min(14.0, stall.width * 0.72);
            const obb = buildOBB(cx, cy, angleRad, carLength, carWidth, `parked_${stall.id}`);

            this.occupiedStalls.push({
              id: `parked_${stall.id}`,
              stallId: stall.id,
              cx,
              cy,
              angleRad,
              length: carLength,
              width: carWidth,
              color,
              npcVehicleId: NPC_VEHICLE_IDS[Math.floor(hash * 997) % NPC_VEHICLE_IDS.length],
              isTent: isTailgateLot && i % 3 === 0,
              obb
            });
            this.occupiedStallIds.add(stall.id);
          }
        }
      }
    }

    // Initialize Campus AI Traffic Cars
    this.trafficCars = [];
    const routes = new Map();
    for (const r of map?.traffic_routes || []) {
      if (r.points && r.points.length >= 2) routes.set(r.id, buildPath(r.points, true));
    }
    for (const c of map?.traffic_cars || []) {
      const path = routes.get(c.route_id);
      if (!path) continue;
      let dist = (c.start_prog || 0) * path.total;
      for (let tries = 0; tries < 20; tries++) {
        const p = samplePath(path, dist);
        if (Math.hypot(p.x - sx, p.y - sy) > 160) break;
        dist = (dist + 160) % path.total;
      }
      const tc = {
        id: c.id,
        routeId: c.route_id,
        path,
        dist,
        x: 0,
        y: 0,
        heading: 0,
        speed: c.speed,
        targetSpeed: c.speed,
        length: 29.0,
        width: 14.0,
        color: c.color,
        npcVehicleId: NPC_VEHICLE_IDS[this.trafficCars.length % NPC_VEHICLE_IDS.length],
        isBraking: false,
        obb: null
      };
      placeOnPath(tc);
      this.trafficCars.push(tc);
    }

    // Initialize Campus Student Pedestrians
    this.pedestrians = [];
    const hairColors = ['#451a03', '#78350f', '#0f172a', '#fbbf24', '#171717'];
    const skinColors = ['#fcd34d', '#fed7aa', '#fbcfe8', '#d97706', '#92400e'];
    const pantsColors = ['#1e293b', '#2563eb', '#334155', '#475569'];
    const backpackColors = ['#00573D', '#0f172a', '#b45309', '#1e3a8a'];

    const extraPerPath = difficulty === 0 ? 0 : (level.extraPedestriansPerPath || 0);
    const gameDayShirts = ['#00573D', '#FFC72C', '#00573D', '#FFC72C', '#f8fafc'];
    (map?.pedestrian_paths || []).forEach((p, pathIdx) => {
      if (!p.points || p.points.length < 2) return;
      const path = buildPath(p.points, false);
      for (let copy = 0; copy <= extraPerPath; copy++) {
      const idx = pathIdx + copy * 7;
      const dist = ((pathIdx * 0.618 + copy / (extraPerPath + 1)) % 1) * path.total;
      const pos = samplePath(path, dist);
      this.pedestrians.push({
        id: copy === 0 ? (p.id || `ped_${pathIdx}`) : `${p.id || `ped_${pathIdx}`}_fan${copy}`,
        path,
        dist,
        dir: idx % 2 === 0 ? 1 : -1,
        pause: 0,
        x: pos.x,
        y: pos.y,
        speed: p.speed,
        angle: pos.angle,
        shirtColor: copy > 0 ? gameDayShirts[(idx + copy) % gameDayShirts.length] : p.shirt,
        pantsColor: pantsColors[idx % pantsColors.length],
        backpackColor: backpackColors[idx % backpackColors.length],
        skinColor: skinColors[idx % skinColors.length],
        hairColor: hairColors[idx % hairColors.length],
        walkPhase: Math.random() * Math.PI * 2,
        isYielding: false
      });
      }
    });

    this.initOneWayRoutes(map);
    this.preloadOverviewTiles();
  }

  initOneWayRoutes(map) {
    this.oneWaySegments = [];
    this.oneWayArrows = [];
    this.allTrafficSegments = [];
    this.stallRuleCache.clear();
    this.allStallsFlat = [];
    if (map?.lots) {
      for (const lot of map.lots) {
        if (lot.stalls) {
          for (const s of lot.stalls) this.allStallsFlat.push(s);
        }
      }
    }

    const routes = map?.traffic_routes || [];
    const oneWayIds = new Set(['loop_mane_st', 'loop_north_campus', 'loop_university_center']);
    const twoWayPts = [];
    for (const r of routes) {
      if (r.points && r.points.length >= 2) {
        for (let i = 0; i < r.points.length - 1; i++) {
          const [x1, y1] = r.points[i];
          const [x2, y2] = r.points[i + 1];
          const len = Math.hypot(x2 - x1, y2 - y1);
          if (len < 1) continue;
          this.allTrafficSegments.push({
            mx: (x1 + x2) / 2,
            my: (y1 + y2) / 2,
            ux: (x2 - x1) / len,
            uy: (y2 - y1) / len
          });
        }
      }
      if (!oneWayIds.has(r.id) && r.points) {
        for (let i = 0; i < r.points.length; i += 3) {
          twoWayPts.push(r.points[i]);
        }
      }
    }

    for (const r of routes) {
      if (!oneWayIds.has(r.id) || !r.points || r.points.length < 2) continue;
      let arrowAccum = 0;
      for (let i = 0; i < r.points.length - 1; i++) {
        const [x1, y1] = r.points[i];
        const [x2, y2] = r.points[i + 1];
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;

        // Skip segments overlapping two-way perimeter lanes so two-way streets never false-trigger
        let nearTwoWay = false;
        for (let j = 0; j < twoWayPts.length; j++) {
          if (Math.hypot(mx - twoWayPts[j][0], my - twoWayPts[j][1]) < 48) {
            nearTwoWay = true;
            break;
          }
        }
        if (nearTwoWay) continue;

        const ux = dx / len;
        const uy = dy / len;
        this.oneWaySegments.push({ x1, y1, x2, y2, mx, my, ux, uy, len, routeName: r.name || 'One-Way Campus Street' });

        arrowAccum += len;
        if (arrowAccum >= 95) {
          arrowAccum = 0;
          this.oneWayArrows.push({ x: mx, y: my, angle: Math.atan2(uy, ux) });
        }
      }
    }
  }

  checkOneWayViolation(vehicle) {
    if (!vehicle || this.oneWaySegments.length === 0) return null;
    if (vehicle.speed < 24) return null; // Only enforce when driving forward > ~3.2 mph

    const vx = Math.cos(vehicle.angle);
    const vy = Math.sin(vehicle.angle);
    let bestSeg = null;
    let bestDistSq = 22 * 22;

    for (const seg of this.oneWaySegments) {
      const dmx = vehicle.x - seg.mx;
      const dmy = vehicle.y - seg.my;
      if (Math.abs(dmx) > 45 || Math.abs(dmy) > 45) continue;
      const t = Math.max(0, Math.min(seg.len, (vehicle.x - seg.x1) * seg.ux + (vehicle.y - seg.y1) * seg.uy));
      const px = seg.x1 + seg.ux * t;
      const py = seg.y1 + seg.uy * t;
      const dSq = (vehicle.x - px) ** 2 + (vehicle.y - py) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSeg = seg;
      }
    }

    if (!bestSeg) return null;
    const dot = vx * bestSeg.ux + vy * bestSeg.uy;
    if (dot < -0.55) {
      return { violated: true, routeName: bestSeg.routeName };
    }
    return null;
  }

  invalidateStallRule(stallId = null) {
    if (stallId) {
      this.stallRuleCache.delete(stallId);
    } else {
      this.stallRuleCache.clear();
    }
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * (this.canvas.width / rect.width);
    const sy = (clientY - rect.top) * (this.canvas.height / rect.height);
    const dx = (sx - this.canvas.width / 2) / this.camera.zoom;
    const dy = (sy - this.canvas.height / 2) / this.camera.zoom;
    const cos = Math.cos(-this.camera.rotation);
    const sin = Math.sin(-this.camera.rotation);
    return {
      x: this.camera.x + dx * cos - dy * sin,
      y: this.camera.y + dx * sin + dy * cos
    };
  }

  worldToScreen(wx, wy) {
    const dx = wx - this.camera.x;
    const dy = wy - this.camera.y;
    const cos = Math.cos(this.camera.rotation);
    const sin = Math.sin(this.camera.rotation);
    return {
      x: this.canvas.width / 2 + (dx * cos - dy * sin) * this.camera.zoom,
      y: this.canvas.height / 2 + (dx * sin + dy * cos) * this.camera.zoom
    };
  }

  findStallsInScreenBox(x1, y1, x2, y2) {
    if (!this.map?.lots) return [];
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    const hits = [];
    for (const lot of this.map.lots) {
      if (!lot.stalls) continue;
      for (const s of lot.stalls) {
        if (Math.abs(s.x - this.camera.x) > this.camera.viewRadius || Math.abs(s.y - this.camera.y) > this.camera.viewRadius) {
          continue;
        }
        const pt = this.worldToScreen(s.x, s.y);
        if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
          hits.push(s.id);
        }
      }
    }
    return hits;
  }

  findStallAtWorld(wx, wy) {
    if (!this.map?.lots) return null;
    let best = null;
    let bestDist = 32;
    for (const lot of this.map.lots) {
      if (!lot.stalls) continue;
      for (const s of lot.stalls) {
        const d = Math.hypot(wx - s.x, wy - s.y);
        if (d < bestDist) {
          bestDist = d;
          best = { stall: s, lot };
        }
      }
    }
    return best;
  }

  /**
   * Computes the legal parked nose heading for UPD LPR plate-scanner compliance:
   * - Explicit editor overrides (`stall.parking_mode` / `stall.facing_angle`) take priority.
   * - Parallel stalls (aligned with a nearby road): must face the flow of traffic.
   * - Lot stalls (perpendicular/angled): rear plate must face the open driving aisle
   *   (nose points away from the aisle, toward the curb or opposing nose-to-nose stall).
   */
  getStallParkingRule(stall) {
    if (!stall) return null;
    if (stall.parking_mode === 'any') {
      return { mode: 'any', requiredAngleRad: null, final: true };
    }
    if (stall.facing_angle != null) {
      return {
        mode: stall.parking_mode || 'aisle',
        requiredAngleRad: (Number(stall.facing_angle) * Math.PI) / 180,
        final: true
      };
    }
    const cached = this.stallRuleCache.get(stall.id);
    if (cached && cached.final) return cached;

    const baseRad = ((stall.angle || 0) * Math.PI) / 180;
    const ux = Math.cos(baseRad);
    const uy = Math.sin(baseRad);

    // 1. Check if this stall is a parallel curbside stall along a traffic lane
    let nearestLane = null;
    let bestLaneDist = 56;
    for (let i = 0; i < this.allTrafficSegments.length; i++) {
      const seg = this.allTrafficSegments[i];
      if (Math.abs(seg.mx - stall.x) > 60 || Math.abs(seg.my - stall.y) > 60) continue;
      const d = Math.hypot(seg.mx - stall.x, seg.my - stall.y);
      if (d < bestLaneDist) {
        bestLaneDist = d;
        nearestLane = seg;
      }
    }

    if (nearestLane) {
      const dot = ux * nearestLane.ux + uy * nearestLane.uy;
      if (Math.abs(dot) > 0.82) {
        const requiredAngleRad = dot >= 0 ? baseRad : baseRad + Math.PI;
        const rule = { mode: 'parallel', requiredAngleRad, final: true };
        this.stallRuleCache.set(stall.id, rule);
        return rule;
      }
    }

    // 2. Perpendicular / angled lot stall: score both ends (+dir vs -dir) for which end is the open aisle.
    // Higher "blocked" score = curb/grass/building or opposing nose-to-nose stall (so that end is the FRONT!).
    const scoreFrontEnd = (dir) => {
      let score = 0;
      let colLoaded = true;
      // Check collision tile at 26..42px past stall center (true = curb/grass/building = FRONT!)
      for (const dist of [26, 34, 42]) {
        const px = stall.x + ux * dir * dist;
        const py = stall.y + uy * dir * dist;
        if (this.checkPixelCollisionTile && this.checkPixelCollisionTile(px, py)) {
          score += 3;
        }
      }
      // Check if an opposing nose-to-nose stall sits directly beyond this end (~28..46px along axis)
      for (let i = 0; i < this.allStallsFlat.length; i++) {
        const other = this.allStallsFlat[i];
        if (other.id === stall.id) continue;
        const dx = other.x - stall.x;
        const dy = other.y - stall.y;
        if (Math.abs(dx) > 52 || Math.abs(dy) > 52) continue;
        const along = dx * (ux * dir) + dy * (uy * dir);
        const across = Math.abs(-dx * (uy * dir) + dy * (ux * dir));
        if (along > 22 && along < 48 && across < 14) {
          score += 5;
          break;
        }
      }
      return { score, colLoaded };
    };

    const plus = scoreFrontEnd(1);
    const minus = scoreFrontEnd(-1);
    const final = plus.colLoaded && minus.colLoaded;

    if (plus.score === minus.score) {
      // Ambiguous (e.g., open lot center with no curb or opposing row detected): don't false-ticket
      const rule = { mode: 'any', requiredAngleRad: null, final };
      this.stallRuleCache.set(stall.id, rule);
      return rule;
    }

    const requiredAngleRad = plus.score > minus.score ? baseRad : baseRad + Math.PI;
    const rule = { mode: 'aisle', requiredAngleRad, final };
    this.stallRuleCache.set(stall.id, rule);
    return rule;
  }

  renderOneWayArrows() {
    if (!this.oneWayArrows || this.oneWayArrows.length === 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 215, 64, 0.58)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const a of this.oneWayArrows) {
      if (Math.abs(a.x - this.camera.x) > this.camera.viewRadius || Math.abs(a.y - this.camera.y) > this.camera.viewRadius) {
        continue;
      }
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.beginPath();
      ctx.moveTo(-4, -4.5);
      ctx.lineTo(2, 0);
      ctx.lineTo(-4, 4.5);
      ctx.moveTo(1.5, -4.5);
      ctx.lineTo(7.5, 0);
      ctx.lineTo(1.5, 4.5);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  preloadOverviewTiles() {
    for (let tx = 32593; tx <= 32599; tx++) {
      for (let ty = 53855; ty <= 53862; ty++) {
        this.getOrLoadZ17Tile(tx, ty);
      }
    }
  }

  getOrLoadZ17Tile(tx, ty_xyz) {
    const key = `17_${tx}_${ty_xyz}`;
    if (this.tilesZ17.has(key)) return this.tilesZ17.get(key);

    const entry = { loaded: false, failed: false, img: new Image() };
    entry.img.crossOrigin = 'anonymous';
    entry.img.onload = () => { entry.loaded = true; };
    entry.img.onerror = () => {
      if (!entry.triedFallback) {
        entry.triedFallback = true;
        const ty_tms = (131072 - 1) - ty_xyz;
        entry.img.src = `https://assets.concept3d.com/assets/2329/2329_Map_2_6a7e2bd2bd4ad/17/${tx}/${ty_tms}`;
      } else {
        entry.failed = true;
      }
    };
    entry.img.src = `/api/maps/tiles/17/${tx}/${ty_xyz}`;
    this.tilesZ17.set(key, entry);
    return entry;
  }

 getOrLoadZ19TreeTile(tx, ty) {
  const key = `19_${tx}_${ty}`;
  if (this.treeTilesZ19.has(key)) return this.treeTilesZ19.get(key);

  const entry = { loaded: false, failed: false, img: new Image() };
  entry.img.crossOrigin = 'anonymous';
  entry.img.onload = () => { entry.loaded = true; };
  entry.img.onerror = () => { entry.failed = true; };
  entry.img.src = `/api/maps/tree_tile/${key}.webp`;
  this.treeTilesZ19.set(key, entry);
  return entry;
}

 renderTreeCanopyLayer(map) {
    const ctx = this.ctx;
    const originX = map?.tile_origin_x || 130375;
    const originY = map?.tile_origin_y || 215420;
    const halfW = this.camera.viewRadius + 512;
    const halfH = this.camera.viewRadius + 512;

    const minTx19 = Math.floor((this.camera.x - halfW) / 512 + originX);
    const maxTx19 = Math.floor((this.camera.x + halfW) / 512 + originX);
    const minTy19 = Math.floor((this.camera.y - halfH) / 512 + originY);
    const maxTy19 = Math.floor((this.camera.y + halfH) / 512 + originY);


ctx.save();
    ctx.globalAlpha = TREE_TRANSLUCENT_TOGGLE === 1 ? TREE_TRANSLUCENT_ALPHA : 1.0;
    ctx.filter = 'brightness(0.85) saturate(0.70)';
    for (let tx19 = minTx19; tx19 <= maxTx19; tx19++) {
      for (let ty19 = minTy19; ty19 <= maxTy19; ty19++) {
        const entry = this.getOrLoadZ19TreeTile(tx19, ty19);
        if (entry && entry.loaded) {
          const drawX = (tx19 - originX) * 512;
          const drawY = (ty19 - originY) * 512;
          ctx.drawImage(entry.img, drawX, drawY, 512, 512);
        }
      }
    }

    ctx.restore();
  }

  getOrLoadZ19Tile(tx, ty_xyz) {
    const key = `19_${tx}_${ty_xyz}`;
    if (this.tilesZ19.has(key)) return this.tilesZ19.get(key);

    const entry = { loaded: false, failed: false, img: new Image(), mask: null };
    entry.img.crossOrigin = 'anonymous';
    entry.img.onload = () => {
      entry.loaded = true;
      entry.mask = this.computeDrivableMask(entry.img);
    };
    entry.img.onerror = () => {
      if (!entry.triedFallback) {
        entry.triedFallback = true;
        const ty_tms = (524288 - 1) - ty_xyz;
        entry.img.src = `https://assets.concept3d.com/assets/2329/2329_Map_2_6a7e2bd2bd4ad/19/${tx}/${ty_tms}`;
      } else {
        entry.failed = true;
      }
    };
    entry.img.src = `/api/maps/tiles/19/${tx}/${ty_xyz}`;
    this.tilesZ19.set(key, entry);
    return entry;
  }

  computeDrivableMask(img) {
    try {
      const ctx = this.offscreenCtx;
      ctx.clearRect(0, 0, 512, 512);
      ctx.drawImage(img, 0, 0, 512, 512);
      const { data } = ctx.getImageData(0, 0, 512, 512);

      const mask = new Uint8Array(512 * 512);

      for (let i = 0; i < 512 * 512; i++) {
        const idx = i * 4;
        const a = data[idx + 3];
        if (a < 128) {
          mask[i] = 1;
          continue;
        }
        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
        const isGrass = (g > r + 15 && g > b + 15 && g >= 70);
        mask[i] = isGrass ? 0 : 1;
      }

      return mask;
    } catch {
      return null;
    }
  }

  countOffroadPoints(points) {
    if (!points || !Array.isArray(points)) return 0;
    let count = 0;
    for (const pt of points) {
      if (this.checkPixelCollisionTile(pt.x, pt.y)) {
        count++;
      }
    }
    return count;
  }

  isPointInAnyParkingLot(wx, wy) {
    if (!this.map?.lots) return false;
    for (const lot of this.map.lots) {
      if (lot.polygon && pointInPoly(wx, wy, lot.polygon)) {
        return true;
      }
    }
    return false;
  }

  isWorldPointDrivable(wx, wy) {
    if (!this.map) return true;

    if (this.map.lots) {
      for (const lot of this.map.lots) {
        if (lot.polygon && pointInPoly(wx, wy, lot.polygon)) {
          return true;
        }
      }
    }

    if (this.map.roads) {
      for (const road of this.map.roads) {
        const pts = road.points;
        if (!pts || pts.length < 2) continue;
        const roadW = (road.width || 48.0) / 2 + 8.0;
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const l2 = (p2[0] - p1[0]) ** 2 + (p2[1] - p1[1]) ** 2;
          if (l2 === 0) continue;
          let t = ((wx - p1[0]) * (p2[0] - p1[0]) + (wy - p1[1]) * (p2[1] - p1[1])) / l2;
          t = Math.max(0, Math.min(1, t));
          const projX = p1[0] + t * (p2[0] - p1[0]);
          const projY = p1[1] + t * (p2[1] - p1[1]);
          if (Math.hypot(wx - projX, wy - projY) <= roadW) {
            return true;
          }
        }
      }
    }

    const originX = this.map.tile_origin_x || 130375;
    const originY = this.map.tile_origin_y || 215420;
    const tx = Math.floor(wx / 512) + originX;
    const ty = Math.floor(wy / 512) + originY;

    const tile = this.getOrLoadZ19Tile(tx, ty);
    if (!tile || !tile.loaded || !tile.mask) {
      return true;
    }

    const px = Math.floor(wx) - (tx - originX) * 512;
    const py = Math.floor(wy) - (ty - originY) * 512;
    if (px < 0 || px >= 512 || py < 0 || py >= 512) return true;

    return tile.mask[py * 512 + px] === 1;
  }

  checkTreeCollision(wx, wy, radius = 9.0) {
    return null;
  }

  checkFootprintCollision(perimeterPoints) {
    if (!this.map) return { collided: false };

    // 1. Building polygons (Tyler's addition)
    if (this.map.buildings) {
      for (const b of this.map.buildings) {
        if (b.polygon && b.polygon.length >= 3) {
          for (const pt of perimeterPoints) {
            if (pointInPoly(pt.x, pt.y, b.polygon)) {
              return { collided: true, reason: 'building', point: pt, buildingName: b.name };
            }
          }
        }
      }
    }

    // 2. Pixel collision mask checking (Your legacy logic)
    for (const pt of perimeterPoints) {
      if (this.checkPixelCollisionTile(pt.x, pt.y)) {
        return { collided: true, reason: 'curb_or_grass', point: pt };
      }
    }

    return { collided: false };
  }

  getOrLoadZ17CollisionTile(tx, ty) {
    const key = `17_${tx}_${ty}`;
    if (!this.collisionTileCache) this.collisionTileCache = {};

    if (this.collisionTileCache[key]) {
      return this.collisionTileCache[key];
    }

    const tileObj = { loaded: false, ctx: null };
    this.collisionTileCache[key] = tileObj;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = `http://localhost:8000/api/maps/collision_tile/${key}.webp`;

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      tileObj.ctx = ctx;
      tileObj.loaded = true;
      console.log(`[Collision Cache] Successfully loaded Z17: ${key}`);
    };

    img.onerror = () => {
      tileObj.loaded = true;
      tileObj.ctx = null;
      console.warn(`[Collision Cache] Missing Z17 tile image: ${key}`);
    };

    return tileObj;
  }

  checkPixelCollisionTile(worldX, worldY) {
    if (!this.map) return false;

    const tileSize = 512;
    const originX = (this.map.tile_origin_x || 130375) / 4;
    const originY = (this.map.tile_origin_y || 215420) / 4;

    const worldX_z17 = worldX / 4;
    const worldY_z17 = worldY / 4;

    const tileX = Math.floor(worldX_z17 / tileSize + originX);
    const tileY = Math.floor(worldY_z17 / tileSize + originY);

    const tile = this.getOrLoadZ17CollisionTile(tileX, tileY);
    if (!tile || !tile.loaded || !tile.ctx) {
      return false;
    }

    let px = Math.floor((worldX_z17 + originX * tileSize) % tileSize);
    let py = Math.floor((worldY_z17 + originY * tileSize) % tileSize);

    if (px < 0) px += tileSize;
    if (py < 0) py += tileSize;

    const sampleRadius = 2;
    const startX = Math.max(0, px - sampleRadius);
    const startY = Math.max(0, py - sampleRadius);
    const endX = Math.min(tileSize - 1, px + sampleRadius);
    const endY = Math.min(tileSize - 1, py + sampleRadius);

    const width = endX - startX + 1;
    const height = endY - startY + 1;

    const imgData = tile.ctx.getImageData(startX, startY, width, height).data;
    let solidRedCount = 0;

    for (let i = 0; i < imgData.length; i += 4) {
      const r = imgData[i];
      const g = imgData[i + 1];
      const b = imgData[i + 2];
      const a = imgData[i + 3];

      if (a > 180 && r > 180 && g < 80 && b < 80) {
        solidRedCount++;
      }
    }

    return solidRedCount >= 8;
  }

  getObstacleCarOBBs(wx, wy, radius = 68) {
    const result = [];
    const rSq = radius * radius;
    if (this.editorMode) return result;

    for (const pc of this.occupiedStalls) {
      const dx = pc.cx - wx;
      const dy = pc.cy - wy;
      if (dx * dx + dy * dy <= rSq) {
        result.push(pc.obb);
      }
    }
    for (const tc of this.trafficCars) {
      const dx = tc.x - wx;
      const dy = tc.y - wy;
      if (dx * dx + dy * dy <= rSq) {
        result.push(buildOBB(tc.x, tc.y, (tc.heading * Math.PI) / 180, tc.length, tc.width, tc.id));
      }
    }
    return result;
  }

  triggerImpactEffect(x, y, obstacleId = null) {
    this.camera.shake = 7.0;
    if (obstacleId) {
      this.flashingCarId = obstacleId;
      this.flashTimer = 1.2;
    }
    for (let i = 0; i < 8; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 55;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.2
      });
    }
  }

  triggerTreeImpactEffect(x, y) {
    this.camera.shake = 8.0;
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 20 + Math.random() * 60;
      this.leaves.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 15,
        color: ['#4ade80', '#22c55e', '#15803d', '#854d0e'][Math.floor(Math.random() * 4)],
        size: 2.5 + Math.random() * 2.5,
        life: 0.55 + Math.random() * 0.3
      });
    }
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 15 + Math.random() * 35;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.25 + Math.random() * 0.2
      });
    }
  }

  updateEntities(dt, vehicle) {
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer === 0) this.flashingCarId = null;
    }

    if (this.camera.shake > 0) {
      this.camera.shake = Math.max(0, this.camera.shake - dt * 28);
    }

    this.updateTrafficCars(dt, vehicle);
    this.updatePedestrians(dt, vehicle);

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= dt;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }

    if (this.weather.raining) this.updateRain(dt, vehicle);

    for (let i = this.leaves.length - 1; i >= 0; i--) {
      const lf = this.leaves[i];
      lf.x += lf.vx * dt;
      lf.y += lf.vy * dt;
      lf.vy += 45 * dt;
      lf.life -= dt;
      if (lf.life <= 0) this.leaves.splice(i, 1);
    }

    if (vehicle && (vehicle.isDrifting || (vehicle.isBraking && vehicle.getSpeedMph() > 12))) {
      this.tireTracks.push({
        x: vehicle.x,
        y: vehicle.y,
        angle: vehicle.angle,
        opacity: 0.45
      });
      if (this.tireTracks.length > 260) this.tireTracks.shift();
    }
  }

  updateTrafficCars(dt, vehicle) {
    for (const tc of this.trafficCars) {
      const radHeading = (tc.heading * Math.PI) / 180;
      const cosH = Math.cos(radHeading);
      const sinH = Math.sin(radHeading);

      let mustYield = false;
      if (vehicle) {
        const toPlayerX = vehicle.x - tc.x;
        const toPlayerY = vehicle.y - tc.y;
        const distToPlayer = Math.hypot(toPlayerX, toPlayerY);
        if (distToPlayer < 80) {
          const fwd = toPlayerX * cosH + toPlayerY * sinH;
          const lat = Math.abs(-toPlayerX * sinH + toPlayerY * cosH);
          if (fwd > 0 && fwd < 75 && lat < 22) {
            mustYield = true;
          }
        }
      }

      if (!mustYield) {
        for (const other of this.trafficCars) {
          if (other.id === tc.id) continue;
          const toOtherX = other.x - tc.x;
          const toOtherY = other.y - tc.y;
          const distToOther = Math.hypot(toOtherX, toOtherY);
          if (distToOther < 75) {
            const headingDiff = Math.abs(((other.heading - tc.heading) % 360 + 540) % 360 - 180);
            if (headingDiff > 75) continue;
            const fwd = toOtherX * cosH + toOtherY * sinH;
            const lat = Math.abs(-toOtherX * sinH + toOtherY * cosH);
            if (fwd > 0 && fwd < 68 && lat < 18) {
              mustYield = true;
              break;
            }
          }
        }
      }

      if (!mustYield) {
        for (const ped of this.pedestrians) {
          const toPedX = ped.x - tc.x;
          const toPedY = ped.y - tc.y;
          const distToPed = Math.hypot(toPedX, toPedY);
          if (distToPed < 60) {
            const fwd = toPedX * cosH + toPedY * sinH;
            const lat = Math.abs(-toPedX * sinH + toPedY * cosH);
            if (fwd > 0 && fwd < 55 && lat < 16) {
              mustYield = true;
              break;
            }
          }
        }
      }

      const ahead = samplePath(tc.path, tc.dist + 50);
      const turn = Math.abs(((ahead.angle - radHeading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      const cruiseSpeed = tc.targetSpeed * (1 - Math.min(0.55, turn * 0.6));

      if (mustYield) {
        tc.isBraking = true;
        tc.speed = Math.max(0, tc.speed - 150 * dt);
      } else if (tc.speed > cruiseSpeed) {
        tc.isBraking = true;
        tc.speed = Math.max(cruiseSpeed, tc.speed - 90 * dt);
      } else {
        tc.isBraking = false;
        tc.speed = Math.min(cruiseSpeed, tc.speed + 55 * dt);
      }

      tc.dist = (tc.dist + tc.speed * dt) % tc.path.total;
      placeOnPath(tc);
    }
  }

  updatePedestrians(dt, vehicle) {
    for (const ped of this.pedestrians) {
      let yieldToCar = false;
      if (vehicle) {
        const dist = Math.hypot(vehicle.x - ped.x, vehicle.y - ped.y);
        if (dist < 46 && vehicle.getSpeedMph() > 1.2) {
          yieldToCar = true;
        }
      }

      if (!yieldToCar) {
        const fwdX = Math.cos(ped.angle);
        const fwdY = Math.sin(ped.angle);
        const blockers = vehicle ? [vehicle, ...this.trafficCars] : this.trafficCars;
        for (const car of blockers) {
          const dx = car.x - ped.x;
          const dy = car.y - ped.y;
          const fwd = dx * fwdX + dy * fwdY;
          if (fwd > 0 && fwd < 30 && Math.abs(-dx * fwdY + dy * fwdX) < 20) {
            yieldToCar = true;
            break;
          }
        }
      }

      ped.isYielding = yieldToCar;
      if (yieldToCar) {
        continue;
      }

      if (ped.pause > 0) {
        ped.pause -= dt;
        continue;
      }

      ped.dist += ped.dir * ped.speed * dt;
      if (ped.dist >= ped.path.total || ped.dist <= 0) {
        ped.dist = Math.max(0, Math.min(ped.path.total, ped.dist));
        ped.dir = -ped.dir;
        ped.pause = 1.5 + Math.random() * 3.0;
      }

      const pos = samplePath(ped.path, ped.dist);
      ped.x = pos.x;
      ped.y = pos.y;
      ped.angle = ped.dir > 0 ? pos.angle : pos.angle + Math.PI;
      ped.walkPhase += dt * (ped.speed * 0.45);
    }
  }

  checkPedestrianCollision(v) {
    for (const ped of this.pedestrians) {
      const dist = Math.hypot(v.x - ped.x, v.y - ped.y);
      if (dist < 16.5) {
        return ped;
      }
    }
    return null;
  }

  render(map, vehicle, permitType, activeDestination, parkingProgress, eligibleStall) {
    const { ctx, canvas } = this;
    const width = canvas.width;
    const height = canvas.height;

    this.camera.x += (vehicle.x - this.camera.x) * 0.16;
    this.camera.y += (vehicle.y - this.camera.y) * 0.16;

    if (this.camera.mode === 'static') {
      this.camera.rotation = 0;
      this.camera.heading = null;
    } else {
      if (this.camera.heading === null) {
        this.camera.heading = vehicle.angle;
      } else {
        const headingDiff = Math.atan2(Math.sin(vehicle.angle - this.camera.heading), Math.cos(vehicle.angle - this.camera.heading));
        this.camera.heading += headingDiff * 0.045;
      }
      this.camera.rotation = -Math.PI / 2 - this.camera.heading;
    }
    this.camera.viewRadius = Math.hypot(width, height) / 2 / this.camera.zoom + 40;

    const shakeX = this.camera.shake > 0 ? (Math.random() - 0.5) * this.camera.shake : 0;
    const shakeY = this.camera.shake > 0 ? (Math.random() - 0.5) * this.camera.shake : 0;

    ctx.save();
    ctx.clearRect(0, 0, width, height);

    ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
    ctx.rotate(this.camera.rotation);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    this.renderConcept3DTiles(map, width, height);
    this.renderOneWayArrows();
    this.renderTireTracks();

    if (map && map.lots) {
      this.renderStallsAndParkedCars(map.lots, vehicle, permitType, activeDestination, eligibleStall);
    }

    this.renderTrafficCars();
    this.renderPedestrians();

    if (map && map.buildings) {
      this.renderLandmarkDepth(map.buildings, activeDestination);
    }

this.renderPlayerVehicle(vehicle, parkingProgress);
    if (!this.editorMode) {
      this.renderTreeCanopyLayer(map);
    }

    if (this.weather.raining) {
      // Storm overcast: darken the world in screen space, then light it back up with headlights
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(10, 18, 38, 0.42)';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      this.renderHeadlights(vehicle);
    }

    if (this.night && !this.editorMode) {
      this.renderNightDarkness(vehicle, width, height);
      this.renderHeadlights(vehicle);
    }

    if (map && map.buildings) {
      this.renderBuildingLabels(map.buildings, vehicle, activeDestination);
    }

    this.renderSparks();
    this.renderLeaves();

    ctx.restore();

    if (this.weather.raining) this.renderRain(width, height);
    this.renderMinimap(map, vehicle, activeDestination, width, height);

    if (this.editorMode && this.selectionBox) {
      const { x1, y1, x2, y2 } = this.selectionBox;
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      ctx.save();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
  }

  updateRain(dt, vehicle) {
    const w = this.weather;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const target = Math.round((width * height) / 4200);

    // Car motion pushes the rain toward the bottom of the (heading-up) screen
    const carPush = vehicle ? Math.max(0, vehicle.speed) * 1.4 : 0;

    while (w.drops.length < target) {
      w.drops.push({
        x: Math.random() * (width + 200) - 100,
        y: Math.random() * height,
        len: 10 + Math.random() * 18,
        speed: 700 + Math.random() * 500,
        alpha: 0.15 + Math.random() * 0.3
      });
    }
    if (w.drops.length > target) w.drops.length = target;

    for (const d of w.drops) {
      d.y += (d.speed + carPush) * dt;
      d.x -= d.speed * 0.18 * dt;
      if (d.y > height + 30 || d.x < -100) {
        d.y = -30 - Math.random() * 60;
        d.x = Math.random() * (width + 200);
      }
    }

    for (let i = 0; i < Math.round(60 * dt * 10); i++) {
      if (Math.random() < 0.5) {
        w.splashes.push({ x: Math.random() * width, y: Math.random() * height, r: 1, life: 0.35 });
      }
    }
    for (let i = w.splashes.length - 1; i >= 0; i--) {
      const sp = w.splashes[i];
      sp.r += 22 * dt;
      sp.life -= dt;
      if (sp.life <= 0) w.splashes.splice(i, 1);
    }

    w.lightning = Math.max(0, w.lightning - dt * 2.2);
    w.nextLightning -= dt;
    if (w.nextLightning <= 0) {
      w.lightning = 1;
      w.nextLightning = 10 + Math.random() * 14;
      if (this.onLightning) this.onLightning();
    }
  }

  // Night level: cover the world in darkness, then cut light holes for headlights,
  // a glow around the player, other cars' headlights and the lot street lamps.
  renderNightDarkness(v, width, height) {
    if (!this.darkCanvas) this.darkCanvas = document.createElement('canvas');
    const dark = this.darkCanvas;
    if (dark.width !== width || dark.height !== height) {
      dark.width = width;
      dark.height = height;
    }
    const d = dark.getContext('2d');
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, width, height);
    d.fillStyle = 'rgba(3, 6, 18, 0.93)';
    d.fillRect(0, 0, width, height);

    // Same world transform as the main canvas
    d.setTransform(this.ctx.getTransform());
    d.globalCompositeOperation = 'destination-out';

    const hole = (x, y, r, strength) => {
      const g = d.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      d.fillStyle = g;
      d.beginPath();
      d.arc(x, y, r, 0, Math.PI * 2);
      d.fill();
    };
    const cone = (x, y, angle, start, reach, spread, strength) => {
      d.save();
      d.translate(x, y);
      d.rotate(angle);
      const g = d.createRadialGradient(start, 0, 2, start, 0, reach);
      g.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
      g.addColorStop(0.6, `rgba(0, 0, 0, ${strength * 0.6})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      d.fillStyle = g;
      d.beginPath();
      d.moveTo(start, -4);
      d.lineTo(start + reach, -reach * spread);
      d.lineTo(start + reach, reach * spread);
      d.lineTo(start, 4);
      d.closePath();
      d.fill();
      d.restore();
    };

    const r = this.camera.viewRadius;
    for (const lamp of this.nightLamps || []) {
      if (Math.abs(lamp.x - this.camera.x) > r + 90 || Math.abs(lamp.y - this.camera.y) > r + 90) continue;
      hole(lamp.x, lamp.y, 85, 0.55);
    }
    for (const tc of this.trafficCars) {
      if (Math.abs(tc.x - this.camera.x) > r + 150 || Math.abs(tc.y - this.camera.y) > r + 150) continue;
      cone(tc.x, tc.y, (tc.heading * Math.PI) / 180, tc.length / 2, 120, 0.4, 0.75);
      hole(tc.x, tc.y, 20, 0.5);
    }
    hole(v.x, v.y, Math.max(v.length, 30) * 1.4, 0.95);
    cone(v.x, v.y, v.angle, v.length / 2, 230, 0.45, 1);

    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(dark, 0, 0);
    this.ctx.restore();
  }

  renderHeadlights(v) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);
    ctx.globalCompositeOperation = 'lighter';
    const reach = 170;
    const grad = ctx.createRadialGradient(14, 0, 4, 14, 0, reach);
    grad.addColorStop(0, 'rgba(255, 236, 180, 0.32)');
    grad.addColorStop(0.5, 'rgba(255, 236, 180, 0.12)');
    grad.addColorStop(1, 'rgba(255, 236, 180, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(14, -6);
    ctx.lineTo(14 + reach, -reach * 0.42);
    ctx.lineTo(14 + reach, reach * 0.42);
    ctx.lineTo(14, 6);
    ctx.closePath();
    ctx.fill();

    // Red tail-light glow on the wet road
    const tail = ctx.createRadialGradient(-16, 0, 1, -16, 0, 26);
    tail.addColorStop(0, v.isBraking ? 'rgba(255, 40, 40, 0.45)' : 'rgba(255, 40, 40, 0.18)');
    tail.addColorStop(1, 'rgba(255, 40, 40, 0)');
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.arc(-16, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  renderRain(width, height) {
    const ctx = this.ctx;
    const w = this.weather;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.2;
    for (const d of w.drops) {
      ctx.strokeStyle = `rgba(190, 210, 240, ${d.alpha})`;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.len * 0.18, d.y - d.len);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    for (const sp of w.splashes) {
      ctx.strokeStyle = `rgba(200, 220, 255, ${(sp.life / 0.35) * 0.35})`;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (w.lightning > 0) {
      // Double-flicker flash
      const flicker = w.lightning > 0.7 || (w.lightning > 0.35 && w.lightning < 0.5) ? w.lightning : w.lightning * 0.3;
      ctx.fillStyle = `rgba(230, 236, 255, ${flicker * 0.55})`;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  renderMinimap(map, vehicle, activeDestination, width, height) {
    if (!map) return;
    const ctx = this.ctx;
    const R = Math.round(Math.min(95, width * 0.11, height * 0.15));
    if (R < 50) return;
    const cx = width - 16 - R;
    const cy = height / 2 - 20;
    const range = 1700; // world px from car to minimap rim
    const scale = R / range;
    const originX = map.tile_origin_x || 130375;
    const originY = map.tile_origin_y || 215420;

    const destBldg = activeDestination && map.buildings
      ? map.buildings.find(b => b.id === activeDestination.building_id)
      : null;
    const targetLotIds = new Set(activeDestination?.target_lot_ids || []);

    ctx.save();
    // Frame
    ctx.beginPath();
    ctx.arc(cx, cy, R + 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 199, 44, 0.75)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // World layer, rotated to match the heading-up camera
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.camera.rotation);
    ctx.scale(scale, scale);
    ctx.translate(-vehicle.x, -vehicle.y);

    ctx.fillStyle = COLORS.grassFallback;
    ctx.fillRect(vehicle.x - range * 1.5, vehicle.y - range * 1.5, range * 3, range * 3);

    const minTx = Math.floor(((vehicle.x - range * 1.5) / 512 + originX) / 4);
    const maxTx = Math.floor(((vehicle.x + range * 1.5) / 512 + originX) / 4);
    const minTy = Math.floor(((vehicle.y - range * 1.5) / 512 + originY) / 4);
    const maxTy = Math.floor(((vehicle.y + range * 1.5) / 512 + originY) / 4);
    ctx.globalAlpha = 0.8;
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        const entry = this.getOrLoadZ17Tile(tx, ty);
        if (entry && entry.loaded) {
          ctx.drawImage(entry.img, (tx * 4 - originX) * 512, (ty * 4 - originY) * 512, 2048, 2048);
        }
      }
    }
    ctx.globalAlpha = 1;

    // Target lots
    if (map.lots && targetLotIds.size) {
      const pulse = 0.35 + 0.2 * Math.sin(performance.now() / 300);
      ctx.fillStyle = `rgba(16, 185, 129, ${pulse})`;
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.95)';
      ctx.lineWidth = 3 / scale;
      for (const lot of map.lots) {
        if (!targetLotIds.has(lot.id) || !lot.polygon) continue;
        ctx.beginPath();
        lot.polygon.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Destination building
    if (destBldg) {
      const [bx, by, bw, bh] = destBldg.rect;
      ctx.fillStyle = '#FFC72C';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / scale;
      ctx.strokeRect(bx, by, bw, bh);
    }

    // Traffic & pedestrians
    ctx.fillStyle = '#ef4444';
    for (const tc of this.trafficCars) {
      ctx.beginPath();
      ctx.arc(tc.x, tc.y, 3.2 / scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f8fafc';
    for (const ped of this.pedestrians) {
      ctx.beginPath();
      ctx.arc(ped.x, ped.y, 1.8 / scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player arrow
    ctx.save();
    ctx.translate(vehicle.x, vehicle.y);
    ctx.rotate(vehicle.angle);
    ctx.scale(1 / scale, 1 / scale);
    ctx.fillStyle = '#FFC72C';
    ctx.strokeStyle = '#00573D';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-6, -5.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // world layer
    ctx.restore(); // clip

    // Off-screen destination: gold pip on the rim pointing toward it
    if (destBldg) {
      const bx = destBldg.rect[0] + destBldg.rect[2] / 2;
      const by = destBldg.rect[1] + destBldg.rect[3] / 2;
      const dist = Math.hypot(bx - vehicle.x, by - vehicle.y);
      if (dist * scale > R - 6) {
        const a = Math.atan2(by - vehicle.y, bx - vehicle.x) + this.camera.rotation;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * (R - 2), cy + Math.sin(a) * (R - 2));
        ctx.rotate(a);
        ctx.fillStyle = '#FFC72C';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // North marker
    const na = -Math.PI / 2 + this.camera.rotation;
    ctx.save();
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const nx = cx + Math.cos(na) * (R + 4);
    const ny = cy + Math.sin(na) * (R + 4);
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFC72C';
    ctx.fillText('N', nx, ny + 0.5);

    ctx.font = 'bold 10px sans-serif';
    ctx.fillStyle = 'rgba(255, 199, 44, 0.9)';
    ctx.fillText('CAMPUS RADAR', cx, cy + R + 16);
    ctx.restore();
  }

  renderConcept3DTiles(map, viewWidth, viewHeight) {
    const ctx = this.ctx;
    const originX = map?.tile_origin_x || 130375;
    const originY = map?.tile_origin_y || 215420;
    const worldW = map?.width || 12288;
    const worldH = map?.height || 15872;

    ctx.fillStyle = COLORS.grassFallback;
    ctx.fillRect(-512, -512, worldW + 1024, worldH + 1024);

    const halfW = this.camera.viewRadius + 512;
    const halfH = this.camera.viewRadius + 512;

    const minWx = this.camera.x - halfW;
    const maxWx = this.camera.x + halfW;
    const minWy = this.camera.y - halfH;
    const maxWy = this.camera.y + halfH;

    const minTx17 = Math.floor((minWx / 512 + originX) / 4);
    const maxTx17 = Math.floor((maxWx / 512 + originX) / 4);
    const minTy17 = Math.floor((minWy / 512 + originY) / 4);
    const maxTy17 = Math.floor((maxWy / 512 + originY) / 4);

    for (let tx17 = minTx17; tx17 <= maxTx17; tx17++) {
      for (let ty17 = minTy17; ty17 <= maxTy17; ty17++) {
        const entry = this.getOrLoadZ17Tile(tx17, ty17);
        if (entry && entry.loaded) {
          const drawX = (tx17 * 4 - originX) * 512;
          const drawY = (ty17 * 4 - originY) * 512;
          ctx.drawImage(entry.img, drawX, drawY, 2048, 2048);
        }
      }
    }

    const minTx19 = Math.max(originX, Math.floor(minWx / 512) + originX);
    const maxTx19 = Math.min(originX + 24, Math.floor(maxWx / 512) + originX);
    const minTy19 = Math.max(originY, Math.floor(minWy / 512) + originY);
    const maxTy19 = Math.min(originY + 31, Math.floor(maxWy / 512) + originY);

    for (let tx = minTx19; tx <= maxTx19; tx++) {
      for (let ty = minTy19; ty <= maxTy19; ty++) {
        const entry = this.getOrLoadZ19Tile(tx, ty);
        if (entry && entry.loaded) {
          const drawX = (tx - originX) * 512;
          const drawY = (ty - originY) * 512;
          ctx.drawImage(entry.img, drawX, drawY, 512, 512);
        }
      }
    }

    if (this.showDebugOverlay) {
      for (let tx17 = minTx17; tx17 <= maxTx17; tx17++) {
        for (let ty17 = minTy17; ty17 <= maxTy17; ty17++) {
          const colTile = this.getOrLoadZ17CollisionTile(tx17, ty17);
          if (colTile && colTile.loaded && colTile.ctx) {
            const drawX = (tx17 * 4 - originX) * 512;
            const drawY = (ty17 * 4 - originY) * 512;

            ctx.save();
            ctx.globalAlpha = 0.45;
            ctx.drawImage(colTile.ctx.canvas, drawX, drawY, 2048, 2048);
            ctx.restore();
          }
        }
      }
    }
  }

  renderTireTracks() {
    const ctx = this.ctx;
    ctx.save();
    for (const t of this.tireTracks) {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.angle);
      ctx.fillStyle = `rgba(15, 23, 42, ${t.opacity})`;
      ctx.fillRect(-8, -5.5, 6, 2);
      ctx.fillRect(-8, 3.5, 6, 2);
      ctx.restore();
      t.opacity = Math.max(0, t.opacity - 0.0008);
    }
    ctx.restore();
  }

  renderStallsAndParkedCars(lots, vehicle, permitType, activeDestination, eligibleStall) {
    const ctx = this.ctx;
    const targetLotIds = new Set(activeDestination?.target_lot_ids || []);

    for (const lot of lots) {
      if (!lot.stalls) continue;
      const isTargetLot = targetLotIds.size === 0 || targetLotIds.has(lot.id);

      for (const stall of lot.stalls) {
        const cx = stall.x;
        const cy = stall.y;

        if (Math.abs(cx - this.camera.x) > this.camera.viewRadius || Math.abs(cy - this.camera.y) > this.camera.viewRadius) {
          continue;
        }

        const isOccupied = !this.editorMode && this.occupiedStallIds.has(stall.id);
        if (isOccupied) continue;

        const dist = Math.hypot(vehicle.x - cx, vehicle.y - cy);
        const isSelectedInEditor = this.editorMode && (this.selectedStallIds.has(stall.id) || this.selectedStallId === stall.id);
        const isEligibleTarget = eligibleStall && eligibleStall.id === stall.id;
        const isLegal = this.editorMode ? true : this.checkPermitAllowance(permitType, stall.stall_type);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(((stall.angle || 0) * Math.PI) / 180);

        const halfL = stall.height / 2;
        const halfW = stall.width / 2;

        const sType = (stall.stall_type || 'commuter').toLowerCase();
        const stallColor = PERMIT_COLORS[sType] || '#e3e12c';

        if (isLegal) {
          const strokeColor = isSelectedInEditor
            ? '#22D3EE'
            : (isEligibleTarget
              ? '#FFC72C'
              : (isTargetLot ? stallColor : `${stallColor}CC`));
          const fillColor = isSelectedInEditor
            ? 'rgba(34, 211, 238, 0.35)'
            : (isEligibleTarget
              ? 'rgba(255, 199, 44, 0.38)'
              : (isTargetLot ? `${stallColor}28` : `${stallColor}18`));

          ctx.fillStyle = fillColor;
          ctx.fillRect(-halfL, -halfW, stall.height, stall.width);

          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isSelectedInEditor ? 3.2 : (isEligibleTarget ? 2.8 : 1.6);
          ctx.strokeRect(-halfL, -halfW, stall.height, stall.width);

          if (this.editorMode || dist < 220 || isEligibleTarget) {
            const rule = this.getStallParkingRule(stall);
            if (rule && rule.requiredAngleRad !== null) {
              const relAngle = rule.requiredAngleRad - (((stall.angle || 0) * Math.PI) / 180);
              ctx.save();
              ctx.rotate(relAngle);
              ctx.strokeStyle = isSelectedInEditor ? '#22D3EE' : (isEligibleTarget ? '#FFC72C' : stallColor);
              ctx.lineWidth = isSelectedInEditor ? 2.6 : 1.8;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.beginPath();
              ctx.moveTo(-5, -4.5);
              ctx.lineTo(4.5, 0);
              ctx.lineTo(-5, 4.5);
              ctx.stroke();
              ctx.restore();
            } else {
              ctx.fillStyle = isSelectedInEditor ? '#22D3EE' : (isEligibleTarget ? '#FFC72C' : stallColor);
              ctx.beginPath();
              ctx.arc(0, 0, 3.0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else {
          ctx.fillStyle = `${stallColor}1F`;
          ctx.fillRect(-halfL, -halfW, stall.height, stall.width);

          ctx.strokeStyle = `${stallColor}B8`;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(-halfL, -halfW, stall.height, stall.width);

          const rule = dist < 220 ? this.getStallParkingRule(stall) : null;
          if (rule && rule.requiredAngleRad !== null) {
            const relAngle = rule.requiredAngleRad - (((stall.angle || 0) * Math.PI) / 180);
            ctx.save();
            ctx.rotate(relAngle);
            ctx.strokeStyle = `${stallColor}CC`;
            ctx.lineWidth = 1.5;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(-4, -3.5);
            ctx.lineTo(3.5, 0);
            ctx.lineTo(-4, 3.5);
            ctx.stroke();
            ctx.restore();
          } else {
            ctx.fillStyle = stallColor;
            ctx.beginPath();
            ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.restore();
      }
    }

    if (this.editorMode) return;

    for (const pc of this.occupiedStalls) {
      if (Math.abs(pc.cx - this.camera.x) > this.camera.viewRadius || Math.abs(pc.cy - this.camera.y) > this.camera.viewRadius) {
        continue;
      }
      ctx.save();
      ctx.translate(pc.cx, pc.cy);
      ctx.rotate(pc.angleRad);
      if (pc.isTent) {
        this.drawTailgateTent(ctx, pc.length, pc.width, pc.color);
        ctx.restore();
        continue;
      }
      const isFlashing = this.flashingCarId === pc.id && Math.floor(this.flashTimer * 12) % 2 === 0;
      this.drawParkedCar(ctx, pc.length, pc.width, pc.color, isFlashing, pc.npcVehicleId);
      ctx.restore();
    }
  }

  checkPermitAllowance(permit, stallType) {
    if (!permit) return false;
    const p = permit.toLowerCase();
    const s = (stallType || 'commuter').toLowerCase();
    if (p === 'faculty') return true;
    if (p === 'upperclass' && (s === 'upperclass' || s === 'freshman' || s === 'commuter' || s === 'visitor')) return true;
    if (p === 'freshman' && (s === 'freshman' || s === 'commuter' || s === 'visitor')) return true;
    if (p === 'resident' && (s === 'resident' || s === 'visitor')) return true;
    return p === s;
  }

  // Game Day pop-up canopy tent (top-down), striped in SELU green & gold
  drawTailgateTent(ctx, length, width, color) {
    const s = Math.max(length, width) * 0.85;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-s / 2 + 2, -s / 2 + 2, s, s);
    const useGold = color.charCodeAt(1) % 2 === 0;
    ctx.fillStyle = useGold ? '#FFC72C' : '#00573D';
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = useGold ? '#00573D' : '#FFC72C';
    ctx.beginPath();
    ctx.moveTo(-s / 2, -s / 2);
    ctx.lineTo(0, 0);
    ctx.lineTo(s / 2, -s / 2);
    ctx.closePath();
    ctx.moveTo(-s / 2, s / 2);
    ctx.lineTo(0, 0);
    ctx.lineTo(s / 2, s / 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-s / 2, -s / 2, s, s);
  }

  drawParkedCar(ctx, length, width, color, flashHazards = false, npcVehicleId = 'lion_cruiser') {
    const npcSpec = getVehicleById(npcVehicleId);
    const npcLoadout = { vehicleId: npcSpec.id, paintId: 'custom', customHex: color, decalId: 'none', underglowId: 'none' };
    const sprite = getVehicleTopDownSprite(npcSpec, npcLoadout);

    if (sprite) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.roundRect(-length / 2 + 2, -width / 2 + 2, length, width, 3.5);
      ctx.fill();
      ctx.drawImage(sprite, -length / 2 - 2, -width / 2 - 2, length + 4, width + 4);
    } else {
      drawProceduralVehicle(ctx, npcSpec, npcLoadout, { length, width, steerAngle: 0, isBraking: false, gear: 'D' });
    }

    if (flashHazards) {
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(length / 2 - 2.5, -width / 2 + 1, 2.5, 3);
      ctx.fillRect(length / 2 - 2.5, width / 2 - 4, 2.5, 3);
      ctx.fillRect(-length / 2, -width / 2 + 1, 2.5, 3);
      ctx.fillRect(-length / 2, width / 2 - 4, 2.5, 3);
    }
  }

  renderTrafficCars() {
    const ctx = this.ctx;
    for (const tc of this.trafficCars) {
      if (Math.abs(tc.x - this.camera.x) > this.camera.viewRadius || Math.abs(tc.y - this.camera.y) > this.camera.viewRadius) {
        continue;
      }
      ctx.save();
      ctx.translate(tc.x, tc.y);
      ctx.rotate((tc.heading * Math.PI) / 180);

      const beamGrad = ctx.createRadialGradient(tc.length / 2, 0, 4, tc.length / 2 + 50, 0, 55);
      beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.16)');
      beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(tc.length / 2, -tc.width / 2);
      ctx.lineTo(tc.length / 2 + 50, -tc.width * 1.5);
      ctx.lineTo(tc.length / 2 + 50, tc.width * 1.5);
      ctx.lineTo(tc.length / 2, tc.width / 2);
      ctx.closePath();
      ctx.fill();

      const npcSpec = getVehicleById(tc.npcVehicleId || 'lion_cruiser');
      const npcLoadout = { vehicleId: npcSpec.id, paintId: 'custom', customHex: tc.color, decalId: 'none', underglowId: 'none' };
      const sprite = getVehicleTopDownSprite(npcSpec, npcLoadout);

      if (sprite) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
        ctx.beginPath();
        ctx.roundRect(-tc.length / 2 + 2, -tc.width / 2 + 2, tc.length, tc.width, 3.5);
        ctx.fill();
        ctx.drawImage(sprite, -tc.length / 2 - 2, -tc.width / 2 - 2, tc.length + 4, tc.width + 4);
        if (tc.isBraking) {
          ctx.fillStyle = '#ff1a1a';
          ctx.fillRect(-tc.length / 2 - 0.8, -tc.width / 2 + 1.2, 2.2, 3.2);
          ctx.fillRect(-tc.length / 2 - 0.8, tc.width / 2 - 4.4, 2.2, 3.2);
        }
      } else {
        drawProceduralVehicle(ctx, npcSpec, npcLoadout, {
          length: tc.length,
          width: tc.width,
          steerAngle: 0,
          isBraking: tc.isBraking,
          gear: 'D'
        });
      }

      ctx.restore();
    }
  }

  renderPedestrians() {
    const ctx = this.ctx;
    for (const ped of this.pedestrians) {
      if (Math.abs(ped.x - this.camera.x) > this.camera.viewRadius || Math.abs(ped.y - this.camera.y) > this.camera.viewRadius) {
        continue;
      }
      ctx.save();
      ctx.translate(ped.x, ped.y);
      ctx.rotate(ped.angle);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 4.5, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const swing = Math.sin(ped.walkPhase) * 2.8;

      ctx.fillStyle = ped.pantsColor;
      ctx.fillRect(-2 + swing, -3.2, 3.8, 2);
      ctx.fillRect(-2 - swing, 1.2, 3.8, 2);

      ctx.fillStyle = ped.shirtColor;
      ctx.beginPath();
      ctx.roundRect(-2.8, -3.8, 5.6, 7.6, 2);
      ctx.fill();

      ctx.fillStyle = ped.backpackColor;
      ctx.beginPath();
      ctx.roundRect(-4.8, -2.5, 2.6, 5.0, 1.2);
      ctx.fill();

      ctx.fillStyle = ped.skinColor;
      ctx.beginPath();
      ctx.arc(0.5, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = ped.hairColor;
      ctx.beginPath();
      ctx.arc(-0.2, 0, 2.4, Math.PI * 0.4, Math.PI * 1.6);
      ctx.fill();

      if (ped.isYielding) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, -6.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 3.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', 0, -6.5);
      }

      ctx.restore();
    }
  }

  renderBuildingLabels(buildings, vehicle, activeDestination) {
    const ctx = this.ctx;
    for (const b of buildings) {
      const [x, y, w, h] = b.rect;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const isTarget = activeDestination && activeDestination.building_id === b.id;
      const dist = Math.hypot(cx - vehicle.x, cy - vehicle.y);

      if (!isTarget && dist > 600) continue;

      ctx.save();
      // Keep labels upright on screen regardless of camera rotation
      ctx.translate(cx, cy);
      ctx.rotate(-this.camera.rotation);
      ctx.translate(-cx, -cy);

      if (isTarget) {
        const pulse = (Math.sin(Date.now() / 220) + 1) / 2;
        ctx.strokeStyle = COLORS.seluGold;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 24 + pulse * 14, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(0, 87, 61, 0.92)';
        ctx.strokeStyle = COLORS.seluGold;
        ctx.lineWidth = 1.5;
        const labelText = `★ ${b.label || b.name}`;
        ctx.font = '700 10px Chakra Petch, sans-serif';
        const tw = ctx.measureText(labelText).width + 14;
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, cy - 11, tw, 22, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = COLORS.seluGold;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, cx, cy);
      } else {
        ctx.font = '600 8.5px Inter, sans-serif';
        const labelText = b.label || b.name;
        const tw = ctx.measureText(labelText).width + 10;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, cy - 8, tw, 16, 4);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, cx, cy);
      }
      ctx.restore();
    }
  }

  renderLandmarkDepth(buildings, activeDestination) {
    const ctx = this.ctx;
    for (const b of buildings) {
      const isTarget = activeDestination && activeDestination.building_id === b.id;
      if (!isTarget && !LANDMARK_IDS.has(b.id)) continue;
      const [x, y, w, h] = b.rect;
      const cx = x + w / 2;
      const cy = y + h / 2;
      if (Math.abs(cx - this.camera.x) > this.camera.viewRadius + Math.max(w, h) ||
          Math.abs(cy - this.camera.y) > this.camera.viewRadius + Math.max(w, h)) {
        continue;
      }

      // Subtle 2.5D parallax roof lift & ground shadow anchored to camera center
      const dx = (cx - this.camera.x) * 0.032;
      const dy = (cy - this.camera.y) * 0.032;
      const liftX = Math.max(-14, Math.min(14, dx));
      const liftY = Math.max(-14, Math.min(14, dy));

      ctx.save();
      // Ground ambient shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
      ctx.fillRect(x + 7, y + 7, w, h);

      // Subtle extruded rim highlight
      ctx.strokeStyle = isTarget ? 'rgba(255, 199, 44, 0.72)' : 'rgba(226, 232, 240, 0.28)';
      ctx.lineWidth = isTarget ? 2.2 : 1.2;
      ctx.fillStyle = isTarget ? 'rgba(0, 87, 61, 0.14)' : 'rgba(15, 23, 42, 0.08)';
      ctx.fillRect(x + liftX, y + liftY, w, h);
      ctx.strokeRect(x + liftX, y + liftY, w, h);
      ctx.restore();
    }
  }

  render25DTreeCanopies(vehicle) {
    if (!this.treeGrid || this.treeGrid.size === 0) return;
    const ctx = this.ctx;
    const r = this.camera.viewRadius + 64;
    const minGx = Math.floor((this.camera.x - r) / 128);
    const maxGx = Math.floor((this.camera.x + r) / 128);
    const minGy = Math.floor((this.camera.y - r) / 128);
    const maxGy = Math.floor((this.camera.y + r) / 128);

    ctx.save();
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gy = minGy; gy <= maxGy; gy++) {
        const bucket = this.treeGrid.get(`${gx}_${gy}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const t = bucket[i];
          // Sample sparse canopies so dense tree grids stay crisp & fast at 60 FPS
          const hash = Math.abs(Math.floor(t.x * 73 + t.y * 137));
          if (hash % 5 !== 0) continue;

          const distCam = Math.hypot(t.x - this.camera.x, t.y - this.camera.y);
          if (distCam > r) continue;

          const canopyRadius = 12 + (hash % 9);
          // 2.5D height parallax: canopies shift outward from camera center
          const px = Math.max(-12, Math.min(12, (t.x - this.camera.x) * 0.045));
          const py = Math.max(-12, Math.min(12, (t.y - this.camera.y) * 0.045));
          const drawX = t.x + px;
          const drawY = t.y + py;

          // Fade canopy softly if the player drives directly underneath
          const distPlayer = vehicle ? Math.hypot(t.x - vehicle.x, t.y - vehicle.y) : 999;
          ctx.globalAlpha = distPlayer < canopyRadius + 16 ? 0.42 : 0.84;

          const sprite = getTreeCanopySprite(hash);
          if (sprite) {
            const size = canopyRadius * 2.5;
            ctx.drawImage(sprite, drawX - size / 2, drawY - size / 2, size, size);
          } else {
            // Stylized miniature Louisiana live oak fallback
            ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
            ctx.beginPath();
            ctx.arc(t.x + 3.5, t.y + 3.5, canopyRadius * 0.92, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = hash % 2 === 0 ? '#2f6f3e' : '#3a7d44';
            ctx.beginPath();
            ctx.arc(drawX, drawY, canopyRadius, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#4d9a54';
            ctx.beginPath();
            ctx.arc(drawX - canopyRadius * 0.22, drawY - canopyRadius * 0.22, canopyRadius * 0.62, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    ctx.restore();
  }

  renderPlayerVehicle(v, parkingProgress) {
    const ctx = this.ctx;
    const spec = getVehicleById(this.playerLoadout?.vehicleId || v.vehicleId);
    const loadout = this.playerLoadout || DEFAULT_LOADOUT;
    const nowMs = performance.now();

    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    // Headlight beam cone
    const beamGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 95);
    beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.28)');
    beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(v.length / 2, -v.width / 2);
    ctx.lineTo(v.length / 2 + 85, -v.width * 1.9);
    ctx.lineTo(v.length / 2 + 85, v.width * 1.9);
    ctx.lineTo(v.length / 2, v.width / 2);
    ctx.closePath();
    ctx.fill();

    // Optional neon underglow
    drawVehicleUnderglow(ctx, v.length, v.width, loadout);

    const sprite = getVehicleTopDownSprite(spec, loadout);
    if (sprite) {
      // Soft ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.roundRect(-v.length / 2 + 2.4, -v.width / 2 + 2.4, v.length, v.width, 4);
      ctx.fill();

      // Locally generated top-down sprite (already facing +X / right)
      ctx.drawImage(sprite, -v.length / 2 - 2.5, -v.width / 2 - 2.5, v.length + 5, v.width + 5);

      // Stripes/decals & flashing UPD lightbar overlay on top of sprite
      drawVehicleDecals(ctx, v.length, v.width, loadout);
      if (spec.hasLightbar) {
        drawLightbar(ctx, v.length * 0.02, v.width, nowMs);
      }

      // Brake / reverse tail light glow
      if (v.isBraking) {
        ctx.fillStyle = '#ff1a1a';
        ctx.fillRect(-v.length / 2 - 0.8, -v.width / 2 + 1.5, 2, 3.2);
        ctx.fillRect(-v.length / 2 - 0.8, v.width / 2 - 4.7, 2, 3.2);
      } else if (v.gear === 'R') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-v.length / 2 - 0.8, -v.width / 2 + 1.5, 2, 3.2);
        ctx.fillRect(-v.length / 2 - 0.8, v.width / 2 - 4.7, 2, 3.2);
      }
    } else {
      drawProceduralVehicle(ctx, spec, loadout, {
        length: v.length,
        width: v.width,
        steerAngle: v.steerAngle,
        isBraking: v.isBraking,
        gear: v.gear,
        nowMs
      });
    }

    if (parkingProgress > 0) {
      ctx.save();
      ctx.rotate(-v.angle - this.camera.rotation);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = COLORS.seluGold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 20, -Math.PI / 2, -Math.PI / 2 + parkingProgress * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  renderSparks() {
    const ctx = this.ctx;
    const spec = getVehicleById(this.playerLoadout?.vehicleId);
    const sparkColor = spec?.blueSparks ? '#38BDF8' : '#FFC72C';
    ctx.save();
    for (const sp of this.sparks) {
      ctx.fillStyle = sparkColor;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderLeaves() {
    const ctx = this.ctx;
    ctx.save();
    for (const lf of this.leaves) {
      ctx.fillStyle = lf.color;
      ctx.beginPath();
      ctx.arc(lf.x, lf.y, lf.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
