<div align="center">
  <img src="icons/icon128.png" alt="Snowcow Logo" width="128" height="128" />
  <h1>Snowcow</h1>
  <p><strong>A rich-text workspace, ServiceNow `[code]` bridge, and `minP` image compression studio inside Chrome's Side Panel.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-003366?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Version-6.1-1D428A?style=flat-square" alt="Version 6.1" />
    <img src="https://img.shields.io/badge/Side_Panel-Native-28A745?style=flat-square" alt="Chrome Side Panel" />
  </p>
</div>

---

## Overview

**Snowcow** is a specialized productivity workspace built for IT analysts, support engineers, and ServiceNow power users. Running natively in the **Chrome Side Panel**, Snowcow pairs a full WYSIWYG rich-text editor with automatic ServiceNow `[code]...[/code]` tag translation, smart URL & ticket number linkification, multi-tab session management, and an integrated **`minP` Image Studio** for cropping, annotating, and compressing screenshots into lightweight inline Base64 JPEG payloads.

---

## Key Features

### 1. Rich-Text & ServiceNow `[code]` Bridge
- **WYSIWYG Formatting**: Bold, italic, underline, strikethrough, ordered/unordered lists, indentation, font sizing (`1`–`7`), and custom text/highlight color palettes with recent-color memory.
- **1-Click ServiceNow Injection**: Wraps your rich HTML in `[code]...[/code]` tags and injects it directly into the active ServiceNow ticket field (`Comments` or `Work Notes`) across standard forms, Next Experience / Polaris Shadow DOM workspaces, and iframes.
- **Pull From Page**: Extracts existing content from the currently focused input/textarea on the page into Snowcow, automatically stripping outer `[code]...[/code]` wrappers for seamless editing.
- **Raw HTML Toggle (`</>`)**: Switch between visual WYSIWYG editing and raw HTML source inspection at any time.

### 2. Smart Linkification & Canned Responses
- **Smart Linkify**: Automatically converts bare URLs, email addresses, and ServiceNow ticket identifiers (`INC`, `RITM`, `SCTASK`, `CHG`, `PRB`, `REQ`, `KB`) into clickable links—using clean link text (`Link: domain.com/...`) and auto-detecting your active `*.service-now.com` instance URL.
- **Quick Links & Snippets**: Save reusable hyperlinks and multi-line HTML/text templates (`Snippets`) for instant 1-click insertion at the cursor.

### 3. `minP` Image Studio
- **Paste or Drop to Edit**: Paste (`Ctrl+V`) or drag-and-drop any screenshot to launch the built-in **minP Image Studio** (or bypass directly to the editor depending on your settings).
- **Crop & Annotate**: Powered by Cropper.js with freeform cropping, multi-color highlighter drawing (`Yellow`, `Red`, `Green`, `Blue`), and undo support.
- **Real-Time JPEG Compression**: Live quality slider (`5%`–`100%`), max-dimension scaling, and a color-coded Base64 character budget gauge (`Green < 50k`, `Yellow < 100k`, `Red > 100k`) so inline images never exceed ServiceNow field limits.

### 4. Multi-Tab Sessions, History & Popout Window
- **Up to 5 Concurrent Tabs**: Draft notes for multiple tickets simultaneously (`Tab 1`–`Tab 5`) with automatic state persistence.
- **Cleared Note History**: Accidentally cleared a note? Restore up to the last 5 cleared drafts from the **History** drawer.
- **Popout Mode & Dark Mode**: Detach Snowcow into a standalone floating window (`480×750`) or toggle full Dark Mode (`#1a1d24`) from the Settings modal.

---

## Installation

### Option 1: Load Unpacked (Developer Mode)
1. Clone or download this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the root `snowcow` folder.

### Option 2: From Release Package (`.zip` / `.crx`)
1. Download the latest `Snowcow-v6.1.zip` (or `.crx`) from the **Releases** page.
2. Extract the `.zip` archive and load the extracted folder via **Load unpacked** on `chrome://extensions/`.

---

## Project Structure

```text
snowcow/
├── icons/
│   ├── icon16.png         # 16×16 toolbar icon
│   ├── icon48.png         # 48×48 extensions page icon
│   └── icon128.png        # 128×128 store & README logo
├── manifest.json          # Manifest V3 config (sidePanel, storage, activeTab, scripting)
├── background.js          # Service worker configuring click-to-open Side Panel behavior
├── content.js             # Deep Shadow DOM / iframe active-element bridges for ServiceNow
├── panel.html             # Side Panel UI, toolbar, modals & minP Image Studio markup
├── panel.css              # Light/Dark theme variables & responsive panel layout
├── panel.js               # Editor engine, linkifier, storage manager & minP studio logic
├── cropper.min.css        # Bundled Cropper.js v1.6.1 stylesheet
└── cropper.min.js         # Bundled Cropper.js v1.6.1 library
```

---

## Permissions

- **`sidePanel`**: Hosts the persistent Snowcow editor alongside your active browser tab.
- **`storage`**: Stores tabs, snippets, quick links, history, and user preferences locally (`chrome.storage.local` and `chrome.storage.sync`).
- **`activeTab` & `scripting`**: Used only when you click **Insert to Page**, **Pull From Page**, or **Linkify** (to detect the current `*.service-now.com` origin and interact with the focused ticket field).
