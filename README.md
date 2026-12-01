# Snow Run

**Play:** https://snow-run-six.vercel.app · mirror: https://hnnicolas.github.io/snow-run/

A 3D Christmas downhill runner for the browser, built with **Three.js** and TypeScript.
Ski or snowboard down three runs — Christmas Village (sunset), Frozen Forest (day), Arctic Extreme (night & blizzard) — dodging obstacles, jumping kickers and collecting golden flakes.
Weather is rolled at random on every run (clear to heavy snow), and avalanches can dump debris across the piste.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Change lane | ← → / A D | swipe left / right |
| Jump | ↑ / W / Space | swipe up |
| Crouch | ↓ / S | swipe down |
| Pause | Esc / P | ⏸ button |

## Development

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm build    # production build in dist/ (BASE_PATH=/snow-run/ for GitHub Pages)
pnpm preview
```

Requires Node 20+.

## Architecture

```
src/
  core/   Engine (renderer, bloom, loop), Assets (glTF loading), Input, Quality, Settings
  world/  Track (analytic slope), Terrain (chunks), Scenery, ChairLift, Sky, Mountains, Snowfall, props
  game/   Game (state machine, collisions, score), Player (physics), Rig (character + animation),
          Spawner (obstacles & pickups), CameraRig, courses
  fx/     Particles, Trail
  audio/  Web Audio synth (music + SFX, no files)
  ui/     DOM UI (accessible dialogs, HUD), texts
```

## Credits

See [ASSETS_CREDITS.md](ASSETS_CREDITS.md). All third-party assets are CC0.
