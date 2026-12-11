#!/bin/sh
# Esegue i test in pagina con Chrome headless (niente Node). Uso: sh test/run.sh
cd "$(dirname "$0")/.." || exit 1
PORT=${PORT:-8765}
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
python3 -m http.server "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
STATUS=0
for page in test/*.html; do
  OUT=$("$CHROME" --headless=new --disable-gpu --virtual-time-budget=5000 --dump-dom "http://localhost:$PORT/$page" 2>/dev/null)
  RESULT=$(printf '%s' "$OUT" | grep -o 'id="result">[A-Z][^<]*' | sed 's/id="result">//')
  echo "$page: ${RESULT:-nessun risultato}"
  printf '%s' "$OUT" | grep -o 'class="ko">✗[^<]*' | sed 's/class="ko">/   /'
  case "$RESULT" in "TUTTI OK"*) ;; *) STATUS=1 ;; esac
done
exit $STATUS
