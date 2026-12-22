# deno: the JavaScript runtime yt-dlp's EJS challenge solver uses. Pulled from
# the official image so it's pinned and needs no install script.
FROM denoland/deno:bin AS deno

FROM python:3.12-slim

WORKDIR /app

# ffmpeg: muxing / format post-processing. deno: JS runtime for nsig decoding.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
COPY --from=deno /deno /usr/local/bin/deno

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py update.py entrypoint.sh ./
RUN chmod +x entrypoint.sh

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8080/health').status==200 else 1)"

# Updates yt-dlp (nightly by default, YTDLP_CHANNEL=stable to opt out) + the
# matching bgutil plugin on start and every YTDLP_UPDATE_HOURS, then serves.
CMD ["/app/entrypoint.sh"]
