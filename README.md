<div align="center">
  <img src="icons/icon128.png" alt="Snowcow Logo" width="128" height="128" />
  <h1>Snowcow</h1>
  <p><strong>A rich-text ServiceNow ticket workspace, live `[code]` field bridge, and `minP` image compression studio inside Chrome's Side Panel.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-003366?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Version-6.1-1D428A?style=flat-square" alt="Version 6.1" />
    <img src="https://img.shields.io/badge/Side_Panel-Native-28A745?style=flat-square" alt="Chrome Side Panel" />
  </p>
</div>

---

## Overview

**Snowcow** is a Chrome Side Panel extension built for IT analysts and ServiceNow users who draft formatted updates across multiple tickets. It pairs a WYSIWYG rich-text editor with two-way ServiceNow `[code]...[/code]` field synchronization, automatic per-ticket draft segregation, template snippets, and an integrated **`minP` Image Studio & Gallery** for resizing, cropping, and compressing inline screenshots.

---

## Key Features

### 1. Per-Ticket Draft Segregation & Safety Guards
- **Automatic Ticket Detection (`INC`, `RITM`, `SCTASK`, `CHG`, `PRB`, `TASK`)**: Reads the ticket number from the active ServiceNow form and automatically loads that ticket's isolated draft state (retaining up to the 50 most recently edited tickets locally).
- **Separate `Work Notes` & `Additional Comments` Buffers**: A segmented control at the top of the panel switches explicitly between **Work Notes (Internal)** and **Additional Comments (Customer)**, keeping both drafts separate for each ticket.
- **Ticket-Mismatch Protection & Non-ServiceNow Lock Overlay**: Before writing to a page field, Snowcow verifies that the target frame's ticket ID matches the active draft (`expectedTicketId === currentFrameTicket`) to prevent cross-ticket overwrites when switching tabs. Focusing a non-ServiceNow tab displays a lock overlay until you return to a ticket.
- **In-Place Field Actions & Post Recovery**:
  - **Swap & Copy (`⇄ Swap`, `WN ➔ Comments`, `Comments ➔ WN`)**: Swap or copy contents between Work Notes and Additional Comments directly on the ticket.
  - **Recover Last Post**: Captures a snapshot when you click `Post`, `Save`, or `Update` in ServiceNow (`psno_last_post`), allowing 1-click recovery if a form error or page reload discards your submission.

### 2. Two-Way Live `[code]` Sync & Rich-Text Formatting
- **Continuous Two-Way Sync**: Typing or formatting in Snowcow updates the selected ServiceNow textarea in real time as single-line minified `[code]...[/code]` HTML (preventing ServiceNow's `white-space: pre-wrap` parser from inserting extra `<br>` gaps). Typing directly inside the ServiceNow textarea also updates Snowcow's editor and unwraps existing `[code]` blocks back into editable rich text.
- **Formatting Toolbar**: Bold, italic, underline, strikethrough, headings (`H2`–`H4`), paragraphs, horizontal rules (`<hr>`), bulleted/numbered lists, blockquotes, hyperlinks, customizable tables (`⊞`), and a **Clean (`🧹`)** button to strip non-standard pasted styles.
- **Expand Code Mode (`</>`)**: Optional session toggle that outputs indented, multi-line `[code]` HTML to the ServiceNow field for source inspection and template editing.
- **Templates & Snippets**: Save and manage reusable rich-text templates for common ticket responses.

### 3. `minP` Image Studio & 10-Slot Gallery
- **Automatic Paste Compression**: Pasting an image (`Ctrl+V`) directly into the editor scales it to your configured default max width (`1200px` default) and compresses it to inline WebP (with JPEG fallback) at your default quality (`80%` default).
- **`minP` Compressor Modal (`🖼️ Image`)**:
  - Load screenshots via drag-and-drop, clipboard paste, file picker, or remote URL (`Fetch & Convert` or direct `Insert URL`).
  - Crop images with Cropper.js, adjust **Quality (`5%`–`100%`)** and **Max Width (`px`)** sliders with live byte/KB size readouts, or step through and re-compress images already present in the current ticket (`◀ Image X of Y ▶`).
- **10-Slot Persistent Image Gallery**: Save up to 10 frequently used diagrams or reference screenshots (`0/10`) for quick re-insertion across tickets.

---

## Installation

### Option 1: Load Unpacked (Developer Mode)
1. Clone or download this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the root `snowcow` folder.

### Option 2: From Release Package (`.zip` / `.crx`)
1. Download the latest `Snowcow-v6.1.zip` (or `.crx`) from the [**Releases**](https://github.com/blainekyle/Snowcow/releases) page.
2. Extract the `.zip` archive and load the extracted folder via **Load unpacked** on `chrome://extensions/`.

---

## Project Structure

```text
snowcow/
├── icons/
│   ├── icon16.png         # 16×16 toolbar icon
│   ├── icon48.png         # 48×48 extensions page icon
│   └── icon128.png        # 128×128 store & README logo
├── manifest.json          # Manifest V3 config (sidePanel, storage, activeTab, scripting, Alt+P)
├── background.js          # Service worker configuring Side Panel behavior
├── content.js             # ServiceNow ticket ID detection, 2-way field sync & pre-post snapshot bridge
├── panel.html             # Side Panel UI, toolbar, modals & minP Image Studio markup
├── panel.css              # Light/dark theme styles & responsive panel layout
├── panel.js               # Per-ticket draft manager, WYSIWYG editor, templates & minP studio/gallery logic
├── cropper.min.css        # Bundled Cropper.js v1.6.1 stylesheet
└── cropper.min.js         # Bundled Cropper.js v1.6.1 library
```

---

## Permissions

- **`sidePanel`**: Runs the Snowcow workspace in Chrome's Side Panel (`Alt+P` default shortcut).
- **`storage` & `unlimitedStorage`**: Stores per-ticket drafts, templates/snippets, the 10-slot image gallery, last-post recovery snapshots, and user settings locally.
- **`activeTab`, `scripting` & `*://*.service-now.com/*`**: Connects the Side Panel to ServiceNow ticket frames to detect the active ticket ID and synchronize `Work Notes` and `Additional Comments`.
- **`clipboardRead`**: Supports pasting screenshots into the `minP` Image Studio via the **Paste Clipboard** button.
