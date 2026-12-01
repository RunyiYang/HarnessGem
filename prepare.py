"""Assemble a local HarnessGem checkout from the pinned LibreChat sources."""

import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
REVISION = "4700c44eb77c142b4f9f8b87476924f22890eb39"
UPSTREAM = "https://github.com/LibreChat-AI/LibreChat.git"


def prepare():
    vendor = ROOT / "vendor"
    vendor.mkdir(exist_ok=True)
    target = vendor / "LibreChat"
    if target.exists() or target.is_symlink():
        raise SystemExit(f"Checkout already exists at {target}.")
    with tempfile.TemporaryDirectory(dir=vendor) as stage:
        checkout = Path(stage) / "LibreChat"
        subprocess.run(["git", "init", "--quiet", str(checkout)], check=True)

        def git(*args):
            subprocess.run(["git", *args], cwd=checkout, check=True)

        git("fetch", "--quiet", "--depth=1", UPSTREAM, REVISION)
        git("checkout", "--quiet", "--detach", REVISION)
        git("apply", str(ROOT / "patches/librechat.patch"))
        shutil.copytree(ROOT / "overlay", checkout, dirs_exist_ok=True)
        sizes = {"JWT_SECRET": 32, "JWT_REFRESH_SECRET": 32, "CREDS_KEY": 32, "CREDS_IV": 16}
        template = (ROOT / ".env.example").read_text(encoding="utf-8").splitlines()
        with os.fdopen(os.open(checkout / ".env", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600),
                       "w", encoding="utf-8") as env:
            for line in template:
                name, separator, value = line.partition("=")
                if name in sizes and separator and not value:
                    line += secrets.token_hex(sizes[name])
                env.write(line + "\n")
        checkout.rename(target)
    print(f"Prepared {target}")


if __name__ == "__main__":
    prepare()
