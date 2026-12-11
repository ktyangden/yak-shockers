# Yak Shockers — Himalayan Showdown 🐂

A first-person browser shooter where you play as a yak. Make a lobby, send the 5-letter code to your friends, and battle in a valley with a dzong, prayer flags and snowy mountains.

## Weapons
| Key | Weapon | Notes |
|---|---|---|
| 1 | 🔪 Knife | Melee. 55 damage, **100 from behind** (backstab) |
| 2 | 🏹 Bow & Arrow | 70 damage, headshots ×1.6 (instant kill) |
| 3 | 🔱 Spear | Thrown, heavy drop, 105 damage, 2 per reload |
| 4 | 🎯 Khuru Darts | Fast and accurate, 34 damage |
| 5 | 🪨 Slingshot | Rapid fire, low damage |
| 6 | 🧊 Hailstone Blaster | Short-range shotgun of ice pellets |
| Q / right-click | 🌶️ Chili Bomb | Bouncing grenade, 3 per life |

## Costumes
- 8 fur colours
- Hats: Laya bamboo hat, cowboy, crown, wizard, party hat, beanie, top hat, viking helmet
- Accessories: yak bell, red scarf, sunglasses, hero cape, saddle blanket

## Controls
WASD move · Space jump · Shift walk · Mouse aim · Click attack · 1–6 / wheel to switch weapon · R reload · Q chili bomb · Tab scoreboard · M mute · Esc pause

## How multiplayer works
- There is **no game server**. The player who clicks **Create Lobby** becomes the host. Friends connect straight to the host's browser over WebRTC (peer-to-peer) using [PeerJS](https://peerjs.com).
- PeerJS's free public "signalling" server only introduces the players to each other. After that, game data goes directly between browsers.
- Because the site is only static files, it runs on Vercel's free plan.
- If the host closes their tab, the lobby ends.
- Up to 12 yaks per lobby, including bots. The host can add bots in the lobby.

---

## Deploy to Vercel (from a Mac)

You don't need a build step. The folder is a plain static website.

### Option A — Vercel website + GitHub (easiest)
1. Create a new repository on GitHub, for example `yak-shockers`.
2. Upload the **contents** of this folder (`index.html`, `style.css`, `js/`, `vendor/`, `README.md`, `vercel.json`). `index.html` must sit at the top level of the repo.
3. Go to <https://vercel.com>, sign in with GitHub, then click **Add New… → Project**.
4. Pick your `yak-shockers` repo. Leave **Framework Preset** as **Other**. Leave the build command and output directory empty.
5. Click **Deploy**. After about 30 seconds you get a link like `https://yak-shockers.vercel.app`.

### Option B — Vercel CLI (Terminal)
Run these in **Terminal**, inside the `yak-shockers` folder:
```bash
# 1. Install the Vercel CLI (needs Node.js from https://nodejs.org)
npm install -g vercel

# 2. Log in (opens your browser)
vercel login

# 3. Deploy a preview
vercel

# 4. Deploy to production when you're happy
vercel --prod
```
When `vercel` asks questions, press Enter to accept the defaults. If it asks about a build command, leave it empty.

## Test locally before deploying
Run this inside the folder:
```bash
python3 -m http.server 8080
```
Then open <http://localhost:8080>. To test multiplayer on one computer, open two browser windows: create a lobby in one, then join with the code in the other.

> Opening `index.html` by double-clicking will **not** work. Browsers block JavaScript modules on `file://` pages, so always use a local server or the Vercel link.

## Troubleshooting
- **"Could not connect to the lobby (timed out)"** — Some networks (strict office or school firewalls, some mobile data) block peer-to-peer connections. Try another network, or add a TURN server. In `index.html`, uncomment the `window.YAK_TURN = {...}` line and fill in details from a TURN provider (for example Metered or Twilio).
- **Want your own signalling server instead of the free public one?** Run a [PeerJS server](https://github.com/peers/peerjs-server) and open the game with `?peerhost=your.server.com&peerport=443&peerpath=/`.
- **Mouse doesn't turn the camera** — click inside the game window first to lock the mouse. Press Esc to release it.

## Files
```
index.html        page and menus
style.css         look of menus and HUD
js/main.js        game loop, lobby, players, bots, weapons logic
js/net.js         PeerJS networking (host and join)
js/world.js       map, collisions
js/yak.js         yak model and costumes
js/weapons.js     weapon stats, projectiles, first-person models
js/audio.js       sound effects (generated in code, no audio files)
vendor/           three.js and PeerJS libraries (bundled, no CDN needed)
```
To change weapon damage or speed, edit `WEAPONS` at the top of `js/weapons.js`.
