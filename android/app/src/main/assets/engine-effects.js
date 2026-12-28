/*
 * engine-effects.js: makes the 3D Passport react to the engine reading.
 *
 *   running  = the car trembles slightly and the two tailpipes puff
 *   off      = the car sits still
 *   checking = the car is dimmed, because we don't know yet
 *   unknown  = the car is dimmed (the app also shows a "?" badge over it)
 *
 * This file never decides what the engine is doing. ui/CarView.kt tells it, by calling
 * showEngine("running") and so on. Anything it doesn't recognize counts as unknown.
 */
// ---- SAFE TO CHANGE: save, run the app again and see what happens ----
const SHAKE_PIXELS = 0.6; // How far the car trembles. 0 turns it off.
const PUFF_STRENGTH = 0.3; // How visible the exhaust is, from 0 (invisible) to 1 (solid).
const PUFF_SECONDS = 1.8; // How long each puff lasts. A smaller number looks faster.
const PUFFS_PER_PIPE = 8; // How many puffs are in the air behind each tailpipe.
const FRAMES_PER_SECOND = 90; // Higher is smoother but uses more battery.

const card = document.querySelector("passport-fuel-card");
const stage = card.shadowRoot.querySelector(".stage"); // The area the car is drawn in.

// The exhaust gets its own see-through drawing sheet ("canvas"), stacked with the car's.
const sheet = document.createElement("canvas");
sheet.className = "exhaust";
sheet.setAttribute("aria-hidden", "true"); // Decoration only, so screen readers skip it.
stage.append(sheet);
const pen = sheet.getContext("2d");

const style = document.createElement("style");
style.textContent = `
  /* The car is layer 1. The exhaust moves between layer 0 (behind) and layer 2 (in front). */
  .stage > canvas { z-index:1; transition:filter .4s }
  .stage > .exhaust { z-index:0; pointer-events:none; transition:none }

  /* Not known: gray and dark. */
  .stage:is([data-engine=checking],[data-engine=unknown]) > canvas:not(.exhaust) {
    filter:saturate(.15) brightness(.5);
  }

  /* Running: tremble. */
  .stage[data-engine=running] > canvas:not(.exhaust) { animation:tremble .19s linear infinite }
  @keyframes tremble {
    25% { transform:translate(${SHAKE_PIXELS * 0.4}px, ${-SHAKE_PIXELS}px) }
    50% { transform:translate(${-SHAKE_PIXELS * 0.3}px, ${SHAKE_PIXELS * 0.3}px) }
    75% { transform:translate(${-SHAKE_PIXELS * 0.4}px, ${-SHAKE_PIXELS * 0.5}px) }
  }

  /* If the phone is set to remove animations, keep the car still. */
  @media (prefers-reduced-motion:reduce) {
    .stage > canvas { animation:none !important; transition:none }
  }
`;
card.shadowRoot.append(style);

const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
let engine = "checking"; // Never start by claiming something we don't know.
let view = null; // Where the car is on the screen. Filled in each time the car is drawn.
let nextFrame = null; // The drawing we've asked for but not had yet.
let lastDrawn = 0;

window.showEngine = showEngine; // Lets the app reach the function below.
window.showDoors = doors => card.showDoors(doors); // Opens and closes the 3D doors.

/** Called by the app whenever there's a reading. */
function showEngine(state) {
  engine = ["running", "off", "checking"].includes(state) ? state : "unknown";
  stage.dataset.engine = engine;
  requestExhaust();
}

// The 3D car sends this message each time it's drawn, for example while you spin it.
card.addEventListener("car-drawn", event => {
  view = event.detail;
  // Seen from behind, the exhaust goes in front of the car. Otherwise the car hides it.
  sheet.style.zIndex = view.rearFacing ? 2 : 0;
  requestExhaust();
});

function requestExhaust() {
  nextFrame ??= requestAnimationFrame(drawExhaust);
}

function drawExhaust(now) {
  nextFrame = null;
  const moving = engine === "running" && !lessMotion.matches;
  if (moving) requestExhaust(); // Keep going. When the engine isn't running, this stops.

  // Skip some frames to save battery. The 2 allows for frames arriving slightly early.
  if (moving && now - lastDrawn < 1000 / FRAMES_PER_SECOND - 2) return;
  lastDrawn = now;

  // Match the sheet to its size on the screen. Setting the size also wipes it clean.
  const width = stage.clientWidth, height = stage.clientHeight;
  sheet.width = width;
  sheet.height = height;
  if (engine !== "running" || !view) return;

  const seconds = lessMotion.matches ? 0 : now / 1000; // Frozen puffs if animations are off.
  for (const side of [-1, 1]) { // One tailpipe on each side.
    for (let i = 0; i < PUFFS_PER_PIPE; i++) {
      // age runs from 0 (just left the pipe) to 1 (gone), then starts again.
      const age = (seconds / PUFF_SECONDS + i / PUFFS_PER_PIPE + (side > 0 ? 0.06 : 0)) % 1;

      // Position in meters on the car: distance to the side, height, and distance from the middle
      // (minus is towards the back). The first numbers are the tips of the model's tailpipes.
      const [x, y] = view.project([
        side * 0.71 + 0.07 * age * Math.sin(i * 2.4 + seconds),
        0.377 + 0.34 * age * age,
        -2.41 - 0.42 * age,
      ]);
      const radius = view.pixelsPerMeter * (0.05 + 0.17 * age);

      // Appears quickly and fades slowly.
      const strength = PUFF_STRENGTH * Math.min(1, age * 8) * (1 - age);
      const puff = pen.createRadialGradient(x, y, 0, x, y, radius);
      puff.addColorStop(0, `rgba(214, 226, 238, ${strength})`);
      puff.addColorStop(1, "rgba(214, 226, 238, 0)");
      pen.fillStyle = puff;
      pen.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }
}

showEngine("checking");
