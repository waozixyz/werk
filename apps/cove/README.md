# Cove Dashboard

Native Kryon TSX port of `/mnt/storage/Projects/cove/dashboard`, accessible
through Werkzeug's Menu → Cove Dashboard, outside the home widgets. The 21 project
profiles, 65 contracts, scores, research dates, sources and analysis text
come from Cove revision `8e73ae3782c5bb52aa5241583bcf5fd955c8eab5`.

`cove_view.tsx` owns the interface, `cove.zi` owns ranking, navigation and
private preferences, and generated `cove_data.zi` holds the research tables.
The selected priority keeps Cove's 70/15/15 weighting and stable tie order.
The category filter includes each project's additional groups.

The `cove.readonly.v1` service uses Werkzeug's existing generic app-service
boundary. The host performs asynchronous JSON-RPC requests using Kryon's
HTTP transport and opens source URLs through the platform handler. It does
not sign, trade, compose, record or publish anything. Live checks compare
EIP-1967 proxy slots or deployed code size with the recorded baseline;
manual watches retain their original notes.

To update the research snapshot, export Cove's data with the commands in
`scripts/import_cove.py`, run the importer with the source revision, and run
`ziran fmt apps/cove/cove_data.zi`. The importer does not modify Cove's source.
