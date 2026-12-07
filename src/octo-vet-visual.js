import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const STATE_COLORS = {
  idle: 0x79c78a,
  traveling: 0x56b8d8,
  waiting: 0xf2c66d,
  milking: 0x43b9cb,
  feeding: 0x86c96a,
  resting: 0x9ca8d8,
  grazing: 0x74bc63,
  drinking: 0x58c9d4,
};

const STATION_POSITIONS = {
  'MILK-01': [-2.5, 0, -0.5],
  'MILK-02': [-0.8, 0, -0.5],
  'FEED-01': [1.4, 0, -0.1],
  'REST-01': [3.7, 0, -0.1],
  'PAST-01': [0.2, 0, 3.2],
  'WATER-01': [-2.4, 0, 2.4],
  'WATER-02': [3.1, 0, 2.5],
};

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02, ...options });
}

function makeCow(cow, index) {
  const root = new THREE.Group();
  root.name = `${cow.name} — Jersey`;

  const coat = material(0xf4ead3);
  const jerseyBrown = material(0x9a5a38);
  const muzzle = material(0xe3a38e);
  const hoof = material(0x49352f);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.65, 22, 14), coat);
  body.scale.set(1.24, 0.82, 0.86);
  body.position.y = 0.91;
  body.castShadow = true;
  root.add(body);

  for (const [x, y, z, sx] of [[-0.2, 1.27, 0.27, 1.15], [0.28, 1.18, -0.38, 0.92]]) {
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 10), jerseyBrown);
    patch.scale.set(sx, 0.16, 0.88);
    patch.position.set(x, y, z);
    root.add(patch);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 12), jerseyBrown);
  head.scale.set(0.84, 0.94, 1.08);
  head.position.set(0, 1.08, 0.83);
  head.castShadow = true;
  root.add(head);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), muzzle);
  nose.scale.set(1.15, 0.66, 0.7);
  nose.position.set(0, 0.94, 1.08);
  root.add(nose);

  const legs = [];
  for (const x of [-0.38, 0.38]) {
    for (const z of [-0.4, 0.4]) {
      const leg = new THREE.Group();
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.48, 9), coat);
      upper.position.y = 0.3;
      upper.castShadow = true;
      leg.add(upper);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.13, 9), hoof);
      foot.position.y = 0.06;
      leg.add(foot);
      leg.position.set(x, 0, z);
      root.add(leg);
      legs.push(leg);
    }
  }

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), jerseyBrown);
    ear.scale.set(1.45, 0.42, 0.7);
    ear.position.set(side * 0.35, 1.28, 0.7);
    ear.rotation.z = side * -0.2;
    root.add(ear);

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 8), material(0xe8d8ae));
    horn.position.set(side * 0.19, 1.48, 0.72);
    horn.rotation.z = side * -0.3;
    root.add(horn);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), hoof);
    eye.position.set(side * 0.2, 1.15, 1.05);
    root.add(eye);
  }

  const indicator = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.79, 40),
    new THREE.MeshBasicMaterial({ color: STATE_COLORS.idle, side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false }),
  );
  indicator.rotation.x = -Math.PI / 2;
  indicator.position.y = 0.025;
  root.add(indicator);

  root.position.set(-2.2 + (index % 3) * 1.8, 0, 5.2 + Math.floor(index / 3) * 1.4);
  return { root, legs, indicator, home: root.position.clone(), phase: index * 1.7 };
}

function makeStation(station) {
  const position = STATION_POSITIONS[station.id] ?? [0, 0, 0];
  const group = new THREE.Group();
  group.position.set(position[0], position[1], position[2]);

  const color = station.type === 'milking' ? 0x43b8ca
    : station.type === 'water' ? 0x57c9d4
      : station.type === 'feeding' ? 0x79bc78
        : station.type === 'resting' ? 0x9eabd9
          : 0x72bd65;

  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.88, 0.16, 32), material(color, { metalness: 0.08, roughness: 0.42 }));
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  group.add(pad);

  if (station.type === 'milking' || station.type === 'feeding') {
    const railMaterial = material(0xf7ffff, { metalness: 0.16, roughness: 0.28 });
    for (const x of [-0.58, 0.58]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.05, 10), railMaterial);
      post.position.set(x, 0.58, -0.2);
      post.castShadow = true;
      group.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.08), railMaterial);
    rail.position.set(0, 0.95, -0.2);
    group.add(rail);
  }

  if (station.type === 'water') {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.28, 20), material(0x63d4df, { metalness: 0.2, roughness: 0.22 }));
    bowl.position.y = 0.28;
    group.add(bowl);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshBasicMaterial({ color: 0xb9f7ff, transparent: true, opacity: 0.86 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.43;
    group.add(water);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.beginPath();
    ctx.roundRect(6, 8, 500, 108, 30);
    ctx.fill();
    ctx.strokeStyle = '#8edbe0';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#27697a';
    ctx.font = '700 33px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(station.name, 256, 63, 460);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  label.scale.set(2.5, 0.62, 1);
  label.position.y = 1.75;
  group.add(label);

  return { group, pad, color };
}

export function mountFarmScene(container) {
  if (!container) throw new Error('Missing #farm-scene container');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc9f2fb);
  scene.fog = new THREE.Fog(0xc9f2fb, 24, 52);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(10, 12, 16);
  camera.lookAt(0, 0, 1.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.replaceChildren(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.3, 1.3);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 11;
  controls.maxDistance = 28;

  scene.add(new THREE.HemisphereLight(0xe7fbff, 0x69936a, 2.1));
  const sun = new THREE.DirectionalLight(0xfff5dc, 3.1);
  sun.position.set(-8, 15, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(34, 26), material(0x83cc75, { roughness: 0.96 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.05, 1.2);
  ground.receiveShadow = true;
  scene.add(ground);

  const paddock = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), material(0x9bd880, { roughness: 0.98 }));
  paddock.rotation.x = -Math.PI / 2;
  paddock.position.set(0, 0.005, 3.4);
  paddock.receiveShadow = true;
  scene.add(paddock);

  const fenceMaterial = material(0xf0f6e8, { roughness: 0.63 });
  for (const z of [-1.1, 7.7]) {
    for (let x = -6.3; x <= 6.31; x += 1.2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), fenceMaterial);
      post.position.set(x, 0.4, z);
      post.castShadow = true;
      scene.add(post);
    }
  }
  for (const x of [-6.3, 6.3]) {
    for (let z = -0.5; z <= 7.11; z += 1.2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), fenceMaterial);
      post.position.set(x, 0.4, z);
      post.castShadow = true;
      scene.add(post);
    }
  }

  const barn = new THREE.Group();
  const barnBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.3, 2.6), material(0x82c9d6));
  barnBase.position.y = 1.15;
  barnBase.castShadow = true;
  barn.add(barnBase);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 1.65, 4), material(0x4c9fac));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 3.05;
  roof.scale.z = 0.72;
  roof.castShadow = true;
  barn.add(roof);
  barn.position.set(6.7, 0, -4.4);
  scene.add(barn);

  const stationObjects = new Map();
  const cows = new Map();
  let latestSnapshot = null;
  let disposed = false;
  const clock = new THREE.Clock();

  function sync(snapshot) {
    latestSnapshot = snapshot;
    if (!snapshot) return;

    snapshot.stations.forEach((station) => {
      if (!stationObjects.has(station.id)) {
        const visual = makeStation(station);
        stationObjects.set(station.id, visual);
        scene.add(visual.group);
      }
    });

    snapshot.cows.forEach((cow, index) => {
      if (!cows.has(cow.id)) {
        const visual = makeCow(cow, index);
        cows.set(cow.id, visual);
        scene.add(visual.root);
      }
    });
  }

  function animate() {
    if (disposed) return;
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    if (latestSnapshot) {
      latestSnapshot.cows.forEach((cow) => {
        const visual = cows.get(cow.id);
        if (!visual) return;
        const task = cow.task ?? cow.nextTask;
        const stationPosition = task?.stationId ? STATION_POSITIONS[task.stationId] : null;
        const target = stationPosition
          ? new THREE.Vector3(stationPosition[0], 0, stationPosition[2] + 0.82)
          : visual.home;
        visual.root.position.lerp(target, 1 - Math.pow(0.92, delta * 60));
        visual.indicator.material.color.setHex(STATE_COLORS[cow.state] ?? STATE_COLORS.idle);
        visual.indicator.material.opacity = cow.state === 'waiting' ? 0.65 + Math.sin(elapsed * 5 + visual.phase) * 0.25 : 0.88;
        visual.root.position.y = Math.abs(Math.sin(elapsed * 2.1 + visual.phase)) * (cow.state === 'idle' ? 0.025 : 0.06);
        visual.legs.forEach((leg, legIndex) => {
          leg.rotation.x = cow.state === 'traveling' || cow.state === 'grazing'
            ? Math.sin(elapsed * 7 + visual.phase + (legIndex % 2) * Math.PI) * 0.28
            : 0;
        });
      });

      latestSnapshot.stations.forEach((station) => {
        const visual = stationObjects.get(station.id);
        if (!visual) return;
        visual.pad.material.color.setHex(station.occupied > 0 ? 0x36abc0 : visual.color);
        visual.pad.material.emissive.setHex(station.occupied > 0 ? 0x126575 : 0x000000);
        visual.pad.material.emissiveIntensity = station.occupied > 0 ? 0.22 : 0;
      });
    }

    controls.update();
    renderer.render(scene, camera);
  }

  function resize() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  animate();

  return {
    update: sync,
    dispose() {
      disposed = true;
      observer.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          for (const item of Array.isArray(object.material) ? object.material : [object.material]) {
            item.map?.dispose();
            item.dispose();
          }
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
