#!/usr/bin/env bash
# Builds the DashLocal web app (same screens as the phone app) into backend/webapp, served by the backend at
# https://<live host>/. Re-run after any frontend change, then publish. The build calls the API on whatever site
# it is opened from (EXPO_PUBLIC_WEB_SAME_ORIGIN=1), so one build works on preview and live.
set -euo pipefail
cd "$(dirname "$0")/../frontend"
OUT=/tmp/dashlocal-webapp
EXPO_PUBLIC_WEB_SAME_ORIGIN=1 npx expo export -p web --output-dir "$OUT" --clear
rm -rf ../backend/webapp.new && cp -r "$OUT" ../backend/webapp.new
[ -d ../backend/webapp ] && mv ../backend/webapp ../backend/webapp.old
mv ../backend/webapp.new ../backend/webapp && rm -rf ../backend/webapp.old
echo "Web app built into backend/webapp"
