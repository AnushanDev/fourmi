#!/bin/sh
# Régénère les icônes PNG à partir du dessin vectoriel. Nécessite rsvg-convert (brew install librsvg).
#   sh tools/gen-icons.sh
set -e
cd "$(dirname "$0")/.."

ANT='<g fill="none" stroke="#f5f4f1" stroke-width="15" stroke-linecap="round" stroke-linejoin="round">
    <path d="M232 300l-34 74M262 306l4 78M292 300l40 70"/>
    <path d="M352 232c8-34 30-52 58-52M338 226c-6-36 6-62 30-76"/>
  </g>
  <g fill="#f5f4f1">
    <ellipse cx="164" cy="286" rx="82" ry="60"/>
    <ellipse cx="264" cy="282" rx="46" ry="37"/>
    <circle cx="340" cy="262" r="42"/>
  </g>
  <circle cx="356" cy="256" r="8" fill="#191919"/>
  <circle cx="414" cy="146" r="40" fill="#f2a600"/>
  <circle cx="414" cy="146" r="23" fill="none" stroke="#191919" stroke-width="6" opacity=".3"/>'

# Icône de l'app (coins arrondis) : favicon et écran d'accueil du site.
cat > icons/icon.svg <<SVG
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="116" fill="#191919"/>
  $ANT
</svg>
SVG

TMP=$(mktemp -d)
# Plein cadre : iOS et Android appliquent leur propre masque.
cat > "$TMP/full.svg" <<SVG
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#191919"/>
  $ANT
</svg>
SVG
# Version « maskable » : le dessin tient dans la zone sûre centrale (80 %).
cat > "$TMP/maskable.svg" <<SVG
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#191919"/>
  <g transform="translate(256 256) scale(.74) translate(-268 -262)">$ANT</g>
</svg>
SVG

rsvg-convert -w 180 -h 180 "$TMP/full.svg" -o icons/apple-touch-icon.png
rsvg-convert -w 192 -h 192 "$TMP/full.svg" -o icons/icon-192.png
rsvg-convert -w 512 -h 512 "$TMP/full.svg" -o icons/icon-512.png
rsvg-convert -w 512 -h 512 "$TMP/maskable.svg" -o icons/icon-maskable-512.png
rm -rf "$TMP"
ls -l icons
