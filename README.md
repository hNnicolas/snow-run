# Snow Run

**A 3D Christmas downhill runner for the browser, built with Three.js and TypeScript.**

### ▶ Play now: **[snow-run-six.vercel.app](https://snow-run-six.vercel.app)**

Mirror: [hnnicolas.github.io/snow-run](https://hnnicolas.github.io/snow-run/) · Works on desktop and mobile, no install, no account. On a phone the screen is locked during a run (no scrolling, zoom or swipe-back) and can be added to the home screen to play full screen.

![Snow Run: skiing down the Christmas Village at sunset](docs/screenshots/village.jpg)

Ski or snowboard down three snowy runs: weave between lanes, jump kickers and snowcats, duck under banners and collect golden flakes. Clear the missions of your ski school booklet to raise your score multiplier.

---

## Screenshots

| | |
|---|---|
| ![Home screen with the rider on the slope](docs/screenshots/home.jpg) | ![Frozen Forest by day, with the chairlift](docs/screenshots/forest.jpg) |
| **Home**: the rider idles on the slope behind the menu. | **Frozen Forest**: daylight, chairlift and pine forest. |
| ![Arctic Extreme at night under the aurora](docs/screenshots/arctic.jpg) | ![Flying over the slope in Santa's sleigh](docs/screenshots/sleigh.jpg) |
| **Arctic Extreme**: night, blizzard and aurora. | **Santa's sleigh**: fly over the run and grab the flakes in the air. |

<p align="center">
  <img src="docs/screenshots/booklet.jpg" alt="Ski booklet with level stamps, missions and the word of the day" width="380">
  &nbsp;
  <img src="docs/screenshots/gift.jpg" alt="Opening a mystery gift" width="320">
</p>
<p align="center"><em>the ski school booklet and a mystery gift you can spin with your finger.</em></p>

<p align="center">
  <img src="docs/screenshots/mobile.jpg" alt="Snow Run on a phone: home screen and a night run" width="520">
</p>
<p align="center"><em>On a phone: swipe to play.</em></p>

---

## The runs

| Run | Difficulty | Length | Mood |
|---|---|---|---|
| Christmas Village | Easy | 1.9 km | Sunset, glowing chalets, chairlift |
| Frozen Forest | Medium | 2.5 km | Clear day, pine forest, bridges |
| Arctic Extreme | Hard | 3.0 km | Night, blizzard, aurora, ice tunnels |
| North Pole | Endless | ∞ | Its own map: Candy Lane, Pine Valley and Ice Ridge loop forever, each with its own scenery and light |
| Japan Powder | Endless | ∞ | Ski resort in Japan under Mount Fuji: a shrine path lined with torii and stone lanterns, an onsen village with snow macaques in steaming pools, and a bamboo forest lit by red lanterns at night |

Each run speeds up as you go down. The **weather is rolled at random** on every run, from clear blue sky to heavy snow with fog, and **avalanches** pour down the side of the valley in a cloud of powder, warned by a pictogram on the side they come from. The debris blocks two lanes and leaves a band of deep snow across the piste that slows you down unless you jump it. One lane always stays open.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Change lane | ← → or A D | Swipe left / right |
| Jump | ↑, W or Space | Swipe up |
| Crouch | ↓ or S | Swipe down |
| Pause | Esc or P | ⏸ button |

A jump pressed just before landing fires on touchdown, and you can still jump a split second after riding off a bump.

## Features

### Ski school booklet
Six levels (Snowflake, 1st Star, 2nd Star, 3rd Star, Bronze Star, Gold Star) of three missions each: jump, change lanes, collect flakes, close calls, 360s on kickers, finish each run, big scores…
Clear all three missions to get the stamp: each stamp raises your **score multiplier** by one, up to **x7**, and gives you a mystery gift.
The booklet also holds the **daily challenge** (+300 flakes), the same for everyone on a given day.

### Word of the day
The letters **T-H-R-E-E-J-S** appear on the slopes one at a time, in order. Miss one and it comes back further down. Find all seven in a day for +2,500 points.

### Power-ups

| | |
|---|---|
| ⭐ **Shield** | Absorbs one hit. |
| ⚡ **Boost pad** | Burst of speed, double points, smash through obstacles. |
| 🧲 **Flake magnet** | Pulls nearby flakes from every lane. |
| 🛷 **Santa's sleigh** | Fly over the run for a few seconds and vacuum up every flake, on the snow and in the air. |
| 👢 **Spring boots** | Much higher jumps, high enough to land on a snowcat roof. |
| ✖️2 **Double points** | Twice the points for a while. |
| 🎁 **Mystery gift** | Opened at the end of the run: flakes, a rescue sled or a shop item. |

### More
- **Snowcats**: ride up the snow ramp and along the roof of parked ones, dodge the moving ones.
- **Chaser**: after a hit, the ski instructor (a yeti on Arctic Extreme) is right behind you until you recover. A second hit and he catches you.
- **Keep going?**: after a crash, spend a rescue sled (one, then two) to get back on the slope.
- **Shop**: golden flakes are the currency.
  - **Riders**: Alex and Mia, then Nina, Bjorn, Lily and Rudy to unlock, each on skis or a snowboard.
  - **Upgrades**: five levels for the magnet, sleigh, spring boots and double points, each one lasting longer.
  - **Gear**: skis, snowboards, race suits, goggles and beanies in four rarities (Classic, Rare, Epic, Legendary). Each piece gives a bonus: score, flakes, agility (faster lane changes), trick points or visibility in heavy snow.
  - **Items**: rescue sleds, head starts (fly the start of a run in Santa's sleigh) and mystery gifts.
  - **Gems**: the premium currency for legendary gear. Earned by playing (booklet levels, daily challenge, word of the day, mystery gifts); gem packs are planned for the iOS app.
- 360s on kickers, close calls, gifts, medals and a best score per run.

## Accessibility and comfort

- Full keyboard play, visible focus, native dialogs with proper focus handling.
- Screen reader announcements for key events (start, hits, missions, letters).
- Settings: **Reduce motion** (no camera shake or wobbling), **Soft lights** (no bloom or flashes), **Relaxed mode** (slower, more forgiving).
- Adaptive quality: drops to a lighter profile automatically when the frame rate falls.

## Under the hood

- **Three.js only**, no game framework: ~230 kB of JavaScript gzipped.
- **Curved world**: a vertex shader bend chained onto the existing material patches gives the rolling horizon. Tune it live with `?curve=0.0012` (or `?curve=0` to turn it off).
- **Fixed-step physics** (1/120 s sub-steps) for the same trajectories at any frame rate, with jump buffering and coyote time.
- **Compressed models**: every glTF is quantized and meshopt-encoded, decoded in the browser by `MeshoptDecoder`. The scenery models ship as packs (holiday, nature, resort, gear, plus Japan on demand) with their shared texture stored once; sources live in `assets-src/`.
- **No allocation per frame**: instanced meshes for scenery and pickups, pools for moving objects and terrain chunks.
- **Audio**: one music track per map, streamed (only the current one is downloaded). Sound effects are synthesized live with the Web Audio API, kept soft: sine and triangle tones only, high frequencies filtered out.
- **Procedural sky and weather**: gradient sky with sun, moon, clouds, stars and aurora, plus fog, wind and snowfall that follow the weather.

## In-app purchases (iOS, planned)

Purchases go through a small `StoreProvider` interface (`src/core/Store.ts`). The web build ships a store with no purchases; the iOS build (Capacitor) will plug in StoreKit with `setStore()`, using the product IDs listed in `GEM_PACKS`. Everything in the game can still be earned by playing, and mystery gift odds are shown in the shop.

## Development

```bash
pnpm install
pnpm dev       # http://localhost:5173
pnpm build     # production build in dist/
pnpm preview
```

Requires Node 20+. For GitHub Pages, build with `BASE_PATH=/snow-run/`.

Pushes to `main` deploy automatically to Vercel and GitHub Pages.

### Project structure

```
src/
  core/   Engine (renderer, bloom, loop), Assets (glTF), Input, Quality, Settings
  world/  Track, Terrain (chunks), CurvedWorld, Scenery, ChairLift, Sky, Mountains, Snowfall, props
  game/   Game (state machine, collisions, score), Player (physics), Rig (rider + animation),
          Spawner (obstacles, pickups, snowcats), Booklet (missions), Profile (flakes, shop, daily),
          LetterToken, Chaser, CameraRig, courses
  fx/     Particles, Trail
  audio/  Web Audio synth
  ui/     DOM UI (HUD, dialogs), texts
```

Progress is saved in the browser only (`localStorage`): booklet, shop, settings and best scores.

## Credits

3D models by [Kenney](https://kenney.nl) (Holiday Kit, Nature Kit, Mini Characters, Particle Pack), [Gobkit](https://gobkit.com/freebies) (Christmas market riders) and [Quaternius](https://quaternius.com) (yeti), and the snow texture by Poly Haven, all CC0. Details in [ASSETS_CREDITS.md](ASSETS_CREDITS.md).
Chalets, chairlift, kickers, snowcats, the sky, terrain, music and sound effects are original to this project.
