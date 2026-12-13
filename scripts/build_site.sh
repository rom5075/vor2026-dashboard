#!/usr/bin/env bash
# Assemble the static GitHub Pages artifact into the requested directory.
set -euo pipefail

cd "$(dirname "$0")/.."
DESTINATION="${1:-_site}"
mkdir -p "$DESTINATION"

if [ -f "VOR2026_team_map_v14_3.html" ]; then
  cp "VOR2026_team_map_v14_3.html" "$DESTINATION/index.html"
elif [ -f "index.html" ]; then
  cp "index.html" "$DESTINATION/index.html"
else
  echo "No dashboard HTML found" >&2
  exit 1
fi

if [ ! -f "deadlines.html" ]; then
  echo "No deadlines HTML found" >&2
  exit 1
fi
# Keep the Pages artifact explicit. A missing precached file breaks SW installation.
cp deadlines.html console.css dashboard.js theme.js manifest.webmanifest sw.js \
   terminal.js terminal.css operations.css weekly.js weekly.css matrix.js matrix.css \
   motion.css motion.js playback.css playback.js release.css release.js command.css command.js \
   favicon.ico favicon.svg favicon-16.png favicon-32.png apple-touch-icon.png \
   icon-192.png icon-512.png icon-maskable-512.png "$DESTINATION/"
mkdir -p "$DESTINATION/fonts"
cp fonts/fonts.css fonts/{oswald,ibm-plex-mono}-{cyrillic,latin}.woff2 \
   fonts/{oswald,ibm-plex-mono}-OFL.txt "$DESTINATION/fonts/"
if [ -f robots.txt ]; then
  cp robots.txt "$DESTINATION/"
fi
