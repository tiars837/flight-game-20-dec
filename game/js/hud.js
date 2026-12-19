// Heads-up display: heading tape, altitude and speed ladders, artificial
// horizon, throttle/fuel/hull bars, mission banner and the island minimap.

import { headingDegrees, STALL_KT, clamp } from "./physics.js";
import { islandAt, RUNWAY, RINGS } from "./terrain.js";

export function drawHud(ctx, w, h, state) {
  if (state.screen !== "flying") return;
  const p = state.plane;
  drawHeadingTape(ctx, w, p);
  drawLadder(ctx, 26, h * 0.3, "ALT", Math.round(p.y * 3.281), "ft", 500);
  drawLadder(ctx, w - 118, h * 0.3, "SPD", Math.round(p.speed / 0.514444), "kt", 20);
  drawHorizon(ctx, w, h, p);
  drawBars(ctx, w, h, state);
  drawMissionBanner(ctx, w, state);
  drawMinimap(ctx, w, h, state);
  drawWarnings(ctx, w, h, state);
}

function panel(ctx, x, y, w, h, alpha = 0.55) {
  ctx.fillStyle = `rgba(13,18,26,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 9);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,196,110,0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHeadingTape(ctx, w, p) {
  const cx = w / 2, y = 18, tw = 430;
  panel(ctx, cx - tw / 2, y, tw, 44);
  const hdg = headingDegrees(p);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - tw / 2 + 4, y + 2, tw - 8, 40);
  ctx.clip();
  ctx.font = "bold 16px sans-serif";
  ctx.textAlign = "center";
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (d - (hdg % 5)) * 3.4;
    const major = deg % 30 === 0;
    ctx.strokeStyle = "rgba(220,235,248,0.85)";
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y + 30);
    ctx.lineTo(x, y + (major ? 16 : 23));
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S" : deg === 270 ? "W"
        : String(deg / 10).padStart(2, "0");
      ctx.fillStyle = deg % 90 === 0 ? "#ffd34d" : "#dcebF8".toLowerCase();
      ctx.fillText(label, x, y + 15);
    }
  }
  ctx.restore();
  ctx.fillStyle = "#ffb45e";
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 44); ctx.lineTo(cx + 8, y + 44); ctx.lineTo(cx, y + 34);
  ctx.closePath(); ctx.fill();
  ctx.font = "bold 15px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, "0")}°`, cx, y + 60);
}

function drawLadder(ctx, x, y, title, value, unit, step) {
  panel(ctx, x, y, 92, 196);
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#9fb2c4";
  ctx.fillText(title, x + 46, y + 20);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, y + 26, 86, 140);
  ctx.clip();
  ctx.font = "14px sans-serif";
  for (let i = -3; i <= 3; i++) {
    const v = Math.round(value / step) * step + i * step;
    const yy = y + 96 - (v - value) * (34 / step);
    ctx.strokeStyle = "rgba(220,235,248,0.6)";
    ctx.beginPath();
    ctx.moveTo(x + 12, yy); ctx.lineTo(x + 30, yy);
    ctx.stroke();
    ctx.fillStyle = "#dcebF8".toLowerCase();
    ctx.textAlign = "left";
    ctx.fillText(String(v), x + 36, yy + 5);
  }
  ctx.restore();
  ctx.fillStyle = "#ffb45e";
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 82, 76, 30, 5);
  ctx.fill();
  ctx.fillStyle = "#241708";
  ctx.font = "bold 19px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${value}`, x + 46, y + 104);
  ctx.fillStyle = "#9fb2c4";
  ctx.font = "12px sans-serif";
  ctx.fillText(unit, x + 46, y + 186);
}

function drawHorizon(ctx, w, h, p) {
  const cx = w / 2, cy = h * 0.44, r = 74;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(p.bank);
  const pitchPx = clamp(p.pitch * 130, -r, r);
  ctx.fillStyle = "rgba(84,150,205,0.5)";
  ctx.fillRect(-r - 20, -r - 20, (r + 20) * 2, r + 20 + pitchPx);
  ctx.fillStyle = "rgba(146,104,62,0.55)";
  ctx.fillRect(-r - 20, pitchPx, (r + 20) * 2, r + 20);
  ctx.strokeStyle = "rgba(255,244,220,0.95)";
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
  ctx.lineWidth = 1.4;
  for (const deg of [-20, -10, 10, 20]) {
    const yy = pitchPx - deg * 2.2;
    const half = Math.abs(deg) === 10 ? 26 : 16;
    ctx.beginPath(); ctx.moveTo(-half, yy); ctx.lineTo(half, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,196,110,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = "#ffd34d";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 44, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 14, cy + 9);
  ctx.moveTo(cx + 44, cy); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 14, cy + 9);
  ctx.stroke();
  ctx.fillStyle = "#ffd34d";
  ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
}

function drawBars(ctx, w, h, state) {
  const p = state.plane;
  const x = 26, y = h - 128;
  panel(ctx, x, y, 238, 104);
  bar(ctx, x + 14, y + 16, 150, "THR", p.throttle, "#ffb45e");
  bar(ctx, x + 14, y + 48, 150, "FUEL", p.fuel / 100, p.fuel < 22 ? "#ff6a4d" : "#7be3c3");
  bar(ctx, x + 14, y + 80, 150, "HULL", p.hull / 100, p.hull < 40 ? "#ff6a4d" : "#9fd0ff");
  ctx.font = "12.5px sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#cdbfa4";
  ctx.fillText(`over ${islandAt(p.x, p.z)}`, x + 56, y + 100);
}

function bar(ctx, x, y, w, label, frac, color) {
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#9fb2c4";
  ctx.fillText(label, x, y + 4);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath(); ctx.roundRect(x + 42, y - 7, w, 13, 4); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x + 42, y - 7, Math.max(4, w * clamp(frac, 0, 1)), 13, 4); ctx.fill();
}

function drawMissionBanner(ctx, w, state) {
  const m = state.mission;
  const x = w / 2 - 300, y = 86;
  panel(ctx, x, y, 600, 58, 0.5);
  ctx.textAlign = "center";
  ctx.font = "bold 16px sans-serif";
  ctx.fillStyle = "#ffd9a0";
  const mins = Math.floor(m.time / 60), secs = Math.floor(m.time % 60);
  ctx.fillText(
    `SORTIE ${m.sortie.id} · ${m.sortie.name.toUpperCase()} · ${mins}:${String(secs).padStart(2, "0")} · SCORE ${m.score}`,
    w / 2, y + 23);
  ctx.font = "14.5px sans-serif";
  ctx.fillStyle = "#e8dcc4";
  const msg = m.time < m.messageUntil ? m.message : m.sortie.brief;
  ctx.fillText(msg, w / 2, y + 46);
}

function drawMinimap(ctx, w, h, state) {
  const size = 196, x = w - size - 26, y = h - size - 26;
  panel(ctx, x - 8, y - 8, size + 16, size + 16, 0.62);
  const scale = size / 11500;
  const toMap = (wx, wz) => [x + size / 2 + wx * scale, y + size / 2 - wz * scale];
  // Islands as soft blobs.
  const blobs = [[0, 0, 1500], [-2600, 1900, 1050], [2400, 2600, 1200], [3300, -1500, 900],
    [-3100, -2100, 1150], [300, 4300, 800], [-800, -4200, 950]];
  for (const [bx, bz, br] of blobs) {
    const [mx, my] = toMap(bx, bz);
    ctx.fillStyle = "rgba(96,156,84,0.85)";
    ctx.beginPath(); ctx.arc(mx, my, br * scale, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(238,216,158,0.9)";
    ctx.beginPath(); ctx.arc(mx, my, br * scale * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  // Home strip.
  const [rx, ry0] = toMap(RUNWAY.x, RUNWAY.z0);
  const [, ry1] = toMap(RUNWAY.x, RUNWAY.z1);
  ctx.strokeStyle = "#f4ead8"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(rx, ry0); ctx.lineTo(rx, ry1); ctx.stroke();
  // Rings.
  if (state.mission.sortie.kind === "rings") {
    RINGS.forEach((r, i) => {
      const [mx, my] = toMap(r.x, r.z);
      ctx.fillStyle = i < state.mission.ringIndex ? "#7be3c3"
        : i === state.mission.ringIndex ? "#ffb45e" : "rgba(255,211,77,0.55)";
      ctx.beginPath(); ctx.arc(mx, my, i === state.mission.ringIndex ? 5 : 3.4, 0, Math.PI * 2); ctx.fill();
    });
  }
  if (state.target) {
    const [mx, my] = toMap(state.target.x, state.target.z);
    ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mx, my, 8 + Math.sin(state.time * 4) * 2, 0, Math.PI * 2); ctx.stroke();
  }
  // Aircraft arrow.
  const [ax, ay] = toMap(state.plane.x, state.plane.z);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#9fb2c4";
  ctx.fillText("N ↑  CINDER ISLES", x, y + 14);
}

function drawWarnings(ctx, w, h, state) {
  const p = state.plane;
  const kt = p.speed / 0.514444;
  ctx.textAlign = "center";
  if (p.stallWarn && state.time % 0.7 < 0.45) {
    ctx.font = "bold 30px sans-serif";
    ctx.fillStyle = "#ff5340";
    ctx.fillText("⚠ STALL — NOSE DOWN, ADD POWER", w / 2, h * 0.62);
  }
  if (p.fuel < 18 && p.fuel > 0) {
    ctx.font = "bold 19px sans-serif";
    ctx.fillStyle = "#ffb45e";
    ctx.fillText("LOW FUEL", w / 2, h * 0.62 + 36);
  }
  if (!p.airborne && kt > 4 && kt < 56) {
    ctx.font = "bold 19px sans-serif";
    ctx.fillStyle = "#ffe9bd";
    ctx.fillText("FULL THROTTLE · ROTATE AT 56 KT WITH W", w / 2, h - 44);
  }
  if (state.paused) {
    ctx.font = "bold 40px sans-serif";
    ctx.fillStyle = "#f4ead8";
    ctx.fillText("PAUSED", w / 2, h / 2);
  }
}
