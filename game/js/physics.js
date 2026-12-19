// Flight model: throttle, pitch, bank, lift, stall, drag, fuel and hull.
// Speeds are knots on the dial, metres per second in the world.

import { terrainHeight, RUNWAY } from "./terrain.js";

export const KT = 0.514444; // one knot in m/s
export const STALL_KT = 42;

export function newAircraft() {
  return {
    x: 0, y: RUNWAY.elevation + 2, z: RUNWAY.z0 + 60,
    heading: 0,            // radians, 0 = north, clockwise seen from above
    pitch: 0, bank: 0,     // radians; pitch up positive, bank right positive
    speed: 0,              // m/s
    vy: 0,                 // vertical speed m/s
    throttle: 0,           // 0..1
    fuel: 100, hull: 100,
    airborne: false, crashed: false, landed: false,
    stallWarn: false, gearDown: true,
  };
}

// controls: { pitchIn, bankIn, throttleIn } each -1..1 (throttleIn is a rate).
// wind: { x, z } m/s. Returns events that happened this step.
export function stepFlight(p, controls, wind, dt) {
  const events = [];
  const kt = p.speed / KT;

  p.throttle = clamp(p.throttle + controls.throttleIn * dt * 0.55, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;

  // Control authority grows with airspeed; a stalled wing barely answers.
  const authority = clamp((kt - 18) / 55, 0.12, 1);
  const pitchTarget = controls.pitchIn * 0.34 * authority;
  const bankTarget = controls.bankIn * 1.05 * authority;
  p.pitch += (pitchTarget - p.pitch) * Math.min(1, dt * 2.6);
  p.bank += (bankTarget - p.bank) * Math.min(1, dt * 2.2);

  // Turn rate from bank, the way a coordinated turn works.
  if (p.airborne && p.speed > 4) {
    p.heading += (9.81 * Math.tan(p.bank) / Math.max(p.speed, 12)) * dt;
  }

  // Longitudinal: engine thrust, drag, gravity along the flight path, turn drag.
  const thrust = p.throttle * 7.4 * (p.fuel > 0 ? 1 : 0);
  const drag = 0.00042 * p.speed * p.speed + 0.55;
  const turnDrag = Math.abs(Math.sin(p.bank)) * p.speed * 0.028;
  const gravityAlong = -9.81 * Math.sin(p.pitch) * (p.airborne ? 1 : 0);
  p.speed = Math.max(0, p.speed + (thrust - drag - turnDrag + gravityAlong) * dt);
  if (!p.airborne && p.throttle < 0.05) p.speed = Math.max(0, p.speed - 3.2 * dt); // brakes

  // Lift: enough speed and a sane pitch and she climbs; too slow and she mushes down.
  p.stallWarn = p.airborne && kt < STALL_KT + 6;
  if (p.airborne) {
    const liftFactor = clamp((kt - STALL_KT) / 38, -1, 1);
    const targetVy = Math.sin(p.pitch) * p.speed * 0.85
      + liftFactor * 0.4 - Math.abs(Math.sin(p.bank)) * 3.4;
    p.vy += (targetVy - p.vy) * Math.min(1, dt * 1.7);
    if (kt < STALL_KT) {
      p.vy -= (STALL_KT - kt) * dt * 0.55;
      p.pitch -= dt * 0.35; // nose drops in the stall
    }
  } else {
    p.vy = 0;
    if (kt > 56 && controls.pitchIn > 0.25) {
      p.airborne = true;
      p.vy = 2.4;
      events.push("liftoff");
    }
  }

  // Move.
  const vx = Math.sin(p.heading) * p.speed + wind.x;
  const vz = Math.cos(p.heading) * p.speed + wind.z;
  p.x += vx * dt;
  p.z += vz * dt;
  p.y += p.vy * dt;
  p.y = Math.min(p.y, 2400);

  // Fuel burn: idle sips, full throttle drinks.
  if (p.throttle > 0.02 && p.fuel > 0) {
    p.fuel = Math.max(0, p.fuel - dt * (0.16 + p.throttle * p.throttle * 0.85));
    if (p.fuel === 0) events.push("fuel-empty");
  }

  // Ground contact.
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  const gearY = ground + 2;
  if (p.y <= gearY) {
    const onRunway = Math.abs(p.x - RUNWAY.x) < RUNWAY.halfWidth + 6
      && p.z > RUNWAY.z0 - 40 && p.z < RUNWAY.z1 + 40;
    const sink = -p.vy;
    if (p.airborne) {
      const gentle = sink < 4.2 && Math.abs(p.bank) < 0.22 && kt < 92;
      if (gentle && ground > 2) {
        p.airborne = false;
        p.landed = true;
        p.y = gearY;
        p.vy = 0;
        p.pitch = 0;
        if (sink > 2.2) { damage(p, (sink - 2.2) * 9); events.push("hard-landing"); }
        events.push(onRunway ? "landed-runway" : "landed-field");
      } else {
        p.crashed = true;
        p.y = gearY;
        damage(p, 55 + sink * 6 + Math.max(0, kt - 92));
        events.push(ground <= 2 ? "ditched" : "crashed");
      }
    } else {
      p.y = gearY;
      // Rolling over rough ground shakes the hull; the strip is smooth.
      if (!onRunway && kt > 26) {
        damage(p, dt * (kt - 26) * 0.55);
        if (p.hull <= 0) { p.crashed = true; events.push("crashed"); }
      }
      if (p.landed && kt < 2) events.push("stopped");
    }
  }
  return events;
}

function damage(p, amount) {
  p.hull = Math.max(0, p.hull - amount);
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function headingDegrees(p) {
  const deg = (p.heading * 180 / Math.PI) % 360;
  return (deg + 360) % 360;
}
