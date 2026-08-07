# The Daily Zomble

**A one-control zombie survival game that lives inside a Reddit post. Everyone plays the same run each day, and the players who beat the high score get to change tomorrow's game for the whole community.**

Open the post, survive the swarm as long as you can, and try to top the daily leaderboard. Beat the high score and you get to change one thing about tomorrow's run for everyone who plays. Then come back the next day to see what the winners selected.

> ▶ **Play it on [r/zomble](https://www.reddit.com/r/zomble/)**
>
> Built for Reddit's **"Games with a Hook"** hackathon.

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

MIT License

Copyright (c) 2026 Henry Gardner

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
