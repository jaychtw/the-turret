# The Turret · 砲塔

[Play on Jolly Chubby Studio](https://jollychubbystudio.com/the-turret/)

Take the same steady aim from four very different seats. Lead a siege tower with a slow bolt, catch a fighter in the sights of a B-17, track a speedboat on a naval display or cross four plasma beams in orbit. Switch posts whenever you like. Every hit that brings down a target adds to the same counter.

從城堡垛口的連發弩砲到太空前哨站的電漿砲，四座砲塔各有不同的射擊節奏。瞄準移動中的目標，找出合適的提前量。隨時切換砲位，累計擊毀數會保留在這個瀏覽器中。

## Controls

| Input | English | 繁體中文 |
| --- | --- | --- |
| Mouse | Move to aim, click or hold to fire. | 移動滑鼠瞄準，點按或按住左鍵射擊。 |
| Keyboard | Aim with arrows or WASD. Hold left Shift for fine aim. Press Space to shoot and Esc for settings. | 以方向鍵或 WASD 瞄準，按住左 Shift 微調。空白鍵射擊，Esc 開啟設定。 |
| Touch | Turn to landscape. Drag to aim and fire, then lift to stop. The sight sits above your finger. | 橫向握持裝置，拖曳瞄準並連續射擊，放開即可停火。準星位於手指上方。 |

The gear in the upper right pauses the action and lets you switch posts, adjust sound, reduce screen effects, change language or reset the counter. Vibration is available on supported touch devices. Settings and the total stay in local browser storage.

## Build and test

Serve this directory as a static site in a WebGL-enabled browser. All runtime assets are local. To create a portable single file and run the tests, use Node.js from the repository root.

```sh
node tools/build.cjs
node tests/rules.cjs
node tests/audio.cjs
node tests/gear.cjs
node tests/windlass.cjs
```

Open **dist/The-Turret.html** directly for offline play. The site and the portable edition use the same JavaScript, CSS, art, sound synthesis and fonts. The portable build embeds them and their license notices.

## Art and rendering

Three.js renders the moving targets. A canvas compositor layers the sight, foreground, particles and recoil over each landscape. The castle weapon uses a 24-pose sheet tied to the 410 ms shot interval. It completes the feed cycle even after you release the trigger.

The game includes all rendered assets. To regenerate the mechanism, use Blender 5.3, FFmpeg and cwebp.

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/ballista.py -- 0 23 26
sh tools/pack-poses.sh
node tools/build.cjs
```

With @napi-rs/canvas installed, run `node tools/cover.cjs` to export the studio covers. The optional macOS render diagnostic uses the OpenGL SDK and Node 26 with experimental FFI. It samples the game at specified times without a browser.

```sh
clang++ -std=c++17 -dynamiclib -O2 -framework OpenGL tools/offscreen/render.cpp -o tools/offscreen/render.dylib
POST=0 CYCLE=1 DEST=dist/cycle GLCHECK=1 node --experimental-ffi tools/offscreen/frames.cjs
```

## Credits

A Jolly Chubby Studio game. The aircraft reference Window Playing Vol. III and the shield formations draw on Lost Legion. The four fixed views use generated environment artwork and in-engine captures. See [Three.js](vendor/THREE-LICENSE.txt) and [Barlow Condensed](vendor/Barlow-Condensed-OFL.txt) for their respective licenses.
