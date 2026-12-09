# Werkzeug on Tao

The host preserves the version-1 Home layout (`profile/home.json`) and the
original Pass files (`profiles.tsv`, `settings.cfg`, and `.kryon_pass_*.txt`).
The dashboard and migration modules accept host-scoped document storage so
writes can settle durably and compare against the last observed document.

`host/home.tsx` renders Home and Mini Home from the running host's tool catalog.
The host supplies its tool and profile navigation, Gallery preview handles and
private layout storage. Clock and Calendar cards use the local civil time.
Gallery previews arrive as handles from the host, keeping filesystem access in
its own module.

`host/workspace.tsx` opens each tool as an embedded ZX image. The tool receives
its own private directory through the host's document broker. Commit and
compare-and-write IDs belong to that tool instance. Pass opens after migration
has settled. Entity supplies the Profile screen and its local account state.
