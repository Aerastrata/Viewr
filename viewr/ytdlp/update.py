"""Keep yt-dlp and the optional PO-token plugin current inside the running image.

Site extractors change often and yt-dlp's fixes land in its nightly channel
first, so a version baked into the image goes stale quietly. This runs at
container start and periodically (see entrypoint.sh): a restart is all it takes
to pick up a fix, no rebuild.

It also keeps the bgutil plugin on the same version as the bgutil HTTP server
(reported at /ping), since mismatched major versions refuse to work together.

Exit status: 0 = nothing changed, 10 = something was upgraded (the caller
restarts uvicorn so the new code is imported), 1 = update failed (the installed
versions keep running).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import urllib.request
from importlib import metadata

CHANNEL = os.environ.get("YTDLP_CHANNEL", "nightly").lower()  # nightly | stable
BGUTIL = os.environ.get("BGUTIL_POT_URL", "http://viewr-bgutil-pot:4416")


def _version(dist: str) -> str | None:
    try:
        return metadata.version(dist)
    except metadata.PackageNotFoundError:
        return None


def _bgutil_server_version() -> str | None:
    try:
        with urllib.request.urlopen(f"{BGUTIL.rstrip('/')}/ping", timeout=10) as r:
            return json.load(r).get("version")
    except Exception as e:  # server down → keep whatever plugin we have
        print(f"[update] bgutil server unreachable ({e}); leaving plugin as is", flush=True)
        return None


def main() -> int:
    before = {d: _version(d) for d in ("yt-dlp", "yt-dlp-ejs", "bgutil-ytdlp-pot-provider")}

    # [default] pulls yt-dlp-ejs, the JS challenge solver deno runs; without it
    # nsig solving fails and only the thin muxed ladder is left.
    specs = ["yt-dlp[default]"]
    server = _bgutil_server_version()
    specs.append(f"bgutil-ytdlp-pot-provider=={server}" if server else "bgutil-ytdlp-pot-provider")

    cmd = [sys.executable, "-m", "pip", "install", "--quiet", "--no-cache-dir",
           "--disable-pip-version-check", "--root-user-action=ignore", "-U", *specs]
    if CHANNEL == "nightly":
        cmd.insert(cmd.index("-U"), "--pre")
    try:
        subprocess.run(cmd, check=True, timeout=300)
    except Exception as e:
        print(f"[update] pip failed ({e}); keeping installed versions {before}", flush=True)
        return 1

    # Fresh process view of what is installed now.
    out = subprocess.run(
        [sys.executable, "-c",
         "import json,importlib.metadata as m;"
         "print(json.dumps({d: m.version(d) for d in "
         "('yt-dlp','yt-dlp-ejs','bgutil-ytdlp-pot-provider')}))"],
        capture_output=True, text=True, check=True,
    )
    after = json.loads(out.stdout)
    changed = {d: (before.get(d), v) for d, v in after.items() if before.get(d) != v}
    if changed:
        print(f"[update] upgraded: {changed}", flush=True)
        return 10
    print(f"[update] up to date ({CHANNEL}): {after}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
