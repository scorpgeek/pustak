#!/bin/sh
# Starts Pustak at http://localhost:8000 (keep this window open)
cd "$(dirname "$0")"
( sleep 1; (open http://localhost:8000/index.html || xdg-open http://localhost:8000/index.html) >/dev/null 2>&1 ) &
if command -v python3 >/dev/null; then python3 -m http.server 8000; else npx --yes serve -l 8000 .; fi
