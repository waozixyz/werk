#!/usr/bin/env python3
"""Verify Calendar and Task Manager end-to-end inside Werkzeug on private Xvfb."""
import csv
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
from PIL import Image

assert os.environ.get("WERK_TEST_PRIVATE_DISPLAY") == "1", "Use private-display.py"
root = Path(__file__).resolve().parents[1]
work = root / "build/calendar-taskmgr-gui-test"
binary = root / "build/werk"
assets = root / "build"
shutil.rmtree(work, ignore_errors=True)
work.mkdir(parents=True)

env = dict(os.environ, HOME=str(work / "home"), WERK_DATA=str(work / "data"),
           WERK_ASSETS=str(assets), ENTITY_DATA=str(work / "entity"),
           XDG_CONFIG_HOME=str(work / "config"), XDG_DATA_HOME=str(work / "share"),
           XDG_CACHE_HOME=str(work / "cache"))
for name in ("HOME", "WERK_DATA", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"):
    Path(env[name]).mkdir(parents=True)
profile = Path(env["WERK_DATA"]) / "profile"
profile.mkdir()
(profile / "settings.txt").write_text("theme_mode=1\n")


def cmd(*args):
    return subprocess.check_output(args, env=env, text=True, timeout=20)


def capture(window, name):
    time.sleep(0.35)
    picture = work / f"{name}.png"
    cmd("import", "-window", window, str(picture))
    with Image.open(picture) as src:
        labels = src.convert("L").point(lambda v: 0 if v < 140 else 255)
        labels.resize((src.width * 3, src.height * 3)).save(work / "labels.png")
        src.resize((src.width * 3, src.height * 3)).save(work / "full.png")
    return "\n".join(cmd("tesseract", str(work / t), "stdout", "--psm", "11")
                     for t in ("labels.png", "full.png"))


def click(window, x, y):
    cmd("xdotool", "mousemove", "--window", window, str(x), str(y))
    cmd("xdotool", "mousedown", "1")
    time.sleep(0.12)
    cmd("xdotool", "mouseup", "1")
    time.sleep(0.25)


def word_pos(window, word):
    capture(window, "probe")
    for target in ("labels.png", "full.png"):
        tsv = cmd("tesseract", str(work / target), "stdout", "--psm", "11",
                  "-c", "tessedit_create_tsv=1")
        for row in csv.DictReader(io.StringIO(tsv), delimiter="\t"):
            if row["text"].strip() == word:
                return ((int(row["left"]) + int(row["width"]) // 2) // 3,
                        (int(row["top"]) + int(row["height"]) // 2) // 3)
    raise AssertionError(f"Missing visible control: {word!r}")


def launch(app_id, expected_title):
    proc = subprocess.Popen([str(binary), "--app", app_id], env=env)
    deadline = time.monotonic() + 25
    window = None
    while time.monotonic() < deadline:
        assert proc.poll() is None, f"{app_id} exited during startup"
        found = subprocess.run(["xdotool", "search", "--onlyvisible", "--pid", str(proc.pid)],
                               env=env, capture_output=True, text=True, timeout=5)
        if found.returncode == 0 and found.stdout.strip():
            window = found.stdout.splitlines()[0]
            if cmd("xdotool", "getwindowname", window).strip() == expected_title:
                break
        time.sleep(0.15)
    assert window, f"{app_id} did not show its window"
    cmd("xdotool", "windowfocus", "--sync", window)
    return proc, window


# 1. Verify Simple Calendar: Month, event creation, persistence, Week & Agenda.
proc, win = launch("calendar", "Calendar")
try:
    text = capture(win, "calendar-month")
    assert all(w in text for w in ("Week", "Agenda", "Today")), text
    assert "stopped" not in text.lower(), text

    # Open New Event editor via the top-right "+" button (x=392, y=122).
    click(win, 392, 122)
    editor = capture(win, "calendar-editor")
    assert "New Event" in editor and "Repeat" in editor, editor

    # Type event title and save (Title field is auto-focused).
    cmd("xdotool", "type", "--clearmodifiers", "--delay", "25", "Launch Review")
    time.sleep(0.25)
    # Save button is at bottom-left of the 420x760 window (x=60, y=730).
    click(win, 60, 730)
    after_save = capture(win, "calendar-saved")
    assert "Launch" in after_save or "Review" in after_save, after_save

    # Check private persistence on disk.
    cal_file = Path(env["WERK_DATA"]) / "apps/calendar/calendar.json"
    assert cal_file.exists(), "calendar.json was not written"
    assert cal_file.stat().st_mode & 0o777 == 0o600
    data = json.loads(cal_file.read_text())
    assert any(ev["title"] == "Launch Review" for ev in data["events"]), data

    # Switch to Week and Agenda views.
    wx, wy = word_pos(win, "Week")
    click(win, wx, wy)
    week_text = capture(win, "calendar-week")
    assert "Launch" in week_text or "Review" in week_text, week_text

    ax, ay = word_pos(win, "Agenda")
    click(win, ax, ay)
    agenda_text = capture(win, "calendar-agenda")
    assert "Launch" in agenda_text or "Review" in agenda_text, agenda_text
finally:
    proc.terminate()
    proc.wait(timeout=10)

# 2. Verify Task Manager: Processes table, live /proc metrics, Performance graphs.
proc, win = launch("taskmgr", "Task Manager")
try:
    text = capture(win, "taskmgr-processes")
    assert "Performance" in text and "Mem" in text, text
    assert "stopped" not in text.lower(), text

    px, py = word_pos(win, "Performance")
    click(win, px, py)
    perf = capture(win, "taskmgr-performance")
    assert "CPU" in perf and "Memory" in perf and "System" in perf, perf
    assert "stopped" not in perf.lower(), perf
finally:
    proc.terminate()
    proc.wait(timeout=10)

print("Calendar and Task Manager GUI end-to-end tests passed locally")
