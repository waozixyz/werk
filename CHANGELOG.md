# Changelog

## Unreleased

- Browse tools on a redesigned homepage and use a larger calculator display with more room for the basic keypad.
- Start offline installation after the first tool opens.

## [0.5.2] - 2026-12-28

- Workbook matches Excel’s 60 table styles and keeps thick and double borders.
- Keep pending Workbook edits when Excel imports would lose maps with compressed or inline boundaries, grouped charts with cached categories, histogram limits or conditional formatting.
- Werkzeug imports 0.4.7 Pass profiles, Auth accounts, Workbook documents and settings, keeping passwords and codes the same.
- Home adds a clock and calendar. You can reorder tools and hide the ones you rarely use.
- Calendar and Gallery join the toolbox, along with Task Manager on Linux and Android.
- Workbook adds formatting, charts, shapes and printing. It opens and saves .gnumeric files without requiring Gnumeric.
- Workbook keeps copied cells through sorting and keeps temporary Open and Save As files separate across windows.
- Android Workbook preserves both earlier document formats and handles compressed files, shared formulas and quoted sheet names.
- Browser Workbook preserves literal text and partial formatting and handles downloads without a transfer error.
- Linux Workbook releases discarded undo and clipboard data sooner and avoids registering chart resources twice.
- Pass can hide password rules, and Auth accounts are searchable.
- Auth checks the full vault before uploading and keeps offline edits when a key is missing or changes conflict.
- Profile brings together name, language, appearance, text size and accent colour.
- Linux and Android can display and scan account links. Android can connect to a local Mesh node over loopback.
- Linux `werk sync` adds `status`, `pause`, `resume`, `now`, `create`, `key`, `show` and `join`. Use `resume` after pairing a new Linux device.
- `werk sync join` explains how to replace a 0.4.7 link code.
- Linux gives each tool its own launcher and makes packaged icons and launchers readable by all users.
- Linux reports failed saves on window close and clears the error after a successful retry.
- Linux Task Manager excludes driver reservations from NVIDIA video memory usage on supported systems.
- Browser tools reuse the first download for offline access and keep the working version if an update is damaged.
- Browser startup reports missing runtime files separately from image and sign-in errors.
- Browser Profile asks before signing in with a shared Waozi account.
- Messages and errors appear at the top right and can be closed.
