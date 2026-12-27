# Changelog

## Unreleased

- Android can link to a local Mesh node over loopback.
- `werk sync join` explains how to replace a 0.4.7 link code.

- Linux Task Manager excludes driver reservations from NVIDIA video memory usage on supported systems.
- Embedded Workbook supports sheet tab changes, preserves copied cells through sorting and keeps temporary Open and Save As files separate across windows.

- Linux reports failed tool saves on window close and clears the failure after a successful retry.
- Android Workbook opens compressed files with shared formulas and recalculates references to quoted sheet names.
- Workbook accepts browser download handoffs without showing a transfer error.
- Linux Workbook promptly releases discarded undo and clipboard data and avoids registering chart resources twice.
- Browser tools reopen offline once the first download completes. A damaged update leaves the working version intact.
- Browser startup reports a missing runtime without treating unavailable images or sign-in as a launch failure.
- Browser Workbook opens saved spreadsheets with partial formatting and keeps literal text intact in the grid, CSV and Gnumeric files.
- Browser Profile asks before signing in with a shared Waozi account.
- Profile can show and scan account links on Linux and Android. On a fresh Linux device, enable Auth sync after pairing with `werk sync resume`.
- Linux groups each tool with its own desktop launcher and keeps packaged icons and launchers readable by all users.
- Auth checks the full vault before uploading and keeps offline edits when a key is missing or changes conflict. Linux `werk sync` supports `status`, `pause`, `resume`, `now`, `create`, `key`, `show` and `join`.
- Workbook opens and saves standard .gnumeric files without requiring Gnumeric. Android keeps both earlier document formats intact.

## [0.5.0]

- Your Pass profiles, Auth accounts, Workbook, account and settings of 0.4.7 are kept; passwords and codes stay the same.
- New tools: Calendar, Gallery and, on Linux and Android, Task Manager.
- The home page shows a clock and a calendar, and its tools can be sorted and hidden.
- Workbook has formatting, charts, shapes and printing.
- Pass folds its password rules away, and Auth can be searched.
- One profile for name, language, light or dark, text size and accent colour.
- Messages and errors appear at the top right and can be closed.
