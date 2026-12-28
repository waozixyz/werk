"""Check immutable source manifests independently of developer links."""
import hashlib
import json
from pathlib import Path
import subprocess
import tomllib

root = Path(__file__).resolve().parents[1]
lock = json.loads((root / 'ziran.lock').read_text())
packages = lock['packages']
direct = tomllib.loads((root / 'ziran.toml').read_text())['dependencies']
assert direct == lock['dependencies']
for name, version in direct.items():
    assert packages[name]['commit'] == version, name
edges = 0
for name, record in packages.items():
    assert not record.get('local'), name
    manifest = subprocess.check_output([
        'git', '-C', root / record['source'], 'show', record['commit'] + ':zx-package.json'])
    assert hashlib.sha256(manifest).hexdigest() == record['manifest_sha256'], name
    deps = json.loads(manifest).get('dependencies', {})
    assert deps == {k: v['commit'] for k, v in record['dependencies'].items()}, name
    for dep, version in deps.items():
        assert packages[dep]['commit'] == version, (name, dep)
        edges += 1
print(f'Checked {len(packages)} pinned manifests and {edges} dependency edges')
