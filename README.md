<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="icons/icon128-dark.png" />
    <img src="icons/icon128.png" alt="Snowcow Logo" width="128" height="128" />
  </picture>
  <h1>Snowcow</h1>
  <p><strong>A rich-text ServiceNow ticket workspace, hardened live <code>[code]</code> field bridge, and <code>minP</code> image compression studio inside Chrome's Side Panel.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-003366?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Version-6.3.2-1D428A?style=flat-square" alt="Version 6.3.2" />
    <img src="https://img.shields.io/badge/Side_Panel-Native-28A745?style=flat-square" alt="Chrome Side Panel" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-94a3b8?style=flat-square" alt="MIT License" /></a>
  </p>
</div>

---

## Overview

**Snowcow** is a zero-telemetry Chrome Side Panel extension built for IT analysts, help desk teams, and systems engineers who draft formatted updates across multiple ServiceNow tickets. It pairs a WYSIWYG rich-text editor with real-time two-way ServiceNow `[code]...[/code]` journal synchronization, `DOMParser`-backed HTML healing, scoped Activity Stream ticket-number auto-linking, interactive table building, automatic per-ticket draft segregation, 10-draft post recovery history, two-way cloud-folder template sync, and an integrated **`minP` Image Studio & 10-Slot Gallery**.

![Snowcow Live Real-Time Sync with ServiceNow](docs/screenshots/01-live-sync-workspace.png)

---

## ✨ What’s New in v6.3.2

- **Snowcow v2.2 Circular Badge Iconography**: Refreshed multi-size raster icons (`16`, `32`, `48`, `128`) rendered from `snowcow-ico-2.2.svg` featuring a `#333` circular badge with `#f1f2f2` udder/snowdrift foreground and transparent outer corners across light and dark browser themes.
- **Hardened Web, Forum, Chatbot & Cross-Instance KB Paste Hygiene**: Sanitizes rich clipboard HTML directly on paste into the editor (preserving native <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo and 1:1 WYSIWYG export parity). Unwraps web-app `<form>` containers without dropping prose, strips ad slots, promo sidebars, newsletter widgets, chatbot citation pills / `"Copy code"` toolbars, and forum `"Click to expand..."` links, rescues `<details><summary>` spoiler headings, unwraps non-portable relative/local links, and escapes literal `[/code]` tokens inside notes.
- **Editor-First Post Recovery & Single-Input Stream Sync**: Snapshots Snowcow's own live editor DOM directly into **Recover Last** on ServiceNow post/clear (auto-archiving both versions if the ServiceNow field ever diverged) and supports ServiceNow UI16 single-input `#activity-stream-textarea` alongside dual-input journal mode.
- **Scoped ServiceNow Ticket Number Auto-Linker**: Automatically turns plain-text ticket numbers (`INC`, `RITM`, `REQ`, `SCTASK`, `CHG`, `PRB`, `TASK`, `CTASK`, `PTASK`, `IMS`, 6–10 digits, customizable in **Settings**) inside posted comments, work notes (including Polaris `<sn-html-content-wrapper>` Shadow DOM journal cards), and non-form HTML into clickable links that open in **Full Agent Shell** (`/nav_to.do?uri=...`) in a new tab—skipping ticket form fields, `<code>`/`<pre>`, Windows `KB` patch IDs, and the currently open ticket. Toggling off in Settings instantly unwraps links back to plain text without reloading.
- **Interactive `6×6` Table Builder & Contextual Structure Bar**: Clicking **`⊞`** now opens a visual `6×6` grid picker with a **`Header`** toggle (`<thead>`). Placing the cursor inside any table cell reveals a slim docked structure bar (`↑+ Row`, `Row ↓+`, `− Row`, `← + Col`, `Col → +`, `− Col`, `Hdr` toggle, `🗑️` delete) with full native <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo support and <kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> cell navigation (pressing <kbd>Tab</kbd> on the final cell appends a new row automatically).
- **Settings Polish**: Fixed `Default JPEG/WebP Quality` dropdown display matching (`0.8` → `"0.80"`).

### Previously in v6.2
- **Hardened `DOMParser` `[code]` Import/Export Sanitizer (`html-sanitizer.js`)**: Heals malformed pre-populated templates, fixes cross-block inline tag leaks, strips rogue attributes, escapes literal `<` / `>`, and logs repairs to DevTools.
- **First-Class `<code>` & `<pre>` Formatting**: Toolbar buttons across main & template editors, <kbd>Enter</kbd> / <kbd>Shift</kbd>+<kbd>Enter</kbd> ergonomics, and single-line `<br>` export inside `<pre>`.
- **Auto-Linked URLs with Discrete <kbd>Ctrl</kbd>+<kbd>Z</kbd> Undo**: Pasted/typed `http(s)://` URLs self-link as an isolated undo step so the first <kbd>Ctrl</kbd>+<kbd>Z</kbd> reverts to plain text.
- **10-Slot Multi-Post Recovery (`▾`) & Two-Way Timestamp Folder Sync**: Rolling 10-draft recovery dropdown + IndexedDB-persisted bidirectional `snowcow_templates.json` reconciliation.

---

## Key Features

### 1. Per-Ticket Draft Segregation, Safety Guards & 10-Draft Recovery
- **Automatic Ticket Detection (`INC`, `RITM`, `REQ`, `SCTASK`, `CHG`, `PRB`, `TASK`)**: Reads the ticket number from the active ServiceNow form and loads that ticket's isolated draft bucket (retaining up to the 50 most recently edited tickets locally).
- **Separate `Work Notes` & `Additional Comments` Buffers**: The segmented header toggle switches cleanly between **Work Notes (Internal)** and **Additional Comments (Customer)**, keeping both buffers separate per ticket.
- **Ticket-Mismatch Protection & Non-ServiceNow Lock Overlay**: Before writing to a page textarea, Snowcow verifies that the target frame's ticket ID matches the active draft (`expectedTicketId === currentFrameTicket`) to prevent cross-ticket overwrites during rapid tab switching. Non-ServiceNow tabs display a protective lock overlay until you return to a valid ticket.
- **In-Place Field Actions & Rolling 10-Draft Recovery**:
  - **Swap & Copy (`⇄ Swap`, `WN ➔ Comments`, `Comments ➔ WN`)**: Swap or copy contents between Work Notes and Additional Comments directly on the ticket.
  - **1-Click Recover + `▾` History Menu**: Captures snapshots whenever you post or clear a note in ServiceNow, clear the editor, or replace an existing draft with a template—allowing 1-click latest restore or browsing your last 10 cached drafts.

![10-Slot Cached Draft Recovery and Expand Code Inspection Mode](docs/screenshots/02-recovery-and-expand-code.png)

### 2. Two-Way Live `[code]` Sync, Rich Formatting, Interactive Tables & Expand Code
- **Continuous Two-Way Sync**: Typing or formatting in Snowcow updates ServiceNow's textarea in real time as single-line minified `[code]...[/code]` HTML (preventing ServiceNow's `white-space: pre-wrap` / `nl2br` parser from inserting unintended blank lines). Typing directly inside ServiceNow's native textarea updates Snowcow's editor in reverse, unwrapping and healing `[code]` blocks back into rich text.
- **Formatting Toolbar & Table Builder**: Bold, italic, underline, strikethrough, inline `<code>`, headings (`H2`–`H4`), paragraphs, horizontal rules (`<hr>`), bulleted/numbered lists (plus `- ` / `1. ` Markdown auto-lists), blockquotes, `<pre>` code blocks, hyperlinks, a `6×6` visual table builder (`⊞`) with contextual row/column controls, and a **Clean (`🧹`)** button to scrub pasted styles.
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
| <kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> | **Navigate Table Cells** | Steps across cells inside a table (<kbd>Tab</kbd> on the final cell appends a new row). |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | **Exit `<pre>` Block** | Exits a `<pre>` code block into a new paragraph below (plain <kbd>Enter</kbd> adds a line break inside `<pre>`). |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> | **Unlink Auto-URL / Undo Table Edit** | Reverts an auto-linked URL back to plain text on first press, or undoes table row/column edits. |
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
1. Download the latest `Snowcow-v6.3.2.zip` from the [**Releases**](https://github.com/blainekyle/Snowcow/releases) page.
2. Extract the `.zip` archive and load the extracted folder via **Load unpacked** on `chrome://extensions/`.

---

## Project Structure

```text
snowcow/
├── icons/
│   ├── icon16.png / icon16-dark.png    # 16×16 circular badge toolbar icons
│   ├── icon32.png / icon32-dark.png    # 32×32 HiDPI circular badge toolbar icons
│   ├── icon48.png / icon48-dark.png    # 48×48 extensions page icons
│   ├── icon128.png / icon128-dark.png  # 128×128 store & README logos
│   └── snowcow-ico-2.2.svg             # Master vector source
├── docs/screenshots/                   # Automated HiDPI workspace screenshots
├── dev-tester/                         # Local Chromium tester, regression suite & CWS packager (excluded from CWS .zip)
├── manifest.json                       # Manifest V3 config (sidePanel, storage, activeTab, scripting, Alt+P)
├── background.js                       # Service worker configuring Side Panel, frame injection & theme icon sync
├── html-sanitizer.js                   # Shared DOMParser [code] import normalizer & export sanitizer/healer
├── content.js                          # ServiceNow ticket ID detection, 2-way sync, pre-post snapshot & DOM ticket auto-linker
├── panel.html                          # Side Panel UI, toolbar, table builder, 10-draft recovery menu & modals
├── panel.css                           # Responsive Side Panel theme & custom vector iconography styles
├── panel.js                            # Per-ticket draft manager, WYSIWYG editor, table ops, 2-way sync & minP studio
├── cropper.min.css                     # Bundled Cropper.js v1.6.1 stylesheet
├── cropper.min.js                      # Bundled Cropper.js v1.6.1 library
└── ROADMAP.md                          # Release history & upcoming feature roadmap
```

---

## Development Harness & CWS Packaging

- **`test-snowcow.cmd`** (`node dev-tester/launch-tester.js`): Launches dedicated Chrome for Testing (Chromium) with an isolated persistent profile (`%LOCALAPPDATA%\Snowcow-Dev-Tester\UserData`) for ServiceNow SSO/cookie retention and live CDP hot-reloading (`127.0.0.1:9333`).
- **`package-cws.cmd`** (`node dev-tester/package-cws.js`): Verifies monotonic CWS versioning, checks zero permission drift against the published CWS baseline, validates JS syntax and `panel.html` DOM balance, runs the 10-group sanitizer + paste + sync + ticket-linker + table-ops unit tests (`dev-tester/test-sanitizer.js`), and builds a clean 17-file `releases/Snowcow-v6.3.2.zip`.
- **`node dev-tester/bump-version.js`**: Manages CWS-safe monotonic version transitions (`status`, `canary`, `rc`, `release <X.Y>`, `mark-published`).

---

## Permissions

- **`sidePanel`**: Runs the Snowcow workspace natively in Chrome's Side Panel (`Alt+P` default shortcut).
- **`storage` & `unlimitedStorage`**: Stores per-ticket drafts, templates/snippets, deletion tombstones, the 10-slot image gallery, 10-draft post recovery snapshots, and user settings locally.
- **`activeTab`, `scripting` & `*://*.service-now.com/*`**: Connects the Side Panel exclusively to ServiceNow ticket frames to detect active ticket IDs, linkify ticket references in notes/comments, and synchronize `Work Notes` and `Additional Comments`.
- **`clipboardRead`**: Enables pasting screenshots into the `minP` Image Studio via the **Paste Clipboard** button.

---

## License

Released under the [MIT License](LICENSE).
