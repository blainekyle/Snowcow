# Snowcow Feature Roadmap & Known QoL Hit-List

## Shipped in v6.3.2
- **Snowcow v2.2 Circular Badge Iconography**: Replaced square-framed `v2.1` icons with `v2.2` circular `#333`/`#f1f2f2` badge icons (`16×16`, `32×32`, `48×48`, `128×128`) rendered from `snowcow-ico-2.2.svg` with transparent outer corners.

## Shipped in v6.3.1
- **Paste-Time HTML Hygiene & Web/Forum/Chatbot/KB Sanitizer Hardening**: On-paste rich HTML normalization (`cleanPastedHtml` via `execCommand('insertHTML')` for native `Ctrl+Z` undo), context-aware `<form>` unwrapping vs. newsletter widget removal, ad/promo/code-toolbar/chatbot-citation scrubbing, `<details><summary>` spoiler heading rescue, non-portable relative/`blob:`/`file:` URL protection, and literal `[/code]` escaping (`&#91;/code&#93;`).
- **Editor-First Post Recovery & Single-Input Stream Support**: `SN_FIELD_CLEARED_OR_POSTED` snapshots Snowcow's live `#editor` / per-ticket draft buffer first (archiving both if ServiceNow's field differed), auto-archives displaced local drafts on tab switch, and supports ServiceNow UI16 single-input `#activity-stream-textarea`.

## Shipped in v6.3
- **Scoped ServiceNow Ticket Number Auto-Linker (Page DOM)**: Default-ON toggle in Settings (`autoLinkTickets` + customizable `autoLinkPrefixes`) that linkifies plain-text ticket references (`INC`, `RITM`, `REQ`, `SCTASK`, `CHG`, `PRB`, `TASK`, `CTASK`, `PTASK`, `IMS`, 6–10 digits) strictly inside posted comments, work notes, and non-form HTML (`<sn-html-content-wrapper>` Shadow DOM + light DOM, skipping ticket form fields, compose inputs, and the currently open ticket) to open in Full Agent Shell (`/nav_to.do?uri=...`) in a new tab, with live `MutationObserver` lazy-stream support and instant plain-text unwrap on toggle-off.
- **Interactive Table Builder & Contextual Row/Column Controls**: `6×6` visual dimension picker on `⊞` (with optional header row), docked contextual table toolbar (`↑+ Row`, `Row ↓+`, `− Row`, `← + Col`, `Col → +`, `− Col`, `Hdr` toggle, `🗑️` Delete Table) with native `Ctrl+Z` undo preservation, and `Tab` / `Shift+Tab` cell navigation (auto-appending a row on `Tab` from the last cell).
- **Snowcow v2.1 Negative-Space Iconography (Theme-Aware)**: Rendered `16×16`, `32×32`, `48×48`, and `128×128` raster icons from `snowcow-ico-2.1.svg` with white negative-space fill, black square border for light themes, and dynamic `chrome.action.setIcon` switching to borderless `-dark.png` variants on dark themes.
- **Settings Quality Dropdown Display Fix**: Normalized `0.8` -> `"0.80"` option matching on `select-default-quality`.

## Shipped in v6.2
- **`[code]` Import/Export HTML Hardening (`html-sanitizer.js`)**: `DOMParser`-backed normalization on template import and `[code]...[/code]` export, cross-block inline tag healing, inline-tag space preservation across line wraps, strict tag/attribute sanitization, entity escaping for literal `<`/`>`, and diagnostic `console.warn` diff logging.
- **Inline `<code>` & `<pre>` Code Blocks**: Full sanitizer whitelist, toolbar controls (editor + template editor), `Enter` (line break) / `Shift+Enter` (exit block) ergonomics, and single-line `[code]` export (`\n` -> `<br>` inside `<pre>` to avoid ServiceNow `nl2br` double-spacing).
- **Automatic URL Self-Linking with Discrete `Ctrl+Z` Undo**: Typed (Space/Enter) and pasted bare `http://` / `https://` URLs convert automatically to `<a href="...">url</a>` in a separate native undo step so the first `Ctrl+Z` reverts to plain text without deleting the text. Skips `<a>`, `<code>`, and `<pre>`.
- **10-Slot Multi-Post Recovery Buffer, Custom Vector & Adjacent Caret (`▾`)**: Immediate zero-delay ServiceNow field sync on restore, custom dark-adapted starburst restore icon on `#btn-recover-post` (1-click latest restore), and adjacent `▾` dropdown picker (`#btn-recover-history`) displaying the last 10 posted, cleared, or replaced drafts across tickets.
- **Two-Way Timestamp & Tombstone Folder Sync + Persisted Folder Handle**: `FileSystemDirectoryHandle` persists in IndexedDB (`snowcow_fs_handles`) across Side Panel sessions and performs automatic bidirectional per-template reconciliation (`id` + `updated` epoch timestamp + 180-day deletion tombstones, backwards-compatible with v1 array JSON) on startup, template modal open, folder connect, and template edits.
- **Dedicated Local Chromium Tester & CWS Anti-Regression Packager**: Persistent ServiceNow test browser (`test-snowcow.cmd` / `dev-tester/launch-tester.js`), visual Canary 2px perimeter border, automated sanitizer + sync unit tests, CWS permission baseline fast-track check, and monotonic CWS `.zip` packaging (`package-cws.cmd`).

## Shipped in v6.1
- **`minP` Image Studio Quality Slider Fix**: Fixed decimal-to-percentage conversion (`0.80` -> `80%`) in `loadImageFromSrc()` so default quality is never clamped to `5%`.
- **Direct Paste Preferences Sync**: Direct `Ctrl+V` screenshot pastes in the editor honor configured Settings (`defaultMaxDimension` and `defaultCompressionQuality`).
- **Inline Space & `<pre>` Line-Break Preservation**: Preserved single-line spaces between adjacent inline tags and `<pre>` line breaks during `[code]` minification, plus sanitized legacy comments and documentation.

---

## Known QoL Hit-List (v6.4+ Candidates)

### 1. Templates & Snippets Modal UI Overhaul *(High Priority UI Target)*
- Redesign the Templates & Snippets interface out of its current cramped modal layout ("UI valley").
- Streamline browsing, previewing, quick-inserting, and editing snippets inside narrow 1/3-screen side panel widths without excessive scrolling or modal nesting.

---

## Long-Horizon / On-Hold

### 1. "ServiceNow Styler" — Curated Agent UI CSS Overrides & Customizer *(Lower Priority / Long-Term)*
- **Strategic Fit**: Consolidating ServiceNow agent QoL styling directly into Snowcow avoids burning a separate Chrome Web Store publisher slot (CWS 3-extension limit) and requires **zero additional manifest permissions**—Snowcow already runs an `all_frames: true` content script scoped to `*://*.service-now.com/*` (`gsft_main` + outer shell) with persistent `chrome.storage` sync.
- **Core Concept**: A structured, purpose-built CSS override injector (Stylus/Tampermonkey power without brittle DIY maintenance):
  - **Curated QoL Controls**: Purpose-made toggles, density presets, and sliders targeting ServiceNow UI friction—e.g., compact margin/padding overrides (especially helpful when ServiceNow shares a 1080p screen with a 1/3-width Snowcow side panel), hiding noisy chrome/banners, scaling UI elements and activity stream cards, widening compose fields, or adding stronger visual guardrails between internal Work Notes and customer-visible Additional Comments.
  - **Optional Custom CSS Drawer**: Power-user / learning-friendly raw CSS ruleset editor scoped to ServiceNow frames, complementing Snowcow's "learn web code on the job" philosophy.
  - **Instant Master Bypass Toggle**: 1-click kill-switch to temporarily suspend all custom styles (so agents can verify stock ServiceNow layout or capture clean customer-facing screenshots) + JSON preset export/sync alongside templates.

### 2. ServiceNow Next Experience / Service Operations Workspace (SOW) Support
- **Status**: Deferred until employer schedules a Next Experience / SOW migration or external Chrome Web Store adoption creates clear demand.
- **Technical Scope**: Classic UI16 (`gsft_main` iframe + deterministic `#activity-stream-*-textarea` DOM) differs fundamentally from Next Experience / Polaris / SOW, which nests activity compose fields inside multi-layer open Web Component Shadow Roots (`macroponent-*` -> `sn-workspace-*` -> `now-textarea`). Requires recursive Shadow DOM traversal (`querySelectorDeep`) and a dedicated Next Experience PDI test harness.
