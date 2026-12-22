#!/bin/sh
# Update yt-dlp (+ matching bgutil plugin) on every start, serve, and re-check
# every YTDLP_UPDATE_HOURS. When a check upgrades anything, stop uvicorn: this
# script then exits, Docker's restart policy brings the container back, and the
# start-up update imports the new code. Set YTDLP_AUTO_UPDATE=0 to disable.
set -u

HOURS="${YTDLP_UPDATE_HOURS:-12}"

if [ "${YTDLP_AUTO_UPDATE:-1}" = "1" ]; then
  python /app/update.py
fi

uvicorn main:app --host 0.0.0.0 --port 8080 --workers 2 &
UVICORN=$!
trap 'kill -TERM "$UVICORN" 2>/dev/null' TERM INT

if [ "${YTDLP_AUTO_UPDATE:-1}" = "1" ]; then
  (
    while sleep "$((HOURS * 3600))"; do
      python /app/update.py
      if [ $? -eq 10 ]; then
        echo "[update] restarting to load the new yt-dlp"
        kill -TERM "$UVICORN"
        exit 0
      fi
    done
  ) &
fi

wait "$UVICORN"
