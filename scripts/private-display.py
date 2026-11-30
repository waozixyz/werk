#!/usr/bin/env python3
"""Run a GUI test under a verified, owned Xvfb server."""
import os
from pathlib import Path
import select
import shutil
import subprocess
import sys
import tempfile

evidence = Path(__file__).resolve().parents[1] / "build/desktop-task"
evidence.mkdir(parents=True, exist_ok=True)
private_root = Path(tempfile.mkdtemp(prefix="session-", dir=evidence))
environment = dict(os.environ)
# A fixture's nested build uses the selected toolchain's existing package
# cache; only the applications and desktop services use the private cache.
environment["WERK_TEST_BUILD_CACHE"] = os.environ.get("XDG_CACHE_HOME", str(Path.home() / ".cache"))
# D-Bus activated pickers and portals inherit this environment, before each
# fixture sets up its own application data. Keep their settings private too.
for key, folder in (("HOME", "home"), ("XDG_RUNTIME_DIR", "runtime"),
                    ("XDG_CONFIG_HOME", "config"), ("XDG_DATA_HOME", "share"),
                    ("XDG_CACHE_HOME", "cache")):
    path = private_root / folder
    path.mkdir(mode=0o700)
    environment[key] = str(path)
for key in ("DISPLAY", "WAYLAND_DISPLAY", "WAYLAND_SOCKET", "XAUTHORITY",
            "DBUS_SESSION_BUS_ADDRESS", "SESSION_MANAGER", "ICEAUTHORITY",
            "XDG_SESSION_ID", "KRYON_CAPTURE_PATH"):
    environment.pop(key, None)
environment["YUE_DESKTOP_RECOVERY"] = "0"
environment["HARMONY_DESKTOP_RECOVERY"] = "0"
environment["WERK_TEST_PRIVATE_DISPLAY"] = "1"
environment["SDL_RENDER_DRIVER"] = "opengl"
environment["LIBGL_ALWAYS_SOFTWARE"] = "1"
read_fd, write_fd = os.pipe()
server = subprocess.Popen(["Xvfb", "-noreset", "-displayfd", str(write_fd), "-screen", "0", "1280x1024x24", "-nolisten", "tcp"],
                          pass_fds=(write_fd,), env=environment)
os.close(write_fd)
try:
    assert select.select([read_fd], [], [], 20)[0], "Xvfb did not allocate a private display"
    display = os.read(read_fd, 32).decode().strip()
    assert display.isdecimal() and server.poll() is None, "Private Xvfb did not start"
    process = Path(f"/proc/{server.pid}")
    executable = process.joinpath("exe").resolve()
    assert executable == Path(shutil.which("Xvfb")).resolve(), "Unexpected X server executable"
    assert process.stat().st_uid == os.getuid(), "Private server has another owner"
    command = process.joinpath("cmdline").read_bytes().replace(b"\0", b" ").decode()
    assert f"-displayfd {write_fd} " in command, "Unexpected display allocation source"
    with (evidence / "private-displays.log").open("a") as receipt:
        receipt.write(f"pid={server.pid} executable={executable} display=:{display} command={command}\n")
    environment["DISPLAY"] = ":" + display
    print(f"Verified owned private Xvfb for {sys.argv[1]}", flush=True)
    result = subprocess.run(sys.argv[1:], env=environment)
    raise SystemExit(result.returncode)
finally:
    os.close(read_fd)
    if server.poll() is None:
        server.terminate()
    server.wait(timeout=10)
    # D-Bus portals mount gvfsd-fuse at XDG_RUNTIME_DIR/doc inside the private
    # runtime; the mount endpoint disconnects when the session bus dies, so
    # detach leftovers and tolerate teardown races on this scratch tree.
    with open("/proc/mounts") as mounts:
        stale = [line.split()[1] for line in mounts
                 if len(line.split()) > 1 and line.split()[1].startswith(str(private_root))]
    for path in stale:
        subprocess.run(["fusermount3", "-uz", path], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=10)
    shutil.rmtree(private_root, ignore_errors=True)
