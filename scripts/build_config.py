#!/usr/bin/env python3
"""Invalidate native make targets when their tools or build flags change."""
import hashlib
import json
import os
from pathlib import Path
import shlex
import shutil
import sys
import tempfile


def tool_identity(command):
    words = shlex.split(command)
    executable = shutil.which(words[0]) if words else None
    if executable is None:
        raise ValueError(f"Build tool not found: {command}")
    path = Path(executable).resolve()
    stat = path.stat()
    return [str(path), stat.st_size, stat.st_mtime_ns]


def prepare(output):
    names = ("CC", "CFLAGS", "LDFLAGS", "LDLIBS", "WERK_BUILD_COMPILER",
             "WERK_BUILD_TOOLCHAIN", "WERK_BUILD_LIBRARIES", "CPATH",
             "C_INCLUDE_PATH", "LIBRARY_PATH", "COMPILER_PATH", "GCC_EXEC_PREFIX")
    values = {name: os.environ.get(name, "") for name in names}
    identity = {"environment": values,
                "cc": tool_identity(values["CC"]),
                "ziran": tool_identity(values["WERK_BUILD_COMPILER"])}
    toolchain = Path(values["WERK_BUILD_TOOLCHAIN"])
    identity["inputs"] = {
        str(path): hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
        for path in (Path("ziran.toml"), Path("ziran.lock"), Path("ziran.local.toml"))
    }
    identity["zi2c"] = tool_identity(str(toolchain / "build/bin/zi2c"))
    content = json.dumps(identity, sort_keys=True, indent=2) + "\n"
    output = Path(output)
    if output.is_file() and output.read_text() == content:
        return
    output.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=output.parent, delete=False) as temporary:
        try:
            temporary.write(content)
            temporary.close()
            os.replace(temporary.name, output)
        finally:
            Path(temporary.name).unlink(missing_ok=True)


if __name__ == "__main__":
    prepare(sys.argv[1])
