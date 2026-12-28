# Snow Run

**A 3D Christmas downhill runner that plays in the browser, on desktop and mobile.**

### ▶ [Play now: snowrun.vercel.app](https://snowrun.vercel.app)

No install, no account. Mirror on [GitHub Pages](https://hnnicolas.github.io/snow-run/).

![Snow Run: Zoé skiing between bamboo groves toward Mount Fuji as the sun sets on Japan Powder](docs/screenshots/hero.jpg)

Press image in full HD: [docs/press/snow-run-hero-1920x1080.jpg](docs/press/snow-run-hero-1920x1080.jpg).

Ski or snowboard down six mountains: switch lanes, jump kickers and snowcats, duck under banners, ride through tunnels carved into the rock and collect golden snowflakes. Outrun the avalanches, fill your ski school booklet and climb to a ×7 score multiplier.

---

## Contents

- [Highlights](#highlights)
- [The runs](#the-runs)
- [How to play](#how-to-play)
- [Game features](#game-features)
- [Screenshots](#screenshots)
- [Accessibility](#accessibility)
- [Technical overview](#technical-overview)
- [Development](#development)
- [Credits](#credits)
- [License](#license)

---

## Highlights

- **Six runs**, color-coded like real ski slopes, from a green beginner run to a black expert couloir, plus the endless North Pole.
- **Real 3D models**: every obstacle, chalet, pickup and piece of gear is an imported open-licensed glTF model, optimized for the web.
- **Real photographed skies** (Poly Haven) aligned with the scene lighting, with a live aurora on Arctic nights and a sunset that unfolds as you ride down Japan Powder.
- **Dynamic weather and avalanches** rolled at random on every run.
- **Mobile-first**: swipe controls, locked screen during a run, installable as a home-screen app.
- **Accessible**: full keyboard play, screen reader announcements, reduced motion, optional on-screen buttons.
- **Fast**: playable in about 1.5 s, 60 fps on desktop, adaptive quality on phones.

## The runs

| | Run | Level | Length | Setting |
|---|---|---|---|---|
| 🟢 | **Christmas Village** | Easy | 1.9 km | Sunset over lit chalets, chairlift and festive decorations |
| 🔵 | **Frozen Forest** | Medium | 2.5 km | Clear day, pine forest, rope bridges |
| 🔵 | **Japan Powder** | Medium | 4.5 km | Mount Fuji from day to sunset to night along the run; mountainside shrine, torii path, pine and plum gardens, frozen ponds with stone bridges, onsen village with snow macaques, bamboo forest |
| 🔴 | **Arctic Extreme** | Hard | 3.0 km | Night, blizzard, aurora, igloos, tunnels through the mountain |
| 🔴 | **North Pole** | Endless | ∞ | Three looping zones: Candy Lane, Pine Valley, Ice Ridge |
| ⚫ | **Himalayan Peaks** | Expert | 3.4 km | Steep couloir under Everest, stupas, prayer wheels and flags, yak herds, base camps; forks between the marked piste and an ungroomed off-piste corridor |

Slope markers and run cards use the ski-resort color code, with a shape for each level (circle, square, diamond, double diamond) so the difficulty never relies on color alone.

## How to play

| Action | Keyboard | Touch |
|---|---|---|
| Change lane | ← → or A D | Swipe left / right |
| Jump | ↑, W or Space | Swipe up |
| Duck | ↓ or S | Swipe down |
| Pause | Esc or P | ⏸ button |
| Head start | H | Button after GO |
| Tricks (in big air) | ← → spin, ↑ backflip, ↓ grab | Same swipes in the air |

- A jump pressed just before landing fires on touchdown, and you can still jump a split second after leaving a bump.
- Jumps follow the slope: the same height on a rising bump or a steep drop.
- Off a kicker or with spring boots, the arrows chain tricks: 360, 720, backflips and grabs, with a combo bonus. A trick still turning on touchdown makes the rider wobble.
- The first run shows wordless pictograms of the gestures.
- On-screen buttons can be enabled in **Settings → Comfort**.

## Game features

### Progression
- **Ski school booklet**: six levels of three missions each (jumps, lane changes, flakes, close calls, 360s, finishing runs). Each stamp raises the score multiplier, up to ×7.
- **Daily challenge**, the same for every player on a given day.
- **Word of the day**: find the letters T-H-R-E-E-J-S on the slopes, in order.
- **Daily reward**: a 7-day login streak.
- **Advent calendar** in December, with exclusive gear on the 8th, 16th and 24th.

### Power-ups

| Power-up | Effect |
|---|---|
| ⭐ Shield | Absorbs one hit |
| ⚡ Boost pad | Burst of speed and double points |
| 🧲 Flake magnet | Pulls in flakes from every lane |
| 🛷 Santa's sleigh | Fly over the run and vacuum up every flake |
| 👢 Spring boots | Much higher jumps, up onto snowcat roofs |
| ✖️2 Double points | Twice the points for a while |
| 🎁 Mystery gift | Opened after the run: flakes, rescue sleds or gear |

### Shop
- **Riders**: twelve characters, six women, four men and two kids, the women in sleeveless quilted puffers, the men in smooth hard-shell jackets, each with their own colours and stance, on skis or snowboard. Nina, Zoé, Lily, Kira, Ava, Yuki and Sora wear faces taken from other CC-BY characters, rebound to the shared skeleton. Tap a rider card to turn them around in 3D, tilt and zoom up to the face. Their posture is copied live from the animated ski and snowboard instructors, feet planted on the gear.
- **Gear**: skis, snowboards, suits, goggles and hats, eight per slot in four rarities, each with a small bonus (score, flakes, agility, tricks, visibility).
- **3D try-on**: preview any item on your rider and spin it before buying.
- **December exclusives**, upgrades for every power-up, rescue sleds and head starts.
- **Gems**: the premium currency, earned by playing. Mystery gift odds are shown in the shop.

### Living slopes
- **Weather** from clear skies to heavy snow and fog, picked at random each run.
- **Avalanches** pour down the valley side and leave deep powder across the piste. One lane always stays open.
- **Chasers**: after a hit, the ski or snowboard instructor (matching your discipline), a yeti (Arctic), an oni (Japan) or a samurai oni (Himalaya) closes in until you recover.
- **Snowcats** to ride over, rope bridges, chairlifts, lit chalets and steaming onsen.
- **Hazard markers** before low obstacles at high speed.
- **Off-piste forks** on Himalayan Peaks: a line of rocks and markers splits the run. A sign in the corner counts down to the split, then shows your side is locked until the lanes merge. Commit to the groomed piste, or take the powder corridor with more flakes, logs to jump and a higher avalanche risk.

## Screenshots

| | |
|---|---|
| ![Christmas Village: sunset over lit chalets](docs/screenshots/village.jpg) | ![Frozen Forest: clear day in the pine forest](docs/screenshots/forest.jpg) |
| 🟢 **Christmas Village** | 🔵 **Frozen Forest** |
| ![Japan Powder: Mount Fuji along the run](docs/screenshots/japan.jpg) | ![Arctic Extreme: night run under the aurora](docs/screenshots/arctic.jpg) |
| 🔵 **Japan Powder** | 🔴 **Arctic Extreme** |
| ![North Pole: endless looping zones](docs/screenshots/north-pole.jpg) | ![Himalayan Peaks: the couloir, with fences and markers along the piste](docs/screenshots/couloir.jpg) |
| 🔴 **North Pole** | ⚫ **Himalayan Peaks** |

![The riders, on skis and snowboards, in their own colours and stance](docs/screenshots/riders.jpg)

![Snow Run on a phone: title screen, run selection, ski shop and a night run](docs/screenshots/mobile.jpg)

## Accessibility

- Full keyboard play with visible focus; native dialogs with proper focus handling.
- Screen reader announcements for key events (start, hits, missions, letters); semantic HTML.
- Difficulty shown by shape and text, never by color alone.
- Settings: **Reduce motion**, **Soft lights**, **Relaxed mode** (slower, more forgiving), **On-screen buttons**.
- WCAG AA contrast on the interface.

## Technical overview

| Area | Choice |
|---|---|
| Rendering | Three.js r187, TypeScript, Vite. No game framework. |
| World | Track and terrain streamed in 80 m chunks; a vertex-shader "curved world" bend for the rolling horizon (`?curve=0.001` to tweak) |
| Physics | Fixed 1/120 s sub-steps: identical trajectories at any frame rate |
| Models | glTF packs compressed with meshopt + quantization (`assets-src/` → `public/assets/models/`), Japan and Himalaya packs loaded on demand |
| Lighting | Real HDR panoramas for reflections, photographed skies rotated to the sun, bloom limited to actual lights |
| Performance | Instanced scenery and pickups, object pools, no allocation per frame, adaptive quality tiers |
| Audio | One streamed music track per map; soft synthesized sound effects (Web Audio) |
| Mobile | Fullscreen and gesture lock, PWA manifest, home-screen install on iOS |
| Purchases | `StoreProvider` interface (`src/core/Store.ts`): none on the web, StoreKit planned for the iOS build |

About 250 kB of JavaScript gzipped. Progress is stored locally in the browser (`localStorage`).

### Project structure

```
src/
  core/    Engine, Assets (glTF packs, textures, font), Input, Quality, Settings, Store, MobileLock
  world/   Track, Terrain, CurvedWorld, Scenery, Mountains, Sky, ChairLift, Monkeys, Snowfall
  game/    Game (state, collisions, score), Player (physics), Rig (riders), Spawner (obstacles, pickups),
           Booklet, Profile, Gear, Chaser, CameraRig, courses
  fx/      Particles, Trail, Fireworks
  audio/   Music and sound effects
  ui/      DOM UI (HUD, dialogs, shop), 3D previews, texts
  shaders/ GLSL: vertex/ and fragment/ (full shaders and chunks injected into three.js materials)
assets-src/  Source glTF models, packed into public/assets/models
```

## Development

### Prerequisites

- Node 20+
- pnpm (run `corepack enable` if it isn't installed yet)

### Commands

```bash
pnpm install
pnpm dev        # local dev server (Vite)
pnpm build      # type-check with tsc, then production build in dist/
pnpm preview    # serve the build
```

`pnpm build` runs `tsc` before Vite, so any TypeScript error stops the build. Run it before pushing.

### Deployment

Pushes to `main` deploy automatically to Vercel and GitHub Pages. For GitHub Pages, build with `BASE_PATH=/snow-run/`.

## Credits

- **3D models**: Kenney, Quaternius and many Sketchfab and Poly Pizza artists, under CC0 or CC-BY. Every model, author and license is listed in [ASSETS_CREDITS.md](ASSETS_CREDITS.md) and in the in-game Credits dialog.
- **Skies and textures**: Poly Haven and ambientCG (CC0); particles by Kenney (CC0).
- **Font**: Luckiest Guy by Astigmatic (Apache 2.0).
- **Music**: tracks supplied by the project owner; Himalayan Peaks: “Electro Summer Positive Party” by Alex Kizenkov (Pixabay Content License).

## License

Source code under the [MIT License](LICENSE). Third-party assets keep their own licenses, listed in [ASSETS_CREDITS.md](ASSETS_CREDITS.md).
