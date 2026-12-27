# Anime Coil

A 3D snake arena game that runs in your browser. Pick an anime-style fighter, eat orbs to grow, and outlast 20 bots.

**Play it here: https://denzxcode.github.io/Anime-Coil/**

No install and no account. It works with a mouse and keyboard or on a touch screen.

![Kitsu's ultimate going off over the Shibuya arena](docs/readme/ultimate.jpg)

## What it is

Anime Coil is a single-player game made with TypeScript and Three.js. You steer a long snake around a circular arena, collect energy orbs, and try not to run into anyone. What makes it different from a normal snake game is the fighters. Each one has a skill for getting out of trouble and an ultimate that clears the whole arena.

The current version is **2.1.0**. It has:

- **4 fighters,** each with their own skill and ultimate cutscene
- **2 arenas:** Shibuya at night and a Kyoto shrine at sunset
- **4 ways to play:** Endless, a 3-minute Sprint, Bounty Hunt, and a guided practice with no opponents
- **20 bots** that chase orbs, cut you off, boost, and use skills of their own
- **Combos** for collecting orbs in a row and for skimming past another snake without touching it
- **Challenges** that unlock body skins and boost trails
- **Settings** for graphics, camera angle, key bindings, reduced motion and reduced flashes

Scores, unlocks and settings are saved in your own browser. There is no server.

![Skimming past a rival in the shrine arena](docs/readme/gameplay.jpg)

## How to play

If your head touches another snake or the edge of the arena, you lose your size and come back after three seconds. Your own body is safe to cross.

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Steer | Move the mouse, or arrow keys | Left joystick |
| Boost (uses up size) | Hold Space or left click | Hold the boost button |
| Skill | E or right click | Skill button |
| Ultimate | V | V button |
| Pause | Escape | Pause button |

| Fighter | Skill | Ultimate |
| --- | --- | --- |
| Kitsu | Fox Rush: boost for 3 seconds for free | Fox Spirit Bomb |
| Kairo | Ki Cannon: a shot that pushes a rival away | Spirit Bomb |
| Pomu | Elastic Twist: turn twice as fast for 3 seconds | Skybreaker Slam |
| Shiro | Infinity Veil: slow nearby rivals by 40% for 3 seconds | Hollow Purple |

![Choosing a fighter, arena and match mode](docs/readme/menu.jpg)

## How it's built

- **TypeScript** for all of the game code
- **Three.js** for the 3D scene, with instancing so 21 snakes and hundreds of orbs stay cheap to draw
- **Vite** for development and the production build
- **Blender** for the fighter heads, buildings and effect meshes
- **GitHub Actions** to publish every push to `main`

The game rules run at a fixed 60 steps per second and know nothing about the graphics. That means movement, collisions, skills and scoring can be tested without opening a browser, and there are about 400 automated tests. Browsers without WebGL 2 get a simpler 2D version of the same game.

### AI tools

I built this with AI coding agents, mainly OpenAI Codex. They did a lot of the implementation, including code, tests, and the scripts that generate the Blender models and audio. I set the direction, reviewed the results, and decided what went into each release. The agent setup is in the repo too, in [AGENTS.md](AGENTS.md) and [docs/AGENT-TEAM.md](docs/AGENT-TEAM.md).

## Run it yourself

You need Node.js 22.12 or newer.

```sh
git clone https://github.com/denzxcode/Anime-Coil.git
cd Anime-Coil
npm install
npm run dev
```

Then open the address it prints, usually http://127.0.0.1:5173.

```sh
npm test         # run the tests
npm run build    # check types and build for production
npm run preview  # serve the production build locally
```

Two of the tests check the original Blender and audio source files, which aren't in the repo, so those two fail on a fresh clone.

## Where things are

| Path | What's in it |
| --- | --- |
| `src/simulation.ts` | Game rules: movement, bots, collisions, skills, modes and scoring |
| `src/renderer.ts` | The Three.js scene |
| `src/main.ts`, `src/ui.ts` | Menus, HUD, input and settings |
| `src/worlds/` | The two arenas |
| `src/fox.ts`, `src/spirit.ts`, `src/skybreaker.ts`, `src/purple.ts` | The four ultimates |
| `tests/` | Automated tests |

Every release is written up in [CHANGELOG.md](CHANGELOG.md).

## Credits

The fighters are fan-made tributes to well-known anime heroes. This is an unofficial project with no connection to the original series or their owners.

- Japanese voice lines: VOICEVOX Nemo ([details](public/audio/credits.json))
- Sound effects: CC0 packs by Rubberduck and Kenney
- Fonts: Inter and Rajdhani, under the SIL Open Font License
