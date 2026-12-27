#!/bin/sh
# Package native Blender renders into one transparent sheet. No runtime decoder dependency.
set -eu
cd "$(dirname "$0")/.."
for f in $(seq 0 23); do test -s "dist/rig/pose$(printf '%02d' "$f").png"; done
ffmpeg -v error -y -framerate 24 -start_number 0 -i 'dist/rig/pose%02d.png' -vf 'format=rgba,tile=4x6' -frames:v 1 dist/rig/windlass.png
cwebp -quiet -q 91 -m 5 -alpha_q 93 -sharp_yuv dist/rig/windlass.png -o art/windlass.webp
