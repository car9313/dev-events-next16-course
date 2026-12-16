#!/usr/bin/env bash
#
# fetch-google-font.sh — self-host a Google Font for Next.js behind a corporate proxy.
#
# WHY THIS EXISTS
#   next/font/google downloads the font at compile time. On corporate networks where
#   fonts.googleapis.com is only reachable through a proxy that silently drops packets
#   (no RST, no 403, just nothing), that request never fails: it hangs, and the app sits
#   at "Compiling /..." forever with no error. Self-hosting removes the network from the
#   build entirely, so it also fixes CI and offline work.
#
# USAGE
#   ./fetch-google-font.sh "Funnel Display"                     # default weight 400, latin
#   ./fetch-google-font.sh "Funnel Display" --weights 300..800   # variable font range
#   ./fetch-google-font.sh "Inter" --weights 400,700             # static weights
#   ./fetch-google-font.sh "Inter" --subsets latin,latin-ext     # more subsets
#   ./fetch-google-font.sh "Inter" --out src/app/fonts           # destination
#   ./fetch-google-font.sh "Inter" --no-proxy                    # direct connection
#
# PROXY
#   Uses $HTTPS_PROXY or $https_proxy (already set on most corporate machines).
#   Override per run: HTTPS_PROXY=http://host:port ./fetch-google-font.sh ...
#
# OUTPUT
#   <out>/<Family>-<subset>-<weight>.woff2  +  <out>/OFL.txt, then prints the
#   next/font/local snippet for the latin subset.
#
set -euo pipefail

FAMILY=""
WEIGHTS="400"
SUBSETS="latin"
OUT="src/app/fonts"
PROXY="${HTTPS_PROXY:-${https_proxy:-}}"
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

while [ $# -gt 0 ]; do
  case "$1" in
    --weights) WEIGHTS="${2:?falta el valor de --weights}"; shift 2 ;;
    --subsets) SUBSETS="${2:?falta el valor de --subsets}"; shift 2 ;;
    --out) OUT="${2:?falta el valor de --out}"; shift 2 ;;
    --no-proxy) PROXY=""; shift ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    *) if [ -z "$FAMILY" ]; then FAMILY="$1"; fi; shift ;;
  esac
done

if [ -z "$FAMILY" ]; then
  echo "error: falta el nombre de la familia. Ej: $0 \"Funnel Display\"" >&2
  exit 2
fi

CURL_ARGS=(-sS -m 45 -A "$UA")
if [ -n "$PROXY" ]; then
  CURL_ARGS+=(-x "$PROXY")
  echo "proxy: $PROXY"
else
  echo "proxy: (directo)"
fi

FAMILY_QS=$(printf '%s' "$FAMILY" | sed 's/ /+/g')
# Google css2 separates values of one axis with ';'. A literal ';' goes through
# proxies badly (this one stalls mid-response), so send it percent-encoded.
WEIGHTS_QS=$(printf '%s' "$WEIGHTS" | sed 's/,/%3B/g')
CSS_URL="https://fonts.googleapis.com/css2?family=${FAMILY_QS}:wght@${WEIGHTS_QS}&display=swap"

echo "pidiendo CSS: $CSS_URL"
if ! CSS=$(curl "${CURL_ARGS[@]}" "$CSS_URL"); then
  echo "error: no pude obtener el CSS de Google Fonts. Revisá el proxy o los pesos." >&2
  exit 1
fi

if [ -z "$CSS" ]; then
  echo "error: Google devolvió una respuesta vacía." >&2
  exit 1
fi

SLUG=$(printf '%s' "$FAMILY" | tr -d ' ')
mkdir -p "$OUT"

PARSED=$(printf '%s\n' "$CSS" | awk '
  /^\/\* [a-z0-9-]+ \*\/$/ { s = $0; sub(/^\/\* /, "", s); sub(/ \*\/$/, "", s); subset = s; weight = "" }
  /^[[:space:]]*font-weight:/ {
    w = $0
    sub(/^[[:space:]]*font-weight:[[:space:]]*/, "", w)
    sub(/;.*$/, "", w)
    gsub(/[[:space:]]+/, "-", w)
    weight = w
  }
  /src: url\(/ {
    line = $0
    sub(/^.*url\(/, "", line)
    sub(/\).*$/, "", line)
    printf "%s\t%s\t%s\n", subset, (weight == "" ? "default" : weight), line
  }')

if [ -z "$PARSED" ]; then
  echo "error: el CSS no trajo ninguna url de fuente. Respuesta de Google:" >&2
  printf '%s\n' "$CSS" | head -20 >&2
  exit 1
fi

echo "descargando a $OUT/"
FILES=0
FIRST_LATIN=""
while IFS=$'\t' read -r subset weight url; do
  if [ -z "${url:-}" ]; then continue; fi
  # next/font/local cannot apply unicode-range per file, so downloading every
  # subset is dead weight. Only fetch what --subsets asked for.
  case ",$SUBSETS," in
    *",$subset,"*) ;;
    *) continue ;;
  esac
  DEST="$OUT/$SLUG-${subset}-${weight}.woff2"
  if curl "${CURL_ARGS[@]}" -o "$DEST" "$url"; then
    BYTES=$(wc -c < "$DEST" | tr -d ' ')
    printf '  %-44s %6s bytes\n' "$(basename "$DEST")" "$BYTES"
    FILES=$((FILES + 1))
    if [ "$subset" = "latin" ] && [ -z "$FIRST_LATIN" ]; then FIRST_LATIN="$(basename "$DEST")"; fi
  else
    echo "  aviso: falló $(basename "$DEST")" >&2
  fi
done <<< "$PARSED"

if [ "$FILES" -eq 0 ]; then
  echo "error: no se descargó ninguna fuente." >&2
  exit 1
fi

LICENSE_SLUG=$(printf '%s' "$FAMILY" | tr '[:upper:]' '[:lower:]' | tr -d ' -')
if curl "${CURL_ARGS[@]}" -f -o "$OUT/OFL.txt" \
  "https://raw.githubusercontent.com/google/fonts/main/ofl/${LICENSE_SLUG}/OFL.txt" 2>/dev/null; then
  printf '  %-44s %6s bytes\n' "OFL.txt" "$(wc -c < "$OUT/OFL.txt" | tr -d ' ')"
else
  echo "  aviso: no encontré OFL.txt para '${LICENSE_SLUG}'; verificá la licencia a mano"
fi

SNIPPET_SRC="${FIRST_LATIN:-$SLUG-latin-${WEIGHTS}.woff2}"
SNIPPET_WEIGHT=$(printf '%s' "$WEIGHTS" | sed 's/\.\./ /; s/,/ /g')

cat <<EOF

Listo. En tu layout raíz:

  import localFont from 'next/font/local';

  const font = localFont({
    src: './fonts/${SNIPPET_SRC}',
    weight: '${SNIPPET_WEIGHT}',
    display: 'swap'
  });

  export default function RootLayout({ children }) {
    return <html className={font.className}><body>{children}</body></html>;
  }

Si pediste varios pesos estáticos, next/font/local necesita la forma de array:

  src: [
    { path: './fonts/${SLUG}-latin-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/${SLUG}-latin-700.woff2', weight: '700', style: 'normal' }
  ],

Nota: next/font/local no soporta unicode-range por archivo. Si necesitás los
acentos de latin-ext, serví ese subset aparte desde globals.css con una
declaración @font-face propia, o usá el TTF variable del repo google/fonts:
  https://raw.githubusercontent.com/google/fonts/main/ofl/<familia>/<Familia>[wght].ttf
EOF
