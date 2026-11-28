# Werkzeug repository rules

Werkzeug (formerly Pass) is a public repository. Read `~/Projects/AGENTS.md`
first.

## Tools are separate apps

- Each tool builds into its own bundle, `build/apps/<tool>.zx`: Pass,
  Calculator and Clock from `apps/<tool>/`, Auth and Workbook from their own
  Ziran packages. The host (`src/apps.zi`) checks every call a bundle asks
  for and keeps each tool's files, assets and secret separate.
- Tools never import another tool's modules. Code two tools need comes from
  a Ziran package, as SHA-256 and PBKDF2 come from `crypto`; no git
  submodules.
- Keep the host interface small and generic (files, clock, clipboard,
  key derivation, device secret, input). A new host call needs a new host
  build before any bundle can use it.
- Work the portable interpreter cannot do fast enough, such as Pass's
  100,000 PBKDF2 rounds, is a native host capability, never a step-limit
  increase.

## Data and secrets

- Never commit, print or log a real master password, Auth secret, otpauth
  link, export file or current code. Tests use fixture values only, such as
  the RFC 6238 keys.
- Keep Pass's on-disk formats and `src/migrate.zi`. The owner's latest choice
  on 2026-10-23 is an update of the existing Android/F-Droid app: keep
  `xyz.waozi.pass` and its signing certificate, with the display name Werkzeug.
  Preserve existing Pass data and any separate `xyz.waozi.werk` installation.
- Every file Werkzeug writes is private (0600 in 0700 folders).

## Platforms and tests

- Ziran only: C, Wasm and the browser loaders are compiler outputs. The
  Android app has no Java (`hasCode=false`); it reaches the platform through
  JNI from Ziran.
- Desktop tests run on private Xvfb displays (`make gui-smoke gui-test`),
  the browser test in private headless Chromium (`make web-smoke`), and
  Android tests only on a private emulator (`make android-input-test`),
  never on a connected phone.
- Run `make test` and `ziran fmt --check` before committing.
- Releases follow `~/Projects/AGENTS.md`: add the numeric entry to
  `CHANGELOG.md` and run `./update_version.sh`; only the release workflow
  creates tags.

## Project instructions

Werkzeug (formerly Pass): a Kryon/Ziran multi-tool app (Pass, Auth, Calculator, Clock, Calendar, Gallery, Workbook). Each tool builds into its own bundle under build/apps/*.zx; tools never import each other's modules - shared code goes in Ziran packages (crypto, auth, etc.). Build with make (uses the ordinary ziran command and ziran.lock; published builds use --locked). Desktop targets: make cli and make gui; the host src/apps.zi mediates all platform calls. Run `make test` and `ziran fmt --check` before committing. Never commit, print or log real secrets (master passwords, Auth secrets, otpauth links, export files); tests use fixtures only. Desktop GUI tests run on private Xvfb (`make gui-smoke gui-test`), web tests in private headless Chromium (`make web-smoke`), Android tests only on a private emulator (`make android-input-test`), never a connected phone. Android keeps the xyz.waozi.pass package/signing cert with display name Werkzeug; no Java (hasCode=false, JNI from Ziran). Releases: add CHANGELOG.md entry and run ./update_version.sh; only the release workflow tags. Read ~/Projects/AGENTS.md first.
