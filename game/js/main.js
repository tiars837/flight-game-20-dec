// Emberwing Courier: game loop, input, sortie flow and screenshot scenes.

import { newAircraft, stepFlight, clamp } from "./physics.js";
import { SORTIES, newMission, nextTarget, stepMission, dropCrate } from "./missions.js";
import { makeCamera, drawWorld } from "./render.js";
import { drawHud } from "./hud.js";
import { FlightAudio } from "./audio.js";
import { terrainHeight } from "./terrain.js";

const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");
const brief = document.getElementById("brief");
const debrief = document.getElementById("debrief");
const audio = new FlightAudio();

const state = {
  screen: "brief", // brief | flying | debrief
  plane: newAircraft(),
  mission: newMission(SORTIES[0]),
  sortieIndex: 0,
  controls: { pitchIn: 0, bankIn: 0, throttleIn: 0 },
  cameraMode: "chase",
  time: 0,
  paused: false,
  target: null,
  totalScore: 0,
};

const keys = new Set();
let mouseSteer = null;

function startSortie(index) {
  state.sortieIndex = index;
  state.plane = newAircraft();
  state.mission = newMission(SORTIES[index]);
  state.plane.fuel = SORTIES[index].fuel;
  state.screen = "flying";
  state.paused = false;
  brief.classList.add("hidden");
  debrief.classList.add("hidden");
  audio.start();
}

function finishSortie() {
  const m = state.mission;
  state.screen = "debrief";
  audio.stallHorn(false);
  const title = document.getElementById("debrief-title");
  const body = document.getElementById("debrief-body");
  const again = document.getElementById("again");
  if (m.failed) {
    title.textContent = "SORTIE LOST";
    body.textContent = `${m.failed} Score ${m.score}. The isles forgive; the strip is still there.`;
    again.textContent = "RETRY SORTIE";
  } else {
    state.totalScore += m.score;
    const last = state.sortieIndex >= SORTIES.length - 1;
    title.textContent = last ? "ALL SORTIES FLOWN" : "SORTIE COMPLETE";
    body.textContent = last
      ? `Every job done, keeper and crate delivered, rings threaded. Total score ${state.totalScore}. The Cinder Isles are yours, courier.`
      : `${m.sortie.name} done — score ${m.score}, fuel ${Math.round(state.plane.fuel)}%, hull ${Math.round(state.plane.hull)}%. Next job is waiting on the board.`;
    again.textContent = last ? "FLY THE ISLES AGAIN" : `TAKE OFF — SORTIE ${state.sortieIndex + 2}`;
  }
  debrief.classList.remove("hidden");
}

document.getElementById("launch").addEventListener("click", () => startSortie(0));
document.getElementById("again").addEventListener("click", () => {
  const m = state.mission;
  if (m.failed) startSortie(state.sortieIndex);
  else if (state.sortieIndex >= SORTIES.length - 1) { state.totalScore = 0; startSortie(0); }
  else startSortie(state.sortieIndex + 1);
});

window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (state.screen === "brief" && (e.code === "Enter" || e.code === "Space")) startSortie(0);
  if (state.screen !== "flying") return;
  if (e.code === "KeyC") state.cameraMode = state.cameraMode === "chase" ? "cockpit" : "chase";
  if (e.code === "KeyP") state.paused = !state.paused;
  if (e.code === "KeyR") startSortie(state.sortieIndex);
  if (e.code === "Space") {
    const p = state.plane;
    if (dropCrate(state.mission, p, Math.max(terrainHeight(p.x, p.z), 0))) audio.chime([660, 520]);
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));

canvas.addEventListener("pointermove", (e) => {
  if (e.buttons !== 1) { mouseSteer = null; return; }
  mouseSteer = {
    bank: clamp((e.clientX / window.innerWidth - 0.5) * 2.4, -1, 1),
    pitch: clamp((0.5 - e.clientY / window.innerHeight) * 2.2, -1, 1),
  };
});
canvas.addEventListener("pointerup", () => { mouseSteer = null; });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  state.plane.throttle = clamp(state.plane.throttle - Math.sign(e.deltaY) * 0.08, 0, 1);
}, { passive: false });

function readControls() {
  const c = state.controls;
  c.pitchIn = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0)
    - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  c.bankIn = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0)
    - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
  c.throttleIn = (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1 : 0)
    - (keys.has("ControlLeft") || keys.has("ControlRight") ? 1 : 0);
  if (mouseSteer) {
    c.bankIn = mouseSteer.bank;
    c.pitchIn = mouseSteer.pitch;
  }
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev === "ring") audio.chime([880, 1174, 1568]);
    if (ev === "crate-delivered" || ev === "passenger") audio.chime([784, 988, 1318]);
    if (ev === "hard-landing") audio.thud(true);
    if (ev === "landed-runway" || ev === "landed-field") audio.thud(false);
    if (ev === "crashed" || ev === "ditched") audio.thud(true);
    if (ev === "liftoff") audio.chime([523, 784]);
  }
}

let lastStamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastStamp) / 1000);
  lastStamp = now;
  const w = canvas.width, h = canvas.height;

  if (state.screen === "flying" && !state.paused && !state.frozen) {
    readControls();
    const p = state.plane;
    const prev = { x: p.x, y: p.y, z: p.z };
    const events = stepFlight(p, state.controls, state.mission.sortie.wind, dt);
    stepMission(state.mission, p, prev, events, dt);
    handleEvents(events);
    state.time += dt;
    state.target = nextTarget(state.mission);
    audio.update(p.throttle, p.speed / 0.514444, p.airborne);
    audio.stallHorn(p.stallWarn);
    if (state.mission.done) {
      // Let a crash or a stop settle for a breath before the debrief.
      state.settle = (state.settle || 0) + dt;
      if (state.settle > 1.4) { state.settle = 0; finishSortie(); }
    }
  } else if (state.screen === "brief") {
    // Slow orbit over the strip behind the briefing panel.
    state.time += dt;
    const p = state.plane;
    p.x = Math.sin(state.time * 0.07) * 900;
    p.z = Math.cos(state.time * 0.07) * 900;
    p.y = 420;
    p.heading = state.time * 0.07 + Math.PI / 2;
    p.bank = 0.32;
    p.pitch = 0.02;
    p.airborne = true;
    p.throttle = 0.62;
    p.speed = 52;
  }

  const cam = makeCamera(state.plane, state.cameraMode, state.time);
  drawWorld(ctx, w, h, cam, state);
  drawHud(ctx, w, h, state);
}

// Deterministic scenes for screenshots: ?scene=cover|rings|landing|cockpit
function applyScene(name) {
  state.frozen = true;
  brief.classList.add("hidden");
  state.screen = "flying";
  state.time = 42;
  if (name === "cover" || name === "rings") {
    startSortie(0);
    Object.assign(state.plane, {
      x: -743, y: 448, z: 1965, heading: -1.02, pitch: 0.05, bank: -0.34,
      speed: 47, vy: 3, throttle: 0.78, fuel: 86, hull: 100, airborne: true,
    });
    state.mission.ringIndex = 1;
    state.mission.ringsHit = 1;
    state.mission.score = 250;
    state.mission.time = 74;
    state.controls.bankIn = -0.5;
  } else if (name === "landing") {
    startSortie(1);
    Object.assign(state.plane, {
      x: 26, y: 178, z: -1180, heading: 0.03, pitch: -0.045, bank: 0.06,
      speed: 38, vy: -2.6, throttle: 0.34, fuel: 41, hull: 96, airborne: true,
    });
    state.mission.phase = "home";
    state.mission.crate = "delivered";
    state.mission.score = 812;
    state.mission.time = 296;
  } else if (name === "cockpit") {
    startSortie(2);
    state.cameraMode = "cockpit";
    Object.assign(state.plane, {
      x: -1750, y: 520, z: -900, heading: -2.25, pitch: 0.03, bank: 0.28,
      speed: 51, vy: 1.5, throttle: 0.84, fuel: 73, hull: 100, airborne: true,
    });
    state.mission.time = 151;
    state.controls.bankIn = 0.4;
    state.controls.pitchIn = 0.2;
  }
  state.target = nextTarget(state.mission);
  // Render a few frames so layout and fonts settle before the shot.
  const cam = makeCamera(state.plane, state.cameraMode, state.time);
  drawWorld(ctx, canvas.width, canvas.height, cam, state);
  drawHud(ctx, canvas.width, canvas.height, state);
}

const scene = new URLSearchParams(location.search).get("scene");
if (scene) applyScene(scene);
requestAnimationFrame(frame);
