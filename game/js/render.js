// Chase and cockpit rendering on a 2D canvas: projected terrain mesh, sea,
// runway, rings, trees, clouds and the Emberwing herself, drawn far to near.

import { terrainHeight, RUNWAY, RINGS, DROP_ZONE, RESCUE, TREES, CLOUDS } from "./terrain.js";
import { clamp } from "./physics.js";

const SUN = { az: -0.72, el: 0.52 }; // late-afternoon sun, west-northwest

export function makeCamera(p, mode, t) {
  const back = mode === "cockpit" ? 2.5 : 34;
  const up = mode === "cockpit" ? 2.6 : 11;
  const bob = p.airborne ? Math.sin(t * 2.1) * 0.35 : 0;
  return {
    x: p.x - Math.sin(p.heading) * back,
    y: p.y + up + bob,
    z: p.z - Math.cos(p.heading) * back,
    heading: p.heading,
    pitch: p.pitch * 0.55 - 0.055,
    bank: p.bank * 0.62,
    mode,
  };
}

// Project a world point. Returns { sx, sy, depth, scale } or null behind camera.
export function project(cam, w, h, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  // Camera space: fwd along heading, right across, up.
  let fwd = dx * sinH + dz * cosH;
  let right = dx * cosH - dz * sinH;
  let up = dy;
  // Pitch the view.
  const sinP = Math.sin(cam.pitch), cosP = Math.cos(cam.pitch);
  const f2 = fwd * cosP + up * sinP;
  const u2 = up * cosP - fwd * sinP;
  fwd = f2; up = u2;
  // Roll the view with the bank.
  const sinB = Math.sin(cam.bank), cosB = Math.cos(cam.bank);
  const r2 = right * cosB + up * sinB;
  const u3 = up * cosB - right * sinB;
  right = r2; up = u3;
  if (fwd < 6) return null;
  const focal = h * 1.08;
  return {
    sx: w / 2 + (right / fwd) * focal,
    sy: h * 0.52 - (up / fwd) * focal,
    depth: fwd,
    scale: focal / fwd,
  };
}

export function drawWorld(ctx, w, h, cam, state) {
  drawSky(ctx, w, h, cam, state.time);
  drawSeaAndTerrain(ctx, w, h, cam);
  drawRunway(ctx, w, h, cam, state.time);
  drawDropZone(ctx, w, h, cam, state);
  drawTrees(ctx, w, h, cam);
  drawRings(ctx, w, h, cam, state);
  drawCrate(ctx, w, h, cam, state);
  drawClouds(ctx, w, h, cam, state.time);
  if (cam.mode !== "cockpit") drawAircraft(ctx, w, h, state);
  else drawCockpit(ctx, w, h, state);
  drawTargetMarker(ctx, w, h, cam, state);
}

function drawSky(ctx, w, h, cam, t) {
  const horizon = h * 0.52 + Math.sin(cam.pitch) * h * 0.9;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#2c5d8f");
  grad.addColorStop(0.42, "#7fb2d9");
  grad.addColorStop(0.62, "#f6c98b");
  grad.addColorStop(0.72, "#f9a86b");
  grad.addColorStop(1, "#2e6b7a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Sun disc with a warm halo, placed by bearing relative to the camera.
  let rel = SUN.az - cam.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.5) {
    const sx = w / 2 + Math.tan(rel) * h * 1.08;
    const sy = horizon - Math.tan(SUN.el - cam.pitch) * h * 1.08;
    const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 260);
    halo.addColorStop(0, "rgba(255,236,190,0.95)");
    halo.addColorStop(0.18, "rgba(255,196,110,0.55)");
    halo.addColorStop(1, "rgba(255,170,80,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 260, sy - 260, 520, 520);
    ctx.fillStyle = "#fff3d0";
    ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  }
  // Distant birds, two strokes each, drifting on the wind.
  ctx.strokeStyle = "rgba(30,42,58,0.75)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 263 + t * 14) % (w + 160)) - 80;
    const by = h * 0.16 + Math.sin(t * 0.9 + i * 1.7) * 14 + i * 9;
    const flap = Math.sin(t * 7 + i * 2.1) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + flap);
    ctx.quadraticCurveTo(bx - 3, by - 4, bx, by);
    ctx.quadraticCurveTo(bx + 3, by - 4, bx + 11, by + flap);
    ctx.stroke();
  }
}

function terrainColor(hgt, slope, depth) {
  let r, g, b;
  if (hgt < 1.5) { r = 232; g = 205; b = 150; }              // wet sand
  else if (hgt < 14) { r = 238; g = 216; b = 158; }          // beach
  else if (hgt < 70) { r = 96; g = 156; b = 84; }            // low green
  else if (hgt < 140) { r = 70; g = 128; b = 72; }           // forest
  else if (hgt < 220) { r = 122; g = 112; b = 88; }          // scrub rock
  else { r = 96; g = 84; b = 78; }                           // cinder cone
  const shade = clamp(1 - slope * 0.55, 0.55, 1.12);
  const haze = clamp(depth / 9000, 0, 0.62);
  r = r * shade + (246 - r * shade) * haze;
  g = g * shade + (201 - g * shade) * haze;
  b = b * shade + (139 - b * shade) * haze;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

const heightCache = new Map();
function cachedHeight(x, z) {
  const key = `${x},${z}`;
  let v = heightCache.get(key);
  if (v === undefined) {
    v = terrainHeight(x, z);
    if (heightCache.size > 60000) heightCache.clear();
    heightCache.set(key, v);
  }
  return v;
}

function drawSeaAndTerrain(ctx, w, h, cam) {
  // Sea first: a big quad under everything, then the terrain mesh over it.
  const seaCorners = [[-14000, -14000], [14000, -14000], [14000, 14000], [-14000, 14000]];
  ctx.beginPath();
  let started = false;
  for (const [cx, cz] of seaCorners) {
    const p = project(cam, w, h, cam.x + cx, 0, cam.z + cz);
    if (!p) continue;
    if (!started) { ctx.moveTo(p.sx, p.sy); started = true; }
    else ctx.lineTo(p.sx, p.sy);
  }
  ctx.closePath();
  const seaGrad = ctx.createLinearGradient(0, h * 0.4, 0, h);
  seaGrad.addColorStop(0, "#3d8aa5");
  seaGrad.addColorStop(1, "#1d5a74");
  ctx.fillStyle = seaGrad;
  ctx.fill();

  // Terrain mesh: quads around the camera, heights cached (terrain is static).
  const quads = [];
  const step = 115, radius = 4600;
  const gx0 = Math.round((cam.x - radius) / step), gx1 = Math.round((cam.x + radius) / step);
  const gz0 = Math.round((cam.z - radius) / step), gz1 = Math.round((cam.z + radius) / step);
  for (let gx = gx0; gx < gx1; gx++) {
    for (let gz = gz0; gz < gz1; gz++) {
      const x = gx * step, z = gz * step;
      const dcx = x + step / 2 - cam.x, dcz = z + step / 2 - cam.z;
      const dist = Math.hypot(dcx, dcz);
      if (dist > radius) continue;
      const h00 = cachedHeight(x, z), h10 = cachedHeight(x + step, z);
      const h01 = cachedHeight(x, z + step), h11 = cachedHeight(x + step, z + step);
      const hMax = Math.max(h00, h10, h01, h11);
      if (hMax < 0.4 && dist > 900) continue; // open water: sea quad shows through
      quads.push({ x, z, h00, h10, h01, h11, dist });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  for (const q of quads) {
    const pts = [
      project(cam, w, h, q.x, Math.max(q.h00, 0), q.z),
      project(cam, w, h, q.x + step, Math.max(q.h10, 0), q.z),
      project(cam, w, h, q.x + step, Math.max(q.h11, 0), q.z + step),
      project(cam, w, h, q.x, Math.max(q.h01, 0), q.z + step),
    ];
    if (pts.some((p) => !p)) continue;
    const hAvg = (q.h00 + q.h10 + q.h01 + q.h11) / 4;
    const slope = Math.abs(q.h10 - q.h00) / step + Math.abs(q.h01 - q.h00) / step;
    ctx.fillStyle = terrainColor(hAvg, slope, q.dist);
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
    ctx.closePath();
    ctx.fill();
  }
}

function quad(ctx, w, h, cam, corners, fill) {
  const pts = corners.map(([x, y, z]) => project(cam, w, h, x, y, z));
  if (pts.some((p) => !p)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0].sx, pts[0].sy);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
  ctx.closePath();
  ctx.fill();
  return true;
}

function drawRunway(ctx, w, h, cam, t) {
  const y = RUNWAY.elevation + 0.6, hw = RUNWAY.halfWidth;
  quad(ctx, w, h, cam, [
    [-hw - 14, y - 0.4, RUNWAY.z0 - 90], [hw + 14, y - 0.4, RUNWAY.z0 - 90],
    [hw + 14, y - 0.4, RUNWAY.z1 + 90], [-hw - 14, y - 0.4, RUNWAY.z1 + 90],
  ], "#8a7a5c");
  quad(ctx, w, h, cam, [
    [-hw, y, RUNWAY.z0], [hw, y, RUNWAY.z0], [hw, y, RUNWAY.z1], [-hw, y, RUNWAY.z1],
  ], "#3c4148");
  // Threshold bars and centreline dashes.
  for (let i = 0; i < 6; i++) {
    const bx = -hw + 6 + i * ((hw * 2 - 12) / 5);
    quad(ctx, w, h, cam, [
      [bx - 2.2, y + 0.2, RUNWAY.z0 + 14], [bx + 2.2, y + 0.2, RUNWAY.z0 + 14],
      [bx + 2.2, y + 0.2, RUNWAY.z0 + 66], [bx - 2.2, y + 0.2, RUNWAY.z0 + 66],
    ], "#e8e4da");
  }
  for (let z = RUNWAY.z0 + 120; z < RUNWAY.z1 - 60; z += 110) {
    quad(ctx, w, h, cam, [
      [-2.4, y + 0.2, z], [2.4, y + 0.2, z], [2.4, y + 0.2, z + 52], [-2.4, y + 0.2, z + 52],
    ], "#f2ead2");
  }
  // Edge lights, lit amber, pulsing gently so the strip reads from far off.
  const pulse = 0.75 + Math.sin(t * 3.2) * 0.25;
  for (let z = RUNWAY.z0; z <= RUNWAY.z1; z += 124) {
    for (const side of [-1, 1]) {
      const p = project(cam, w, h, side * (hw + 7), y + 2.5, z);
      if (!p || p.depth > 6000) continue;
      const r = clamp(3.2 * p.scale * 0.14, 1.2, 6);
      ctx.fillStyle = `rgba(255,176,72,${pulse})`;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Hangar and windsock beside the strip.
  drawHangar(ctx, w, h, cam, t);
}

function drawHangar(ctx, w, h, cam, t) {
  const bx = 150, bz = -180, by = RUNWAY.elevation;
  quad(ctx, w, h, cam, [[bx, by, bz], [bx + 90, by, bz], [bx + 90, by + 26, bz], [bx, by + 26, bz]], "#7d4a32");
  quad(ctx, w, h, cam, [[bx - 6, by + 26, bz - 4], [bx + 96, by + 26, bz - 4],
    [bx + 70, by + 44, bz + 40], [bx + 20, by + 44, bz + 40]], "#a85f3a");
  quad(ctx, w, h, cam, [[bx + 14, by, bz + 1], [bx + 76, by, bz + 1],
    [bx + 76, by + 22, bz + 1], [bx + 14, by + 22, bz + 1]], "#2c2f36");
  // Windsock on its pole, streaming with the breeze.
  const top = project(cam, w, h, -110, by + 34, 240);
  const base = project(cam, w, h, -110, by, 240);
  if (top && base && top.depth < 5000) {
    ctx.strokeStyle = "#e8e4da"; ctx.lineWidth = Math.max(1, top.scale * 0.05);
    ctx.beginPath(); ctx.moveTo(base.sx, base.sy); ctx.lineTo(top.sx, top.sy); ctx.stroke();
    const sway = Math.sin(t * 2.4) * 6;
    ctx.fillStyle = "#e86a2e";
    ctx.beginPath();
    ctx.moveTo(top.sx, top.sy - 5);
    ctx.lineTo(top.sx + 34 + sway, top.sy + 2);
    ctx.lineTo(top.sx, top.sy + 7);
    ctx.closePath(); ctx.fill();
  }
}

function drawDropZone(ctx, w, h, cam, state) {
  const kind = state.mission.sortie.kind;
  if (kind === "drop") {
    drawGroundRing(ctx, w, h, cam, DROP_ZONE.x, DROP_ZONE.z, DROP_ZONE.r, "#ffd34d", state.time);
    // The Salt Cay lighthouse beside the clearing.
    const lx = DROP_ZONE.x + 240, lz = DROP_ZONE.z + 160;
    const gy = Math.max(terrainHeight(lx, lz), 0);
    for (let i = 0; i < 5; i++) {
      const y0 = gy + i * 17, y1 = y0 + 17, r0 = 15 - i * 1.6;
      quad(ctx, w, h, cam, [[lx - r0, y0, lz], [lx + r0, y0, lz], [lx + r0 - 1.6, y1, lz], [lx - r0 + 1.6, y1, lz]],
        i % 2 ? "#e8e4da" : "#c8452c");
    }
    const lamp = project(cam, w, h, lx, gy + 92, lz);
    if (lamp && lamp.depth < 8000) {
      const glow = 0.6 + Math.sin(state.time * 2.6) * 0.4;
      ctx.fillStyle = `rgba(255,230,160,${glow})`;
      ctx.beginPath(); ctx.arc(lamp.sx, lamp.sy, clamp(lamp.scale * 0.5, 2, 9), 0, Math.PI * 2); ctx.fill();
    }
  }
  if (kind === "rescue") {
    drawGroundRing(ctx, w, h, cam, RESCUE.x, RESCUE.z, RESCUE.r * 0.72, "#7be3c3", state.time);
  }
}

function drawGroundRing(ctx, w, h, cam, cx, cz, r, color, t) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 12]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const p = project(cam, w, h, x, Math.max(terrainHeight(x, z), 0) + 2, z);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.sx, p.sy); started = true; }
    else ctx.lineTo(p.sx, p.sy);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawTrees(ctx, w, h, cam) {
  const near = [];
  for (const tree of TREES) {
    const d = Math.hypot(tree.x - cam.x, tree.z - cam.z);
    if (d < 3400) near.push({ tree, d });
  }
  near.sort((a, b) => b.d - a.d);
  for (const { tree, d } of near) {
    const base = project(cam, w, h, tree.x, tree.h, tree.z);
    if (!base) continue;
    const s = tree.s * clamp(base.scale * 0.55, 0.4, 26);
    if (s < 1.6) continue;
    const haze = clamp(d / 3400, 0, 0.55);
    if (tree.palm) {
      ctx.strokeStyle = `rgba(122,90,58,${1 - haze})`;
      ctx.lineWidth = Math.max(1, s * 0.14);
      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy);
      ctx.quadraticCurveTo(base.sx + s * 0.24, base.sy - s * 1.5, base.sx + s * 0.5, base.sy - s * 2.2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(52,138,74,${1 - haze})`;
      ctx.lineWidth = Math.max(1, s * 0.12);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + tree.x * 0.01;
        ctx.beginPath();
        ctx.moveTo(base.sx + s * 0.5, base.sy - s * 2.2);
        ctx.quadraticCurveTo(
          base.sx + s * 0.5 + Math.cos(a) * s * 0.9, base.sy - s * 2.2 - s * 0.42,
          base.sx + s * 0.5 + Math.cos(a) * s * 1.35, base.sy - s * 2.2 + s * 0.3);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = `rgba(38,96,58,${1 - haze})`;
      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy - s * 3.1);
      ctx.lineTo(base.sx - s * 0.85, base.sy);
      ctx.lineTo(base.sx + s * 0.85, base.sy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = `rgba(56,122,70,${1 - haze})`;
      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy - s * 3.9);
      ctx.lineTo(base.sx - s * 0.6, base.sy - s * 1.1);
      ctx.lineTo(base.sx + s * 0.6, base.sy - s * 1.1);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawRings(ctx, w, h, cam, state) {
  if (state.mission.sortie.kind !== "rings") return;
  const sorted = RINGS.map((r, i) => ({ r, i, d: Math.hypot(r.x - cam.x, r.z - cam.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { r, i } of sorted) {
    const prev = RINGS[i - 1] || { x: 0, z: -600 };
    // Ring plane faces the pilot flying the course into it.
    let fx = r.x - prev.x, fz = r.z - prev.z;
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl; fz /= fl;
    const rx = fz, rz = -fx; // ring's horizontal axis
    const done = i < state.mission.ringIndex;
    const active = i === state.mission.ringIndex && state.mission.phase === "outbound";
    const pulse = active ? 1 + Math.sin(state.time * 4) * 0.045 : 1;
    ctx.beginPath();
    let started = false;
    for (let s = 0; s <= 36; s++) {
      const a = (s / 36) * Math.PI * 2;
      const x = r.x + rx * Math.cos(a) * r.r * pulse;
      const z = r.z + rz * Math.cos(a) * r.r * pulse;
      const y = r.y + Math.sin(a) * r.r * pulse;
      const p = project(cam, w, h, x, y, z);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.sx, p.sy); started = true; }
      else ctx.lineTo(p.sx, p.sy);
    }
    const centre = project(cam, w, h, r.x, r.y, r.z);
    const lw = centre ? clamp(centre.scale * 4.2, 3, 20) : 4;
    if (active) {
      ctx.strokeStyle = "rgba(255,140,40,0.4)";
      ctx.lineWidth = lw * 2.6;
      ctx.stroke();
    }
    ctx.strokeStyle = done ? "rgba(123,227,195,0.5)" : active ? "#ffb45e" : "rgba(255,211,77,0.75)";
    ctx.lineWidth = lw;
    ctx.stroke();
    if (active) {
      ctx.strokeStyle = "rgba(255,240,210,0.9)";
      ctx.lineWidth = Math.max(1, lw * 0.32);
      ctx.stroke();
    }
  }
}

function drawCrate(ctx, w, h, cam, state) {
  const c = state.mission.cratePos;
  if (!c || state.mission.crate !== "falling") return;
  const p = project(cam, w, h, c.x, c.y, c.z);
  if (!p) return;
  const s = clamp(p.scale * 0.4, 2, 30);
  ctx.fillStyle = "#f2ead2";
  ctx.beginPath();
  ctx.arc(p.sx, p.sy - s * 1.5, s * 1.5, Math.PI, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(60,50,40,0.8)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.sx - s * 1.5, p.sy - s * 1.5); ctx.lineTo(p.sx, p.sy);
  ctx.moveTo(p.sx + s * 1.5, p.sy - s * 1.5); ctx.lineTo(p.sx, p.sy);
  ctx.stroke();
  ctx.fillStyle = "#8a5a34";
  ctx.fillRect(p.sx - s * 0.55, p.sy, s * 1.1, s * 0.9);
}

function drawClouds(ctx, w, h, cam, t) {
  const sorted = CLOUDS.map((c) => ({ c, d: Math.hypot(c.x - cam.x, c.z - cam.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { c } of sorted) {
    const x = c.x + ((t * c.drift) % 400);
    const p = project(cam, w, h, x, c.y, c.z);
    if (!p || p.depth > 11000) continue;
    const s = c.s * p.scale * 0.5;
    if (s < 6) continue;
    ctx.fillStyle = "rgba(255,250,242,0.82)";
    for (const [ox, oy, r] of [[0, 0, 1], [-0.62, 0.14, 0.68], [0.62, 0.12, 0.74], [0.1, -0.3, 0.62]]) {
      ctx.beginPath();
      ctx.ellipse(p.sx + ox * s, p.sy + oy * s * 0.4, r * s, r * s * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(214,178,150,0.35)";
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy + s * 0.22, s * 0.92, s * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The Emberwing from behind and above: cream fuselage, ember-orange wings,
// spinning prop blur, lit nav lights, control surfaces that move with input.
function drawAircraft(ctx, w, h, state) {
  const p = state.plane;
  const cx = w / 2, cy = h * 0.66;
  const S = Math.min(w, h) / 720;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-p.bank * 0.88);
  ctx.scale(S, S * (1 - Math.abs(p.pitch) * 0.24));
  const lift = -p.pitch * 46;
  ctx.translate(0, lift);

  // Shadow-side wing then lit wing, with aileron deflection.
  const ail = state.controls.bankIn * 13;
  wing(ctx, -1, ail);
  wing(ctx, 1, -ail);
  // Tailplane and fin.
  ctx.fillStyle = "#e8ddc8";
  ctx.beginPath();
  ctx.moveTo(-58, 66); ctx.lineTo(58, 66); ctx.lineTo(44, 84); ctx.lineTo(-44, 84);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#d96c2c";
  ctx.beginPath();
  ctx.moveTo(-7, 84); ctx.lineTo(0, 18); ctx.lineTo(10, 84);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#f4ead8";
  ctx.font = "bold 15px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("E-7", 1, 66);
  // Fuselage, tapered, with a warm spine stripe.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, "#cdbb9c");
  body.addColorStop(0.5, "#f7efdd");
  body.addColorStop(1, "#bfa987");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.quadraticCurveTo(30, -92, 32, -30);
  ctx.quadraticCurveTo(30, 40, 13, 86);
  ctx.lineTo(-13, 86);
  ctx.quadraticCurveTo(-30, 40, -32, -30);
  ctx.quadraticCurveTo(-30, -92, 0, -118);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#d96c2c";
  ctx.fillRect(-4, -104, 8, 178);
  // Canopy glass with sky reflection and the pilot's helmet.
  const glass = ctx.createLinearGradient(0, -88, 0, -18);
  glass.addColorStop(0, "#bfe3f2");
  glass.addColorStop(0.55, "#5d93b5");
  glass.addColorStop(1, "#33566e");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -52, 21, 38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f2c14e";
  ctx.beginPath(); ctx.arc(0, -58, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath(); ctx.ellipse(-8, -70, 6, 16, 0.35, 0, Math.PI * 2); ctx.fill();
  // Propeller blur disc and spinner, faster with throttle.
  if (p.throttle > 0.03 || p.speed > 8) {
    ctx.fillStyle = `rgba(40,36,32,${0.1 + p.throttle * 0.14})`;
    ctx.beginPath(); ctx.ellipse(0, -122, 74, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(40,36,32,${0.25 + p.throttle * 0.3})`;
    ctx.lineWidth = 3;
    const a = state.time * (6 + p.throttle * 46);
    for (const off of [0, Math.PI]) {
      ctx.beginPath();
      ctx.moveTo(Math.cos(a + off) * 72, -122 + Math.sin(a + off) * 13);
      ctx.lineTo(-Math.cos(a + off) * 72, -122 - Math.sin(a + off) * 13);
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#8a4a22";
  ctx.beginPath(); ctx.ellipse(0, -120, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
  // Fixed gear legs and wheels.
  ctx.strokeStyle = "#4a4238"; ctx.lineWidth = 5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 20, 6); ctx.lineTo(side * 44, 44);
    ctx.stroke();
    ctx.fillStyle = "#26221e";
    ctx.beginPath(); ctx.ellipse(side * 46, 52, 9, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#d8cdb4";
    ctx.beginPath(); ctx.arc(side * 46, 52, 4, 0, Math.PI * 2); ctx.fill();
  }
  // Nav lights: red port, green starboard, strobe on the fin.
  navLight(ctx, -196, 6, "#ff4a3d");
  navLight(ctx, 196, 6, "#3dff7a");
  if (state.time % 1.1 < 0.07) navLight(ctx, 1, 22, "#ffffff");
  ctx.restore();
}

function wing(ctx, side, ail) {
  const grad = ctx.createLinearGradient(0, -30, 0, 40);
  grad.addColorStop(0, "#f08a3c");
  grad.addColorStop(1, "#c25a20");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(side * 18, -26);
  ctx.lineTo(side * 198, 2);
  ctx.lineTo(side * 198, 16 + ail * 0.4);
  ctx.lineTo(side * 120, 30 + ail);
  ctx.lineTo(side * 20, 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,240,214,0.85)";
  ctx.beginPath();
  ctx.moveTo(side * 150, 8);
  ctx.lineTo(side * 196, 4);
  ctx.lineTo(side * 196, 14 + ail * 0.4);
  ctx.lineTo(side * 150, 20 + ail * 0.7);
  ctx.closePath(); ctx.fill();
}

function navLight(ctx, x, y, color) {
  const glow = ctx.createRadialGradient(x, y, 1, x, y, 17);
  glow.addColorStop(0, color);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
}

// Cockpit view: glareshield, lit instrument panel, gunsight ring, canopy frame.
function drawCockpit(ctx, w, h, state) {
  const p = state.plane;
  ctx.save();
  ctx.translate(w / 2, h);
  ctx.rotate(-p.bank * 0.35);
  ctx.translate(-w / 2, -h);
  const panelY = h * 0.74;
  const grad = ctx.createLinearGradient(0, panelY, 0, h);
  grad.addColorStop(0, "#3a3f47");
  grad.addColorStop(1, "#1d2026");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, panelY + 40);
  ctx.quadraticCurveTo(w / 2, panelY - 66, w, panelY + 40);
  ctx.lineTo(w, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#c98a3d"; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, panelY + 40);
  ctx.quadraticCurveTo(w / 2, panelY - 66, w, panelY + 40);
  ctx.stroke();
  // Six lit gauges.
  const kt = p.speed / 0.514444;
  gauge(ctx, w * 0.30, panelY + 86, 52, kt / 180, `${Math.round(kt)}`, "KNOTS");
  gauge(ctx, w * 0.42, panelY + 78, 58, (p.y * 3.281 % 1000) / 1000, `${Math.round(p.y * 3.281)}`, "FEET");
  gauge(ctx, w * 0.58, panelY + 78, 58, p.throttle, `${Math.round(p.throttle * 100)}%`, "THROTTLE");
  gauge(ctx, w * 0.70, panelY + 86, 52, p.fuel / 100, `${Math.round(p.fuel)}`, "FUEL");
  // Centre stick that moves with input.
  ctx.strokeStyle = "#14161a"; ctx.lineWidth = 13; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w / 2, h + 6);
  ctx.lineTo(w / 2 + state.controls.bankIn * 46, panelY + 118 - state.controls.pitchIn * 26);
  ctx.stroke();
  ctx.fillStyle = "#262a31";
  ctx.beginPath();
  ctx.arc(w / 2 + state.controls.bankIn * 46, panelY + 112 - state.controls.pitchIn * 26, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Canopy frame pillars and the sight ring.
  ctx.strokeStyle = "rgba(30,32,38,0.9)";
  ctx.lineWidth = 17;
  ctx.beginPath(); ctx.moveTo(6, h); ctx.quadraticCurveTo(w * 0.1, h * 0.3, w * 0.3, -10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w - 6, h); ctx.quadraticCurveTo(w * 0.9, h * 0.3, w * 0.7, -10); ctx.stroke();
  ctx.strokeStyle = "rgba(255,196,110,0.85)";
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(w / 2, h * 0.44, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 52, h * 0.44); ctx.lineTo(w / 2 - 18, h * 0.44);
  ctx.moveTo(w / 2 + 18, h * 0.44); ctx.lineTo(w / 2 + 52, h * 0.44);
  ctx.stroke();
}

function gauge(ctx, x, y, r, frac, value, label) {
  ctx.fillStyle = "#14181f";
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#8a93a3"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = "#cfe0ee"; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 9), y + Math.sin(a) * (r - 9));
    ctx.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = "#ffb45e"; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(na) * (r - 13), y + Math.sin(na) * (r - 13));
  ctx.stroke();
  ctx.fillStyle = "#f4ead8";
  ctx.font = `bold ${r * 0.42}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(value, x, y + r * 0.52);
  ctx.font = `${r * 0.24}px sans-serif`;
  ctx.fillStyle = "#9fb2c4";
  ctx.fillText(label, x, y + r * 0.82);
}

function drawTargetMarker(ctx, w, h, cam, state) {
  const target = state.target;
  if (!target || state.screen !== "flying") return;
  const p = project(cam, w, h, target.x, target.y, target.z);
  const dist = Math.hypot(target.x - state.plane.x, target.z - state.plane.z);
  let sx, sy, onScreen = false;
  if (p && p.sx > 30 && p.sx < w - 30 && p.sy > 30 && p.sy < h - 30) {
    sx = p.sx; sy = p.sy; onScreen = true;
  } else {
    // Edge arrow pointing the way to turn.
    let rel = Math.atan2(target.x - state.plane.x, target.z - state.plane.z) - state.plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    sx = clamp(w / 2 + Math.tan(clamp(rel, -1.2, 1.2)) * h * 0.72, 54, w - 54);
    sy = 92;
    ctx.fillStyle = "#ffd34d";
    ctx.save();
    ctx.translate(sx, sy - 26);
    ctx.rotate(clamp(rel, -1.4, 1.4));
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 8); ctx.lineTo(-9, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (onScreen) {
    const r = 17 + Math.sin(state.time * 4) * 3;
    ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r, sy); ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r, sy);
    ctx.closePath(); ctx.stroke();
  }
  ctx.font = "bold 15px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(16,20,28,0.72)";
  const label = `${target.label} · ${(dist / 1000).toFixed(1)} km`;
  const tw = ctx.measureText(label).width + 18;
  ctx.beginPath();
  ctx.roundRect(sx - tw / 2, sy + 22, tw, 24, 6);
  ctx.fill();
  ctx.fillStyle = "#ffe9bd";
  ctx.fillText(label, sx, sy + 39);
}
