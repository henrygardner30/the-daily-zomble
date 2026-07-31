<h1 align="center">The Daily Zomble</h1>

**A one-control zombie survival game that lives inside a Reddit post. Everyone plays the same run each day, and the players who beat the high score get to change tomorrow's game for the whole community.**

Open the post, survive the swarm as long as you can, and try to top the daily leaderboard. Beat the high score and you get to change one thing about tomorrow's run for everyone who plays. Then come back the next day to see what the winners selected.

> ▶ **Play it on [r/zomble](https://www.reddit.com/r/zomble/)**
>
> Built for Reddit's **"Games with a Hook"** hackathon.

<p align="center" style="text-align: center;">
  <img src="hackathon_media/gameplay.gif" alt="The Daily Zomble — gameplay" width="640">
</p>

---

## Architecture

The Daily Zomble is a **[Devvit](https://developers.reddit.com/) app** (Reddit's Developer Platform), the whole game runs inside a single Reddit post. It has three parts that share one TypeScript codebase:

- **Client** — a [Phaser](https://phaser.io/) arcade game that runs in the post's web-view. It's a small scene state-machine (`Boot → Preloader → Title → Tutorial → Game → GameOver`, plus `Credits` and `PracticeSetup`), and it talks to the backend only through thin `fetch` wrappers.
- **Server** — a [Hono](https://hono.dev/) API on Devvit's Node runtime, backed by **Redis**. It owns the daily config, validates every score, runs the winner-pick flow, and posts to Reddit. Two cron jobs keep the subreddit fresh and finalize lapsed picks.
- **Shared** — one contract module (`src/shared/api.ts`) of types and constants that **both** the client and server import, so the two halves can never drift apart.

Everything a given day looks like (map, weapon, weather, etc.) is derived deterministically from the **date** plus whatever yesterday's winners chose, so every player gets the exact same run and nothing depends on trusting the browser.

```
        Reddit post (web-view)                        Devvit backend
   ┌─────────────────────────────┐   fetch      ┌──────────────────────────────┐
   │  Phaser client              │  (JSON)      │  Hono server                 │
   │  Boot→Preloader→Title→      │ ───────────▶ │  /api      daily · score ·   │
   │  Tutorial→Game→GameOver     │              │            run · pick · share│
   │  Credits · PracticeSetup    │ ◀─────────── │  /internal menu · triggers · │
   │  (all I/O via net.ts)       │              │            scheduler (cron)  │
   └─────────────────────────────┘              └───────────────┬──────────────┘
                                                                │
                                                         ┌──────▼───────┐
                                                         │    Redis     │
                                                         │  leaderboard │
                                                         │ config·picks │
                                                         │  run tokens  │
                                                         └──────────────┘
        src/shared/api.ts ── types + constants imported by BOTH sides ──
```

### File tree

```
the-daily-zomble/
├── devvit.json                 # Devvit app manifest: permissions (Redis, Reddit),
│                               #   post entrypoint, subreddit menu, and cron schedules
├── vite.config.ts              # Build: bundles the client + server into dist/
├── vite.local.ts               # Local browser dev server with a mocked Devvit API
├── package.json                # Scripts (build / type-check / lint / deploy / launch) + deps
│
├── src/
│   ├── shared/                  # The client <-> server contract (both sides import this)
│   │   ├── api.ts               #   request/response types, day-rollover math, anti-cheat bounds
│   │   └── prng.ts              #   seeded PRNG used by both the daily config and the map layout
│   │
│   ├── server/                  # Runs on Devvit's Node runtime (Hono + Redis)
│   │   ├── index.ts             # Server entry: mounts the /api and /internal routers
│   │   ├── core/                # Redis schema, day math, and the pieces routes/ build on
│   │   │   ├── keys.ts          #   every redis key in one place
│   │   │   ├── day.ts           #   day-index / date-key helpers
│   │   │   ├── dailyConfig.ts   #   seeds + resolves a day's modifiers (incl. winner picks)
│   │   │   ├── leaderboard.ts   #   the daily sorted set + per-run stats
│   │   │   ├── picks.ts         #   winner slot reservation/commit
│   │   │   ├── brag.ts          #   the "share in comments" text
│   │   │   └── post.ts          #   creates a "Day N" custom post
│   │   └── routes/
│   │       ├── api.ts           # Gameplay API: /daily config, /score (+validation),
│   │       │                    #   /run/start token, /pick (winner), /share (comment)
│   │       ├── menu.ts          # Subreddit menu action → create a post (mod-gated)
│   │       ├── triggers.ts      # App-install hook (intentionally does NOT auto-post)
│   │       └── scheduler.ts     # Crons: daily-post (auto-post) + sweep-picks (finalize)
│   │
│   └── client/                  # The Phaser game inside the post web-view
│       ├── game.ts              # Phaser bootstrap: config, HiDPI sizing, scene list
│       ├── game.html / .css     # Host page for the expanded (full-screen) game
│       ├── splash.html/.css/.ts # Compact in-feed preview card (day · players · #1) + Play
│       ├── net.ts               # fetch() wrappers around every /api endpoint
│       ├── modifiers.ts         # Per-modifier gameplay stats (weapon tuning, zombie stats)
│       ├── assets.ts            # Texture composition shared by Boot + Preloader
│       │
│       ├── ui/                  # Shared menu chrome (Title/Tutorial/GameOver/Credits/PracticeSetup)
│       │   ├── scale.ts         #   HiDPI helpers (DPR, px() scaling)
│       │   ├── theme.ts         #   the shared palette (colors, fonts)
│       │   ├── MenuScene.ts     #   base Scene: page bg + resize→layout() wiring
│       │   ├── backdrop.ts      #   the tiled-dirt + glow + vignette backdrop
│       │   ├── bottomButton.ts  #   the full-width matte-red CTA bar
│       │   ├── text.ts          #   text/pill helpers
│       │   ├── textures.ts      #   generated radial-gradient textures
│       │   ├── effects.ts       #   the "stomp"/scale-in text entrances
│       │   ├── Overlay.ts       #   tracked-teardown bookkeeping for popups
│       │   ├── PickModal.ts     #   the winner's "set tomorrow's twist" popup
│       │   └── SharePopup.ts    #   the copy/comment share confirm popup
│       │
│       ├── game/                # Gameplay subsystems the Game scene wires together
│       │   ├── tuning.ts        #   every tunable gameplay constant
│       │   ├── MapBuilder.ts    #   generates the daily arena (clusters, roads, hazards)
│       │   ├── FlowField.ts     #   zombie pathfinding (grid + BFS distance field)
│       │   ├── Hud.ts           #   stat panel + minimap
│       │   ├── PickupSystem.ts  #   heart/shield drops on the ground
│       │   ├── ShieldFx.ts      #   the shield bubble visual
│       │   ├── GameAudio.ts     #   growls + the ticking clock
│       │   ├── textures.ts      #   generated gameplay textures (bullet, gore, vignette...)
│       │   └── fire.ts / fx.ts  #   the fire hazard sprite + floating damage/pickup labels
│       │
│       ├── preview/             # The small hand-driven "diorama" shared by Tutorial + PracticeSetup
│       │   ├── Diorama.ts       #   framed mini-arena: floor, bullets, zombies
│       │   ├── actors.ts        #   shared hero/weapon/reticle factories
│       │   └── demos/           #   the Tutorial's 4 animated steps
│       │
│       └── scenes/
│           ├── Boot.ts          # Loads the font + splash bg, then → Preloader
│           ├── Preloader.ts     # Loads all art/audio, builds sprite animations
│           ├── Title.ts         # Home: hero art, live day/#1 chips, PLAY button
│           ├── Tutorial.ts      # 4-page animated how-to before the first run
│           ├── Game.ts          # The game itself: movement, spawning, weapons, weather, HUD
│           ├── GameOver.ts      # Score screen, "set tomorrow's twist" pick, share
│           ├── PracticeSetup.ts # Configure an unranked practice run
│           └── Credits.ts       # Asset + sound attributions
│
├── public/assets/               # Static assets shipped with the game
│   ├── game/                    #   pixel-art sprites & tiles (player, zombies, props, guns)
│   ├── sounds/                  #   sound effects + music (CC0)
│   └── fonts/                   #   Titan One display font
│
└── hackathon_media/             # Screenshots + gameplay gif used in this README
```

---

## The whole game in five seconds

You are one little survivor. Zombies come at you from every direction. You have **one control**: point, and your survivor runs that way and shoots by itself. Stay alive as long as you can. That is the whole game.

No buttons, no menus to wrestle, no popups. It plays the same on a phone, a tablet, or a computer, and you can be in a game in a couple of seconds.

---

## How to play

- **Point to move and shoot.** Move your mouse or drag your finger. Your survivor always runs toward your cursor and **fires automatically**. Steering is the entire game.
- **Do not get touched.** Zombies chase you from every edge. Touch one and you lose health. Run out of health and the run is over.
- **You are faster than the zombies.** You move quicker than any of them, so you can always run, but they surround you, so you have to weave.
- **The swarm grows.** Zombies spawn slowly (about one per second) and speed up over time. The longer you live, the more there are.
- **Score = kills + time.** Every zombie you kill is worth points, and you earn 1 point for every second you stay alive.
- **One ranked run a day.** Your first run each day is your scored attempt. After that, you can practice all you like, but only that first run counts. The map and settings are hidden until you play, so everyone goes in blind.
- **Fresh every day at 12:00 AM Pacific.** A brand new map and a clean leaderboard.

---

## Weapons

The daily weapon changes how your auto-fire feels. Zombies have 5 health (regular) or 7 (big), and every gun is tuned to kill them in a clean number of hits.

| Weapon | Fire rate | Damage per hit | Hits to kill (regular / big) | What makes it special |
| :---: | :---: | :---: | :---: | :---: |
| **Pistol** | ~4.5 shots/sec | 3 | 2 / 3 | The steady, reliable all-rounder |
| **Machine Gun** | ~10 shots/sec | 2 | 3 / 4 | Fastest fire rate, low damage per shot |
| **Shotgun** | ~2 blasts/sec (3 pellets each) | 3 per pellet | 2 / 3 pellets | Wide spread; up close a full 3-pellet blast drops big zombie in one shot |
| **Railgun** | ~1.7 shots/sec | 5 | 1 / 2 | Slow, but each shot pierces a whole line of zombies |

---

## Zombies

Two kinds pour out of the map. Big ones are slower and tougher, but worth double.

| Zombie | Health | Speed | Damage to you | Points | How common |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **Regular** | 5 | 75 | 1 (hp) | 10 | ~3 out of every 4 |
| **Big** | 7 | 48 (slower) | 2 (hp) | 20 | ~1 out of every 4 |

_For reference, your survivor moves at 190, faster than both, so kiting the horde is always possible as long as you keep moving._

---

## Obstacles

There are many obstacles in the game but a few worth noting:

| Obstacle | When it Appears | What Happens|
| :---: | :---: | :---: | 
| **Fire** | Always | 1 HP damage when running over it (damages zombies as well) |
| **Gas Can** | Always | Shoot it to explode (damages zombies + players) | 
| **Puddle** | Rain only | Slip when running over it |

---

## Beat the high score, shape tomorrow

This is the hook. Tomorrow's run has **four settings**, and today's best players decide them.

Each day, the **first four players to beat the current high score** get to lock in **one** setting for tomorrow. When you beat the record, you are handed one of the four still-open settings and you choose its value. Any setting nobody claims stays as the game's own pick for that day. Nobody sees tomorrow's setup until it goes live, so every morning is a surprise built by yesterday's winners. Each winner gets referenced the next day, and the user with the daily high score is referenced on the home screen.

| Setting | The choices |
| :---: | :---: |
| **Weapon** | Pistol, Machine Gun, Shotgun, or Railgun |
| **Weather** | Clear, Rain (puddles make you slip), or Fog (you can only see so far) |
| **Fire direction** | Where your gun points as you move: Forward, Backward, Left, or Right |
| **Starting health** | Anywhere from 1 to 5 HP |

**For example:** yesterday's top players set the weapon to **Railgun** and the weather to **Fog**. So today everyone is stuck playing a foggy map with a piercing railgun. Top today's score, and tomorrow's twist might be yours.

Because the whole community inherits what the winners choose, the leaderboard is not just bragging rights. It steers the game everyone plays next.

---

## Practice mode

**Practice Mode** lets you build any run you like: choose the weapon, weather, fire direction, and health, then jump straight in. Unlimited tries, and it never touches the daily leaderboard.

---

## Share your run

At the end of a run, one tap lets you **copy your result** to share anywhere, or **post it right into the comments** so the whole subreddit can see where you landed.

---

## Staying fair

Everyone gets the **exact same map and settings** on a given day, generated from the date itself, so there is no luck of the draw. Every score is checked on the server rather than trusted from your browser, and each player gets one ranked run per day. The leaderboard stays honest, and the only thing that decides it is who plays best.

---

## Why I made it

One of my favorite games growing up was **Realm of the Mad God**, for its top-down, dodge-and-survive feel. I also loved **Call of Duty** zombies, seeing how long I could last against an endless horde. And I play **Wordle** every day and love that everyone gets the same puzzle and can compare results. The Daily Zomble is my mash-up of all three: a top-down dodge-and-survive zombie game where the daily high scorers shape what everyone plays next, and no one knows what tomorrow holds until it drops. I wanted it to live inside a single Reddit post with as little friction as possible: one control, no popups, jump straight in. I hope you enjoy playing it as much as I enjoyed making it.

---

## Credits

- **Map and tileset:** [Zombie Apocalypse Tileset](https://ittaimanero.itch.io/zombie-apocalypse-tileset) by **ittaimanero** (licensed for commercial and personal use), plus custom-made items.
- **Sound effects:** various [Freesound](https://freesound.org/) creators, all licensed **Creative Commons 0 (CC0)**. Full attribution is on the in-game **Credits** screen.
- **Built with** [Devvit](https://developers.reddit.com/) (Reddit's Developer Platform) and [Phaser](https://phaser.io/): a full arcade game running live inside a Reddit post.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Henry Gardner.
