# Empanel

An offline-first Progressive Web App (PWA) built for criminal and civil trial attorneys during live courtroom *voir dire* (jury selection).

## Key Capabilities

- **Courtroom Spatial Seating & Touch Ergonomics**:
  - **Prospective Panel**: 6, 8, 12, or 14-juror box with front/back tiers and separate alternate juror bench.
  - **Venire Gallery Grid**: Configurable benches, central walkway aisle (`Aisle ON/OFF`), and courtroom perspective (`Juror #1` at bottom-left).
  - **Desktop & iPad Touch Support**: `@dnd-kit` pointer + touch drag-and-drop, tap-to-seat/swap selectors, and responsive `<1024px` slide-over juror dossier drawer.
- **Auto-Pull & Dynamic Reordering**:
  - Striking or excusing a seated juror automatically slides subsequent panel seats down, promotes `Alternate 1` into the panel, and pulls the next sequential eligible juror from the pool (strictly skipping struck, cause-excused, and hardship-dismissed jurors).
- **Strategic Strike Console, Cause Preservation & Printable Sheets**:
  - Real-time peremptory strike counters (`Plaintiff`/`Prosecution` vs. `Defense`) with soft-cap supplemental strikes (`Extra +N`) and separate alternate strike tracking.
  - Appellate cause challenge rulings (`Granted`, `Denied`, `Pending` + `Our Side` vs. `Opposing Counsel`), court hardship excusals (`EXCUSED`), and *Batson / J.E.B.* demographic distribution tables.
  - Clean black-on-white `@media print` **Official Voir Dire Seating Chart & Peremptory Strike Sheet**.
- **Roster & Supplemental Juror Questionnaire (SJQ) Intake**:
  - Automated CSV/TSV parser supporting clerk rosters, full `MM/DD/YYYY` & `YYYY-MM-DD` DOB calculation, and automatic mapping of custom SJQ columns into group questions and juror responses.
- **Zero-Knowledge Split-Key Co-Counsel Sync & Podium Mode**:
  - Ephemeral 12-character split-key codes (`XXXX-YYYY-ZZZZ`) and `#join` URL-fragment QR pairing: only the 4-character prefix routes the WebSocket room, while the 8-character secret derives a non-extractable WebCrypto AES-256-GCM key via 210,000-round PBKDF2.
  - Dynamic 256-bit host challenge nonces, ID-deduplicated mutations, two-way silent whispers with team member attribution, live Group Question hand-raise sync, and one-click BYOD local storage purge on session end.
- **Offline-First & Data Safety**:
  - Build-time precached PWA service worker (caches all hashed JS/CSS chunks + raster icons on first load), persistent IndexedDB (`navigator.storage.persist()`), formula-safe full CSV export, and JSON backup/restore.
- **Dual Interactive Trial Demos**:
  - **Civil Trial (12-Juror)**: *Elena Morales v. Apex Freight & Logistics Corp.*
  - **Criminal Trial (6-Juror)**: *State of Texas v. Marcus Vance*

## Getting Started

```bash
# Install dependencies
npm install

# Run local development server
npm run dev

# Run production build
npm run build

# Run production unit & integration test suite
npm test
```
