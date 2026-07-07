# Harvest Haven — Three.js Farm Sim

![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178c6?style=for-the-badge&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-0.185-black?style=for-the-badge&logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8.x-646cff?style=for-the-badge&logo=vite&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-11.x-f69220?style=for-the-badge&logo=pnpm&logoColor=white)

**Harvest Haven** is a polished FarmVille-inspired browser farm simulation built with **Three.js**, **TypeScript**, **Vite**, and **pnpm**. It delivers an isometric AAA-inspired cozy farming loop with procedural 3D art, responsive HUD systems, playable movement, crops, animals, inventory, XP, energy, orders, autosave, and real-time browser interaction.

The entire game world is generated from code: no external art packs, no placeholder sprites, and no proprietary assets.

---

## Highlights

- **Procedural 3D farm world** — barn, silo, farmhouse, market stand, greenhouse, windmill, fenced animal paddock, orchard, flowers, grass blades, river, clouds, butterflies, paths, and crops.
- **Playable farmhand avatar** — WASD/arrow movement, sprinting, animated idle/walk bob, collision, selection ring, and smooth follow camera.
- **Crop economy loop** — plant seeds, water crops, watch staged growth, harvest ready crops, and add produce to inventory.
- **Animal production loop** — collect eggs, milk, and wool from animated farm animals on individual production timers.
- **Village order board** — fulfill rotating customer orders for coins, XP, and occasional gems.
- **Progression systems** — coins, gems, energy, XP, level-ups, and day progression.
- **Responsive UI** — glassmorphism HUD, seed/tool cards, inventory chips, order cards, toast notifications, and mobile joystick.
- **Autosave** — persistent farm state via `localStorage`.
- **No external art assets** — all textures, props, characters, crops, and environment details are procedural.

---

## Gameplay

Harvest Haven is built around a compact cozy farming loop:

1. Choose a seed from the bottom HUD.
2. Plant it in an empty plot.
3. Water the crop to accelerate growth.
4. Harvest when the crop is ready.
5. Collect animal produce from the paddock.
6. Complete village orders to earn coins, XP, and gems.
7. Level up, restore energy, and keep improving the farm.

### Crops

| Crop | Role | Gameplay |
| --- | --- | --- |
| 🌾 Sunwheat | Fast starter crop | Low cost, fast growth, reliable early orders |
| 🥕 Ruby Carrot | Mid-tier vegetable | Higher yield and XP than wheat |
| 🍓 Starberry | Premium crop | Longer grow time, higher-value deliveries |
| 🎃 Moon Pumpkin | Showcase crop | Slow, valuable, visually chunky harvest crop |

### Animals

| Animal | Produce | Loop |
| --- | --- | --- |
| 🐔 Golden Hen | Eggs | Short production timer |
| 🐄 Moo-luxe Cow | Milk | Medium production timer |
| 🐑 Cloud Sheep | Wool | Longer production timer, higher value |

---

## Controls

| Input | Action |
| --- | --- |
| `WASD` / arrow keys | Move the farmhand |
| `Shift` | Sprint |
| `E` | Interact with the nearest plot or animal |
| Mouse / touch | Click plots, animals, seeds, tools, and orders |
| `1`–`4` | Select seed shortcut |
| `Q` | Plant tool |
| `F` | Water tool |
| `R` | Harvest tool |
| `H` | Harvest all ready crops |
| `C` | Toggle debug/free camera |
| Mobile joystick | Touch movement on small screens |

---

## Tech Stack

- **Three.js** — renderer, scene graph, geometry, lighting, camera, shadows, raycasting, materials.
- **TypeScript** — gameplay state, typed crop/order/animal systems, UI wiring, and debug hooks.
- **Vite** — fast local development and production bundling.
- **pnpm** — locked package manager and reproducible install flow.
- **CSS** — responsive glassmorphism HUD and mobile layout.
- **Vercel** — production static-site hosting.

---

## Architecture

The project intentionally keeps the entire game in a small, inspectable TypeScript/Vite structure:

```txt
harvest-haven-threejs/
├── index.html
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── vercel.json
└── src/
    ├── main.ts       # Three.js scene, game systems, input, UI, economy, autosave
    ├── style.css     # Responsive HUD and presentation styling
    └── vite-env.d.ts # Vite type declarations
```

### Key systems in `src/main.ts`

- `GameState` — coins, gems, XP, level, energy, inventory, plots, orders, animals, day state.
- Crop definitions — cost, grow time, yield, XP, procedural colors, descriptions.
- Animal definitions — produce type, production timers, rewards.
- Procedural world builders — terrain, buildings, river, fences, orchard, props, atmospherics.
- Plot visuals — tilled soil, crop growth stages, water sheen, ready markers.
- Player controller — keyboard/touch movement, collision, facing, animation, camera follow.
- Raycast interaction — clickable plots and animals.
- HUD rendering — seed rack, tool rack, orders, inventory, stats, context prompts, toasts.
- Persistence — automatic local save/load through `localStorage`.
- Debug hooks — `window.HarvestHaven` helpers for smoke testing.

---

## Local Development

### Requirements

- Node.js 22+
- pnpm 11+

### Install

```bash
pnpm install
```

### Run locally

```bash
pnpm run dev -- --port 5284
```

Open:

```txt
http://127.0.0.1:5284
```

### Build

```bash
pnpm run build
```

### Preview production build

```bash
pnpm run preview -- --port 5285
```

---

## Deployment

Production deployment:

**https://harvest-haven-threejs.vercel.app**

This project is configured for Vercel with `vercel.json`:

```json
{
  "buildCommand": "pnpm run build",
  "outputDirectory": "dist",
  "framework": "vite",
  "installCommand": "pnpm install --frozen-lockfile"
}
```

Expected production build output:

```txt
dist/
├── index.html
└── assets/
```

---

## Verification Evidence

The project has been built and browser-smoke-tested.

### Production build

```bash
pnpm run build
```

Verified output:

```txt
$ tsc && vite build
vite v8.1.3 building client environment for production...
✓ 8 modules transformed.
dist/index.html                   0.41 kB │ gzip:   0.30 kB
dist/assets/index-CL4bPi2l.css    7.68 kB │ gzip:   2.45 kB
dist/assets/index-BWy-2BVJ.js   605.03 kB │ gzip: 155.42 kB
✓ built in 233ms
```

### Browser smoke checks

Verified in a real browser session:

- Page title: `Harvest Haven — AAA Farm Sim`
- Canvas rendered: `true`
- Scene children: `372`
- Interactive clickables: `24`
- Plots: `20`
- Animals: `4`
- HUD seed cards: `4`
- HUD tool cards: `4`
- Order cards: `3`
- Inventory chips: `7`
- JavaScript runtime errors: `0`

### Gameplay smoke checks

Verified mechanics:

- Keyboard movement changes player position.
- HUD seed/tool buttons update selected seed/tool.
- Crop loop works: plant → water → force-ready smoke hook → harvest → inventory reward.
- Order loop works: goods available → real `Deliver order` button enabled → coins/XP rewarded → new order generated.

---

## Debug API

For automated verification, the game exposes a small browser debug API:

```js
window.HarvestHaven.getState();
window.HarvestHaven.getPlayerPosition();
window.HarvestHaven.getSceneStats();
window.HarvestHaven.plantFirstEmpty();
window.HarvestHaven.waterFirstCrop();
window.HarvestHaven.forceReady();
window.HarvestHaven.harvestReady();
window.HarvestHaven.reset();
```

These hooks are intentionally lightweight and useful for smoke testing in browser automation.

---

## Design Direction

Harvest Haven aims for a cozy, polished, high-readability farming fantasy:

- warm sunlight and soft atmospheric fog
- rounded glass HUD panels
- colorful procedural crops and animals
- readable isometric camera angle
- tactile farming interactions
- small but satisfying feedback bursts for watering and harvesting
- inviting AAA-inspired presentation without heavy asset dependencies

---

## Known Notes

- Vite may warn that the bundled JavaScript chunk is larger than 500 kB because Three.js is included in the main bundle.
- Current Three.js emits non-fatal deprecation warnings for `THREE.Clock` and `PCFSoftShadowMap`; the app still runs with zero JavaScript errors.
- The game is a single-page static app and does not require a backend.

---

## License

MIT — see [LICENSE](./LICENSE).
