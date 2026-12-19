// The Cinder Isles: a deterministic heightfield of volcanic islands in a warm sea.
// World units are metres. x grows east, z grows north, y is altitude above the sea.

const ISLANDS = [
  { x: 0, z: 0, r: 1500, h: 210, name: "Ember Isle" },
  { x: -2600, z: 1900, r: 1050, h: 330, name: "Kettle Peak" },
  { x: 2400, z: 2600, r: 1200, h: 260, name: "Gullhaven" },
  { x: 3300, z: -1500, r: 900, h: 190, name: "Salt Cay" },
  { x: -3100, z: -2100, r: 1150, h: 240, name: "Widow's Rest" },
  { x: 300, z: 4300, r: 800, h: 150, name: "Far Lantern" },
  { x: -800, z: -4200, r: 950, h: 175, name: "Low Ember" },
];

// The home strip: a flat runway carved into Ember Isle, heading north (090 -> 360 run).
export const RUNWAY = { x: 0, z0: -620, z1: 620, halfWidth: 26, elevation: 64 };

// Ring gates for sortie 1, in flying order. y is the ring centre altitude.
export const RINGS = [
  { x: 0, y: 300, z: 1500, r: 95 },
  { x: -1300, y: 430, z: 2300, r: 90 },
  { x: -2600, y: 560, z: 1900, r: 90 },
  { x: -900, y: 380, z: 3400, r: 85 },
  { x: 1100, y: 460, z: 3600, r: 85 },
  { x: 2400, y: 420, z: 2600, r: 90 },
  { x: 2100, y: 320, z: 900, r: 95 },
  { x: 700, y: 260, z: -300, r: 100 },
];

// Cargo target for sortie 2: the lighthouse clearing on Salt Cay.
export const DROP_ZONE = { x: 3300, z: -1500, r: 190 };
// Rescue pickup for sortie 3: a beach flat on Widow's Rest.
export const RESCUE = { x: -3100, z: -2100, r: 260, elevation: 38 };

function hashNoise(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hashNoise(ix, iz), b = hashNoise(ix + 1, iz);
  const c = hashNoise(ix, iz + 1), d = hashNoise(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

// Terrain height at a point. Sea floor sits below zero; the sea surface is y = 0.
export function terrainHeight(x, z) {
  let h = -26;
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d2 = (dx * dx + dz * dz) / (isle.r * isle.r);
    if (d2 < 4) h += isle.h * Math.exp(-d2 * 1.55);
  }
  if (h > -8) {
    h += (smoothNoise(x, z, 520) - 0.5) * 74;
    h += (smoothNoise(x, z, 170) - 0.5) * 26;
    h += (smoothNoise(x, z, 55) - 0.5) * 7;
  }
  // Flatten the home strip and its apron so landings read fairly.
  const stripDx = Math.abs(x - RUNWAY.x);
  const stripDz = Math.max(RUNWAY.z0 - 260 - z, z - RUNWAY.z1 - 260, 0);
  const stripD = Math.hypot(Math.max(stripDx - 130, 0), stripDz);
  if (stripD < 420) {
    const t = stripD / 420;
    const blend = t * t * (3 - 2 * t);
    h = RUNWAY.elevation + (h - RUNWAY.elevation) * blend;
  }
  // Flatten the rescue beach.
  const rd = Math.hypot(x - RESCUE.x, z - RESCUE.z);
  if (rd < 520) {
    const t = Math.max(0, (rd - RESCUE.r) / 260);
    const blend = Math.min(1, t * t * (3 - 2 * t));
    h = RESCUE.elevation + (h - RESCUE.elevation) * blend;
  }
  return h;
}

export function islandAt(x, z) {
  let best = null, bestD = Infinity;
  for (const isle of ISLANDS) {
    const d = Math.hypot(x - isle.x, z - isle.z);
    if (d < bestD) { bestD = d; best = isle; }
  }
  return bestD < best.r * 1.15 ? best.name : "open sea";
}

// Scattered palms and pines, placed once from a fixed seed so every run matches.
export const TREES = (() => {
  const trees = [];
  let seed = 987654321;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  for (const isle of ISLANDS) {
    for (let i = 0; i < 150; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * isle.r * 0.92;
      const x = isle.x + Math.cos(a) * d;
      const z = isle.z + Math.sin(a) * d;
      if (Math.abs(x) < 190 && z > RUNWAY.z0 - 320 && z < RUNWAY.z1 + 320) continue;
      const h = terrainHeight(x, z);
      if (h > 6 && h < 190) trees.push({ x, z, h, s: 0.8 + rand() * 0.9, palm: h < 46 });
    }
  }
  return trees;
})();

// Drifting cloud puffs at cruising altitude.
export const CLOUDS = (() => {
  const clouds = [];
  let seed = 13579;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return (seed >>> 0) / 4294967296;
  };
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rand() - 0.5) * 11000, z: (rand() - 0.5) * 11000,
      y: 620 + rand() * 420, s: 260 + rand() * 520, drift: 2 + rand() * 4,
    });
  }
  return clouds;
})();
