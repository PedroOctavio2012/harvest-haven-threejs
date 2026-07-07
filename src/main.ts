import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './style.css';

type SeedId = 'wheat' | 'carrot' | 'strawberry' | 'pumpkin';
type ToolId = 'plant' | 'water' | 'harvest' | 'move';
type ItemId = SeedId | 'egg' | 'milk' | 'wool';
type AnimalKind = 'chicken' | 'cow' | 'sheep';

interface SeedDef {
  id: SeedId;
  name: string;
  icon: string;
  cost: number;
  growTime: number;
  yield: number;
  xp: number;
  color: number;
  cropColor: number;
  description: string;
}

interface ItemDef {
  id: ItemId;
  name: string;
  icon: string;
}

interface PlotState {
  id: number;
  x: number;
  z: number;
  seedId?: SeedId;
  plantedAt?: number;
  watered: boolean;
  lastStage: number;
}

interface OrderRequirement {
  item: ItemId;
  count: number;
}

interface OrderState {
  id: string;
  customer: string;
  title: string;
  requirements: OrderRequirement[];
  rewardCoins: number;
  rewardXp: number;
  rewardGems: number;
}

interface AnimalState {
  id: string;
  kind: AnimalKind;
  x: number;
  z: number;
  lastCollected: number;
  phase: number;
}

interface GameState {
  coins: number;
  gems: number;
  xp: number;
  level: number;
  energy: number;
  selectedSeed: SeedId;
  selectedTool: ToolId;
  inventory: Record<ItemId, number>;
  plots: PlotState[];
  orders: OrderState[];
  animals: AnimalState[];
  day: number;
  dayStartedAt: number;
}

interface PlotVisual {
  group: THREE.Group;
  base: THREE.Mesh;
  plantGroup: THREE.Group;
  waterSheen: THREE.Mesh;
  highlight: THREE.Mesh;
  readyMarker?: THREE.Sprite;
}

interface AnimalVisual {
  group: THREE.Group;
  halo: THREE.Mesh;
  timerRing: THREE.Mesh;
  target: THREE.Vector3;
}

interface RectObstacle {
  x: number;
  z: number;
  width: number;
  depth: number;
  label: string;
}

const SEEDS: SeedDef[] = [
  {
    id: 'wheat',
    name: 'Sunwheat',
    icon: '🌾',
    cost: 8,
    growTime: 18,
    yield: 3,
    xp: 8,
    color: 0xf6c85f,
    cropColor: 0xf5d976,
    description: 'Fast golden grain. Reliable starter crop for bakery orders.',
  },
  {
    id: 'carrot',
    name: 'Ruby Carrot',
    icon: '🥕',
    cost: 14,
    growTime: 28,
    yield: 4,
    xp: 12,
    color: 0xff8a3d,
    cropColor: 0xff7438,
    description: 'Crunchy market favorite with leafy animated tops.',
  },
  {
    id: 'strawberry',
    name: 'Starberry',
    icon: '🍓',
    cost: 22,
    growTime: 40,
    yield: 5,
    xp: 18,
    color: 0xff4f7d,
    cropColor: 0xff315c,
    description: 'Premium berry crop. Sparkles when ready for harvest.',
  },
  {
    id: 'pumpkin',
    name: 'Moon Pumpkin',
    icon: '🎃',
    cost: 34,
    growTime: 55,
    yield: 4,
    xp: 28,
    color: 0xffa12b,
    cropColor: 0xff8a00,
    description: 'Large showpiece crop for high-value autumn contracts.',
  },
];

const ITEM_DEFS: Record<ItemId, ItemDef> = {
  wheat: { id: 'wheat', name: 'Sunwheat', icon: '🌾' },
  carrot: { id: 'carrot', name: 'Ruby Carrot', icon: '🥕' },
  strawberry: { id: 'strawberry', name: 'Starberry', icon: '🍓' },
  pumpkin: { id: 'pumpkin', name: 'Moon Pumpkin', icon: '🎃' },
  egg: { id: 'egg', name: 'Egg', icon: '🥚' },
  milk: { id: 'milk', name: 'Milk', icon: '🥛' },
  wool: { id: 'wool', name: 'Wool', icon: '🧶' },
};

const ANIMAL_DEFS: Record<AnimalKind, { name: string; icon: string; produce: ItemId; seconds: number; xp: number; coins: number }> = {
  chicken: { name: 'Golden Hen', icon: '🐔', produce: 'egg', seconds: 22, xp: 5, coins: 4 },
  cow: { name: 'Moo-luxe Cow', icon: '🐄', produce: 'milk', seconds: 38, xp: 9, coins: 7 },
  sheep: { name: 'Cloud Sheep', icon: '🐑', produce: 'wool', seconds: 52, xp: 12, coins: 9 },
};

const seedById = Object.fromEntries(SEEDS.map((seed) => [seed.id, seed])) as Record<SeedId, SeedDef>;
const storageKey = 'harvest-haven-threejs-save-v1';
const plotSize = 1.45;
const plotGap = 0.23;
const maxEnergy = 60;
const playerRadius = 0.42;
const dayLengthSeconds = 170;
const root = document.querySelector<HTMLDivElement>('#app');

if (!root) {
  throw new Error('Missing #app root element.');
}

root.innerHTML = `
  <div id="game-root">
    <div id="scene-layer" aria-label="Harvest Haven 3D farm scene"></div>
    <div class="hud" aria-label="Farm management HUD">
      <div class="top-bar" id="top-bar">
        <div class="stat-pill"><span class="icon">🪙</span><span class="label">Coins</span><span class="value" id="coins-value">0</span></div>
        <div class="stat-pill"><span class="icon">💎</span><span class="label">Gems</span><span class="value" id="gems-value">0</span></div>
        <div class="stat-pill"><span class="icon">⚡</span><span class="label">Energy</span><span class="value" id="energy-value">0</span></div>
        <div class="stat-pill"><span class="icon">⭐</span><span class="label">Level</span><span class="value" id="level-value">1</span><div class="xp-shell"><div class="xp-fill" id="xp-fill"></div></div></div>
        <div class="stat-pill"><span class="icon">☀️</span><span class="label">Day</span><span class="value" id="day-value">1</span></div>
      </div>
      <section class="panel left-panel">
        <h2>Harvest Haven</h2>
        <p>Click plots to plant, water, and harvest. Walk with <strong>WASD</strong>/<strong>arrows</strong>, press <strong>E</strong> near a plot or animal, hold <strong>Shift</strong> to sprint.</p>
        <div class="context-card" id="context-card"><strong>Tip:</strong> Select a seed, then click an empty plot.</div>
      </section>
      <section class="panel right-panel">
        <h3>Village Orders</h3>
        <div class="order-list" id="order-list"></div>
        <h3 style="margin-top:14px">Inventory</h3>
        <div class="inventory-grid" id="inventory-grid"></div>
      </section>
      <div class="toast-stack" id="toast-stack"></div>
      <div class="mobile-stick" id="mobile-stick" aria-label="Mobile movement joystick"><div class="knob" id="mobile-stick-knob"></div></div>
      <div class="bottom-bar">
        <div class="seed-rack" id="seed-rack"></div>
        <div class="tool-rack" id="tool-rack"></div>
      </div>
      <div class="watermark">AAA-inspired procedural farm sim • Three.js • No external art</div>
    </div>
  </div>
`;

const sceneLayer = document.querySelector<HTMLDivElement>('#scene-layer')!;
const coinsValue = document.querySelector<HTMLSpanElement>('#coins-value')!;
const gemsValue = document.querySelector<HTMLSpanElement>('#gems-value')!;
const energyValue = document.querySelector<HTMLSpanElement>('#energy-value')!;
const levelValue = document.querySelector<HTMLSpanElement>('#level-value')!;
const dayValue = document.querySelector<HTMLSpanElement>('#day-value')!;
const xpFill = document.querySelector<HTMLDivElement>('#xp-fill')!;
const contextCard = document.querySelector<HTMLDivElement>('#context-card')!;
const seedRack = document.querySelector<HTMLDivElement>('#seed-rack')!;
const toolRack = document.querySelector<HTMLDivElement>('#tool-rack')!;
const orderList = document.querySelector<HTMLDivElement>('#order-list')!;
const inventoryGrid = document.querySelector<HTMLDivElement>('#inventory-grid')!;
const toastStack = document.querySelector<HTMLDivElement>('#toast-stack')!;
const joystick = document.querySelector<HTMLDivElement>('#mobile-stick')!;
const joystickKnob = document.querySelector<HTMLDivElement>('#mobile-stick-knob')!;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb8ecff);
scene.fog = new THREE.Fog(0xb8ecff, 28, 62);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setSize(sceneLayer.clientWidth, sceneLayer.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
sceneLayer.appendChild(renderer.domElement);

const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 140);
camera.position.set(8, 11, 10);
camera.lookAt(0, 0, 0);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.enabled = false;
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.08;
orbitControls.maxPolarAngle = Math.PI * 0.48;
orbitControls.minZoom = 0.65;
orbitControls.maxZoom = 1.8;
orbitControls.target.set(0, 0, 0);

const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clickables: THREE.Object3D[] = [];
const plotVisuals = new Map<number, PlotVisual>();
const animalVisuals = new Map<string, AnimalVisual>();
const obstacles: RectObstacle[] = [];
const animatedObjects: Array<(delta: number, elapsed: number) => void> = [];
const keys = new Set<string>();
const cameraOffset = new THREE.Vector3(8.6, 11.5, 10.3);
const cameraLookOffset = new THREE.Vector3(0, 0.55, 0);
const playerTarget = new THREE.Vector3(0, 0, 0);
const tempVector = new THREE.Vector3();
const touchMove = new THREE.Vector2();
let debugFreeCamera = false;
let hoveredPlotId: number | null = null;
let hoveredAnimalId: string | null = null;
let lastUiTick = 0;
let lastSave = 0;
let lastEnergyRegen = Date.now();
let lastNearestPrompt = '';

function nowMs(): number {
  return Date.now();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatSeconds(seconds: number): string {
  if (seconds <= 0) return 'ready';
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function material(color: number, params: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.02,
    ...params,
  });
}

const mats = {
  grass: material(0x6dc963, { roughness: 0.95 }),
  darkGrass: material(0x2f8a50, { roughness: 0.9 }),
  soil: material(0x6d3f24, { roughness: 0.96 }),
  tilled: material(0x4b2a1b, { roughness: 0.98 }),
  wetSoil: material(0x2d221b, { roughness: 0.78, metalness: 0.03 }),
  wood: material(0x8d5a2c, { roughness: 0.85 }),
  paleWood: material(0xd8a35b, { roughness: 0.78 }),
  stone: material(0x9e998a, { roughness: 0.88 }),
  water: new THREE.MeshPhysicalMaterial({ color: 0x62d5ff, roughness: 0.16, metalness: 0, transmission: 0.18, transparent: true, opacity: 0.62 }),
  gold: material(0xffd166, { roughness: 0.45, emissive: 0x4a2b00, emissiveIntensity: 0.18 }),
  white: material(0xfffbeb, { roughness: 0.66 }),
  black: material(0x1b1b1b, { roughness: 0.8 }),
  red: material(0xb93535, { roughness: 0.78 }),
  roof: material(0x263f5b, { roughness: 0.73 }),
  leaf: material(0x2fa85b, { roughness: 0.82 }),
  leafLight: material(0x7bd85d, { roughness: 0.76 }),
  pumpkin: material(0xff8a00, { roughness: 0.62 }),
};

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const sphereGeo = new THREE.SphereGeometry(0.5, 18, 14);
const lowSphereGeo = new THREE.SphereGeometry(0.5, 12, 8);
const cylinderGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const coneGeo = new THREE.ConeGeometry(0.5, 1, 16);
const ringGeo = new THREE.RingGeometry(0.55, 0.72, 48);
const planeGeo = new THREE.PlaneGeometry(1, 1);

function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, castShadow = true, receiveShadow = true): THREE.Mesh {
  const object = new THREE.Mesh(geometry, mat);
  object.castShadow = castShadow;
  object.receiveShadow = receiveShadow;
  return object;
}

function makeBox(width: number, height: number, depth: number, mat: THREE.Material, y = height / 2): THREE.Mesh {
  const object = mesh(boxGeo, mat);
  object.scale.set(width, height, depth);
  object.position.y = y;
  return object;
}

function makeCylinder(radius: number, height: number, mat: THREE.Material, radialSegments = 16): THREE.Mesh {
  const geo = radialSegments === 16 ? cylinderGeo : new THREE.CylinderGeometry(0.5, 0.5, 1, radialSegments);
  const object = mesh(geo, mat);
  object.scale.set(radius * 2, height, radius * 2);
  object.position.y = height / 2;
  return object;
}

function makeCone(radius: number, height: number, mat: THREE.Material, radialSegments = 16): THREE.Mesh {
  const geo = radialSegments === 16 ? coneGeo : new THREE.ConeGeometry(0.5, 1, radialSegments);
  const object = mesh(geo, mat);
  object.scale.set(radius * 2, height, radius * 2);
  object.position.y = height / 2;
  return object;
}

function makeSphere(radius: number, mat: THREE.Material, lowPoly = false): THREE.Mesh {
  const object = mesh(lowPoly ? lowSphereGeo : sphereGeo, mat);
  object.scale.setScalar(radius * 2);
  object.position.y = radius;
  return object;
}

function makeCanvasTexture(draw: (ctx: CanvasRenderingContext2D, size: number) => void, size = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create canvas texture.');
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function makeGroundTexture(): THREE.CanvasTexture {
  const texture = makeCanvasTexture((ctx, size) => {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#7ed36c');
    grad.addColorStop(0.5, '#5abf5e');
    grad.addColorStop(1, '#3d9f58');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const rng = mulberry32(42);
    for (let i = 0; i < 4200; i += 1) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 3 + rng() * 11;
      const hue = 100 + rng() * 35;
      ctx.strokeStyle = `hsla(${hue}, 52%, ${30 + rng() * 28}%, ${0.08 + rng() * 0.18})`;
      ctx.lineWidth = 0.7 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * 5, y - len);
      ctx.stroke();
    }
    for (let i = 0; i < 75; i += 1) {
      ctx.fillStyle = `rgba(255,255,210,${0.08 + rng() * 0.12})`;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 1 + rng() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  texture.repeat.set(18, 18);
  return texture;
}

function makeSoilTexture(): THREE.CanvasTexture {
  const texture = makeCanvasTexture((ctx, size) => {
    ctx.fillStyle = '#5d3521';
    ctx.fillRect(0, 0, size, size);
    const rng = mulberry32(7);
    for (let y = 20; y < size; y += 44) {
      ctx.strokeStyle = 'rgba(42, 22, 13, .34)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(0, y + Math.sin(y) * 4);
      for (let x = 0; x <= size; x += 24) ctx.lineTo(x, y + Math.sin((x + y) * 0.035) * 7);
      ctx.stroke();
    }
    for (let i = 0; i < 1500; i += 1) {
      const v = 40 + rng() * 80;
      ctx.fillStyle = `rgba(${v}, ${Math.floor(v * 0.58)}, ${Math.floor(v * 0.32)}, ${0.12 + rng() * 0.22})`;
      ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 4, 1 + rng() * 4);
    }
  });
  texture.repeat.set(2, 2);
  return texture;
}

const groundMaterial = material(0x6dc963, { map: makeGroundTexture(), roughness: 0.98 });
const soilTexture = makeSoilTexture();

function createInitialPlots(): PlotState[] {
  const plots: PlotState[] = [];
  const cols = 5;
  const rows = 4;
  const startX = -5.8;
  const startZ = -1.2;
  let id = 1;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      plots.push({
        id,
        x: startX + col * (plotSize + plotGap),
        z: startZ + row * (plotSize + plotGap),
        watered: false,
        lastStage: -1,
      });
      id += 1;
    }
  }
  return plots;
}

function createInitialAnimals(): AnimalState[] {
  const t = nowMs() - 16_000;
  return [
    { id: 'hen-a', kind: 'chicken', x: 7.8, z: 3.8, lastCollected: t, phase: 0.1 },
    { id: 'hen-b', kind: 'chicken', x: 9.3, z: 4.5, lastCollected: t - 8_000, phase: 1.8 },
    { id: 'cow-a', kind: 'cow', x: 7.4, z: 7.2, lastCollected: t, phase: 3.4 },
    { id: 'sheep-a', kind: 'sheep', x: 10.1, z: 7.5, lastCollected: t + 4_000, phase: 4.8 },
  ];
}

function blankInventory(): Record<ItemId, number> {
  return { wheat: 0, carrot: 0, strawberry: 0, pumpkin: 0, egg: 0, milk: 0, wool: 0 };
}

function randomOrder(level: number, index = 0): OrderState {
  const cropPool: ItemId[] = level > 3 ? ['wheat', 'carrot', 'strawberry', 'pumpkin', 'egg', 'milk', 'wool'] : ['wheat', 'carrot', 'strawberry', 'egg'];
  const rng = mulberry32(hashString(`${Date.now()}-${level}-${index}-${Math.random()}`));
  const count = level >= 3 && rng() > 0.45 ? 2 : 1;
  const picked = new Set<ItemId>();
  const requirements: OrderRequirement[] = [];
  for (let i = 0; i < count; i += 1) {
    let item = cropPool[Math.floor(rng() * cropPool.length)];
    let safety = 0;
    while (picked.has(item) && safety < 12) {
      item = cropPool[Math.floor(rng() * cropPool.length)];
      safety += 1;
    }
    picked.add(item);
    const base = item === 'pumpkin' || item === 'milk' || item === 'wool' ? 2 : 3;
    requirements.push({ item, count: base + Math.floor(rng() * (2 + level * 0.35)) });
  }
  const value = requirements.reduce((sum, req) => {
    const seed = SEEDS.find((entry) => entry.id === req.item);
    const animalValue = req.item === 'egg' ? 8 : req.item === 'milk' ? 16 : req.item === 'wool' ? 22 : 0;
    return sum + req.count * (seed ? seed.cost + seed.xp : animalValue);
  }, 0);
  const customers = ['Maple Bakery', 'Juniper Inn', 'Skyship Grocer', 'Luna Festival', 'The Cozy Guild', 'River Pier Chef'];
  const adjectives = ['Premium', 'Fresh', 'Festival', 'Chef\'s', 'Sunrise', 'Deluxe'];
  return {
    id: `${Date.now()}-${index}-${Math.floor(rng() * 999_999)}`,
    customer: customers[Math.floor(rng() * customers.length)],
    title: `${adjectives[Math.floor(rng() * adjectives.length)]} Crate`,
    requirements,
    rewardCoins: Math.round(value * (1.6 + rng() * 0.5) + 15),
    rewardXp: Math.round(value * 0.38 + 8),
    rewardGems: rng() > 0.82 ? 1 : 0,
  };
}

function createDefaultState(): GameState {
  return {
    coins: 180,
    gems: 8,
    xp: 0,
    level: 1,
    energy: maxEnergy,
    selectedSeed: 'wheat',
    selectedTool: 'plant',
    inventory: blankInventory(),
    plots: createInitialPlots(),
    orders: [randomOrder(1, 0), randomOrder(1, 1), randomOrder(2, 2)],
    animals: createInitialAnimals(),
    day: 1,
    dayStartedAt: nowMs(),
  };
}

function normalizeLoadedState(candidate: Partial<GameState>): GameState {
  const defaults = createDefaultState();
  const plots = Array.isArray(candidate.plots) && candidate.plots.length === defaults.plots.length
    ? candidate.plots.map((plot, index) => ({ ...defaults.plots[index], ...plot, lastStage: -1 }))
    : defaults.plots;
  const inventory = { ...blankInventory(), ...(candidate.inventory ?? {}) } as Record<ItemId, number>;
  const orders = Array.isArray(candidate.orders) && candidate.orders.length > 0 ? candidate.orders : defaults.orders;
  const animals = Array.isArray(candidate.animals) && candidate.animals.length > 0 ? candidate.animals : defaults.animals;
  return {
    ...defaults,
    ...candidate,
    inventory,
    plots,
    orders,
    animals,
    selectedSeed: candidate.selectedSeed && seedById[candidate.selectedSeed] ? candidate.selectedSeed : 'wheat',
    selectedTool: candidate.selectedTool ?? 'plant',
    level: Math.max(1, candidate.level ?? defaults.level),
    energy: clamp(candidate.energy ?? defaults.energy, 0, maxEnergy),
  };
}

function loadState(): GameState {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return createDefaultState();
    return normalizeLoadedState(JSON.parse(raw) as Partial<GameState>);
  } catch (error) {
    console.warn('Could not load save. Starting a fresh farm.', error);
    return createDefaultState();
  }
}

let state = loadState();

function saveState(force = false): void {
  const t = nowMs();
  if (!force && t - lastSave < 1300) return;
  lastSave = t;
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function addToast(message: string, tone: 'good' | 'warn' | 'magic' = 'good'): void {
  const toast = document.createElement('div');
  toast.className = 'toast';
  const color = tone === 'warn' ? '#ffcc9c' : tone === 'magic' ? '#d8c0ff' : '#fffdf0';
  toast.style.color = color;
  toast.textContent = message;
  toastStack.prepend(toast);
  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-12px) scale(.98)';
    toast.style.transition = 'opacity .28s ease, transform .28s ease';
  }, 2600);
  window.setTimeout(() => toast.remove(), 3100);
}

function xpForLevel(level: number): number {
  return Math.round(80 + (level - 1) * 55 + Math.pow(level - 1, 1.6) * 22);
}

function addXp(amount: number): void {
  state.xp += amount;
  let required = xpForLevel(state.level);
  while (state.xp >= required) {
    state.xp -= required;
    state.level += 1;
    state.gems += 2;
    state.energy = maxEnergy;
    addToast(`Level ${state.level}! Full energy and +2 gems.`, 'magic');
    required = xpForLevel(state.level);
  }
}

function spendEnergy(amount: number): boolean {
  if (state.energy < amount) {
    addToast('Out of energy. It regenerates while you play.', 'warn');
    return false;
  }
  state.energy -= amount;
  return true;
}

function getPlotStage(plot: PlotState, t = nowMs()): number {
  if (!plot.seedId || !plot.plantedAt) return 0;
  const seed = seedById[plot.seedId];
  const effective = seed.growTime * 1000 * (plot.watered ? 0.58 : 1);
  const progress = clamp((t - plot.plantedAt) / effective, 0, 1);
  if (progress >= 1) return 4;
  if (progress >= 0.66) return 3;
  if (progress >= 0.33) return 2;
  return 1;
}

function getPlotProgress(plot: PlotState, t = nowMs()): number {
  if (!plot.seedId || !plot.plantedAt) return 0;
  const seed = seedById[plot.seedId];
  const effective = seed.growTime * 1000 * (plot.watered ? 0.58 : 1);
  return clamp((t - plot.plantedAt) / effective, 0, 1);
}

function timeUntilReady(plot: PlotState, t = nowMs()): number {
  if (!plot.seedId || !plot.plantedAt) return 0;
  const seed = seedById[plot.seedId];
  const effective = seed.growTime * (plot.watered ? 0.58 : 1);
  return Math.max(0, effective - (t - plot.plantedAt) / 1000);
}

function tagData(object: THREE.Object3D, data: Record<string, unknown>): void {
  Object.assign(object.userData, data);
  object.traverse((child) => Object.assign(child.userData, data));
}

function findData<T>(object: THREE.Object3D | null, key: string): T | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData[key] !== undefined) return current.userData[key] as T;
    current = current.parent;
  }
  return null;
}

function setContext(html: string): void {
  if (lastNearestPrompt === html) return;
  lastNearestPrompt = html;
  contextCard.innerHTML = html;
}

function createLabelSprite(text: string, color = '#ffe580', width = 220): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 92;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not make label sprite.');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.shadowColor = 'rgba(0,0,0,.32)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = 'rgba(22, 36, 23, .82)';
  roundRect(ctx, 10, 10, canvas.width - 20, 58, 20);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,.45)';
  ctx.lineWidth = 3;
  roundRect(ctx, 10, 10, canvas.width - 20, 58, 20);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = '900 24px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, 39);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.65, 0.69, 1);
  return sprite;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createWorld(): void {
  const ground = mesh(new THREE.PlaneGeometry(80, 80, 16, 16), groundMaterial, false, true);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);

  createLighting();
  createPaths();
  createRiver();
  createBuildings();
  createFences();
  createOrchardAndDecor();
  createGrassBlades();
  createPlots();
  createAnimals();
  createPlayer();
  createAtmospherics();
}

let sunLight: THREE.DirectionalLight;
let hemiLight: THREE.HemisphereLight;
let player: THREE.Group;
let playerBody: THREE.Group;
let playerTool: THREE.Group;
let playerStepPhase = 0;

function createLighting(): void {
  hemiLight = new THREE.HemisphereLight(0xcff6ff, 0x6b4b22, 1.25);
  hemiLight.position.set(0, 40, 0);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xfff1c2, 3.1);
  sunLight.position.set(-15, 24, 12);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -24;
  sunLight.shadow.camera.right = 24;
  sunLight.shadow.camera.top = 24;
  sunLight.shadow.camera.bottom = -24;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 60;
  sunLight.shadow.bias = -0.00012;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);

  const fill = new THREE.DirectionalLight(0x8fd7ff, 0.6);
  fill.position.set(16, 10, -12);
  scene.add(fill);

  const barnLamp = new THREE.PointLight(0xffad47, 1.6, 9, 2);
  barnLamp.position.set(5.7, 3.2, -5.2);
  scene.add(barnLamp);

  const marketLamp = new THREE.PointLight(0xffd27a, 1.15, 8, 2);
  marketLamp.position.set(-9, 2.4, -6.4);
  scene.add(marketLamp);
}

function createPaths(): void {
  const pathMat = material(0xd8b678, { roughness: 0.94 });
  const strips = [
    { x: 0, z: -5.6, w: 23, d: 2.2, r: 0 },
    { x: -1.4, z: 2.2, w: 2.1, d: 13, r: 0 },
    { x: 5.7, z: -1, w: 2.1, d: 7.2, r: 0 },
    { x: 8.7, z: 5.8, w: 6.4, d: 2, r: 0 },
  ];
  for (const strip of strips) {
    const path = mesh(planeGeo, pathMat, false, true);
    path.scale.set(strip.w, strip.d, 1);
    path.rotation.x = -Math.PI / 2;
    path.position.set(strip.x, 0.012, strip.z);
    scene.add(path);
  }
  const stoneMat = material(0xc8be9f, { roughness: 0.9 });
  const rng = mulberry32(303);
  for (let i = 0; i < 75; i += 1) {
    const pebble = makeCylinder(0.05 + rng() * 0.08, 0.025, stoneMat, 7);
    pebble.scale.x *= 1.4 + rng();
    const inMain = rng() > 0.4;
    pebble.position.x = inMain ? -11 + rng() * 22 : -2.4 + rng() * 2;
    pebble.position.z = inMain ? -6.5 + rng() * 1.7 : -4.3 + rng() * 12;
    pebble.position.y = 0.035;
    pebble.rotation.y = rng() * Math.PI;
    scene.add(pebble);
  }
}

function createRiver(): void {
  const riverGroup = new THREE.Group();
  const water = mesh(new THREE.PlaneGeometry(12, 4, 20, 4), mats.water, false, true);
  water.rotation.x = -Math.PI / 2;
  water.position.set(-13.5, 0.035, 6.2);
  water.rotation.z = -0.12;
  riverGroup.add(water);
  const bankMat = material(0xc9aa77, { roughness: 0.9 });
  for (const dz of [-2.08, 2.08]) {
    const bank = mesh(new THREE.PlaneGeometry(12.5, 0.45, 10, 1), bankMat, false, true);
    bank.rotation.x = -Math.PI / 2;
    bank.rotation.z = -0.12;
    bank.position.set(-13.5, 0.045, 6.2 + dz);
    riverGroup.add(bank);
  }
  animatedObjects.push((delta, elapsed) => {
    water.position.y = 0.035 + Math.sin(elapsed * 1.8) * 0.012;
    (water.material as THREE.MeshPhysicalMaterial).opacity = 0.58 + Math.sin(elapsed * 1.4) * 0.04;
    water.rotation.z = -0.12 + Math.sin(elapsed * 0.3) * 0.015;
    void delta;
  });
  scene.add(riverGroup);
}

function addObstacle(x: number, z: number, width: number, depth: number, label: string): void {
  obstacles.push({ x, z, width, depth, label });
}

function createBuildings(): void {
  const barn = new THREE.Group();
  const base = makeBox(4.2, 2.7, 3.5, mats.red);
  base.position.set(0, 1.35, 0);
  barn.add(base);
  const roof = makeCone(2.9, 1.55, material(0x6f2633, { roughness: 0.7 }), 4);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 3.2, 0);
  roof.scale.z = 0.74;
  barn.add(roof);
  const door = makeBox(1.28, 1.75, 0.08, material(0x56321d), 0.9);
  door.position.set(0, 0.9, 1.8);
  barn.add(door);
  const cross1 = makeBox(1.45, 0.08, 0.1, mats.paleWood, 1);
  cross1.position.set(0, 1, 1.86);
  cross1.rotation.z = 0.76;
  barn.add(cross1);
  const cross2 = cross1.clone();
  cross2.rotation.z = -0.76;
  barn.add(cross2);
  const loft = makeBox(0.9, 0.55, 0.08, material(0xfff1b8), 2.12);
  loft.position.set(0, 2.12, 1.81);
  barn.add(loft);
  barn.position.set(6.1, 0, -5.6);
  scene.add(barn);
  addObstacle(6.1, -5.6, 5.0, 4.2, 'barn');

  const silo = new THREE.Group();
  const body = makeCylinder(0.85, 3.5, material(0xded8c8), 24);
  silo.add(body);
  const top = makeCone(0.9, 0.9, material(0x9aa6ad), 24);
  top.position.y = 3.65;
  silo.add(top);
  const bandMat = material(0x9d8e7d, { metalness: 0.1, roughness: 0.55 });
  for (let i = 0; i < 3; i += 1) {
    const band = makeCylinder(0.86, 0.045, bandMat, 24);
    band.position.y = 0.8 + i * 0.85;
    silo.add(band);
  }
  silo.position.set(9.2, 0, -5.4);
  scene.add(silo);
  addObstacle(9.2, -5.4, 2.1, 2.1, 'silo');

  const house = new THREE.Group();
  house.add(makeBox(3.3, 2.1, 3, material(0xffe7c1), 1.05));
  const houseRoof = makeCone(2.35, 1.25, material(0x347d59), 4);
  houseRoof.rotation.y = Math.PI / 4;
  houseRoof.position.y = 2.6;
  house.add(houseRoof);
  const porch = makeBox(3.8, 0.22, 1.1, mats.paleWood, 0.13);
  porch.position.set(0, 0.13, 1.98);
  house.add(porch);
  for (const x of [-1.15, 1.15]) {
    const win = makeBox(0.62, 0.62, 0.07, material(0x9de8ff, { roughness: 0.2, emissive: 0x123247, emissiveIntensity: 0.06 }), 1.38);
    win.position.set(x, 1.38, 1.54);
    house.add(win);
  }
  house.position.set(-8.5, 0, -7.5);
  scene.add(house);
  addObstacle(-8.5, -7.5, 4.2, 4.0, 'farmhouse');

  const market = new THREE.Group();
  const counter = makeBox(4.2, 0.82, 1.35, mats.wood, 0.45);
  market.add(counter);
  for (const x of [-1.8, 1.8]) {
    for (const z of [-0.5, 0.5]) {
      const post = makeCylinder(0.08, 2.1, mats.paleWood, 8);
      post.position.set(x, 1.05, z);
      market.add(post);
    }
  }
  const canopy = makeBox(4.8, 0.24, 1.85, material(0xffdf6e), 2.18);
  canopy.rotation.z = 0.03;
  market.add(canopy);
  for (let i = 0; i < 5; i += 1) {
    const crate = makeBox(0.62, 0.42, 0.52, mats.paleWood, 0.21);
    crate.position.set(-1.6 + i * 0.8, 0.96, 0.05 + (i % 2) * 0.2);
    market.add(crate);
    const fruit = makeSphere(0.13, material(SEEDS[i % SEEDS.length].cropColor), true);
    fruit.position.set(crate.position.x, 1.2, crate.position.z);
    market.add(fruit);
  }
  market.position.set(-9.4, 0, -5.5);
  scene.add(market);
  addObstacle(-9.4, -5.5, 5.2, 2.3, 'market stand');

  const greenhouse = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xc8fff3, transparent: true, opacity: 0.33, roughness: 0.06, metalness: 0, transmission: 0.32 });
  greenhouse.add(makeBox(3.5, 1.7, 2.3, glassMat, 0.85));
  for (const x of [-1.7, 0, 1.7]) {
    const rib = makeBox(0.08, 1.86, 2.45, material(0xffffff, { roughness: 0.45, metalness: 0.12 }), 0.93);
    rib.position.x = x;
    greenhouse.add(rib);
  }
  greenhouse.position.set(-12.2, 0, 0.2);
  scene.add(greenhouse);
  addObstacle(-12.2, 0.2, 4.1, 2.9, 'greenhouse');

  createWindmill();
}

function createWindmill(): void {
  const windmill = new THREE.Group();
  const tower = makeCone(0.78, 3.4, material(0xe9dcc4), 5);
  tower.position.y = 1.7;
  windmill.add(tower);
  const cap = makeBox(1.35, 0.9, 1.15, material(0x9f5b43), 0.45);
  cap.position.set(0, 3.28, 0);
  windmill.add(cap);
  const hub = makeCylinder(0.18, 0.18, mats.gold, 16);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, 3.3, 0.65);
  windmill.add(hub);
  const blades = new THREE.Group();
  for (let i = 0; i < 4; i += 1) {
    const blade = makeBox(0.18, 1.65, 0.065, material(0xf5ead1), 0.82);
    blade.position.y = 0.72;
    blade.rotation.z = (i * Math.PI) / 2;
    blades.add(blade);
  }
  blades.position.set(0, 3.3, 0.78);
  windmill.add(blades);
  windmill.position.set(12.1, 0, -0.7);
  scene.add(windmill);
  addObstacle(12.1, -0.7, 2.4, 2.2, 'windmill');
  animatedObjects.push((delta) => {
    blades.rotation.z += delta * 1.9;
  });
}

function createFences(): void {
  const fenceMat = material(0xb77d3e, { roughness: 0.86 });
  function fencePost(x: number, z: number): void {
    const post = makeBox(0.18, 0.75, 0.18, fenceMat, 0.38);
    post.position.set(x, 0.38, z);
    scene.add(post);
  }
  function rail(x: number, z: number, w: number, d: number): void {
    const object = makeBox(w, 0.13, d, fenceMat, 0.55);
    object.position.set(x, 0.55, z);
    scene.add(object);
  }
  for (let x = -14; x <= 14; x += 1.6) {
    if (Math.abs(x + 1) < 2.2) continue;
    fencePost(x, -10.3);
    rail(x + 0.8, -10.3, 1.2, 0.11);
  }
  for (let x = -14; x <= 14; x += 1.6) {
    fencePost(x, 11.3);
    rail(x + 0.8, 11.3, 1.2, 0.11);
  }
  for (let z = -9.2; z <= 10.2; z += 1.6) {
    fencePost(-15.2, z);
    rail(-15.2, z + 0.8, 0.11, 1.2);
    fencePost(15.2, z);
    rail(15.2, z + 0.8, 0.11, 1.2);
  }

  // Animal paddock
  for (let x = 5.2; x <= 12.2; x += 1.4) {
    fencePost(x, 2.5);
    fencePost(x, 9.3);
    rail(x + 0.7, 2.5, 1.0, 0.1);
    rail(x + 0.7, 9.3, 1.0, 0.1);
  }
  for (let z = 2.8; z <= 9; z += 1.35) {
    fencePost(5.2, z);
    fencePost(12.2, z);
    rail(5.2, z + 0.68, 0.1, 1.0);
    rail(12.2, z + 0.68, 0.1, 1.0);
  }
}

function createOrchardAndDecor(): void {
  const rng = mulberry32(90);
  for (let i = 0; i < 28; i += 1) {
    const onEdge = i < 18;
    const x = onEdge ? -14 + rng() * 28 : -13 + rng() * 5;
    const z = onEdge ? (rng() > 0.5 ? -12.8 + rng() * 1.8 : 12.6 - rng() * 2.4) : -2 + rng() * 10;
    if (x > 4 && z > 2) continue;
    createTree(x, z, 0.75 + rng() * 0.55, rng);
  }
  for (let i = 0; i < 15; i += 1) {
    const hay = makeCylinder(0.38 + rng() * 0.12, 0.6, material(0xd9aa43), 14);
    hay.rotation.z = Math.PI / 2;
    hay.position.set(2.7 + rng() * 2.3, 0.38, -7.6 + rng() * 2.1);
    hay.rotation.y = rng() * Math.PI;
    scene.add(hay);
  }
  for (let i = 0; i < 34; i += 1) {
    const flower = new THREE.Group();
    const stem = makeCylinder(0.015, 0.18, mats.leafLight, 5);
    flower.add(stem);
    const bloom = makeSphere(0.06, material([0xff7bac, 0xffe76b, 0xb98cff, 0xffffff][i % 4]), true);
    bloom.position.y = 0.19;
    flower.add(bloom);
    flower.position.set(-11 + rng() * 9, 0, -8.9 + rng() * 2.5);
    scene.add(flower);
  }
}

function createTree(x: number, z: number, scale: number, rng: () => number): void {
  const tree = new THREE.Group();
  const trunk = makeCylinder(0.14 * scale, 1.0 * scale, material(0x7a4b2a), 8);
  tree.add(trunk);
  const leafColors = [0x2f9f5a, 0x4fbd62, 0x71c85d];
  for (let i = 0; i < 4; i += 1) {
    const canopy = makeSphere((0.55 + rng() * 0.25) * scale, material(leafColors[i % leafColors.length], { roughness: 0.95 }), true);
    canopy.position.set((rng() - 0.5) * 0.55 * scale, (1.08 + rng() * 0.35) * scale, (rng() - 0.5) * 0.55 * scale);
    tree.add(canopy);
  }
  tree.position.set(x, 0, z);
  tree.rotation.y = rng() * Math.PI;
  scene.add(tree);
}

function createGrassBlades(): void {
  const count = 850;
  const grassGeo = new THREE.ConeGeometry(0.035, 0.28, 3);
  const grassMat = material(0x4cae55, { roughness: 0.98 });
  const instanced = new THREE.InstancedMesh(grassGeo, grassMat, count);
  instanced.castShadow = true;
  instanced.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const rng = mulberry32(515);
  let placed = 0;
  while (placed < count) {
    const x = -15 + rng() * 30;
    const z = -10 + rng() * 21;
    if ((x > -7.4 && x < 2.4 && z > -2.7 && z < 6.6) || (x > 4.2 && x < 12.8 && z > 1.8 && z < 9.8)) continue;
    dummy.position.set(x, 0.14, z);
    dummy.rotation.set((rng() - 0.5) * 0.28, rng() * Math.PI, (rng() - 0.5) * 0.28);
    const s = 0.55 + rng() * 1.55;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    instanced.setMatrixAt(placed, dummy.matrix);
    placed += 1;
  }
  scene.add(instanced);
}

function createPlots(): void {
  for (const plot of state.plots) {
    const visual = createPlotVisual(plot);
    plotVisuals.set(plot.id, visual);
    scene.add(visual.group);
    clickables.push(visual.group);
    updatePlotVisual(plot, true);
  }
}

function createPlotVisual(plot: PlotState): PlotVisual {
  const group = new THREE.Group();
  group.position.set(plot.x, 0, plot.z);
  tagData(group, { plotId: plot.id, interactiveType: 'plot' });

  const baseMat = material(0x5b351f, { map: soilTexture, roughness: 0.98 });
  const base = makeBox(plotSize, 0.2, plotSize, baseMat, 0.1);
  base.name = `Plot ${plot.id} soil`;
  group.add(base);

  const borderMat = material(0x9b612e, { roughness: 0.82 });
  const rails = [
    { x: 0, z: plotSize / 2 + 0.05, w: plotSize + 0.18, d: 0.1 },
    { x: 0, z: -plotSize / 2 - 0.05, w: plotSize + 0.18, d: 0.1 },
    { x: plotSize / 2 + 0.05, z: 0, w: 0.1, d: plotSize + 0.18 },
    { x: -plotSize / 2 - 0.05, z: 0, w: 0.1, d: plotSize + 0.18 },
  ];
  for (const rail of rails) {
    const object = makeBox(rail.w, 0.12, rail.d, borderMat, 0.27);
    object.position.set(rail.x, 0.27, rail.z);
    group.add(object);
  }

  const furrowMat = material(0x311c13, { roughness: 1 });
  for (let i = -1; i <= 1; i += 1) {
    const furrow = makeBox(plotSize * 0.72, 0.035, 0.045, furrowMat, 0.22);
    furrow.position.set(0, 0.225, i * 0.34);
    group.add(furrow);
  }

  const waterSheen = mesh(new THREE.PlaneGeometry(plotSize * 0.9, plotSize * 0.9), new THREE.MeshBasicMaterial({ color: 0x7de5ff, transparent: true, opacity: 0.0, depthWrite: false }), false, false);
  waterSheen.rotation.x = -Math.PI / 2;
  waterSheen.position.y = 0.245;
  group.add(waterSheen);

  const highlight = mesh(new THREE.PlaneGeometry(plotSize + 0.35, plotSize + 0.35), new THREE.MeshBasicMaterial({ color: 0xfff19a, transparent: true, opacity: 0.22, depthWrite: false }), false, false);
  highlight.rotation.x = -Math.PI / 2;
  highlight.position.y = 0.255;
  highlight.visible = false;
  group.add(highlight);

  const plantGroup = new THREE.Group();
  plantGroup.position.y = 0.24;
  group.add(plantGroup);

  tagData(group, { plotId: plot.id, interactiveType: 'plot' });
  return { group, base, plantGroup, waterSheen, highlight };
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

function createCrop(plot: PlotState, stage: number): THREE.Group {
  const group = new THREE.Group();
  if (!plot.seedId) return group;
  const seed = seedById[plot.seedId];
  const rng = mulberry32(hashString(`${plot.id}-${plot.seedId}`));
  const vigor = stage / 4;
  const stemMat = material(seed.id === 'wheat' ? 0xcaa446 : 0x3ea75a, { roughness: 0.85 });
  const leafMat = material(seed.id === 'pumpkin' ? 0x347f3e : 0x4dbb5c, { roughness: 0.88 });
  const fruitMat = material(seed.cropColor, { roughness: seed.id === 'strawberry' ? 0.44 : 0.68, emissive: seed.id === 'strawberry' ? 0x320008 : 0x000000, emissiveIntensity: seed.id === 'strawberry' ? 0.08 : 0 });

  if (seed.id === 'wheat') {
    const count = stage >= 4 ? 11 : stage >= 3 ? 8 : stage >= 2 ? 6 : 4;
    for (let i = 0; i < count; i += 1) {
      const stalk = makeCylinder(0.018, 0.25 + vigor * 0.78, stemMat, 5);
      stalk.position.set((rng() - 0.5) * 0.9, stalk.position.y, (rng() - 0.5) * 0.9);
      stalk.rotation.x = (rng() - 0.5) * 0.22;
      stalk.rotation.z = (rng() - 0.5) * 0.22;
      group.add(stalk);
      if (stage >= 3) {
        const grain = makeCone(0.07, 0.26, material(0xf8da78, { roughness: 0.8 }), 6);
        grain.position.set(stalk.position.x, 0.72 + vigor * 0.32, stalk.position.z);
        grain.rotation.x = stalk.rotation.x;
        grain.rotation.z = stalk.rotation.z;
        group.add(grain);
      }
    }
  } else if (seed.id === 'carrot') {
    const count = stage >= 4 ? 9 : stage >= 3 ? 7 : 5;
    for (let i = 0; i < count; i += 1) {
      const x = (rng() - 0.5) * 0.95;
      const z = (rng() - 0.5) * 0.95;
      const leaves = makeCone(0.11 + vigor * 0.04, 0.35 + vigor * 0.28, leafMat, 7);
      leaves.position.set(x, 0.18 + vigor * 0.18, z);
      leaves.rotation.x = (rng() - 0.5) * 0.38;
      leaves.rotation.z = (rng() - 0.5) * 0.38;
      group.add(leaves);
      if (stage >= 4) {
        const root = makeCone(0.095, 0.35, fruitMat, 10);
        root.position.set(x, 0.12, z);
        root.rotation.x = Math.PI;
        group.add(root);
      }
    }
  } else if (seed.id === 'strawberry') {
    const count = stage >= 4 ? 8 : stage >= 3 ? 6 : 4;
    for (let i = 0; i < count; i += 1) {
      const x = (rng() - 0.5) * 0.95;
      const z = (rng() - 0.5) * 0.95;
      const bush = makeSphere(0.13 + vigor * 0.06, leafMat, true);
      bush.position.set(x, 0.18 + vigor * 0.12, z);
      bush.scale.y *= 0.56;
      group.add(bush);
      if (stage >= 3) {
        for (let j = 0; j < (stage >= 4 ? 3 : 1); j += 1) {
          const berry = makeSphere(0.055 + rng() * 0.025, fruitMat, true);
          berry.position.set(x + (rng() - 0.5) * 0.22, 0.35 + rng() * 0.12, z + (rng() - 0.5) * 0.22);
          group.add(berry);
        }
      }
    }
  } else {
    // Pumpkins: sprawling vines and big fruit.
    const vineMat = material(0x2f8a43, { roughness: 0.9 });
    for (let i = 0; i < 6; i += 1) {
      const vine = makeBox(0.62 + rng() * 0.35, 0.045, 0.045, vineMat, 0.07);
      vine.position.set((rng() - 0.5) * 0.65, 0.09, (rng() - 0.5) * 0.65);
      vine.rotation.y = rng() * Math.PI;
      group.add(vine);
    }
    const fruitCount = stage >= 4 ? 4 : stage >= 3 ? 2 : 0;
    for (let i = 0; i < fruitCount; i += 1) {
      const pumpkin = makeSphere(0.18 + vigor * 0.11, fruitMat, false);
      pumpkin.scale.y *= 0.72;
      pumpkin.position.set((rng() - 0.5) * 0.85, 0.19 + vigor * 0.06, (rng() - 0.5) * 0.85);
      group.add(pumpkin);
      const stem = makeCylinder(0.025, 0.14, material(0x6c5d2c), 6);
      stem.position.set(pumpkin.position.x, 0.42 + vigor * 0.06, pumpkin.position.z);
      stem.rotation.z = 0.3;
      group.add(stem);
    }
    if (stage < 3) {
      for (let i = 0; i < 5; i += 1) {
        const leaf = makeSphere(0.09 + vigor * 0.04, leafMat, true);
        leaf.scale.y *= 0.35;
        leaf.position.set((rng() - 0.5) * 0.8, 0.13, (rng() - 0.5) * 0.8);
        group.add(leaf);
      }
    }
  }

  tagData(group, { plotId: plot.id, interactiveType: 'plot' });
  return group;
}

function updatePlotVisual(plot: PlotState, force = false): void {
  const visual = plotVisuals.get(plot.id);
  if (!visual) return;
  const stage = getPlotStage(plot);
  if (!force && stage === plot.lastStage) {
    visual.waterSheen.visible = plot.watered && stage < 4;
    return;
  }
  plot.lastStage = stage;
  clearGroup(visual.plantGroup);
  if (visual.readyMarker) {
    visual.group.remove(visual.readyMarker);
    visual.readyMarker = undefined;
  }

  const baseMat = visual.base.material as THREE.MeshStandardMaterial;
  if (!plot.seedId) {
    baseMat.color.setHex(0x6b4026);
    visual.waterSheen.visible = false;
  } else {
    baseMat.color.setHex(plot.watered ? 0x35261d : 0x56311f);
    visual.waterSheen.visible = plot.watered && stage < 4;
    (visual.waterSheen.material as THREE.MeshBasicMaterial).opacity = plot.watered ? 0.22 : 0;
    visual.plantGroup.add(createCrop(plot, stage));
    if (stage >= 4) {
      const marker = createLabelSprite(`${seedById[plot.seedId].icon} READY`, '#fff1a5');
      marker.position.set(0, 2.0, 0);
      visual.group.add(marker);
      visual.readyMarker = marker;
    }
  }
  tagData(visual.group, { plotId: plot.id, interactiveType: 'plot' });
}

function createAnimals(): void {
  for (const animal of state.animals) {
    const visual = createAnimalVisual(animal);
    animalVisuals.set(animal.id, visual);
    scene.add(visual.group);
    clickables.push(visual.group);
  }
}

function createAnimalVisual(animal: AnimalState): AnimalVisual {
  const group = new THREE.Group();
  group.position.set(animal.x, 0, animal.z);
  group.rotation.y = animal.phase;
  tagData(group, { animalId: animal.id, interactiveType: 'animal' });

  const halo = mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff19a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), false, false);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.035;
  group.add(halo);

  const timerRing = mesh(new THREE.RingGeometry(0.78, 0.86, 48, 1, 0, Math.PI * 1.99), new THREE.MeshBasicMaterial({ color: 0x8cf7ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }), false, false);
  timerRing.rotation.x = -Math.PI / 2;
  timerRing.position.y = 0.06;
  group.add(timerRing);

  if (animal.kind === 'chicken') {
    const body = makeSphere(0.32, mats.white, true);
    body.scale.set(1.05, 0.85, 1.25);
    body.position.y = 0.42;
    group.add(body);
    const head = makeSphere(0.18, mats.white, true);
    head.position.set(0, 0.7, 0.32);
    group.add(head);
    const comb = makeSphere(0.065, material(0xff4056), true);
    comb.position.set(0, 0.89, 0.3);
    group.add(comb);
    const beak = makeCone(0.07, 0.18, material(0xffb23f), 8);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.7, 0.53);
    group.add(beak);
    for (const x of [-0.12, 0.12]) {
      const leg = makeCylinder(0.018, 0.25, material(0xffb23f), 6);
      leg.position.set(x, 0.14, 0.02);
      group.add(leg);
    }
  } else if (animal.kind === 'cow') {
    const body = makeBox(0.95, 0.56, 0.52, mats.white, 0.48);
    body.position.z = 0;
    group.add(body);
    const spotMat = mats.black;
    for (const [x, z] of [[-0.24, 0.27], [0.22, -0.18], [0.04, 0.08]]) {
      const spot = makeSphere(0.13, spotMat, true);
      spot.scale.y = 0.08;
      spot.position.set(x, 0.79, z);
      group.add(spot);
    }
    const head = makeBox(0.42, 0.38, 0.42, mats.white, 0.55);
    head.position.set(0, 0.58, 0.53);
    group.add(head);
    const nose = makeBox(0.32, 0.16, 0.12, material(0xffb6b6), 0.5);
    nose.position.set(0, 0.48, 0.79);
    group.add(nose);
    for (const x of [-0.2, 0.2]) {
      const horn = makeCone(0.055, 0.18, material(0xfff4ce), 8);
      horn.rotation.z = x < 0 ? 0.5 : -0.5;
      horn.position.set(x, 0.87, 0.46);
      group.add(horn);
      const leg = makeCylinder(0.055, 0.42, mats.black, 7);
      leg.position.set(x * 1.7, 0.2, -0.15);
      group.add(leg);
      const leg2 = leg.clone();
      leg2.position.z = 0.22;
      group.add(leg2);
    }
  } else {
    const woolMat = material(0xf4f1df, { roughness: 0.98 });
    for (let i = 0; i < 7; i += 1) {
      const puff = makeSphere(0.23, woolMat, true);
      puff.position.set((i - 3) * 0.12, 0.48 + (i % 2) * 0.09, (i % 3 - 1) * 0.16);
      group.add(puff);
    }
    const face = makeSphere(0.18, material(0x4e3b31), true);
    face.scale.z = 1.18;
    face.position.set(0, 0.48, 0.48);
    group.add(face);
    for (const x of [-0.22, 0.22]) {
      const leg = makeCylinder(0.045, 0.32, material(0x4e3b31), 7);
      leg.position.set(x, 0.16, -0.05);
      group.add(leg);
      const leg2 = leg.clone();
      leg2.position.z = 0.22;
      group.add(leg2);
    }
  }

  tagData(group, { animalId: animal.id, interactiveType: 'animal' });
  return { group, halo, timerRing, target: new THREE.Vector3(animal.x, 0, animal.z) };
}

function createPlayer(): void {
  player = new THREE.Group();
  player.name = 'Player farmhand';
  player.position.set(-4.5, 0, -6.5);

  const shadow = mesh(new THREE.CircleGeometry(0.48, 32), new THREE.MeshBasicMaterial({ color: 0x15321c, transparent: true, opacity: 0.22, depthWrite: false }), false, false);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  player.add(shadow);

  const ring = mesh(new THREE.RingGeometry(0.48, 0.57, 40), new THREE.MeshBasicMaterial({ color: 0xffe37a, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }), false, false);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  player.add(ring);

  playerBody = new THREE.Group();
  const legsMat = material(0x2c5f8f);
  const bootMat = material(0x3b241b);
  for (const x of [-0.13, 0.13]) {
    const leg = makeCylinder(0.055, 0.45, legsMat, 8);
    leg.position.set(x, 0.23, 0);
    playerBody.add(leg);
    const boot = makeBox(0.16, 0.08, 0.24, bootMat, 0.045);
    boot.position.set(x, 0.045, 0.05);
    playerBody.add(boot);
  }
  const torso = makeSphere(0.31, material(0x60b870), true);
  torso.scale.set(0.82, 1.2, 0.62);
  torso.position.y = 0.78;
  playerBody.add(torso);
  const scarf = makeBox(0.48, 0.08, 0.08, material(0xffd166), 1.01);
  scarf.position.z = 0.25;
  playerBody.add(scarf);
  const head = makeSphere(0.22, material(0xffc996), false);
  head.position.y = 1.23;
  playerBody.add(head);
  const hat = makeCone(0.34, 0.2, material(0xd99f42), 20);
  hat.position.y = 1.48;
  hat.scale.y = 0.72;
  playerBody.add(hat);
  const brim = makeCylinder(0.34, 0.04, material(0xd99f42), 20);
  brim.position.y = 1.38;
  playerBody.add(brim);

  playerTool = new THREE.Group();
  const handle = makeCylinder(0.025, 0.7, material(0x7a4b2a), 8);
  handle.rotation.z = 0.72;
  handle.position.set(0.38, 0.78, 0.28);
  playerTool.add(handle);
  const headTool = makeBox(0.28, 0.05, 0.16, material(0xb7c2c7, { metalness: 0.4, roughness: 0.36 }), 0.26);
  headTool.position.set(0.56, 0.48, 0.44);
  headTool.rotation.z = 0.72;
  playerTool.add(headTool);
  playerBody.add(playerTool);

  player.add(playerBody);
  scene.add(player);
}

function createAtmospherics(): void {
  const rng = mulberry32(1234);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false });
  for (let i = 0; i < 7; i += 1) {
    const cloud = new THREE.Group();
    for (let j = 0; j < 4; j += 1) {
      const puff = makeSphere(0.9 + rng() * 0.4, cloudMat, true);
      puff.castShadow = false;
      puff.receiveShadow = false;
      puff.position.set(j * 0.82 + (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.15, (rng() - 0.5) * 0.25);
      cloud.add(puff);
    }
    cloud.position.set(-20 + rng() * 40, 10 + rng() * 7, -18 - rng() * 8);
    cloud.scale.setScalar(0.8 + rng() * 1.2);
    scene.add(cloud);
    animatedObjects.push((delta) => {
      cloud.position.x += delta * (0.25 + i * 0.025);
      if (cloud.position.x > 24) cloud.position.x = -24;
    });
  }

  const butterflyMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 18; i += 1) {
    const butterfly = new THREE.Group();
    const wingL = mesh(new THREE.PlaneGeometry(0.14, 0.09), butterflyMat, false, false);
    const wingR = wingL.clone();
    wingL.position.x = -0.06;
    wingR.position.x = 0.06;
    butterfly.add(wingL, wingR);
    const baseX = -7.2 + rng() * 8.6;
    const baseZ = -2.3 + rng() * 7.5;
    butterfly.position.set(baseX, 1 + rng() * 1.8, baseZ);
    scene.add(butterfly);
    animatedObjects.push((_delta, elapsed) => {
      const t = elapsed * (1.2 + rng() * 0.2) + i;
      butterfly.position.x = baseX + Math.sin(t * 0.7) * 0.5;
      butterfly.position.y = 1.0 + Math.sin(t * 1.9) * 0.35 + (i % 3) * 0.18;
      butterfly.position.z = baseZ + Math.cos(t * 0.8) * 0.5;
      butterfly.rotation.y = t;
      wingL.rotation.y = Math.sin(t * 12) * 0.8;
      wingR.rotation.y = -Math.sin(t * 12) * 0.8;
    });
  }
}

function getOrderCompletion(order: OrderState): number {
  const ratios = order.requirements.map((req) => clamp((state.inventory[req.item] ?? 0) / req.count, 0, 1));
  return ratios.reduce((sum, value) => sum + value, 0) / ratios.length;
}

function canClaim(order: OrderState): boolean {
  return order.requirements.every((req) => (state.inventory[req.item] ?? 0) >= req.count);
}

function renderHud(): void {
  coinsValue.textContent = state.coins.toString();
  gemsValue.textContent = state.gems.toString();
  energyValue.textContent = `${Math.floor(state.energy)}/${maxEnergy}`;
  levelValue.textContent = state.level.toString();
  dayValue.textContent = state.day.toString();
  xpFill.style.width = `${clamp((state.xp / xpForLevel(state.level)) * 100, 0, 100)}%`;

  seedRack.innerHTML = '';
  for (const seed of SEEDS) {
    const button = document.createElement('button');
    button.className = `seed-card ${state.selectedSeed === seed.id && state.selectedTool === 'plant' ? 'active' : ''}`;
    button.disabled = state.coins < seed.cost;
    button.innerHTML = `
      <div class="seed-top"><span class="seed-icon">${seed.icon}</span><span class="cost">🪙 ${seed.cost}</span></div>
      <div class="seed-name">${seed.name}</div>
      <div class="seed-meta">${formatSeconds(seed.growTime)} grow • +${seed.xp} XP • yields ${seed.yield}</div>
    `;
    button.addEventListener('click', () => {
      state.selectedSeed = seed.id;
      state.selectedTool = 'plant';
      renderHud();
      setContext(`<strong>${seed.icon} ${seed.name}</strong><br>${seed.description}`);
    });
    seedRack.appendChild(button);
  }

  const tools: Array<{ id: ToolId; icon: string; name: string; meta: string }> = [
    { id: 'plant', icon: '🌱', name: 'Plant', meta: 'Use selected seed' },
    { id: 'water', icon: '💧', name: 'Water', meta: 'Speeds growth' },
    { id: 'harvest', icon: '🧺', name: 'Harvest', meta: 'Collect ready crops' },
    { id: 'move', icon: '👟', name: 'Walk', meta: 'Keyboard + joystick' },
  ];
  toolRack.innerHTML = '';
  for (const tool of tools) {
    const button = document.createElement('button');
    button.className = `tool-card ${state.selectedTool === tool.id ? 'active' : ''}`;
    button.innerHTML = `<div class="seed-top"><span class="seed-icon">${tool.icon}</span><span class="tool-name">${tool.name}</span></div><div class="tool-meta">${tool.meta}</div>`;
    button.addEventListener('click', () => {
      state.selectedTool = tool.id;
      renderHud();
    });
    toolRack.appendChild(button);
  }

  orderList.innerHTML = '';
  for (const order of state.orders) {
    const card = document.createElement('div');
    card.className = 'order-card';
    const progress = Math.round(getOrderCompletion(order) * 100);
    const reqHtml = order.requirements.map((req) => {
      const have = state.inventory[req.item] ?? 0;
      return `${ITEM_DEFS[req.item].icon} ${ITEM_DEFS[req.item].name} <strong>${Math.min(have, req.count)}/${req.count}</strong>`;
    }).join('<br>');
    card.innerHTML = `
      <div class="order-title"><span>${order.title}</span><span>${progress}%</span></div>
      <div class="tool-meta">${order.customer}</div>
      <div class="tool-meta" style="margin-top:7px">${reqHtml}</div>
      <div class="order-progress"><div style="width:${progress}%"></div></div>
      <div class="order-reward">Reward: 🪙 ${order.rewardCoins} • ⭐ ${order.rewardXp}${order.rewardGems ? ` • 💎 ${order.rewardGems}` : ''}</div>
    `;
    const claim = document.createElement('button');
    claim.className = 'claim-button';
    claim.textContent = canClaim(order) ? 'Deliver order' : 'Needs goods';
    claim.disabled = !canClaim(order);
    claim.addEventListener('click', () => claimOrder(order.id));
    card.appendChild(claim);
    orderList.appendChild(card);
  }

  inventoryGrid.innerHTML = '';
  for (const item of Object.values(ITEM_DEFS)) {
    const chip = document.createElement('div');
    chip.className = 'inv-chip';
    chip.innerHTML = `<span>${item.icon} ${item.name}</span><span>${state.inventory[item.id] ?? 0}</span>`;
    inventoryGrid.appendChild(chip);
  }
}

function claimOrder(id: string): void {
  const index = state.orders.findIndex((order) => order.id === id);
  if (index < 0) return;
  const order = state.orders[index];
  if (!canClaim(order)) return;
  for (const req of order.requirements) {
    state.inventory[req.item] -= req.count;
  }
  state.coins += order.rewardCoins;
  state.gems += order.rewardGems;
  addXp(order.rewardXp);
  state.orders.splice(index, 1, randomOrder(state.level, index));
  addToast(`Delivered ${order.title}: +${order.rewardCoins} coins, +${order.rewardXp} XP`, 'good');
  renderHud();
  saveState(true);
}

function applyPlotAction(plot: PlotState, explicitTool = state.selectedTool): void {
  const stage = getPlotStage(plot);
  const tool = explicitTool === 'move' ? (plot.seedId && stage >= 4 ? 'harvest' : plot.seedId ? 'water' : 'plant') : explicitTool;
  if (tool === 'plant') {
    if (plot.seedId) {
      addToast('That plot is already growing. Try water or harvest.', 'warn');
      return;
    }
    const seed = seedById[state.selectedSeed];
    if (state.coins < seed.cost) {
      addToast(`Need ${seed.cost} coins to plant ${seed.name}.`, 'warn');
      return;
    }
    if (!spendEnergy(1)) return;
    state.coins -= seed.cost;
    plot.seedId = seed.id;
    plot.plantedAt = nowMs();
    plot.watered = false;
    plot.lastStage = -1;
    updatePlotVisual(plot, true);
    addToast(`Planted ${seed.icon} ${seed.name}.`, 'good');
  } else if (tool === 'water') {
    if (!plot.seedId || stage >= 4) {
      addToast(stage >= 4 ? 'This crop is ready — harvest it!' : 'Plant a seed first.', 'warn');
      return;
    }
    if (plot.watered) {
      addToast('Already watered. Watch it grow!', 'warn');
      return;
    }
    if (!spendEnergy(1)) return;
    plot.watered = true;
    plot.lastStage = -1;
    createWaterBurst(plot.x, plot.z);
    updatePlotVisual(plot, true);
    addToast('Watered crop: growth speed boosted.', 'good');
  } else if (tool === 'harvest') {
    if (!plot.seedId) {
      addToast('Nothing to harvest here yet.', 'warn');
      return;
    }
    if (stage < 4) {
      addToast(`${seedById[plot.seedId].name} is ready in ${formatSeconds(timeUntilReady(plot))}.`, 'warn');
      return;
    }
    if (!spendEnergy(1)) return;
    const seed = seedById[plot.seedId];
    state.inventory[seed.id] += seed.yield;
    state.coins += Math.round(seed.cost * 0.18);
    addXp(seed.xp);
    createHarvestBurst(plot.x, plot.z, seed.cropColor);
    addToast(`Harvested ${seed.yield} ${seed.icon} ${seed.name}!`, 'good');
    plot.seedId = undefined;
    plot.plantedAt = undefined;
    plot.watered = false;
    plot.lastStage = -1;
    updatePlotVisual(plot, true);
  }
  renderHud();
  saveState();
}

function createWaterBurst(x: number, z: number): void {
  const droplets: THREE.Mesh[] = [];
  const mat = new THREE.MeshBasicMaterial({ color: 0x8defff, transparent: true, opacity: 0.9, depthWrite: false });
  const rng = mulberry32(hashString(`${x}-${z}-${Date.now()}`));
  for (let i = 0; i < 18; i += 1) {
    const drop = makeSphere(0.035 + rng() * 0.025, mat, true);
    drop.castShadow = false;
    drop.receiveShadow = false;
    drop.position.set(x + (rng() - 0.5) * 0.95, 0.7 + rng() * 0.8, z + (rng() - 0.5) * 0.95);
    scene.add(drop);
    droplets.push(drop);
  }
  let life = 0;
  animatedObjects.push(function burst(delta) {
    life += delta;
    for (const drop of droplets) {
      drop.position.y -= delta * 1.6;
      (drop.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - life / 0.75);
    }
    if (life > 0.75) {
      for (const drop of droplets) scene.remove(drop);
      const index = animatedObjects.indexOf(burst);
      if (index >= 0) animatedObjects.splice(index, 1);
    }
  });
}

function createHarvestBurst(x: number, z: number, color: number): void {
  const sparks: THREE.Mesh[] = [];
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false });
  const rng = mulberry32(hashString(`${x}-${z}-harvest-${Date.now()}`));
  for (let i = 0; i < 26; i += 1) {
    const spark = makeSphere(0.04 + rng() * 0.035, mat, true);
    spark.castShadow = false;
    spark.receiveShadow = false;
    spark.position.set(x, 0.55, z);
    spark.userData.velocity = new THREE.Vector3((rng() - 0.5) * 3.2, 1.1 + rng() * 2.3, (rng() - 0.5) * 3.2);
    scene.add(spark);
    sparks.push(spark);
  }
  let life = 0;
  animatedObjects.push(function burst(delta) {
    life += delta;
    for (const spark of sparks) {
      const velocity = spark.userData.velocity as THREE.Vector3;
      velocity.y -= delta * 3.4;
      spark.position.addScaledVector(velocity, delta);
      (spark.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - life / 0.95);
    }
    if (life > 0.95) {
      for (const spark of sparks) scene.remove(spark);
      const index = animatedObjects.indexOf(burst);
      if (index >= 0) animatedObjects.splice(index, 1);
    }
  });
}

function collectAnimal(animal: AnimalState): void {
  const def = ANIMAL_DEFS[animal.kind];
  const elapsed = (nowMs() - animal.lastCollected) / 1000;
  if (elapsed < def.seconds) {
    addToast(`${def.name} will produce in ${formatSeconds(def.seconds - elapsed)}.`, 'warn');
    return;
  }
  if (!spendEnergy(1)) return;
  animal.lastCollected = nowMs();
  state.inventory[def.produce] += 1;
  state.coins += def.coins;
  addXp(def.xp);
  createHarvestBurst(animal.x, animal.z, 0xfff1a1);
  addToast(`${def.icon} Collected ${ITEM_DEFS[def.produce].name}! +${def.coins} coins`, 'good');
  renderHud();
  saveState();
}

function updatePointer(event: PointerEvent): void {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

function intersectInteractive(event: PointerEvent): THREE.Intersection<THREE.Object3D> | null {
  updatePointer(event);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(clickables, true);
  return hits.find((hit) => findData<number>(hit.object, 'plotId') !== null || findData<string>(hit.object, 'animalId') !== null) ?? null;
}

function updateHover(event: PointerEvent): void {
  const hit = intersectInteractive(event);
  const plotId = hit ? findData<number>(hit.object, 'plotId') : null;
  const animalId = hit ? findData<string>(hit.object, 'animalId') : null;
  hoveredPlotId = plotId;
  hoveredAnimalId = animalId;

  for (const [id, visual] of plotVisuals) {
    visual.highlight.visible = id === hoveredPlotId;
  }
  for (const [id, visual] of animalVisuals) {
    (visual.halo.material as THREE.MeshBasicMaterial).opacity = id === hoveredAnimalId ? 0.3 : 0;
  }

  if (plotId !== null) {
    const plot = state.plots.find((entry) => entry.id === plotId);
    if (plot) {
      if (plot.seedId) {
        const seed = seedById[plot.seedId];
        const progress = Math.round(getPlotProgress(plot) * 100);
        const stage = getPlotStage(plot);
        setContext(`<strong>${seed.icon} ${seed.name}</strong><br>${stage >= 4 ? 'Ready to harvest now.' : `${progress}% grown • ${formatSeconds(timeUntilReady(plot))} remaining`}${plot.watered ? '<br>💧 Watered boost active.' : '<br>Needs water for a speed boost.'}`);
      } else {
        const seed = seedById[state.selectedSeed];
        setContext(`<strong>Empty Plot #${plot.id}</strong><br>Selected: ${seed.icon} ${seed.name} (${seed.cost} coins). Click to plant.`);
      }
    }
    renderer.domElement.style.cursor = 'pointer';
  } else if (animalId !== null) {
    const animal = state.animals.find((entry) => entry.id === animalId);
    if (animal) {
      const def = ANIMAL_DEFS[animal.kind];
      const remaining = Math.max(0, def.seconds - (nowMs() - animal.lastCollected) / 1000);
      setContext(`<strong>${def.icon} ${def.name}</strong><br>${remaining <= 0 ? `Ready: click to collect ${ITEM_DEFS[def.produce].name}.` : `${ITEM_DEFS[def.produce].name} in ${formatSeconds(remaining)}.`}`);
    }
    renderer.domElement.style.cursor = 'pointer';
  } else {
    renderer.domElement.style.cursor = 'default';
  }
}

renderer.domElement.addEventListener('pointermove', updateHover);
renderer.domElement.addEventListener('pointerleave', () => {
  hoveredPlotId = null;
  hoveredAnimalId = null;
  for (const visual of plotVisuals.values()) visual.highlight.visible = false;
  for (const visual of animalVisuals.values()) (visual.halo.material as THREE.MeshBasicMaterial).opacity = 0;
  renderer.domElement.style.cursor = 'default';
});
renderer.domElement.addEventListener('pointerdown', (event) => {
  const hit = intersectInteractive(event);
  if (!hit) return;
  const plotId = findData<number>(hit.object, 'plotId');
  if (plotId !== null) {
    const plot = state.plots.find((entry) => entry.id === plotId);
    if (plot) applyPlotAction(plot);
    return;
  }
  const animalId = findData<string>(hit.object, 'animalId');
  if (animalId !== null) {
    const animal = state.animals.find((entry) => entry.id === animalId);
    if (animal) collectAnimal(animal);
  }
});

window.addEventListener('keydown', (event) => {
  keys.add(event.code);
  if (event.code === 'Digit1') { state.selectedSeed = 'wheat'; state.selectedTool = 'plant'; renderHud(); }
  if (event.code === 'Digit2') { state.selectedSeed = 'carrot'; state.selectedTool = 'plant'; renderHud(); }
  if (event.code === 'Digit3') { state.selectedSeed = 'strawberry'; state.selectedTool = 'plant'; renderHud(); }
  if (event.code === 'Digit4') { state.selectedSeed = 'pumpkin'; state.selectedTool = 'plant'; renderHud(); }
  if (event.code === 'KeyQ') { state.selectedTool = 'plant'; renderHud(); }
  if (event.code === 'KeyW' && event.ctrlKey) return;
  if (event.code === 'KeyR') { state.selectedTool = 'harvest'; renderHud(); }
  if (event.code === 'KeyF') { state.selectedTool = 'water'; renderHud(); }
  if (event.code === 'KeyC') toggleCameraMode();
  if (event.code === 'KeyE' && !event.repeat) interactNearest();
  if (event.code === 'KeyH' && !event.repeat) autoHarvestReady();
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

function toggleCameraMode(): void {
  debugFreeCamera = !debugFreeCamera;
  orbitControls.enabled = debugFreeCamera;
  orbitControls.target.copy(player.position);
  addToast(debugFreeCamera ? 'Free camera enabled (drag/zoom). Press C to return follow camera.' : 'Follow camera restored.', 'magic');
}

function autoHarvestReady(): void {
  let harvested = 0;
  for (const plot of state.plots) {
    if (plot.seedId && getPlotStage(plot) >= 4 && state.energy > 0) {
      applyPlotAction(plot, 'harvest');
      harvested += 1;
    }
  }
  if (!harvested) addToast('No ready crops yet.', 'warn');
}

function interactNearest(): void {
  let bestPlot: PlotState | null = null;
  let bestDistance = Infinity;
  for (const plot of state.plots) {
    const distance = Math.hypot(player.position.x - plot.x, player.position.z - plot.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestPlot = plot;
    }
  }
  let bestAnimal: AnimalState | null = null;
  let bestAnimalDistance = Infinity;
  for (const animal of state.animals) {
    const distance = Math.hypot(player.position.x - animal.x, player.position.z - animal.z);
    if (distance < bestAnimalDistance) {
      bestAnimalDistance = distance;
      bestAnimal = animal;
    }
  }
  if (bestAnimal && bestAnimalDistance < 1.8 && bestAnimalDistance < bestDistance) {
    collectAnimal(bestAnimal);
  } else if (bestPlot && bestDistance < 1.9) {
    applyPlotAction(bestPlot);
  } else {
    addToast('Move closer to a plot or animal, then press E.', 'warn');
  }
}

function setupJoystick(): void {
  let activePointer: number | null = null;
  const origin = new THREE.Vector2();
  joystick.addEventListener('pointerdown', (event) => {
    activePointer = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    const rect = joystick.getBoundingClientRect();
    origin.set(rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  joystick.addEventListener('pointermove', (event) => {
    if (activePointer !== event.pointerId) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    const max = 38;
    const scale = len > max ? max / len : 1;
    joystickKnob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    touchMove.set((dx * scale) / max, (dy * scale) / max);
  });
  const release = (event: PointerEvent): void => {
    if (activePointer !== event.pointerId) return;
    activePointer = null;
    touchMove.set(0, 0);
    joystickKnob.style.transform = 'translate(0, 0)';
  };
  joystick.addEventListener('pointerup', release);
  joystick.addEventListener('pointercancel', release);
}

function canMoveTo(position: THREE.Vector3): boolean {
  if (position.x < -14.35 || position.x > 14.35 || position.z < -9.55 || position.z > 10.65) return false;
  for (const obstacle of obstacles) {
    const dx = Math.max(Math.abs(position.x - obstacle.x) - obstacle.width / 2, 0);
    const dz = Math.max(Math.abs(position.z - obstacle.z) - obstacle.depth / 2, 0);
    if (dx * dx + dz * dz < playerRadius * playerRadius) return false;
  }
  return true;
}

function updatePlayer(delta: number, elapsed: number): void {
  const input = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) input.z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) input.z += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) input.x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) input.x += 1;
  input.x += touchMove.x;
  input.z += touchMove.y;
  if (input.lengthSq() > 1) input.normalize();

  const moving = input.lengthSq() > 0.002;
  if (moving) {
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5.3 : 3.25;
    const nextX = player.position.clone();
    nextX.x += input.x * speed * delta;
    if (canMoveTo(nextX)) player.position.x = nextX.x;
    const nextZ = player.position.clone();
    nextZ.z += input.z * speed * delta;
    if (canMoveTo(nextZ)) player.position.z = nextZ.z;
    const angle = Math.atan2(input.x, input.z);
    player.rotation.y = THREE.MathUtils.lerp(player.rotation.y, angle, 1 - Math.pow(0.002, delta));
    playerStepPhase += delta * speed * 3;
  } else {
    playerStepPhase += delta * 1.2;
  }

  playerBody.position.y = Math.abs(Math.sin(playerStepPhase)) * (moving ? 0.08 : 0.025);
  playerBody.rotation.z = Math.sin(playerStepPhase * 0.5) * (moving ? 0.045 : 0.018);
  playerTool.rotation.x = Math.sin(elapsed * 2.2) * 0.07;

  if (!debugFreeCamera) {
    playerTarget.copy(player.position).add(cameraLookOffset);
    tempVector.copy(player.position).add(cameraOffset);
    camera.position.lerp(tempVector, 1 - Math.pow(0.0008, delta));
    camera.lookAt(playerTarget);
  } else {
    orbitControls.update();
  }
}

function updateAnimals(delta: number, elapsed: number): void {
  for (const animal of state.animals) {
    const visual = animalVisuals.get(animal.id);
    if (!visual) continue;
    const def = ANIMAL_DEFS[animal.kind];
    const readyProgress = clamp((nowMs() - animal.lastCollected) / (def.seconds * 1000), 0, 1);
    const ready = readyProgress >= 1;
    visual.group.position.y = Math.sin(elapsed * 2.4 + animal.phase) * 0.045;
    visual.group.rotation.y += Math.sin(elapsed * 0.7 + animal.phase) * delta * 0.25;
    (visual.halo.material as THREE.MeshBasicMaterial).color.setHex(ready ? 0xffe071 : 0x8cf7ff);
    (visual.timerRing.material as THREE.MeshBasicMaterial).opacity = ready ? 0.85 : 0.38;
    visual.timerRing.scale.setScalar(0.25 + readyProgress * 0.9);
    visual.timerRing.rotation.z = elapsed * (ready ? 1.8 : 0.45);

    if (Math.random() < delta * 0.2) {
      const deflection = new THREE.Vector3((Math.random() - 0.5) * 1.7, 0, (Math.random() - 0.5) * 1.7);
      visual.target.set(clamp(animal.x + deflection.x, 5.9, 11.4), 0, clamp(animal.z + deflection.z, 3.2, 8.7));
    }
    visual.group.position.lerp(visual.target, delta * 0.12);
    animal.x = visual.group.position.x;
    animal.z = visual.group.position.z;
  }
}

function updateCropsAndMarkers(delta: number, elapsed: number): void {
  const t = nowMs();
  for (const plot of state.plots) {
    updatePlotVisual(plot);
    const visual = plotVisuals.get(plot.id);
    if (!visual) continue;
    if (plot.seedId) {
      visual.plantGroup.rotation.y = Math.sin(elapsed * 0.8 + plot.id) * 0.025;
      if (visual.readyMarker) {
        visual.readyMarker.position.y = 2.0 + Math.sin(elapsed * 3 + plot.id) * 0.08;
        visual.readyMarker.material.opacity = 0.82 + Math.sin(elapsed * 6 + plot.id) * 0.16;
      }
    }
    const sheen = visual.waterSheen.material as THREE.MeshBasicMaterial;
    if (plot.watered && getPlotStage(plot, t) < 4) {
      sheen.opacity = 0.16 + Math.sin(elapsed * 4 + plot.id) * 0.05;
      visual.waterSheen.rotation.z += delta * 0.16;
    }
  }
}

function updateDayNight(_delta: number): void {
  const t = nowMs();
  const elapsedDay = (t - state.dayStartedAt) / 1000;
  if (elapsedDay > dayLengthSeconds) {
    state.day += 1;
    state.dayStartedAt = t;
    state.energy = Math.min(maxEnergy, state.energy + 18);
    addToast(`Day ${state.day}: the village wakes up and energy refreshes.`, 'magic');
  }
  const phase = ((t - state.dayStartedAt) / 1000) / dayLengthSeconds;
  const sunArc = Math.sin(phase * Math.PI);
  const warmth = 0.5 + sunArc * 0.5;
  sunLight.intensity = 1.15 + sunArc * 2.4;
  hemiLight.intensity = 0.72 + sunArc * 0.65;
  sunLight.position.set(Math.cos(phase * Math.PI * 2) * 18, 13 + sunArc * 18, Math.sin(phase * Math.PI * 2) * 16);
  sunLight.color.setHSL(0.095, 0.64, 0.74 * warmth + 0.18);
  const sky = new THREE.Color().setHSL(0.56, 0.72, 0.58 + sunArc * 0.18);
  scene.background = sky;
  if (scene.fog) scene.fog.color.copy(sky);
}

function regenEnergy(): void {
  const t = nowMs();
  const seconds = (t - lastEnergyRegen) / 1000;
  if (seconds >= 4 && state.energy < maxEnergy) {
    const gain = Math.floor(seconds / 4);
    state.energy = Math.min(maxEnergy, state.energy + gain);
    lastEnergyRegen += gain * 4000;
  }
}

function updateNearestPrompt(): void {
  if (hoveredPlotId !== null || hoveredAnimalId !== null) return;
  let nearest = Infinity;
  let prompt = '<strong>Tip:</strong> Select a seed, then click an empty plot. Press C for debug camera, H to harvest all ready crops.';
  for (const plot of state.plots) {
    const distance = Math.hypot(player.position.x - plot.x, player.position.z - plot.z);
    if (distance < nearest) {
      nearest = distance;
      const stage = getPlotStage(plot);
      if (!plot.seedId) prompt = `<strong>Near Plot #${plot.id}</strong><br>Press E to plant ${seedById[state.selectedSeed].icon} ${seedById[state.selectedSeed].name}.`;
      else if (stage >= 4) prompt = `<strong>Near Plot #${plot.id}</strong><br>Press E to harvest ${seedById[plot.seedId].icon} ${seedById[plot.seedId].name}.`;
      else prompt = `<strong>Near Plot #${plot.id}</strong><br>Press E to ${plot.watered ? 'check' : 'water'} this crop. ${formatSeconds(timeUntilReady(plot))} left.`;
    }
  }
  for (const animal of state.animals) {
    const distance = Math.hypot(player.position.x - animal.x, player.position.z - animal.z);
    if (distance < nearest && distance < 2.5) {
      nearest = distance;
      const def = ANIMAL_DEFS[animal.kind];
      const remaining = Math.max(0, def.seconds - (nowMs() - animal.lastCollected) / 1000);
      prompt = `<strong>Near ${def.icon} ${def.name}</strong><br>Press E to ${remaining <= 0 ? `collect ${ITEM_DEFS[def.produce].name}` : `check production (${formatSeconds(remaining)})`}.`;
    }
  }
  setContext(prompt);
}

function resize(): void {
  const width = sceneLayer.clientWidth || window.innerWidth;
  const height = sceneLayer.clientHeight || window.innerHeight;
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const aspect = width / height;
  const frustum = width < 700 ? 13.5 : 17.5;
  camera.left = (-frustum * aspect) / 2;
  camera.right = (frustum * aspect) / 2;
  camera.top = frustum / 2;
  camera.bottom = -frustum / 2;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);

function animate(): void {
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();
  requestAnimationFrame(animate);

  regenEnergy();
  updateDayNight(delta);
  updatePlayer(delta, elapsed);
  updateAnimals(delta, elapsed);
  updateCropsAndMarkers(delta, elapsed);
  for (const update of [...animatedObjects]) update(delta, elapsed);
  updateNearestPrompt();

  const t = nowMs();
  if (t - lastUiTick > 350) {
    renderHud();
    lastUiTick = t;
    saveState();
  }
  renderer.render(scene, camera);
}

function handleVisibilityChange(): void {
  if (document.visibilityState === 'hidden') saveState(true);
}

document.addEventListener('visibilitychange', handleVisibilityChange);
window.addEventListener('beforeunload', () => saveState(true));

createWorld();
setupJoystick();
resize();
renderHud();
setContext('<strong>Welcome to Harvest Haven.</strong><br>Plant crops, fill village orders, collect from animals, and grow a cozy AAA-inspired farm.');
animate();

// Debug hooks for automated verification and curious players.
Object.assign(window, {
  HarvestHaven: {
    getState: () => state,
    getPlayerPosition: () => ({ x: player.position.x, y: player.position.y, z: player.position.z }),
    getSceneStats: () => ({
      sceneChildren: scene.children.length,
      plots: state.plots.length,
      animals: state.animals.length,
      clickables: clickables.length,
      rendererSize: renderer.getSize(new THREE.Vector2()).toArray(),
    }),
    plantFirstEmpty: () => {
      const plot = state.plots.find((entry) => !entry.seedId);
      if (plot) applyPlotAction(plot, 'plant');
      return state;
    },
    waterFirstCrop: () => {
      const plot = state.plots.find((entry) => entry.seedId && !entry.watered);
      if (plot) applyPlotAction(plot, 'water');
      return state;
    },
    forceReady: () => {
      for (const plot of state.plots) {
        if (plot.seedId) {
          plot.plantedAt = nowMs() - seedById[plot.seedId].growTime * 2000;
          plot.lastStage = -1;
          updatePlotVisual(plot, true);
        }
      }
      renderHud();
      return state;
    },
    harvestReady: () => {
      for (const plot of state.plots) if (plot.seedId && getPlotStage(plot) >= 4) applyPlotAction(plot, 'harvest');
      return state;
    },
    reset: () => {
      localStorage.removeItem(storageKey);
      state = createDefaultState();
      location.reload();
    },
  },
});
