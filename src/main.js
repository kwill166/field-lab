import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const definitions = {
  train: { label: "Maglev shuttle", short: "Shuttle", detail: "Moving object", icon: "▰", mass: 2.4, power: 0.8, color: "#b7f36a" },
  coil: { label: "Field coil", short: "Field coil", detail: "Electromagnet", icon: "◎", mass: 1.2, power: 1, color: "#e5a56e" },
  magnet: { label: "Permanent magnet", short: "Magnet", detail: "Dipole source", icon: "◐", mass: 1.1, power: 0.7, color: "#e98798" },
  controller: { label: "Pulse controller", short: "Controller", detail: "Signal source", icon: "⌘", mass: 0.8, power: 1, color: "#98aaff" },
  track: { label: "Guide rail", short: "Guide rail", detail: "Passive structure", icon: "═", mass: 5, power: 0, color: "#c5ccd3" },
  sensor: { label: "Field sensor", short: "Sensor", detail: "Telemetry probe", icon: "⌖", mass: 0.3, power: 0, color: "#67d9e8" },
  launcher: { label: "Coil launcher", short: "Launcher", detail: "Conceptual assembly", icon: "⇢", mass: 4, power: 1, color: "#e5a56e" },
  payload: { label: "Test payload", short: "Payload", detail: "Moving object", icon: "◆", mass: 0.6, power: 0, color: "#d3d9df" },
};

const palette = document.querySelector("#component-list");
const sceneHost = document.querySelector("#scene");
const sceneWrap = document.querySelector("#scene-wrap");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(sceneHost.clientWidth, sceneHost.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
sceneHost.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#0d1117");
scene.fog = new THREE.Fog("#0d1117", 19, 38);
const camera = new THREE.PerspectiveCamera(42, sceneHost.clientWidth / sceneHost.clientHeight, 0.1, 100);
const defaultCamera = new THREE.Vector3(8.5, 7.3, 10.5);
camera.position.copy(defaultCamera);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.45, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 5;
controls.maxDistance = 24;
controls.update();

scene.add(new THREE.HemisphereLight("#b8c5d3", "#20252d", 2.1));
const keyLight = new THREE.DirectionalLight("#e3f2e8", 3.2);
keyLight.position.set(4, 9, 6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
scene.add(keyLight);
const cyanLight = new THREE.PointLight("#37bfc9", 10, 12);
cyanLight.position.set(-2, 2.5, 1);
scene.add(cyanLight);
const grid = new THREE.GridHelper(24, 48, "#34404a", "#202830");
grid.position.y = -0.035;
grid.material.transparent = true;
grid.material.opacity = 0.54;
scene.add(grid);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const parts = [];
let selected = null;
let running = false;
let simTime = 0;
let speedMultiplier = 1;
let velocity = 0;
let netForce = 0;
let fieldStrength = 0;
let launchElapsed = 0;
let lastFrame = performance.now();
let chartValues = Array(30).fill(0);
let toastTimer;

const geometries = {
  box: new THREE.BoxGeometry(1, 1, 1),
  torus: new THREE.TorusGeometry(0.52, 0.095, 12, 36),
  sphere: new THREE.SphereGeometry(0.38, 24, 16),
  smallBox: new THREE.BoxGeometry(0.48, 0.28, 0.34),
};

function material(color, roughness = 0.55, metalness = 0.4) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function mesh(geometry, color, roughness, metalness) {
  const item = new THREE.Mesh(geometry, material(color, roughness, metalness));
  item.castShadow = true;
  item.receiveShadow = true;
  return item;
}

function createPart(type, position = new THREE.Vector3(0, 0, 0), opts = {}) {
  const def = definitions[type];
  if (!def) return null;
  const group = new THREE.Group();
  group.position.copy(position);
  const p = {
    id: crypto.randomUUID(),
    type,
    label: opts.label || def.label,
    mass: opts.mass ?? def.mass,
    power: opts.power ?? def.power,
    polarity: opts.polarity || "north",
    vx: 0,
    vy: 0,
    vz: 0,
    spawnX: position.x,
    baseY: type === "train" ? 0.9 : 0,
    group,
    meshes: [],
  };
  group.userData.part = p;

  if (type === "coil") {
    const ring = mesh(geometries.torus, "#c77f48", 0.34, 0.68);
    ring.rotation.y = Math.PI / 2;
    group.add(ring);
    const inner = mesh(new THREE.TorusGeometry(0.36, 0.025, 8, 36), "#f1bd86", 0.3, 0.55);
    inner.rotation.y = Math.PI / 2;
    group.add(inner);
    const glow = new THREE.PointLight("#fa9b51", 1.8, 2.5);
    glow.position.set(0, 0.15, 0);
    group.add(glow);
  } else if (type === "magnet") {
    const body = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.72, 24), "#be5366", 0.35, 0.56);
    body.rotation.z = Math.PI / 2;
    group.add(body);
    const cap = mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.12, 24), "#e8d8d0", 0.3, 0.45);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = 0.3;
    group.add(cap);
  } else if (type === "train") {
    const base = mesh(new THREE.BoxGeometry(1.48, 0.26, 0.75), "#7b9d4c", 0.3, 0.52);
    base.position.y = 0.06;
    group.add(base);
    const cabin = mesh(new THREE.BoxGeometry(0.9, 0.34, 0.62), "#b6e96e", 0.28, 0.35);
    cabin.position.y = 0.34;
    group.add(cabin);
    const windscreen = mesh(new THREE.BoxGeometry(0.28, 0.19, 0.57), "#334b4b", 0.24, 0.45);
    windscreen.position.set(0.47, 0.37, 0);
    group.add(windscreen);
    const underglow = new THREE.PointLight("#aaff64", 1.6, 2.7);
    underglow.position.y = -0.12;
    group.add(underglow);
  } else if (type === "track") {
    const railMat = "#7b8791";
    for (const z of [-0.48, 0.48]) {
      const rail = mesh(new THREE.BoxGeometry(2.5, 0.12, 0.12), railMat, 0.38, 0.75);
      rail.position.set(0, 0.14, z);
      group.add(rail);
    }
    for (const x of [-1, -0.5, 0, 0.5, 1]) {
      const tie = mesh(new THREE.BoxGeometry(0.12, 0.08, 1.24), "#444e58", 0.7, 0.25);
      tie.position.set(x, 0.06, 0);
      group.add(tie);
    }
  } else if (type === "controller") {
    const box = mesh(new THREE.BoxGeometry(0.72, 0.4, 0.52), "#4b5c9d", 0.38, 0.45);
    box.position.y = 0.21;
    group.add(box);
    for (let i = 0; i < 3; i++) {
      const led = mesh(new THREE.SphereGeometry(0.035, 8, 8), i === 0 ? "#b7f36a" : "#71cbd2", 0.25, 0.1);
      led.position.set(-0.2 + i * 0.2, 0.31, 0.267);
      group.add(led);
    }
  } else if (type === "launcher") {
    for (const z of [-0.46, 0.46]) {
      const rail = mesh(new THREE.BoxGeometry(2.5, 0.12, 0.13), "#87949e", 0.35, 0.72);
      rail.position.set(0, 0.15, z);
      group.add(rail);
    }
    const coil = mesh(geometries.torus, "#c77f48", 0.34, 0.68);
    coil.rotation.y = Math.PI / 2;
    coil.scale.set(0.78, 0.78, 0.78);
    coil.position.x = -0.72;
    group.add(coil);
    const marker = mesh(new THREE.BoxGeometry(0.08, 0.18, 1.15), "#53616c", 0.5, 0.45);
    marker.position.set(-1.27, 0.08, 0);
    group.add(marker);
  } else if (type === "payload") {
    const body = mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.72, 20), "#aab5bf", 0.26, 0.82);
    body.rotation.z = Math.PI / 2;
    group.add(body);
    const tip = mesh(new THREE.ConeGeometry(0.18, 0.27, 20), "#d8dfe5", 0.25, 0.78);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 0.49;
    group.add(tip);
  } else {
    const stem = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 10), "#58b8c2", 0.4, 0.45);
    stem.position.y = 0.35;
    group.add(stem);
    const head = mesh(new THREE.SphereGeometry(0.17, 16, 12), "#78e3e8", 0.25, 0.45);
    head.position.y = 0.73;
    group.add(head);
    const glow = new THREE.PointLight("#56dce6", 1.2, 1.5);
    glow.position.y = 0.7;
    group.add(glow);
  }
  group.traverse((child) => { if (child.isMesh) p.meshes.push(child); });
  scene.add(group);
  parts.push(p);
  group.position.y = type === "train" ? 0.9 : type === "track" ? 0 : type === "coil" ? 0.76 : position.y;
  updateCount();
  return p;
}

function updateCount() {
  document.querySelector("#component-count").textContent = String(Object.keys(definitions).length).padStart(2, "0");
  document.querySelector("#empty-hint").style.display = parts.length ? "none" : "flex";
}

function renderPalette() {
  for (const [type, def] of Object.entries(definitions)) {
    const button = document.createElement("button");
    button.className = "component-item";
    button.draggable = true;
    button.dataset.type = type;
    button.innerHTML = `<span class="component-thumb ${type}">${def.icon}</span><span class="component-copy"><strong>${def.label}</strong><small>${def.detail}</small></span><span class="add-mark">＋</span>`;
    button.addEventListener("click", () => addPart(type));
    button.addEventListener("dragstart", (event) => {
      event.dataTransfer.setData("text/plain", type);
      event.dataTransfer.effectAllowed = "copy";
    });
    palette.appendChild(button);
  }
}

function addPart(type, position) {
  let pos = position;
  if (!pos) {
    const count = parts.length;
    const x = ((count % 5) - 2) * 1.1;
    const z = Math.floor(count / 5) * 1.25 - 0.3;
    pos = new THREE.Vector3(x, 0.5, z);
  }
  const part = createPart(type, pos);
  if (!part) return;
  selectPart(part);
  log(`${definitions[type].label} added to scene`, "good");
  showToast(`${definitions[type].label} added`);
}

function getPartFromObject(object) {
  let current = object;
  while (current && !current.userData.part) current = current.parent;
  return current?.userData.part || null;
}

function selectPart(part) {
  if (selected) {
    for (const item of selected.meshes) {
      if (item.material.emissive) item.material.emissive.set("#000000");
    }
  }
  selected = part;
  if (!part) {
    document.querySelector("#selection-card").style.display = "flex";
    document.querySelector("#property-panel").classList.add("hidden");
    return;
  }
  for (const item of part.meshes) {
    if (item.material.emissive) item.material.emissive.set("#182116");
  }
  document.querySelector("#selection-card").style.display = "none";
  const panel = document.querySelector("#property-panel");
  panel.classList.remove("hidden");
  const def = definitions[part.type];
  panel.innerHTML = `<div class="property-top"><span class="component-thumb ${part.type}">${def.icon}</span><div><strong>${part.label}</strong><small>${def.detail}</small></div></div>
    <label class="property-row"><span>Mass</span><input data-property="mass" type="number" min="0.1" max="10" step="0.1" value="${part.mass.toFixed(1)}"><span>kg</span></label>
    <label class="property-row"><span>Field power</span><input data-property="power" type="number" min="0" max="2" step="0.1" value="${part.power.toFixed(1)}"><span>×</span></label>
    ${part.type === "magnet" ? `<label class="property-row"><span>Pole</span><select data-property="polarity"><option value="north" ${part.polarity === "north" ? "selected" : ""}>North</option><option value="south" ${part.polarity === "south" ? "selected" : ""}>South</option></select></label>` : ""}
    <label class="property-row"><span>Position X</span><input data-property="x" type="number" step="0.1" value="${part.group.position.x.toFixed(1)}"><span>m</span></label>`;
  panel.querySelectorAll("[data-property]").forEach((input) => {
    input.addEventListener("change", () => {
      const key = input.dataset.property;
      const value = key === "polarity" ? input.value : Number(input.value);
      if (key === "x") part.group.position.x = value;
      else part[key] = value;
      log(`${part.label}: ${key} updated`, "info");
    });
  });
}

function deleteSelected() {
  if (!selected) return;
  const label = selected.label;
  scene.remove(selected.group);
  const index = parts.indexOf(selected);
  if (index >= 0) parts.splice(index, 1);
  selectPart(null);
  updateCount();
  log(`${label} removed`, "info");
}

function toGround(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const point = new THREE.Vector3();
  raycaster.ray.intersectPlane(ground, point);
  return point;
}

let pointerStart = null;
renderer.domElement.addEventListener("pointerdown", (event) => {
  pointerStart = { x: event.clientX, y: event.clientY };
});
renderer.domElement.addEventListener("pointerup", (event) => {
  if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
  pointerStart = null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(parts.map((part) => part.group), true).find((item) => getPartFromObject(item.object));
  selectPart(hit ? getPartFromObject(hit.object) : null);
});
sceneWrap.addEventListener("dragover", (event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; });
sceneWrap.addEventListener("drop", (event) => {
  event.preventDefault();
  const type = event.dataTransfer.getData("text/plain");
  if (definitions[type]) {
    const point = toGround(event);
    addPart(type, new THREE.Vector3(point.x, 0.5, point.z));
  }
});

function magneticForce(train, source) {
  const delta = source.group.position.clone().sub(train.group.position);
  const distSq = Math.max(delta.lengthSq(), 0.18);
  const dist = Math.sqrt(distSq);
  const strength = source.power * train.power * 1.4;
  const force = strength / distSq;
  const along = new THREE.Vector3(1, 0, 0);
  const horizontal = delta.clone().setY(0);
  const direction = horizontal.lengthSq() > 0.001 ? horizontal.normalize() : along;
  return { vector: direction.multiplyScalar(force), field: strength / Math.max(distSq, 0.25) };
}

function stepPhysics(dt) {
  const launcher = parts.find((part) => part.type === "launcher");
  const payload = parts.find((part) => part.type === "payload");
  const launchMode = selected?.type === "payload" && launcher && payload;
  const train = launchMode ? null : parts.find((part) => part.type === "train");
  if (!train) {
    if (!payload || !launcher) {
      netForce = 0;
      fieldStrength = 0;
      velocity *= 0.98;
      return;
    }
    const pulse = launchElapsed < 0.75 ? launcher.power * 3.2 : 0;
    netForce = pulse - velocity * 0.18;
    velocity = THREE.MathUtils.clamp(velocity + (netForce / Math.max(payload.mass, 0.2)) * dt, -1, 7);
    payload.group.position.x += velocity * dt;
    payload.vx = velocity;
    fieldStrength = pulse ? launcher.power * 24 : launcher.power * 2;
    launchElapsed += dt;
    return;
  }
  let force = 0;
  let lift = 0;
  let field = 0;
  for (const source of parts) {
    if (source === train || (source.type !== "coil" && source.type !== "magnet")) continue;
    const result = magneticForce(train, source);
    const dx = source.group.position.x - train.group.position.x;
    const polarity = source.type === "magnet" && source.polarity === "south" ? -1 : 1;
    const axial = Math.sign(dx || 1) * result.vector.length() * 0.52 * polarity;
    force += axial;
    field += result.field * 9.5;
    lift += Math.min(0.7, result.field * 0.18);
  }
  const poweredCoils = parts.filter((part) => part.type === "coil");
  if (poweredCoils.length) {
    const nearest = poweredCoils.reduce((best, coil) =>
      Math.abs(coil.group.position.x - train.group.position.x) < Math.abs(best.group.position.x - train.group.position.x) ? coil : best, poweredCoils[0]);
    const dx = nearest.group.position.x - train.group.position.x;
    force += Math.sign(dx || 1) * Math.max(0, 1.8 - Math.abs(dx)) * nearest.power * train.power * 1.2;
  }
  force -= velocity * 0.45;
  const accel = THREE.MathUtils.clamp(force / Math.max(train.mass, 0.2), -4, 4);
  velocity = THREE.MathUtils.clamp(velocity + accel * dt, -5, 5);
  train.group.position.x += velocity * dt;
  train.group.position.y += (train.baseY + Math.min(lift, 0.32) - train.group.position.y) * Math.min(dt * 3, 1);
  train.vx = velocity;
  netForce = force;
  fieldStrength = Math.min(99, field);
}

function updateTelemetry() {
  document.querySelector("#velocity-value").textContent = Math.abs(velocity).toFixed(2);
  document.querySelector("#force-value").innerHTML = `${Math.abs(netForce).toFixed(1)} <i>N</i>`;
  document.querySelector("#field-value").innerHTML = `${fieldStrength.toFixed(1)} <i>mT</i>`;
  document.querySelector("#force-track").style.width = `${Math.min(100, Math.abs(netForce) * 12)}%`;
  document.querySelector("#field-track").style.width = `${Math.min(100, fieldStrength * 2.7)}%`;
  const total = Math.floor(simTime);
  document.querySelector("#time-readout").textContent = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}.${String(Math.floor((simTime % 1) * 100)).padStart(2, "0")}`;
  if (running) {
    chartValues.push(Math.min(65, Math.abs(velocity) * 8));
    chartValues.shift();
    const points = chartValues.map((value, i) => `${(i / (chartValues.length - 1)) * 300},${66 - value}`).join(" ");
    document.querySelector("#velocity-chart").innerHTML = `<path class="chart-fill" d="M0,72 L${points} L300,72 Z"></path><polyline class="chart-line" points="${points}"></polyline>`;
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  controls.update();
  if (running) {
    const scaled = dt * speedMultiplier;
    stepPhysics(scaled);
    simTime += scaled;
    updateTelemetry();
  }
  renderer.render(scene, camera);
}

function setRunning(value) {
  running = value;
  document.querySelector("#play-button").textContent = running ? "Ⅱ" : "▶";
  document.querySelector("#play-button").classList.toggle("running", running);
  document.querySelector(".sim-status").classList.toggle("active", running);
  document.querySelector("#status-text").textContent = running ? "Simulation running" : "Ready to simulate";
  if (running) {
    if (selected?.type === "payload" && parts.some((part) => part.type === "launcher")) {
      launchElapsed = 0;
      log("Conceptual launch pulse started", "good");
    } else log("Simulation started", "good");
  }
  else log("Simulation paused", "info");
}

function resetSimulation() {
  setRunning(false);
  simTime = 0;
  velocity = 0;
  netForce = 0;
  fieldStrength = 0;
  launchElapsed = 0;
  chartValues = Array(30).fill(0);
  for (const part of parts) {
    part.vx = 0;
    if (part.type === "train" || part.type === "payload") {
      part.group.position.x = part.spawnX;
      part.group.position.y = part.baseY;
    }
  }
  updateTelemetry();
  log("Simulation reset", "info");
}

function log(message, kind = "") {
  const list = document.querySelector("#event-log");
  const time = `00:${String(Math.floor(simTime)).padStart(2, "0")}`;
  const item = document.createElement("div");
  item.className = `log-entry ${kind}`;
  item.innerHTML = `<time>${time}</time><span>${message}</span>`;
  list.prepend(item);
  while (list.children.length > 10) list.lastElementChild.remove();
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1600);
}

function resize() {
  const width = sceneHost.clientWidth;
  const height = sceneHost.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

function loadStarterScene() {
  createPart("track", new THREE.Vector3(0, 0, 0));
  createPart("coil", new THREE.Vector3(-2, 0.76, 0));
  createPart("coil", new THREE.Vector3(0.5, 0.76, 0));
  createPart("coil", new THREE.Vector3(3, 0.76, 0));
  createPart("train", new THREE.Vector3(-1, 0.9, 0));
  createPart("controller", new THREE.Vector3(-3.5, 0.2, 1.3));
}

function restoreScene() {
  const saved = localStorage.getItem("field-lab-scene");
  if (!saved) return false;
  try {
    const items = JSON.parse(saved);
    if (!Array.isArray(items) || !items.every((item) =>
      definitions[item.type] && [item.x, item.y, item.z, item.mass, item.power].every(Number.isFinite))) {
      throw new Error("Saved scene data is incomplete or invalid.");
    }
    for (const item of items) {
      createPart(item.type, new THREE.Vector3(item.x, item.y, item.z), item);
    }
    log("Saved scene restored", "good");
    return true;
  } catch (error) {
    log("Saved scene could not be restored; loaded the starter scene instead", "info");
    console.error("Field Lab could not restore the saved scene:", error);
    return false;
  }
}

renderPalette();
const restored = restoreScene();
if (!restored) loadStarterScene();
for (const part of parts) part.spawnX = part.group.position.x;
updateCount();
if (!restored) log("Starter maglev scene loaded", "good");

document.querySelector("#play-button").addEventListener("click", () => setRunning(!running));
document.querySelector("#step-button").addEventListener("click", () => {
  if (running) return;
  stepPhysics(0.08 * speedMultiplier);
  simTime += 0.08 * speedMultiplier;
  updateTelemetry();
});
document.querySelector("#reset-sim").addEventListener("click", resetSimulation);
document.querySelector("#delete-selected").addEventListener("click", deleteSelected);
document.querySelector("#reset-camera").addEventListener("click", () => {
  camera.position.copy(defaultCamera);
  controls.target.set(0, 0.45, 0);
  controls.update();
});
document.querySelector("#clear-log").addEventListener("click", () => { document.querySelector("#event-log").innerHTML = ""; });
document.querySelector("#speed-button").addEventListener("click", (event) => {
  const speeds = [1, 2, 0.5];
  speedMultiplier = speeds[(speeds.indexOf(speedMultiplier) + 1) % speeds.length];
  event.currentTarget.innerHTML = `${speedMultiplier}× <span>⌄</span>`;
});
document.querySelector("#view-toggle").addEventListener("click", (event) => {
  const flat = event.currentTarget.dataset.flat === "true";
  if (flat) {
    camera.position.copy(defaultCamera);
    event.currentTarget.innerHTML = "Perspective <span>⌄</span>";
    event.currentTarget.dataset.flat = "false";
  } else {
    camera.position.set(0, 13, 0.01);
    controls.target.set(0, 0, 0);
    event.currentTarget.innerHTML = "Top view <span>⌄</span>";
    event.currentTarget.dataset.flat = "true";
  }
  controls.update();
});
document.querySelector("#save-scene").addEventListener("click", () => {
  const saved = parts.map((part) => ({
    type: part.type, x: part.group.position.x, y: part.group.position.y, z: part.group.position.z,
    mass: part.mass, power: part.power, polarity: part.polarity, label: part.label,
  }));
  localStorage.setItem("field-lab-scene", JSON.stringify(saved));
  showToast("Scene saved in this browser");
  log("Scene saved locally", "good");
});
window.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    document.querySelector("#save-scene").click();
  } else if (event.key === "Delete" || event.key === "Backspace") {
    if (!["INPUT", "SELECT"].includes(document.activeElement.tagName)) deleteSelected();
  } else if (event.code === "Space" && !["INPUT", "SELECT"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    setRunning(!running);
  }
});
window.addEventListener("resize", resize);
requestAnimationFrame(animate);
