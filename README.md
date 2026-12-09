# Werkzeug on Tao

The host preserves the version-1 Home layout (`profile/home.json`) and the
original Pass files (`profiles.tsv`, `settings.cfg`, and `.kryon_pass_*.txt`).
The dashboard and migration modules accept host-scoped document storage so
writes can settle durably and compare against the last observed document.
