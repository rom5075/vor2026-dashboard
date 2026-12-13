#!/usr/bin/env bash
# Commit dashboard changes and push to main → GitHub Actions publishes Pages.
set -euo pipefail
cd "$(dirname "$0")"

MSG="${1:-Update VOR 2026 dashboard}"

# Keep index.html in sync for local preview / fallback
if [ -f "VOR2026_team_map_v14_3.html" ]; then
  cp "VOR2026_team_map_v14_3.html" index.html
fi

# The project directory can contain private editor settings and working notes.
# Only publish the site, its sources, documentation and tests.
files=(VOR2026_team_map_v14_3.html index.html deadlines.html console.css \
  terminal.js terminal.css operations.css weekly.js weekly.css matrix.js matrix.css \
  motion.css motion.js playback.css playback.js release.css release.js command.css command.js \
  dashboard.js theme.js fonts/fonts.css fonts/{oswald,ibm-plex-mono}-{cyrillic,latin}.woff2 \
  fonts/{oswald,ibm-plex-mono}-OFL.txt favicon.svg favicon.ico favicon-{16,32}.png \
  apple-touch-icon.png icon-{192,512,maskable-512}.png sw.js manifest.webmanifest \
  scripts/build_site.sh publish.sh README.md VOR2026_DEADLINES_MATRIX.md tests/*.py tests/*.test.mjs)
git add -- "${files[@]}"
if git diff --cached --quiet -- "${files[@]}"; then
  echo "Нет изменений для коммита."
  exit 0
fi

git diff --cached --check -- "${files[@]}"
git commit --only -m "$MSG" -- "${files[@]}"
git push origin main
echo ""
echo "Запушено. Деплой: https://github.com/rom5075/vor2026-dashboard/actions"
echo "Сайт (через 1–2 мин): https://rom5075.github.io/vor2026-dashboard/"
