/*
 * passport-card.js: the Home Assistant card with the 3D Passport and fuel gauge.
 * The Android app uses this file too, for its 3D car.
 *
 * It only displays things. It can't control the car.
 *
 * It needs two files beside it:
 *   passport.glb        the 3D model (made in Blender, from the 3DModel-Passport project)
 *   passport-three.js   the library that draws 3D models
 *
 * The parts below, in order: settings, drawing the car, how the card looks, how the card works.
 */
import {
  ACESFilmicToneMapping, CanvasTexture, DirectionalLight, GLTFLoader, HemisphereLight, Mesh,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RoomEnvironment, Scene,
  Vector3, WebGLRenderer,
} from "./passport-three.js";

// ---- SAFE TO CHANGE ----
const START_ANGLE = 52;   // Which side you see first, in degrees. 0 = front, 90 = driver's side.
const CAMERA_HEIGHT = 11; // How far the camera looks down, in degrees. 0 = level with the car.
const CAR_SIZE = 1;       // 1.1 is 10% bigger. Too big, and the ends get cut off.
const BRIGHTNESS = 0.95;  // 1.1 is a little brighter.
const DOOR_SECONDS = 0.8; // How long a door takes to swing open or closed.
const TAILGATE_SECONDS = 1.6;
const TURN_SECONDS = 0.9; // How long the car takes to turn towards a door that opens.
// Where to look when each door opens, in degrees, measured like START_ANGLE.
// 0 = front, 90 = driver's side, 180 = back, 270 = passenger's side.
const DOOR_ANGLES = {
  driver_door:110, passenger_door:250, rear_left_door:115, rear_right_door:245, tailgate:165,
};

// ---- Change these only with help ----
const MODEL = new URL("./passport.glb", import.meta.url).href;
const {sin, cos, max, min} = Math;
const SIM = "sensor.passport_simulated_fuel";
const TAU = Math.PI * 2; // A full circle, in radians (the unit used for angles below).
const RADIANS = Math.PI / 180;
const LENS = 26 * RADIANS; // How wide the camera sees.
// Our name for each door, and what that part is called inside the 3D model.
const DOORS = {
  driver_door:"DoorFL", passenger_door:"DoorFR", rear_left_door:"DoorRL", rear_right_door:"DoorRR",
  tailgate:"Liftgate",
};

// ---- Drawing the car ----
// In the model, 1 unit is 1 metre. X points to the driver's side, Y up, and Z to the front.

/** Loads the model once, even if a dashboard shows several cards. */
let loading;
function loadModel() {
  loading ??= new GLTFLoader().loadAsync(MODEL).then(file => {
    file.scene.traverse(part => {
      if (part.isMesh && part.material.transparent) { // Windows
        part.material.depthWrite = false;
        part.material.forceSinglePass = true;
      }
    });
    return file.scene;
  }).catch(error => {
    loading = null; // Allow another try later.
    throw error;
  });
  return loading;
}

/** The soft shadow under the car: a flat picture lying on the floor. */
function makeShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = 288;  // 48 dots for each metre of a 6 by 10 metre floor.
  canvas.height = 480;
  const pen = canvas.getContext("2d");
  function spot(x, z, width, length, strength) {
    pen.setTransform(width*48, 0, 0, length*48, 144 + x*48, 240 + z*48);
    const fade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, `rgba(0,0,0,${strength})`);
    fade.addColorStop(.62, `rgba(0,0,0,${strength*.7})`);
    fade.addColorStop(1, "rgba(0,0,0,0)");
    pen.fillStyle = fade;
    pen.fillRect(-1, -1, 2, 2);
  }
  spot(0, 0, 1.9, 3.5, .55);
  spot(0, 0, 1.4, 2.85, .8);
  for (const x of [-.847, .847]) for (const z of [-1.422, 1.395]) spot(x, z, .4, .55, .95); // Tires
  const shadow = new Mesh(new PlaneGeometry(6, 10), new MeshBasicMaterial({
    map:new CanvasTexture(canvas), transparent:true, depthWrite:false, toneMapped:false,
  }));
  shadow.rotation.x = -Math.PI/2;
  shadow.position.y = -.009;
  shadow.renderOrder = -1;
  return shadow;
}

/** Draws the car on its own canvas inside "stage". */
class CarViewer {
  constructor(stage) {
    this.stage = stage;
    // This stops with an error if the browser can't do 3D (it needs WebGL 2).
    this.renderer = new WebGLRenderer({antialias:true, alpha:true, powerPreference:"low-power"});
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = BRIGHTNESS;
    this.canvas = this.renderer.domElement;
    stage.append(this.canvas);
    this.camera = new PerspectiveCamera(LENS/RADIANS);

    // The lights: an all-round studio, a main light, one from behind, and a soft fill.
    this.scene = new Scene();
    const room = new RoomEnvironment(), maker = new PMREMGenerator(this.renderer);
    this.studio = maker.fromScene(room, .04);
    room.dispose();
    maker.dispose();
    this.scene.environment = this.studio.texture;
    this.scene.environmentIntensity = .8;
    const main = new DirectionalLight(0xfff9ef, 1.4), behind = new DirectionalLight(0xc5ddff, 1.3);
    main.position.set(4, 7, 4);
    behind.position.set(-3, 3, -5);
    this.shadow = makeShadow();
    this.scene.add(main, behind, new HemisphereLight(0xe8f2ff, 0x59636f, .5), this.shadow);
  }

  async load() {
    const model = await loadModel();
    if (this.disposed) return;
    const car = model.clone();
    this.scene.add(car);
    // Find each door. "open" goes from 0 (closed) to 1 (fully open).
    this.doors = Object.entries(DOORS).map(([name, part]) => (
      {name, part:car.getObjectByName(part), open:0}
    )).filter(door => door.part);
  }

  /** Moves each door a little towards where it should be. Returns true while any is still moving. */
  moveDoors(wanted, seconds) {
    let moving = false;
    for (const door of this.doors) {
      const target = wanted[door.name] === true ? 1 : 0; // Only a clear "open" opens a door.
      const step = seconds / (door.name === "tailgate" ? TAILGATE_SECONDS : DOOR_SECONDS);
      door.open = target > door.open ? min(target, door.open + step) : max(target, door.open - step);
      if (door.open !== target) moving = true;
      // The model file says which way each part turns, and how far. The cosine starts and stops it gently.
      const {axis, angle} = door.part.userData;
      door.part.quaternion.setFromAxisAngle(new Vector3(...axis), angle*(1-cos(Math.PI*door.open))/2);
    }
    return moving;
  }

  /** Draws one picture from this angle, and returns helpers for placing things on top of it. */
  draw(angle) {
    const width = this.stage.clientWidth, height = this.stage.clientHeight;
    const {camera, renderer} = this, shape = width/height, spread = Math.tan(LENS/2);

    // Stand far enough back for the car to fit at every angle, both sideways and up and down.
    const distance = max(2.5/(spread*shape) + .9, 1.1/spread + 2) / CAR_SIZE;
    const up = CAMERA_HEIGHT*RADIANS, middle = .82;
    camera.aspect = shape;
    // Only look at the space around the car. This keeps thin gaps and edges crisp.
    camera.near = max(.1, distance - 6);
    camera.far = distance + 8;
    camera.updateProjectionMatrix();
    camera.position.set(distance*cos(up)*sin(angle), middle + distance*sin(up), distance*cos(up)*cos(angle));
    camera.lookAt(0, middle, 0);

    renderer.setPixelRatio(min(devicePixelRatio, 3));
    renderer.setSize(width, height, false);
    renderer.render(this.scene, camera);
    return {
      rearFacing: cos(angle) < 0,
      pixelsPerMeter: height/(2*spread*distance),
      // Turns a point on the car (metres) into a point on the canvas (CSS pixels).
      project: point => {
        const {x, y} = new Vector3(...point).project(camera);
        return [(x+1)*width/2, (1-y)*height/2];
      },
    };
  }

  dispose() {
    this.disposed = true;
    this.studio.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.map.dispose();
    this.shadow.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // Browsers allow only a few 3D canvases, so give it back.
    this.canvas.remove();
  }
}

// ---- How the card looks ----

const template = document.createElement("template");
template.innerHTML = `
  <style>
    :host { display:block; min-width:0; container-type:inline-size; color-scheme:dark }
    * { box-sizing:border-box }
    ha-card {
      --pad:clamp(16px,5.6cqw,34px);
      display:block; overflow:hidden; position:relative; isolation:isolate;
      font:normal 14px/1.25 system-ui,sans-serif; text-align:left;
      background:#101419; color:#f6f8fb; border:1px solid #ffffff24; border-radius:22px;
      box-shadow:0 4px 14px #0002; -webkit-tap-highlight-color:transparent;
    }
    .studio {
      background:
        radial-gradient(ellipse 76% 49% at 47% 43%,#60748665,transparent 92%),
        linear-gradient(180deg,#1b2027 0%,#242e39 46%,#36424e 55%,#222a33 73%,#14191f 100%);
    }
    header { display:flex; align-items:center; gap:clamp(9px,2.8cqw,16px);
      padding:var(--pad) var(--pad) 0 }
    .badge { width:clamp(32px,9.2cqw,50px); flex:none; filter:drop-shadow(0 2px 2px #0006) }
    h2 { margin:0; font:650 clamp(17px,5cqw,29px)/1.18 system-ui,sans-serif; letter-spacing:-.04em }
    .trim { color:#bac4d0; font-size:clamp(11px,2.8cqw,15px); margin-top:5px }
    .source { display:inline-flex; align-items:center; flex:none; gap:.55em; margin-left:auto;
      border-radius:24px; border:1px solid #6de5dc40; background:#2db4a113;
      padding:.48em .86em; font-size:clamp(10px,2.5cqw,13px); color:#89efe2; font-weight:550 }
    .source::before { content:""; width:.52em; height:.52em; border-radius:50%;
      background:currentColor; box-shadow:0 0 8px #7ceee68c }
    .stage { position:relative; isolation:isolate; width:100%; max-width:720px; margin:0 auto;
      aspect-ratio:1.79; user-select:none; -webkit-user-select:none;
      cursor:grab; touch-action:pan-y pinch-zoom; outline-offset:-5px }
    .stage::before {
      content:""; position:absolute; inset:46% 0 -2%; pointer-events:none;
      background:radial-gradient(ellipse 58% 50%,#9fbbd775,#9fbbd732 63%,transparent);
    }
    canvas { display:block; position:absolute; inset:0; width:100%; height:100%;
      mask-image:linear-gradient(#000 94%,transparent) } /* Fades out the shadow at the bottom. */
    .load { position:absolute; inset:0; z-index:3; display:grid; place-items:center; padding:16px;
      pointer-events:none; text-align:center; color:#aebcc8 }
    .load:empty { display:none }
    .stage:active { cursor:grabbing }
    nav { display:flex; align-items:center; justify-content:center; gap:clamp(0px,2cqw,10px);
      height:42px; padding-bottom:10px }
    button { font:inherit; color:inherit; border:0; padding:0; cursor:pointer; background:none }
    button:focus-visible,.stage:focus-visible { outline:2px solid #60eade }
    nav button { width:44px; height:40px; display:grid; place-content:center; border-radius:24px;
      color:#aebcc8; transition:background .18s,color .18s }
    nav button:hover,nav button:active { color:white; background:#ffffff0e }
    #reset { width:58px; color:#d1dce5; font-size:14px; font-weight:600; justify-items:center }
    #reset svg { margin-top:-4px }
    .fuel { --accent:#5bf5d8; --start:#1bb8c6; display:block; width:100%;
      border-top:1px solid #ffffff12; background:linear-gradient(120deg,#151b21,#101419);
      padding:clamp(15px,4cqw,24px) var(--pad) clamp(18px,4.6cqw,28px);
      outline-offset:-4px; text-align:left }
    .fuel.low { --accent:#ffcb68; --start:#fc8646 }
    .fuel.off { --accent:#a5b2c0; --start:#7d8794 }
    .fuel:disabled { cursor:default }
    .row { display:flex; align-items:center; gap:clamp(8px,2.4cqw,14px);
      font-size:clamp(15px,3.9cqw,22px); font-weight:550; letter-spacing:-.025em }
    .pump { color:var(--accent); width:1.26em; height:1.26em }
    .details { width:.85em; height:.85em; margin-left:-.33em; color:#8593a3 }
    .fuel:hover:not(:disabled) .details { color:white }
    .fuel:disabled .details { visibility:hidden }
    .value { margin-left:auto; line-height:1; letter-spacing:-.055em; font-weight:600;
      font-size:clamp(31px,8.8cqw,50px); font-variant-numeric:tabular-nums }
    .value small { color:var(--accent); font-size:.6em; margin-left:.12em; letter-spacing:-.04em }
    .off .value { font-size:.92em; letter-spacing:0; color:var(--accent); font-weight:500 }
    .off .row { min-height:clamp(31px,8.8cqw,50px) }
    .track { position:relative; display:block; height:clamp(11px,3cqw,18px);
      margin:clamp(12px,3.3cqw,20px) 0 10px; background:#35404b; border-radius:3px }
    .fill { position:absolute; inset:0; background:linear-gradient(90deg,var(--start),var(--accent));
      clip-path:inset(0 calc(100% - var(--level)) 0 0); border-radius:inherit }
    .track::before { content:""; position:absolute; inset:2px auto 2px 0; width:var(--level);
      background:linear-gradient(90deg,var(--start),var(--accent)); filter:blur(8px); opacity:.36 }
    .track::after { content:""; position:absolute; inset:0;
      background:repeating-linear-gradient(to right,transparent 0 calc(2.5% - 2px),#13191f calc(2.5% - 2px) 2.5%) }
    .scale { display:flex; justify-content:space-between; color:#909eae;
      font:500 clamp(12px,3cqw,16px)/1 system-ui,sans-serif }
    .scale b { font-weight:600; font-size:.86em; color:#c7d1dc }
    .off .track { opacity:.38 }
    [hidden] { display:none }
    @container (max-width:375px) {
      .trim { font-size:10.5px }
      header { gap:8px }
      .source { padding:.44em .65em }
    }
    @container (max-width:339px) { .badge { display:none } }
    @container (max-width:290px) {
      header,.row { flex-wrap:wrap }
      .source { margin:4px auto 0 0 }
      .value { font-size:26px }
    }
  </style>
  <ha-card>
    <div class="studio">
      <header>
        <svg class="badge" viewBox="0 0 58 48" aria-hidden="true">
          <defs><linearGradient id="silver" x2="0" y2="1">
            <stop stop-color="#fff"/><stop offset=".42" stop-color="#dbe1e8"/>
            <stop offset=".58" stop-color="#a3b0be"/><stop offset="1" stop-color="#f9fbfe"/>
          </linearGradient></defs>
          <path d="M29 3C6 3 2 4 3 19l1 13c1 11 3 12 25 12s24-1 25-12l1-13C56 4 52 3 29 3Z"
            fill="none" stroke="url(#silver)" stroke-width="3.3"/>
          <path d="M11 8h4.5l4.3 10q1 2.6 4.6 2.6h9.2q3.6 0 4.6-2.6l4.3-10H47l-3.5 31H37l-1.1-8.2q-.5-3-3.5-3h-6.8q-3 0-3.5 3L21 39h-6.5Z"
            fill="url(#silver)"/>
        </svg>
        <div><h2>Honda Passport</h2><div class="trim">2023 EX-L &nbsp;·&nbsp; Platinum White Pearl</div></div>
        <span class="source">Simulated</span>
      </header>
      <div class="stage" tabindex="0" role="img" aria-label="Pearl-white 2023 Honda Passport EX-L. Drag horizontally or use the left and right arrows to rotate. Home resets the view.">
        <div class="load" role="status"></div>
      </div>
      <nav aria-label="3D view">
        <button id="left" aria-label="Rotate left" title="Rotate left">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m12 4-6 6 6 6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button id="reset" aria-label="Reset view" title="Reset view">360°
          <svg width="42" height="10" viewBox="0 0 42 10" aria-hidden="true"><path d="M6 1C-8 9 49 9 36 1M12 3l-6-2 1 5" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.4"/></svg>
        </button>
        <button id="right" aria-label="Rotate right" title="Rotate right">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m8 4 6 6-6 6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </nav>
    </div>
    <button class="fuel off" style="--level:0%" disabled>
      <span class="row">
        <svg class="pump" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
          <path d="M2 21h14M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 10h10m0 3h1.5a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8L18 4.5M19 6v3a1.5 1.5 0 0 0 1.5 1.5h1"/>
        </svg>
        Fuel level
        <svg class="details" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span class="value" aria-live="polite"><span id="reading">Unavailable</span><small hidden>%</small></span>
      </span>
      <span class="track" aria-hidden="true"><span class="fill"></span></span>
      <span class="scale" aria-hidden="true"><b>E</b><span>¼</span><span>½</span><span>¾</span><b>F</b></span>
    </button>
  </ha-card>`;

// ---- How the card works ----

const startAngle = START_ANGLE*RADIANS;

class PassportFuelCard extends HTMLElement {
  static getStubConfig() { return {entity:SIM}; }
  static getConfigForm() {
    return {schema:[{name:"entity", required:true, selector:{entity:{domain:"sensor"}}}]};
  }
  getCardSize() { return Math.ceil((this.offsetHeight || 450)/50); }
  getGridOptions() { return {columns:12, min_columns:9}; }

  constructor() {
    super();
    const root = this.attachShadow({mode:"open"});
    root.append(template.content.cloneNode(true));
    const stage = this.stage = root.querySelector(".stage");
    this.message = root.querySelector(".load");
    this.angle = startAngle;
    this.doors = {}; // Nothing is known to be open yet.
    this.fuel = root.querySelector(".fuel");
    this.fuel.onclick = () => this.dispatchEvent(new CustomEvent("hass-more-info", {
      detail:{entityId:this.entity}, bubbles:true, composed:true,
    }));
    root.querySelector("#left").onclick = () => this.turn(-TAU/8);
    root.querySelector("#right").onclick = () => this.turn(TAU/8);
    root.querySelector("#reset").onclick = () => this.turn(0);
    stage.onkeydown = event => {
      const step = {ArrowLeft:-TAU/24, ArrowRight:TAU/24, Home:0}[event.key];
      if (step === undefined) return;
      event.preventDefault();
      this.turn(step);
    };
    stage.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0) return;
      this.motion = null;
      stage.setPointerCapture(event.pointerId);
      this.start = {x:event.clientX, angle:this.angle};
    };
    stage.onpointermove = event => {
      if (!this.start || !stage.hasPointerCapture(event.pointerId)) return;
      // Dragging right turns the near side of the car to the right.
      this.angle = this.start.angle - (event.clientX-this.start.x)*TAU/stage.clientWidth;
      this.redraw();
    };
    stage.onlostpointercapture = () => { this.start = null; };
    this.resize = new ResizeObserver(() => this.redraw());
  }

  connectedCallback() {
    this.resize.observe(this.stage);
    this.showCar();
  }
  disconnectedCallback() {
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    this.frame = this.motion = this.start = null;
    this.viewer?.dispose();
    this.viewer = null;
  }

  async showCar() {
    this.message.textContent = "Loading 3D view...";
    let viewer;
    try {
      viewer = this.viewer = new CarViewer(this.stage);
      viewer.canvas.addEventListener("webglcontextrestored", () => this.redraw());
      await viewer.load();
      if (viewer !== this.viewer) return; // The card was removed while loading.
      viewer.ready = true;
      this.message.textContent = "";
      this.redraw();
    } catch (error) {
      if (viewer !== this.viewer) return;
      console.error("Passport 3D view:", error);
      // The fuel gauge keeps working without the picture.
      this.message.textContent = "3D view unavailable";
    }
  }

  /** Turns the car smoothly by this much. 0 means back to the start. */
  turn(delta) {
    this.turnTo(delta ? (this.motion?.target ?? this.angle)-delta : startAngle, .33);
  }

  /** Turns the car smoothly until we look at it from this angle. */
  turnTo(target, seconds) {
    const arc = Math.atan2(sin(target-this.angle), cos(target-this.angle)); // The shorter way round
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.angle = target;
      this.motion = null;
    } else {
      this.motion = {start:performance.now(), from:this.angle, arc, target, ms:seconds*1000};
    }
    this.redraw();
  }

  /**
   * The Android app calls this with, for example, {driver_door:true, tailgate:false}.
   * true = open. Anything else, including "don't know", is drawn closed. The app says in words
   * when a door isn't known.
   *
   * When a door opens, the car turns to show it. If several open at once, it shows the first one.
   */
  showDoors(doors) {
    const before = this.doors;
    this.doors = doors ?? {};
    const opened = Object.keys(DOORS).find(name => this.doors[name] === true && before[name] !== true);
    // "this.start" means a finger is spinning the car right now, so leave it alone.
    if (opened && !this.start) this.turnTo(DOOR_ANGLES[opened]*RADIANS, TURN_SECONDS);
    this.redraw();
  }

  /** Draws only when something changed, which saves battery. */
  redraw() {
    if (!this.viewer?.ready || this.frame != null) return;
    this.frame = requestAnimationFrame(now => {
      this.frame = null;
      const {viewer, motion} = this;
      if (!viewer?.ready || !this.stage.clientWidth || !this.stage.clientHeight) return;
      if (motion) {
        const t = min(1, max(0, (now-motion.start)/motion.ms));
        this.angle = motion.from + motion.arc*(1-(1-t)**3);
        if (t < 1) this.redraw();
        else this.motion = null;
      }
      // Doors take a moment to swing, so keep drawing until they have arrived.
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const passed = still ? 100 : this.doorTime ? min(.1, (now-this.doorTime)/1000) : .016;
      this.doorTime = viewer.moveDoors(this.doors, passed) ? now : null;
      if (this.doorTime) this.redraw();
      const view = viewer.draw(this.angle);
      // Tell the page where the car now is, so the Android app can place exhaust behind it.
      // The Home Assistant dashboard ignores this message.
      this.dispatchEvent(new CustomEvent("car-drawn", {detail:view}));
    });
  }

  setConfig(config) {
    if (typeof config?.entity !== "string" || !/^sensor\.[a-z0-9_]+$/.test(config.entity)) {
      throw new Error("Choose a fuel percentage sensor, e.g. " + SIM);
    }
    this.entity = config.entity;
    this.simulated = config.simulated !== false || /simulat|[._]sim(?:_|$)/.test(this.entity);
    this.shadowRoot.querySelector(".source").textContent = this.simulated ? "Simulated" : "Sensor";
    this.updateFuel();
  }
  set hass(hass) {
    this.states = hass?.connected === false ? undefined : hass?.states;
    this.updateFuel();
  }
  updateFuel() {
    const sensor = this.states?.[this.entity];
    const unit = sensor?.attributes?.unit_of_measurement;
    const raw = String(sensor?.state ?? "").trim();
    // MQTT expire_after handles stale values even when successive readings
    // are identical (last_changed can stay constant for hours).
    const n = /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
    const valid = n>=0 && n<=100 && (!unit || unit==="%");
    const value = valid ? String(Math.round(n*10)/10) : "Unavailable";
    const label = `${this.simulated ? "Simulated fuel" : "Fuel level"}: ${value}${valid?"%":""}`;
    const button = this.fuel;
    if (button.getAttribute("aria-label")===label && button.disabled===!sensor) return;
    button.setAttribute("aria-label",label);
    button.disabled = !sensor;
    button.classList.toggle("off",!valid);
    button.classList.toggle("low",valid && n<=15);
    button.style.setProperty("--level",valid ? n+"%" : "0%");
    this.shadowRoot.querySelector("#reading").textContent = value;
    this.shadowRoot.querySelector("small").hidden = !valid;
  }
}

if (!customElements.get("passport-fuel-card")) {
  customElements.define("passport-fuel-card", PassportFuelCard);
  (window.customCards ??= []).push({
    type: "passport-fuel-card", name: "Passport fuel",
    description: "Pearl-white 2023 Honda Passport EX-L with a rotatable 3D view and fuel level.",
    preview: true,
  });
}
