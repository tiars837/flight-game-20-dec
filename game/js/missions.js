// Three sorties, each with a different job and a way to fail it.

import { RINGS, DROP_ZONE, RESCUE } from "./terrain.js";

export const SORTIES = [
  {
    id: 1, name: "Ring Run", kind: "rings",
    brief: "Thread all 8 ember rings in order, then land back on the home strip.",
    wind: { x: 1.5, z: -0.8 }, fuel: 100,
  },
  {
    id: 2, name: "Crate for Salt Cay", kind: "drop",
    brief: "Carry the crate to Salt Cay and drop it (Space) inside the marked clearing, then come home.",
    wind: { x: -3.2, z: 1.6 }, fuel: 92,
  },
  {
    id: 3, name: "Widow's Rest Rescue", kind: "rescue",
    brief: "Land on the beach flat at Widow's Rest, stop to pick up the keeper, then fly home.",
    wind: { x: 2.6, z: 2.8 }, fuel: 96,
  },
];

export function newMission(sortie) {
  return {
    sortie, phase: "outbound", ringIndex: 0, ringsHit: 0,
    crate: sortie.kind === "drop" ? "aboard" : "none",
    cratePos: null, passenger: false, done: false, failed: "",
    time: 0, score: 0, message: sortie.brief, messageUntil: 9,
  };
}

// The point the pilot should fly to next, for the HUD marker and minimap.
export function nextTarget(m) {
  if (m.phase === "home") return { x: 0, y: 64, z: 0, label: "HOME STRIP" };
  if (m.sortie.kind === "rings") {
    const r = RINGS[m.ringIndex];
    return r ? { x: r.x, y: r.y, z: r.z, label: `RING ${m.ringIndex + 1}/${RINGS.length}` } : null;
  }
  if (m.sortie.kind === "drop") return { x: DROP_ZONE.x, y: 120, z: DROP_ZONE.z, label: "DROP ZONE" };
  return { x: RESCUE.x, y: RESCUE.elevation, z: RESCUE.z, label: "RESCUE BEACH" };
}

// Advance the mission. prev is the aircraft position before this step.
export function stepMission(m, p, prev, events, dt) {
  m.time += dt;
  if (m.done) return;

  if (m.sortie.kind === "rings" && m.phase === "outbound") {
    const r = RINGS[m.ringIndex];
    if (r && crossedRing(prev, p, r)) {
      m.ringsHit += 1;
      m.ringIndex += 1;
      m.score += 250;
      events.push("ring");
      if (m.ringIndex >= RINGS.length) {
        m.phase = "home";
        say(m, "All rings threaded. Bring her home to the strip.");
      } else {
        say(m, `Ring ${m.ringsHit} of ${RINGS.length}. Next ring marked.`);
      }
    }
  }

  if (m.crate === "falling" && m.cratePos) {
    const c = m.cratePos;
    c.vy -= 9.81 * dt * 0.55; // parachute drag
    c.vy = Math.max(c.vy, -7);
    const dragK = Math.exp(-dt * 0.6); // canopy kills forward speed too
    c.vx *= dragK; c.vz *= dragK;
    c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
    if (c.y <= Math.max(0, c.groundY)) {
      const d = Math.hypot(c.x - DROP_ZONE.x, c.z - DROP_ZONE.z);
      if (d < DROP_ZONE.r) {
        m.crate = "delivered";
        m.phase = "home";
        m.score += 900 - Math.round(d);
        events.push("crate-delivered");
        say(m, "Crate down in the clearing. Salt Cay sends thanks — head home.");
      } else {
        m.crate = "lost";
        m.failed = "The crate came down outside the clearing.";
        m.done = true;
        events.push("crate-lost");
      }
    }
  }

  if (m.sortie.kind === "rescue" && m.phase === "outbound" && !p.airborne && p.landed) {
    const d = Math.hypot(p.x - RESCUE.x, p.z - RESCUE.z);
    const speedKt = p.speed / 0.514444;
    if (d < RESCUE.r && speedKt < 3) {
      m.passenger = true;
      m.phase = "home";
      m.score += 800;
      events.push("passenger");
      say(m, "Keeper aboard, lantern and all. Take off and fly home.");
    }
  }

  if (events.includes("landed-runway") && m.phase === "home") {
    // Completion is judged once she has rolled to a stop on the strip.
    m.phase = "rollout";
  }
  if (m.phase === "rollout" && !p.airborne && p.speed / 0.514444 < 3) {
    m.done = true;
    m.score += Math.round(p.fuel * 4 + p.hull * 3);
    events.push("sortie-complete");
  }
  if (p.crashed && !m.done) {
    m.done = true;
    m.failed = p.hull <= 0 ? "The Emberwing broke up." : "She went down hard.";
  }
  if (p.fuel <= 0 && !p.airborne && m.phase !== "rollout" && !m.done) {
    const dHome = Math.hypot(p.x, p.z);
    if (dHome > 700) {
      m.done = true;
      m.failed = "Out of fuel, down far from home.";
    }
  }
}

export function dropCrate(m, p, groundY) {
  if (m.crate !== "aboard" || !p.airborne) return false;
  m.crate = "falling";
  m.cratePos = {
    x: p.x, y: p.y - 3, z: p.z, groundY,
    vx: Math.sin(p.heading) * p.speed * 0.92,
    vz: Math.cos(p.heading) * p.speed * 0.92,
    vy: p.vy,
  };
  say(m, "Crate away under canopy…");
  return true;
}

// A ring counts when the flight path passes through its disc, either direction.
function crossedRing(prev, p, r) {
  const dPrev = Math.hypot(prev.x - r.x, prev.y - r.y, prev.z - r.z);
  const dNow = Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z);
  if (dNow < r.r * 0.82) return true;
  // Segment-to-centre distance, for fast passes between frames.
  const ax = p.x - prev.x, ay = p.y - prev.y, az = p.z - prev.z;
  const len2 = ax * ax + ay * ay + az * az;
  if (len2 === 0) return false;
  let t = ((r.x - prev.x) * ax + (r.y - prev.y) * ay + (r.z - prev.z) * az) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = prev.x + ax * t, cy = prev.y + ay * t, cz = prev.z + az * t;
  return Math.hypot(cx - r.x, cy - r.y, cz - r.z) < r.r * 0.82 && dPrev > dNow - 400;
}

function say(m, text) {
  m.message = text;
  m.messageUntil = m.time + 7;
}
