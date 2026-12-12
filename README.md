<div align="center">
  <img src="icons/icon128.png" alt="Snowcow Logo" width="128" height="128" />
  <h1>Snowcow</h1>
  <p><strong>A rich-text ServiceNow ticket workspace, hardened live <code>[code]</code> field bridge, and <code>minP</code> image compression studio inside Chrome's Side Panel.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-003366?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Version-6.2-1D428A?style=flat-square" alt="Version 6.2" />
    <img src="https://img.shields.io/badge/Side_Panel-Native-28A745?style=flat-square" alt="Chrome Side Panel" />
  </p>
</div>

---

## Overview

**Snowcow** is a zero-telemetry Chrome Side Panel extension built for IT analysts, help desk teams, and systems engineers who draft formatted updates across multiple ServiceNow tickets. It pairs a WYSIWYG rich-text editor with real-time two-way ServiceNow `[code]...[/code]` journal synchronization, `DOMParser`-backed HTML healing, automatic per-ticket draft segregation, 10-draft post recovery history, two-way cloud-folder template sync, and an integrated **`minP` Image Studio & 10-Slot Gallery** for resizing, cropping, and compressing inline screenshots.

![Snowcow v6.2 Live Real-Time Sync with ServiceNow](docs/screenshots/01-live-sync-workspace.png)

---

## ✨ What’s New in v6.2

- **Hardened `DOMParser` Import & `[code]` Export Sanitizer (`html-sanitizer.js`)**: Normalizes pre-populated ServiceNow `[code]` templates on import (collapsing block-adjacent formatting newlines while preserving spaces between inline tags), heals unclosed tags and cross-block inline leaks before `[code]...[/code]` export, strips non-whitelisted attributes (`style`, `class`, `id`), entity-escapes literal `<` / `>` in text nodes, and logs structural repairs to DevTools without interrupting workflows.
- **First-Class `<code>` & `<pre>` Code Formatting**: Dedicated inline `` `c` `` (`<code>`) and multi-line `Pre` (`<pre>`) toolbar buttons in both the main editor and template editor, with <kbd>Enter</kbd> (line break) / <kbd>Shift</kbd>+<kbd>Enter</kbd> (exit block) ergonomics and `<br>` single-line `[code]` export that prevents ServiceNow `nl2br` double-spacing.
- **Auto-Linked URLs with Discrete <kbd>Ctrl</kbd>+<kbd>Z</kbd> Undo**: Pasted or typed `http://` / `https://` URLs convert automatically into self-links as an isolated step on Chromium's native undo stack—pressing <kbd>Ctrl</kbd>+<kbd>Z</kbd> once reverts the link to plain text without deleting what you pasted or typed. Skips `<a>`, `<code>`, and `<pre>`.
- **10-Slot Multi-Post Recovery Buffer & Split Picker (`▾`)**: Preserves 1-click instant recovery of your latest post (with immediate ServiceNow field sync) while adding an adjacent **`▾`** history menu listing your last **10** posted, cleared, or replaced drafts across tickets.
- **Two-Way Timestamp & Tombstone Cloud Folder Sync**: Persists your connected OneDrive / Google Drive / shared `FileSystemDirectoryHandle` in IndexedDB across Side Panel sessions and reconciles `snowcow_templates.json` bidirectionally per template (`id` + `updated` timestamp + 180-day deletion tombstones).

---

## Key Features

### 1. Per-Ticket Draft Segregation, Safety Guards & 10-Draft Recovery
- **Automatic Ticket Detection (`INC`, `RITM`, `SCTASK`, `CHG`, `PRB`, `TASK`)**: Reads the ticket number from the active ServiceNow form and loads that ticket's isolated draft bucket (retaining up to the 50 most recently edited tickets locally).
- **Separate `Work Notes` & `Additional Comments` Buffers**: The segmented header toggle switches cleanly between **Work Notes (Internal)** and **Additional Comments (Customer)**, keeping both buffers separate per ticket.
- **Ticket-Mismatch Protection & Non-ServiceNow Lock Overlay**: Before writing to a page textarea, Snowcow verifies that the target frame's ticket ID matches the active draft (`expectedTicketId === currentFrameTicket`) to prevent cross-ticket overwrites during rapid tab switching. Non-ServiceNow tabs display a protective lock overlay until you return to a valid ticket.
- **In-Place Field Actions & Rolling 10-Draft Recovery**:
  - **Swap & Copy (`⇄ Swap`, `WN ➔ Comments`, `Comments ➔ WN`)**: Swap or copy contents between Work Notes and Additional Comments directly on the ticket.
  - **1-Click Recover + `▾` History Menu**: Captures snapshots whenever you post or clear a note in ServiceNow, clear the editor, or replace an existing draft with a template—allowing 1-click latest restore or browsing your last 10 cached drafts.

![10-Slot Cached Draft Recovery and Expand Code Inspection Mode](docs/screenshots/02-recovery-and-expand-code.png)

### 2. Two-Way Live `[code]` Sync, Rich Formatting & Expand Code
- **Continuous Two-Way Sync**: Typing or formatting in Snowcow updates ServiceNow's textarea in real time as single-line minified `[code]...[/code]` HTML (preventing ServiceNow's `white-space: pre-wrap` / `nl2br` parser from inserting unintended blank lines). Typing directly inside ServiceNow's native textarea updates Snowcow's editor in reverse, unwrapping and healing `[code]` blocks back into rich text.
- **Formatting Toolbar**: Bold, italic, underline, strikethrough, inline `<code>`, headings (`H2`–`H4`), paragraphs, horizontal rules (`<hr>`), bulleted/numbered lists (plus `- ` / `1. ` Markdown auto-lists), blockquotes, `<pre>` code blocks, hyperlinks, tables (`⊞`), and a **Clean (`🧹`)** button to scrub pasted styles.
- **Expand Code Mode (`</>`)**: Session-only toggle that outputs indented, multi-line `[code]` HTML to the ServiceNow textarea for source inspection, custom HTML tweaks, and on-the-job learning.

### 3. `minP` Image Studio & 10-Slot Persistent Gallery
- **Automatic Paste Compression**: Pasting a screenshot (<kbd>Ctrl</kbd>+<kbd>V</kbd>) directly into the editor scales it to your configured default max dimension (`1200px` default) and encodes it to inline WebP (with JPEG fallback) at your configured quality (`80%` default).
- **`minP` Compressor Modal (`🖼️ Image`)**:
  - Load screenshots via drag-and-drop, clipboard paste, file picker, or remote URL (`Fetch & Convert` or direct `Insert URL`).
  - Crop images with Cropper.js (<kbd>Enter</kbd> applies crop), adjust **Quality (`5%`–`100%`)** and **Max Width (`px`)** sliders with live byte/savings readouts, or step through and re-compress images already in the ticket (`◀ Image X of Y ▶`).
- **10-Slot Persistent Gallery**: Save up to 10 recurring diagrams or reference graphics locally (`Slot 1`–`10`) for 1-click insertion across tickets.

![minP Image Studio and WebP Compressor](docs/screenshots/03-minp-image-studio.png)

### 4. Templates, Snippets & Two-Way Folder Sync
- **Dual Insertion Modes**: **Replace Note** loads a complete template; **+ Caret** inserts a snippet at your exact cursor position.
- **Collapsible Rich Toolbar**: Toggle the template editor's formatting bar via the **Aa + eyeball** button, or capture your active note with **Save Current Note**.
- **Two-Way Local Folder Sync (OneDrive / Google Drive / SharePoint)**: Connect a cloud-synced local directory in **Settings (`⚙️`)** to automatically reconcile `snowcow_templates.json` across sessions and workstations by per-template timestamp and deletion tombstones.

![Templates and Snippets Library](docs/screenshots/04-templates-library.png)

---

## Keyboard Shortcuts

| Shortcut | Action | Description |
| :--- | :--- | :--- |
| <kbd>Alt</kbd> + <kbd>P</kbd> | **Toggle Side Panel** | Global Chrome shortcut to open or close Snowcow from any tab. |
| <kbd>Alt</kbd> + <kbd>T</kbd> | **Open Templates** | Opens the Templates & Snippets modal. |
| <kbd>Alt</kbd> + <kbd>I</kbd> | **Open Image Studio** | Launches the `minP` Image Compressor & 10-slot Gallery. |
| <kbd>Alt</kbd> + <kbd>X</kbd> | **Switch Target Field** | Toggles between **Work Notes (Internal)** and **Additional Comments**. |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | **Exit `<pre>` Block** | Exits a `<pre>` code block into a new paragraph below (plain <kbd>Enter</kbd> adds a line break inside `<pre>`). |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> | **Unlink Auto-URL** | Press once immediately after pasting/typing a URL to revert an auto-link back to plain text. |
| <kbd>Enter</kbd> | **Apply Crop** | Confirms an active image crop inside the `minP` Cropper. |
| <kbd>Esc</kbd> | **Dismiss Menu / Modal** | Cancels an active crop or closes open popovers/modals and restores editor focus. |

---

## Installation

### Option 1: Load Unpacked (Developer Mode)
1. Clone or download this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the root repository folder.

### Option 2: From Release Package (`.zip`)
1. Download the latest `Snowcow-v6.2.zip` from the [**Releases**](https://github.com/blainekyle/Snowcow/releases) page.
2. Extract the `.zip` archive and load the extracted folder via **Load unpacked** on `chrome://extensions/`.

---

## Project Structure

```text
snowcow/
├── icons/
│   ├── icon16.png            # 16×16 toolbar icon
│   ├── icon48.png            # 48×48 extensions page icon
│   └── icon128.png           # 128×128 store & README logo
├── docs/screenshots/         # Automated HiDPI workspace screenshots
├── dev-tester/               # Local Chromium tester, regression suite & CWS packager (excluded from CWS .zip)
├── manifest.json             # Manifest V3 config (sidePanel, storage, activeTab, scripting, Alt+P)
├── background.js             # Service worker configuring Side Panel & ServiceNow frame re-injection
├── html-sanitizer.js         # Shared DOMParser [code] import normalizer & export sanitizer/healer
├── content.js                # ServiceNow ticket ID detection, 2-way field sync & pre-post snapshot bridge
├── panel.html                # Side Panel UI, toolbar, 10-draft recovery menu & modal markup
├── panel.css                 # Responsive Side Panel theme & custom vector iconography styles
├── panel.js                  # Per-ticket draft manager, WYSIWYG editor, 2-way folder sync & minP studio
├── cropper.min.css           # Bundled Cropper.js v1.6.1 stylesheet
├── cropper.min.js            # Bundled Cropper.js v1.6.1 library
└── ROADMAP.md                # Release history & upcoming feature roadmap
```

---

## Development Harness & CWS Packaging

- **`test-snowcow.cmd`** (`node dev-tester/launch-tester.js`): Launches dedicated Chrome for Testing (Chromium) with an isolated persistent profile (`%LOCALAPPDATA%\Snowcow-Dev-Tester\UserData`) for ServiceNow SSO/cookie retention and live CDP hot-reloading (`127.0.0.1:9333`).
- **`package-cws.cmd`** (`node dev-tester/package-cws.js`): Verifies monotonic CWS versioning, checks zero permission drift against the published CWS baseline, validates JS syntax and `panel.html` DOM balance, runs the 7-group sanitizer + 2-way sync unit tests (`dev-tester/test-sanitizer.js`), and builds a clean 12-file `releases/Snowcow-v6.2.zip`.
- **`node dev-tester/bump-version.js`**: Manages CWS-safe monotonic version transitions (`status`, `canary`, `rc`, `release <X.Y>`, `mark-published`).

---

## Permissions

- **`sidePanel`**: Runs the Snowcow workspace natively in Chrome's Side Panel (`Alt+P` default shortcut).
- **`storage` & `unlimitedStorage`**: Stores per-ticket drafts, templates/snippets, deletion tombstones, the 10-slot image gallery, 10-draft post recovery snapshots, and user settings locally.
- **`activeTab`, `scripting` & `*://*.service-now.com/*`**: Connects the Side Panel exclusively to ServiceNow ticket frames to detect active ticket IDs and synchronize `Work Notes` and `Additional Comments`.
- **`clipboardRead`**: Enables pasting screenshots into the `minP` Image Studio via the **Paste Clipboard** button.
