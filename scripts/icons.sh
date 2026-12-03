#!/bin/sh
# Builds the app icons from scripts/app-icon.svg (logo fills ~56%, inside the maskable safe zone).
set -e
cd "$(dirname "$0")/.."
for s in 192 512; do rsvg-convert -w $s -h $s scripts/app-icon.svg -o public/icons/icon-$s.png; done
rsvg-convert -w 180 -h 180 scripts/app-icon.svg -o public/icons/apple-touch-icon.png
