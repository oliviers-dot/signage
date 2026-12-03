#!/usr/bin/env bash
# Downloads the official SDG icons (web versions, EN/FR/ES) and the SDG colour wheel from
# https://www.un.org/sustainabledevelopment/news/communications-material/ and puts them in sdg-icons/.
# The screens use these files as they are (no recolouring, no cropping), as the SDG guidelines require.
# Runs in GitHub Actions (workflow sdg-icons.yml), because the files are only on un.org.
set -euo pipefail
UA="Mozilla/5.0 (signage screens)"
TMP=$(mktemp -d)
get() { curl -fsSL -A "$UA" --retry 3 -o "$TMP/$1.zip" "$2"; unzip -q -o "$TMP/$1.zip" -d "$TMP/$1"; }
get en "https://www.un.org/sustainabledevelopment/wp-content/uploads/2025/07/E-SDG-Icons-WEB.zip"
get fr "https://www.un.org/sustainabledevelopment/fr/wp-content/uploads/sites/4/2019/09/F-SDG-Icons-2019-WEB.zip"
get es "https://www.un.org/sustainabledevelopment/es/wp-content/uploads/sites/3/2019/10/S-SDG-Icons-2019-WEB.zip"
get wheel "https://www.un.org/sustainabledevelopment/wp-content/uploads/2025/07/E-SDG-logos-SDG-wheel_No-UN-Emblem.zip"
for lang in en fr es; do
  mkdir -p "sdg-icons/$lang"
  P=$(echo "$lang" | sed 's/en/E/; s/fr/F/; s/es/S/')
  for n in $(seq -w 1 17); do
    f=$(find "$TMP/$lang" -path '*__MACOSX*' -prune -o -name "$P-WEB-Goal-$n.png" -print | head -1)
    [ -n "$f" ] || { echo "missing $lang goal $n"; exit 1; }
    cp "$f" "sdg-icons/$lang/goal-$n.png"
  done
done
w=$(find "$TMP/wheel" -path '*__MACOSX*' -prune -o -name 'SDG Wheel_Transparent_WEB.png' -print | head -1)
cp "$w" sdg-icons/wheel.png
ls -la sdg-icons sdg-icons/*
