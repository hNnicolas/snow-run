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

A jump pressed just before landing fires on touchdown, and you can still jump a split second after riding off a bump.

## Ski booklet

The ski school booklet holds 6 levels (Snowflake, 1st Star, 2nd Star, 3rd Star, Bronze Star, Gold Star) of 3 missions each.
Clear all 3 missions to get the stamp: each stamp raises the score multiplier by one, up to x7.
Missions marked "in one run" restart at every run; the others add up over time.

## Word of the day

The letters T-H-R-E-E-J-S appear on the slopes one at a time, in order. Miss one and it comes back further down.
Collect all 7 in a day for +2,500 points (multiplied). The hunt resets every day.

## Power-ups and extras

- Golden flakes are also a currency: spend them in the shop on beanies, ski/board colours and rescue sleds.
- Rescue sled: after a crash, spend one (then two) to keep going.
- Mystery gifts: grab one on the slopes or earn one with each booklet level, then open it at the end of the run (flakes, rescue sleds or shop items).
- Spring boots: much higher jumps for a while, enough to land on a snowcat roof.
- Flake magnet pulls nearby flakes from every lane, Santa's sleigh flies you over the run, x2 doubles points for a while.
- After a hit, the ski instructor (a yeti on Arctic Extreme) chases you until you recover.
- Snowcats: ride up the snow ramp and along the roof of parked ones, dodge the moving ones.
- The ski booklet also shows the daily challenge (reward: 300 flakes).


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
  world/  Track (analytic slope), Terrain (chunks), CurvedWorld (horizon bend, ?curve=), Scenery, ChairLift,
          Sky, Mountains, Snowfall, props
  game/   Game (state machine, collisions, score), Player (fixed-step physics), Rig (character + animation),
          Spawner (obstacles, pickups, snowcats), Booklet (missions), Profile (flakes, shop, daily),
          LetterToken, Chaser, CameraRig, courses
  fx/     Particles, Trail
  audio/  Web Audio synth (music + SFX, no files)
  ui/     DOM UI (accessible dialogs, HUD), texts
```

## Credits

See [ASSETS_CREDITS.md](ASSETS_CREDITS.md). All third-party assets are CC0.
