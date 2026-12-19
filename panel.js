// Snowcow - UI Controller & Two-Way ServiceNow Bridge

// Pure Two-Way Template Timestamp & Tombstone Reconciliation Engine
const SnowcowSync = (() => {
  const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 days

  function getTemplateStamp(tmpl) {
    if (!tmpl || typeof tmpl !== 'object') return 0;
    return Math.max(Number(tmpl.updated) || 0, Number(tmpl.created) || 0);
  }

  function normalizeTemplateRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const content = typeof raw.content === 'string' ? raw.content.trim() : '';
    if (!title || !content) return null;
    const fallbackSlug = 'tmpl_ext_' + title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const id = (typeof raw.id === 'string' && raw.id.trim()) ? raw.id.trim() : fallbackSlug;
    const created = Number(raw.created) || Number(raw.updated) || 0;
    const updated = Number(raw.updated) || created || 0;
    return {
      ...raw,
      id,
      title,
      category: raw.category || 'custom',
      customTag: raw.customTag || '',
      content,
      created,
      updated,
      isBuiltIn: Boolean(raw.isBuiltIn)
    };
  }

  function templatesAreIdentical(a, b) {
    if (!a || !b) return false;
    return (
      a.id === b.id &&
      a.title === b.title &&
      (a.category || 'custom') === (b.category || 'custom') &&
      (a.customTag || '') === (b.customTag || '') &&
      a.content === b.content &&
      getTemplateStamp(a) === getTemplateStamp(b) &&
      Boolean(a.isBuiltIn) === Boolean(b.isBuiltIn)
    );
  }

  function parseTemplateSyncPayload(rawInput) {
    const parsed = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
    if (Array.isArray(parsed)) {
      return {
        schemaVersion: 1,
        templates: parsed,
        tombstones: {}
      };
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.templates)) {
      const tombs = (parsed.tombstones && typeof parsed.tombstones === 'object' && !Array.isArray(parsed.tombstones))
        ? parsed.tombstones
        : {};
      return {
        schemaVersion: Number(parsed.schemaVersion) || 2,
        templates: parsed.templates,
        tombstones: tombs
      };
    }
    throw new Error('JSON must be an array of templates or a Snowcow v2 sync object');
  }

  function reconcileTemplatesTwoWay(localRawList, localRawTombs, remoteRawList, remoteRawTombs, nowMs = Date.now()) {
    const cutoff = nowMs - TOMBSTONE_TTL_MS;
    const localTombs = (localRawTombs && typeof localRawTombs === 'object') ? localRawTombs : {};
    const remoteTombs = (remoteRawTombs && typeof remoteRawTombs === 'object') ? remoteRawTombs : {};

    // 1. Merge deletion tombstones (newest deletion timestamp per ID wins)
    const mergedTombstones = {};
    for (const [id, ts] of Object.entries(localTombs)) {
      const num = Number(ts) || 0;
      if (id && num >= cutoff) mergedTombstones[id] = num;
    }
    for (const [id, ts] of Object.entries(remoteTombs)) {
      const num = Number(ts) || 0;
      if (id && num >= cutoff) {
        mergedTombstones[id] = Math.max(mergedTombstones[id] || 0, num);
      }
    }

    // 2. Normalize & deduplicate local and remote lists by ID (keeping newest copy if duplicates exist)
    const localOrdered = [];
    const localMap = new Map();
    for (const item of (Array.isArray(localRawList) ? localRawList : [])) {
      const norm = normalizeTemplateRecord(item);
      if (!norm) continue;
      if (!localMap.has(norm.id)) {
        localOrdered.push(norm.id);
        localMap.set(norm.id, norm);
      } else if (getTemplateStamp(norm) > getTemplateStamp(localMap.get(norm.id))) {
        localMap.set(norm.id, norm);
      }
    }

    const remoteOrdered = [];
    const remoteMap = new Map();
    for (const item of (Array.isArray(remoteRawList) ? remoteRawList : [])) {
      const norm = normalizeTemplateRecord(item);
      if (!norm) continue;
      if (!remoteMap.has(norm.id)) {
        remoteOrdered.push(norm.id);
        remoteMap.set(norm.id, norm);
      } else if (getTemplateStamp(norm) > getTemplateStamp(remoteMap.get(norm.id))) {
        remoteMap.set(norm.id, norm);
      }
    }

    let pulledAdded = 0;
    let pulledUpdated = 0;
    let pulledDeleted = 0;

    // 3. Reconcile items currently known locally (preserving local order)
    const survivingLocal = [];
    for (const id of localOrdered) {
      const loc = localMap.get(id);
      const locTs = getTemplateStamp(loc);
      const rem = remoteMap.get(id);
      const delTs = mergedTombstones[id] || 0;

      if (rem) {
        const remTs = getTemplateStamp(rem);
        const newestTs = Math.max(locTs, remTs);
        if (delTs > newestTs) {
          pulledDeleted++;
          continue;
        }
        if (delTs > 0) delete mergedTombstones[id];
        if (remTs > locTs) {
          if (!templatesAreIdentical(loc, rem)) pulledUpdated++;
          survivingLocal.push(rem);
        } else {
          survivingLocal.push(loc);
        }
      } else {
        if (delTs > locTs) {
          pulledDeleted++;
          continue;
        }
        if (delTs > 0) delete mergedTombstones[id];
        survivingLocal.push(loc);
      }
    }

    // 4. Reconcile items present only on remote disk
    const newlyPulled = [];
    for (const id of remoteOrdered) {
      if (localMap.has(id)) continue;
      const rem = remoteMap.get(id);
      const remTs = getTemplateStamp(rem);
      const delTs = mergedTombstones[id] || 0;
      if (delTs > remTs) {
        // Deleted locally more recently than remote copy's timestamp -> keep deleted
        continue;
      }
      if (delTs > 0) delete mergedTombstones[id];
      newlyPulled.push(rem);
      pulledAdded++;
    }

    const mergedTemplates = [...newlyPulled, ...survivingLocal];

    const stableTombsJson = (obj) => {
      const keys = Object.keys(obj || {}).sort();
      const sorted = {};
      for (const k of keys) sorted[k] = Number(obj[k]) || 0;
      return JSON.stringify(sorted);
    };

    const tombsChangedFromLocal = stableTombsJson(mergedTombstones) !== stableTombsJson(localTombs);
    const tombsChangedFromRemote = stableTombsJson(mergedTombstones) !== stableTombsJson(remoteTombs);

    const localChanged = pulledAdded > 0 || pulledUpdated > 0 || pulledDeleted > 0 || tombsChangedFromLocal;

    let remoteTemplatesMatch = mergedTemplates.length === remoteOrdered.length;
    if (remoteTemplatesMatch) {
      for (let i = 0; i < mergedTemplates.length; i++) {
        const m = mergedTemplates[i];
        const r = remoteMap.get(remoteOrdered[i]);
        if (!templatesAreIdentical(m, r)) {
          remoteTemplatesMatch = false;
          break;
        }
      }
    }
    const remoteChanged = !remoteTemplatesMatch || tombsChangedFromRemote;

    return {
      templates: mergedTemplates,
      tombstones: mergedTombstones,
      pulledAdded,
      pulledUpdated,
      pulledDeleted,
      localChanged,
      remoteChanged
    };
  }

  function serializeTemplateSyncPayload(templates, tombstones, nowMs = Date.now()) {
    return JSON.stringify({
      schemaVersion: 2,
      updatedAt: nowMs,
      templates: Array.isArray(templates) ? templates : [],
      tombstones: (tombstones && typeof tombstones === 'object') ? tombstones : {}
    }, null, 2);
  }

  return {
    getTemplateStamp,
    normalizeTemplateRecord,
    parseTemplateSyncPayload,
    reconcileTemplatesTwoWay,
    serializeTemplateSyncPayload
  };
})();
globalThis.SnowcowSync = SnowcowSync;

// Pure HTML Table Builder & Structural Row/Column/Header Mutation Engine
const SnowcowTableOps = (() => {
  function buildTableHtml(rowsInput, colsInput, withHeader = true, markerAttr = '') {
    const rows = Math.max(1, Math.min(20, Number(rowsInput) || 3));
    const cols = Math.max(1, Math.min(12, Number(colsInput) || 3));
    const attr = markerAttr ? ` ${markerAttr}` : '';

    let html = `<table${attr}>`;
    if (withHeader) {
      html += '<thead><tr>';
      for (let c = 0; c < cols; c++) html += '<th><br></th>';
      html += '</tr></thead>';
      const bodyRows = rows - 1;
      if (bodyRows > 0) {
        html += '<tbody>';
        for (let r = 0; r < bodyRows; r++) {
          html += '<tr>';
          for (let c = 0; c < cols; c++) html += '<td><br></td>';
          html += '</tr>';
        }
        html += '</tbody>';
      }
    } else {
      html += '<tbody>';
      for (let r = 0; r < rows; r++) {
        html += '<tr>';
        for (let c = 0; c < cols; c++) html += '<td><br></td>';
        html += '</tr>';
      }
      html += '</tbody>';
    }
    html += '</table>';
    return html;
  }

  function getDirectRows(tableEl) {
    if (!tableEl || !tableEl.children) return [];
    const rows = [];
    for (const child of Array.from(tableEl.children)) {
      const tag = child.tagName ? child.tagName.toUpperCase() : '';
      if (tag === 'TR') {
        rows.push(child);
      } else if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT') {
        for (const sub of Array.from(child.children)) {
          if (sub.tagName && sub.tagName.toUpperCase() === 'TR') {
            rows.push(sub);
          }
        }
      }
    }
    return rows;
  }

  function getRowCells(trEl) {
    if (!trEl || !trEl.children) return [];
    return Array.from(trEl.children).filter(c => {
      const t = c.tagName ? c.tagName.toUpperCase() : '';
      return t === 'TD' || t === 'TH';
    });
  }

  function hasHeaderRow(tableEl) {
    const rows = getDirectRows(tableEl);
    if (rows.length === 0) return false;
    const first = rows[0];
    const parentTag = first.parentElement && first.parentElement.tagName
      ? first.parentElement.tagName.toUpperCase()
      : '';
    if (parentTag === 'THEAD') return true;
    return getRowCells(first).some(c => c.tagName.toUpperCase() === 'TH');
  }

  function ensureSection(tableEl, sectionTagUpper, ownerDoc) {
    for (const child of Array.from(tableEl.children)) {
      if (child.tagName && child.tagName.toUpperCase() === sectionTagUpper) {
        return child;
      }
    }
    const sec = ownerDoc.createElement(sectionTagUpper.toLowerCase());
    if (sectionTagUpper === 'THEAD') {
      tableEl.insertBefore(sec, tableEl.firstChild || null);
    } else {
      tableEl.appendChild(sec);
    }
    return sec;
  }

  function makeRow(colCount, cellTagLower, ownerDoc) {
    const tr = ownerDoc.createElement('tr');
    for (let c = 0; c < colCount; c++) {
      const cell = ownerDoc.createElement(cellTagLower);
      cell.innerHTML = '<br>';
      tr.appendChild(cell);
    }
    return tr;
  }

  function mutateTableStructure(tableEl, rowIdxInput, colIdxInput, action, ownerDoc, opts = {}) {
    const rows = getDirectRows(tableEl);
    if (rows.length === 0) {
      return { deletedTable: true, targetRow: 0, targetCol: 0 };
    }

    const rowIdx = Math.max(0, Math.min(rows.length - 1, Number(rowIdxInput) || 0));
    const colCount = Math.max(1, ...rows.map(r => getRowCells(r).length));
    const colIdx = Math.max(0, Math.min(colCount - 1, Number(colIdxInput) || 0));
    const targetTr = rows[rowIdx];
    const parentSec = targetTr.parentElement;
    const isInThead = Boolean(parentSec && parentSec.tagName && parentSec.tagName.toUpperCase() === 'THEAD');

    if (action === 'table-delete') {
      return { deletedTable: true, targetRow: 0, targetCol: 0 };
    }

    if (action === 'row-above') {
      if (isInThead) {
        // Convert existing header row into normal body row if inserting above, or insert data row above in thead?
        // Promoting a new header row above while demoting or inserting a body row: keep header at top by inserting new header row or body row
        const newTr = makeRow(colCount, 'th', ownerDoc);
        parentSec.insertBefore(newTr, targetTr);
        return { deletedTable: false, targetRow: rowIdx, targetCol: colIdx };
      }
      const newTr = makeRow(colCount, 'td', ownerDoc);
      parentSec.insertBefore(newTr, targetTr);
      return { deletedTable: false, targetRow: rowIdx, targetCol: colIdx };
    }

    if (action === 'row-below') {
      const newTr = makeRow(colCount, 'td', ownerDoc);
      if (isInThead) {
        const tbody = ensureSection(tableEl, 'TBODY', ownerDoc);
        tbody.insertBefore(newTr, tbody.firstChild || null);
      } else {
        parentSec.insertBefore(newTr, targetTr.nextSibling || null);
      }
      return {
        deletedTable: false,
        targetRow: rowIdx + 1,
        targetCol: opts.focusFirstCol ? 0 : colIdx
      };
    }

    if (action === 'row-delete') {
      if (rows.length <= 1) {
        return { deletedTable: true, targetRow: 0, targetCol: 0 };
      }
      targetTr.remove();
      if (parentSec && parentSec !== tableEl && getDirectRows(tableEl).length > 0 && parentSec.children.length === 0) {
        parentSec.remove();
      }
      return {
        deletedTable: false,
        targetRow: Math.min(rowIdx, rows.length - 2),
        targetCol: colIdx
      };
    }

    if (action === 'col-left' || action === 'col-right') {
      const insertAt = action === 'col-left' ? colIdx : colIdx + 1;
      for (const r of rows) {
        const rCells = getRowCells(r);
        const rInThead = r.parentElement && r.parentElement.tagName && r.parentElement.tagName.toUpperCase() === 'THEAD';
        const allTh = rCells.length > 0 && rCells.every(c => c.tagName.toUpperCase() === 'TH');
        const cellTag = (rInThead || allTh) ? 'th' : 'td';
        const cell = ownerDoc.createElement(cellTag);
        cell.innerHTML = '<br>';
        if (insertAt < rCells.length) {
          r.insertBefore(cell, rCells[insertAt]);
        } else {
          r.appendChild(cell);
        }
      }
      return { deletedTable: false, targetRow: rowIdx, targetCol: insertAt };
    }

    if (action === 'col-delete') {
      if (colCount <= 1) {
        return { deletedTable: true, targetRow: 0, targetCol: 0 };
      }
      for (const r of rows) {
        const rCells = getRowCells(r);
        if (rCells.length > 0) {
          const victim = rCells[Math.min(colIdx, rCells.length - 1)];
          if (victim) victim.remove();
        }
      }
      return {
        deletedTable: false,
        targetRow: rowIdx,
        targetCol: Math.min(colIdx, colCount - 2)
      };
    }

    if (action === 'toggle-header') {
      const firstRow = rows[0];
      const currentlyHeader = hasHeaderRow(tableEl);
      const firstCells = getRowCells(firstRow);

      if (currentlyHeader) {
        for (const c of firstCells) {
          if (c.tagName.toUpperCase() === 'TH') {
            const td = ownerDoc.createElement('td');
            td.innerHTML = c.innerHTML || '<br>';
            firstRow.replaceChild(td, c);
          }
        }
        const oldParent = firstRow.parentElement;
        if (oldParent && oldParent.tagName && oldParent.tagName.toUpperCase() === 'THEAD') {
          const tbody = ensureSection(tableEl, 'TBODY', ownerDoc);
          tbody.insertBefore(firstRow, tbody.firstChild || null);
          if (oldParent.children.length === 0) oldParent.remove();
        }
      } else {
        for (const c of firstCells) {
          if (c.tagName.toUpperCase() === 'TD') {
            const th = ownerDoc.createElement('th');
            th.innerHTML = c.innerHTML || '<br>';
            firstRow.replaceChild(th, c);
          }
        }
        const oldParent = firstRow.parentElement;
        const thead = ensureSection(tableEl, 'THEAD', ownerDoc);
        thead.appendChild(firstRow);
        if (oldParent && oldParent !== tableEl && oldParent !== thead && oldParent.children.length === 0) {
          oldParent.remove();
        }
      }
      return { deletedTable: false, targetRow: rowIdx, targetCol: colIdx };
    }

    return { deletedTable: false, targetRow: rowIdx, targetCol: colIdx };
  }

  return {
    buildTableHtml,
    getDirectRows,
    getRowCells,
    hasHeaderRow,
    mutateTableStructure
  };
})();
globalThis.SnowcowTableOps = SnowcowTableOps;

document.addEventListener('DOMContentLoaded', () => {
  const editor = document.getElementById('editor');
  const statWords = document.getElementById('stat-words');
  const statChars = document.getElementById('stat-chars');
  const btnClear = document.getElementById('btn-clear');
  const recoverSplitGroup = document.getElementById('recover-split-group');
  const btnRecoverPost = document.getElementById('btn-recover-post');
  const btnRecoverHistory = document.getElementById('btn-recover-history');
  const recoverHistoryMenu = document.getElementById('recover-history-menu');
  const recoverHistoryTitle = document.getElementById('recover-history-title');
  const recoverHistoryList = document.getElementById('recover-history-list');
  const btnClearRecoverHistory = document.getElementById('btn-clear-recover-history');
  const btnExpandCode = document.getElementById('btn-expand-code');
  const modalExpandWarning = document.getElementById('modal-expand-warning');
  const btnModalClose = document.getElementById('btn-modal-close');
  const btnModalCancel = document.getElementById('btn-modal-cancel');
  const btnModalConfirm = document.getElementById('btn-modal-confirm');
  const chkDontWarnExpand = document.getElementById('chk-dont-warn-expand');
  const btnCleanStyles = document.getElementById('btn-clean-styles');
  const btnInlineCode = document.getElementById('btn-inline-code');
  const tablePickerWrap = document.getElementById('table-picker-wrap');
  const btnInsertTable = document.getElementById('btn-insert-table');
  const tableGridPopover = document.getElementById('table-grid-popover');
  const tablePickerLabel = document.getElementById('table-picker-label');
  const chkTablePickerHeader = document.getElementById('chk-table-picker-header');
  const tablePickerGrid = document.getElementById('table-picker-grid');
  const tableContextBar = document.getElementById('table-context-bar');
  const tableCtxBadge = document.getElementById('table-ctx-badge');
  const btnTableToggleHdr = document.getElementById('btn-table-toggle-hdr');
  const btnSwapFields = document.getElementById('btn-swap-fields');
  const btnCopyWnToCm = document.getElementById('btn-copy-wn-to-cm');
  const btnCopyCmToWn = document.getElementById('btn-copy-cm-to-wn');
  const ticketBadge = document.getElementById('ticket-badge');
  const ticketIdText = document.getElementById('ticket-id-text');
  const segmentBtns = document.querySelectorAll('.segment-btn');

  // minP Image Super-Modal & 10-Slot Gallery Elements
  const btnOpenImageModal = document.getElementById('btn-open-image-modal');
  const modalImageSuper = document.getElementById('modal-image-super');
  const btnImageModalClose = document.getElementById('btn-image-modal-close');
  const tabBtnCompressor = document.getElementById('tab-btn-compressor');
  const tabBtnGallery = document.getElementById('tab-btn-gallery');
  const galleryCountBadge = document.getElementById('gallery-count-badge');
  const viewCompressor = document.getElementById('view-compressor');
  const viewGallery = document.getElementById('view-gallery');
  const radioSourceModes = document.querySelectorAll('input[name="image-source-mode"]');
  const imageDropZone = document.getElementById('image-drop-zone');
  const btnImagePaste = document.getElementById('btn-image-paste');
  const imageFileInput = document.getElementById('image-file-input');
  const imageUrlZone = document.getElementById('image-url-zone');
  const imageUrlInput = document.getElementById('image-url-input');
  const btnFetchUrl = document.getElementById('btn-fetch-url');
  const btnDirectUrlInsert = document.getElementById('btn-direct-url-insert');
  const sliderQuality = document.getElementById('slider-quality');
  const labelQualityVal = document.getElementById('label-quality-val');
  const presetBtns = document.querySelectorAll('.preset-btn');
  const sliderWidth = document.getElementById('slider-width');
  const labelWidthVal = document.getElementById('label-width-val');
  const inputImageAlt = document.getElementById('input-image-alt');
  const previewEmpty = document.getElementById('preview-empty');
  const previewCanvasImg = document.getElementById('preview-canvas-img');
  const statImgDims = document.getElementById('stat-img-dims');
  const statImgSize = document.getElementById('stat-img-size');
  const statImgSavings = document.getElementById('stat-img-savings');
  const btnStartCrop = document.getElementById('btn-start-crop');
  const cropActiveActions = document.getElementById('crop-active-actions');
  const btnApplyCrop = document.getElementById('btn-apply-crop');
  const btnCancelCrop = document.getElementById('btn-cancel-crop');
  const btnSaveToSlot = document.getElementById('btn-save-to-slot');
  const selectSlotTarget = document.getElementById('select-slot-target');
  const btnImageDeleteEditor = document.getElementById('btn-image-delete-editor');
  const btnImageCancel = document.getElementById('btn-image-cancel');
  const btnImageInsert = document.getElementById('btn-image-insert');
  const galleryUsageSummary = document.getElementById('gallery-usage-summary');
  const btnGallerySaveStaged = document.getElementById('btn-gallery-save-staged');
  const btnGalleryClearAll = document.getElementById('btn-gallery-clear-all');
  const galleryGrid = document.getElementById('gallery-grid');
  const btnGalleryClose = document.getElementById('btn-gallery-close');

  // In-Editor Images Navigation Elements
  const editorImagesBar = document.getElementById('editor-images-bar');
  const btnEditorPrevImg = document.getElementById('btn-editor-prev-img');
  const btnEditorNextImg = document.getElementById('btn-editor-next-img');
  const editorNavIndicator = document.getElementById('editor-nav-indicator');
  const btnNewImageMode = document.getElementById('btn-new-image-mode');

  // Top Header & Overlay Elements
  const btnSnippets = document.getElementById('btn-snippets');
  const btnSettings = document.getElementById('btn-settings');
  const overlayNonSn = document.getElementById('overlay-non-sn');

  // Settings & Reference Modal Elements
  const modalSettings = document.getElementById('modal-settings');
  const btnSettingsModalClose = document.getElementById('btn-settings-modal-close');
  const btnSettingsCloseBottom = document.getElementById('btn-settings-close-bottom');
  const tabBtnPrefs = document.getElementById('tab-btn-prefs');
  const tabBtnGuide = document.getElementById('tab-btn-guide');
  const settingsTabPrefs = document.getElementById('settings-tab-prefs');
  const settingsTabGuide = document.getElementById('settings-tab-guide');
  const syncFolderStatus = document.getElementById('sync-folder-status');
  const btnConnectSyncFolder = document.getElementById('btn-connect-sync-folder');
  const btnSyncFolderNow = document.getElementById('btn-sync-folder-now');
  const btnDisconnectSyncFolder = document.getElementById('btn-disconnect-sync-folder');
  const selectDefaultMaxDim = document.getElementById('select-default-max-dim');
  const selectDefaultQuality = document.getElementById('select-default-quality');
  const chkAutolinkTickets = document.getElementById('chk-autolink-tickets');
  const wrapAutolinkPrefixes = document.getElementById('wrap-autolink-prefixes');
  const inputAutolinkPrefixes = document.getElementById('input-autolink-prefixes');
  const btnResetAutolinkPrefixes = document.getElementById('btn-reset-autolink-prefixes');
  const btnOpenChromeAppearance = document.getElementById('btn-open-chrome-appearance');
  const btnResetSuppressedWarnings = document.getElementById('btn-reset-suppressed-warnings');

  // Settings & Sync State
  const DEFAULT_AUTOLINK_PREFIXES = 'INC, RITM, REQ, SCTASK, CHG, PRB, TASK, CTASK, PTASK, IMS';
  let syncDirectoryHandle = null;
  let syncFolderName = '';
  let appSettings = {
    defaultMaxDimension: 1200,
    defaultCompressionQuality: 0.80,
    autoLinkTickets: true,
    autoLinkPrefixes: DEFAULT_AUTOLINK_PREFIXES
  };

  // Templates & Snippets Elements
  const modalTemplates = document.getElementById('modal-templates');
  const btnTemplatesModalClose = document.getElementById('btn-templates-modal-close');
  const btnTemplatesCloseBottom = document.getElementById('btn-templates-close-bottom');
  const btnSaveNoteAsTemplate = document.getElementById('btn-save-note-as-template');
  const btnCreateBlankTemplate = document.getElementById('btn-create-blank-template');
  const viewTemplatesList = document.getElementById('view-templates-list');
  const viewTemplateEdit = document.getElementById('view-template-edit');
  const inputTemplateSearch = document.getElementById('input-template-search');
  const btnClearTemplateSearch = document.getElementById('btn-clear-template-search');
  const templateCatPills = document.querySelectorAll('.template-cat-pill');
  const templatesCardContainer = document.getElementById('templates-card-container');
  const templatesEmptyState = document.getElementById('templates-empty-state');
  const catCountAll = document.getElementById('cat-count-all');
  const catCountCustomer = document.getElementById('cat-count-customer');
  const catCountInternal = document.getElementById('cat-count-internal');
  const catCountCustom = document.getElementById('cat-count-custom');
  const inputTemplateTitle = document.getElementById('input-template-title');
  const selectTemplateCategory = document.getElementById('select-template-category');
  const inputTemplateCustomCat = document.getElementById('input-template-custom-cat');
  const editorTemplateContent = document.getElementById('editor-template-content');
  const btnToggleTemplateToolbar = document.getElementById('btn-toggle-template-toolbar');
  const templateFormattingToolbar = document.getElementById('template-formatting-toolbar');
  const toggleEyeIcon = document.getElementById('toggle-eye-icon');
  const btnTmplInsertTable = document.getElementById('btn-tmpl-insert-table');
  const btnTmplInlineCode = document.getElementById('btn-tmpl-inline-code');
  const labelTemplateEditMode = document.getElementById('label-template-edit-mode');
  const btnTemplateEditCancel = document.getElementById('btn-template-edit-cancel');
  const btnTemplateEditSave = document.getElementById('btn-template-edit-save');
  const btnExportTemplatesJson = document.getElementById('btn-export-templates-json');
  const btnImportTemplatesTrigger = document.getElementById('btn-import-templates-trigger');
  const inputImportTemplatesFile = document.getElementById('input-import-templates-file');

  // minP Image Compressor & Gallery State
  let savedEditorRange = null;
  let stagedImage = null;
  let stagedOriginalBytes = 0;
  let compressedDataUrl = '';
  let compressedSizeBytes = 0;
  let targetWidth = 0;
  let targetHeight = 0;
  let gallerySlots = {};
  let activeCropper = null;
  let editorImagesList = [];
  let currentEditorImageIndex = -1;
  let targetEditorImage = null;
  let modalImageMode = 'new'; // 'new' | 'edit-editor'

  // Templates State
  let userTemplates = [];
  let templateTombstones = {};
  let activeTemplateCategory = 'all';
  let templateSearchQuery = '';
  let editingTemplateId = null;
  let savedEditorRangeForTemplate = null;

  // Session-only, non-persistent state (always defaults to false on load)
  let isExpandCodeEnabled = false;
  let isExpandWarningSuppressed = false;

  // Enforce paragraphs as default block container (matches original pSNo 2.0)
  document.execCommand('defaultParagraphSeparator', false, 'p');

  // Determine if editor or HTML string contains real user content (text or media)
  function isContentEmpty(content) {
    if (!content) return true;
    let temp;
    if (typeof content === 'string') {
      if (!content.trim()) return true;
      temp = document.createElement('div');
      temp.innerHTML = content;
    } else if (content.nodeType) {
      temp = content;
    } else {
      return true;
    }

    if (temp.querySelector('img, table, hr, iframe, canvas, svg, video, audio')) {
      return false;
    }

    const text = (temp.textContent || '').replace(/[\s\u00a0\u200B]+/g, '');
    return text.length === 0;
  }

  function ensureEditorParagraph() {
    if (!editor.innerHTML.trim() || editor.innerHTML.trim() === '<br>') {
      editor.innerHTML = '<p><br></p>';
    }
  }

  let currentTargetField = 'work_notes';
  let currentTicketId = '_unassigned';
  let activeTabInfo = null;
  let lastTicketUrl = null;
  let isInternalSync = false;
  const MAX_RECOVER_HISTORY = 10;
  let postHistory = [];
  let lastPost = null;

  // Segregated drafts keyed by Ticket ID (e.g. INC0010001, RITM0010001, _unassigned)
  let ticketDrafts = {};

  function getTicketDraft(ticketId) {
    const tid = ticketId || '_unassigned';
    if (!ticketDrafts[tid]) {
      ticketDrafts[tid] = {
        work_notes: '',
        comments: '',
        activeField: 'work_notes',
        lastUpdated: Date.now()
      };
    }
    return ticketDrafts[tid];
  }

  function pruneTicketDrafts() {
    const keys = Object.keys(ticketDrafts);
    if (keys.length <= 50) return;
    keys.sort((a, b) => (ticketDrafts[b].lastUpdated || 0) - (ticketDrafts[a].lastUpdated || 0));
    const toKeep = new Set(keys.slice(0, 50));
    toKeep.add(currentTicketId);
    toKeep.add('_unassigned');
    for (const k of keys) {
      if (!toKeep.has(k)) {
        delete ticketDrafts[k];
      }
    }
  }

  // Restore Ticket Drafts, Recent Post History, image gallery, templates, tombstones, and settings
  chrome.storage.local.get([
    'psno_ticket_drafts',
    'psno_field_drafts',
    'psno_target_field',
    'snowcow_post_history',
    'psno_last_post',
    'snowcow_suppress_expand_warning',
    'snowcow_image_gallery',
    'psno_image_gallery',
    'snowcow_templates',
    'snowcow_template_tombstones',
    'psno_templates',
    'snowcow_sync_folder_name',
    'snowcow_settings'
  ], (result) => {
    if (result.psno_ticket_drafts) {
      ticketDrafts = result.psno_ticket_drafts;
    }

    if (result.psno_field_drafts && !result.psno_ticket_drafts) {
      ticketDrafts['_unassigned'] = {
        work_notes: result.psno_field_drafts.work_notes || '',
        comments: result.psno_field_drafts.comments || '',
        activeField: result.psno_target_field || 'work_notes',
        lastUpdated: Date.now()
      };
    }

    if (Array.isArray(result.snowcow_post_history) && result.snowcow_post_history.length > 0) {
      postHistory = result.snowcow_post_history
        .filter(item => item && item.html && !isContentEmpty(item.html))
        .slice(0, MAX_RECOVER_HISTORY);
      lastPost = postHistory[0] || null;
      updateRecoverButton();
    } else if (result.psno_last_post && result.psno_last_post.html && !isContentEmpty(result.psno_last_post.html)) {
      postHistory = [result.psno_last_post];
      lastPost = postHistory[0];
      chrome.storage.local.set({ snowcow_post_history: postHistory });
      updateRecoverButton();
    }

    if (result.snowcow_suppress_expand_warning) {
      isExpandWarningSuppressed = true;
    }

    if (result.snowcow_sync_folder_name) {
      syncFolderName = result.snowcow_sync_folder_name;
      updateSyncFolderUI(syncFolderName);
    }

    if (result.snowcow_settings) {
      appSettings = { ...appSettings, ...result.snowcow_settings };
    }
    if (selectDefaultMaxDim) selectDefaultMaxDim.value = appSettings.defaultMaxDimension;
    if (selectDefaultQuality) {
      const qNum = Number(appSettings.defaultCompressionQuality) || 0.80;
      selectDefaultQuality.value = (qNum > 1 ? qNum / 100 : qNum).toFixed(2);
    }
    if (chkAutolinkTickets) {
      chkAutolinkTickets.checked = appSettings.autoLinkTickets !== false;
    }
    if (inputAutolinkPrefixes) {
      inputAutolinkPrefixes.value = appSettings.autoLinkPrefixes || DEFAULT_AUTOLINK_PREFIXES;
    }
    if (wrapAutolinkPrefixes) {
      wrapAutolinkPrefixes.classList.toggle('disabled-group', appSettings.autoLinkTickets === false);
    }

    if (result.snowcow_image_gallery) {
      gallerySlots = result.snowcow_image_gallery;
    } else if (result.psno_image_gallery) {
      gallerySlots = result.psno_image_gallery;
    }
    updateGalleryBadgeAndStats();

    if (result.snowcow_template_tombstones && typeof result.snowcow_template_tombstones === 'object') {
      templateTombstones = result.snowcow_template_tombstones;
    }

    if (result.snowcow_templates && Array.isArray(result.snowcow_templates) && result.snowcow_templates.length > 0) {
      userTemplates = result.snowcow_templates;
    } else if (result.psno_templates && Array.isArray(result.psno_templates) && result.psno_templates.length > 0) {
      userTemplates = result.psno_templates;
    } else {
      userTemplates = [...DEFAULT_TEMPLATES];
      chrome.storage.local.set({ snowcow_templates: userTemplates });
    }

    // Auto-migrate legacy 'resolution' category templates to 'customer'
    let migratedResolution = false;
    userTemplates.forEach(t => {
      if ((t.category || '').toLowerCase() === 'resolution') {
        t.category = 'customer';
        if (!t.customTag) t.customTag = 'Summary';
        migratedResolution = true;
      }
    });
    if (migratedResolution) {
      chrome.storage.local.set({ snowcow_templates: userTemplates });
    }
    updateTemplateCounts();

    // Restore persisted sync folder handle after templates & tombstones are loaded so 2-way merge has full state
    restorePersistedSyncFolderHandle();

    updateExpandCodeButton();
    checkActiveTab();
  });

  function formatRelativeTime(timestamp) {
    if (!timestamp) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSec < 45) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay}d ago`;
    try {
      return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch (e) {
      return '';
    }
  }

  function isRecoverHistoryMenuOpen() {
    return Boolean(recoverHistoryMenu && !recoverHistoryMenu.classList.contains('hidden'));
  }

  function positionRecoverHistoryMenu() {
    if (!recoverHistoryMenu || !recoverSplitGroup) return;
    const rect = recoverSplitGroup.getBoundingClientRect();
    const menuWidth = Math.min(300, Math.max(200, window.innerWidth - 16));
    recoverHistoryMenu.style.width = `${menuWidth}px`;
    const idealLeft = rect.right - menuWidth;
    const clampedLeft = Math.max(8, Math.min(idealLeft, window.innerWidth - menuWidth - 8));
    recoverHistoryMenu.style.left = `${clampedLeft}px`;
    recoverHistoryMenu.style.right = 'auto';
    recoverHistoryMenu.style.top = `${Math.round(rect.bottom + 6)}px`;
  }

  function closeRecoverHistoryMenu() {
    if (recoverHistoryMenu) recoverHistoryMenu.classList.add('hidden');
    if (btnRecoverHistory) {
      btnRecoverHistory.classList.remove('active');
      btnRecoverHistory.setAttribute('aria-expanded', 'false');
    }
  }

  function renderRecoverHistoryMenu() {
    if (!recoverHistoryList) return;
    recoverHistoryList.innerHTML = '';
    if (recoverHistoryTitle) {
      recoverHistoryTitle.textContent = `Recent Cached Drafts (${postHistory.length})`;
    }

    postHistory.forEach((entry, idx) => {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'recover-history-item';
      itemBtn.setAttribute('role', 'menuitem');

      const metaRow = document.createElement('div');
      metaRow.className = 'recover-item-meta';

      const badgesWrap = document.createElement('div');
      badgesWrap.className = 'recover-item-badges';

      const ticketSpan = document.createElement('span');
      ticketSpan.className = 'recover-item-ticket';
      const tidLabel = (entry.ticketId && entry.ticketId !== '_unassigned') ? entry.ticketId : 'Ticket';
      ticketSpan.textContent = idx === 0 ? `${tidLabel}` : tidLabel;

      const fieldSpan = document.createElement('span');
      const isComments = entry.field === 'comments';
      fieldSpan.className = `recover-item-field ${isComments ? 'comments' : 'work_notes'}`;
      fieldSpan.textContent = isComments ? 'Comments' : 'Work Notes';

      badgesWrap.appendChild(ticketSpan);
      badgesWrap.appendChild(fieldSpan);

      const timeSpan = document.createElement('span');
      timeSpan.className = 'recover-item-time';
      const relTime = formatRelativeTime(entry.timestamp);
      timeSpan.textContent = entry.reason ? `${entry.reason} • ${relTime}` : relTime;

      metaRow.appendChild(badgesWrap);
      metaRow.appendChild(timeSpan);

      const snippetDiv = document.createElement('div');
      snippetDiv.className = 'recover-item-snippet';
      const plainPreview = stripHtmlForPreview(entry.html);
      snippetDiv.textContent = plainPreview || '[Embedded Image / Table]';

      itemBtn.appendChild(metaRow);
      itemBtn.appendChild(snippetDiv);

      itemBtn.addEventListener('click', () => {
        recoverPostEntry(entry);
      });

      recoverHistoryList.appendChild(itemBtn);
    });
  }

  function openRecoverHistoryMenu() {
    if (!recoverHistoryMenu || postHistory.length === 0) return;
    renderRecoverHistoryMenu();
    recoverHistoryMenu.classList.remove('hidden');
    positionRecoverHistoryMenu();
    if (btnRecoverHistory) {
      btnRecoverHistory.classList.add('active');
      btnRecoverHistory.setAttribute('aria-expanded', 'true');
    }
  }

  function pushToPostHistory(entry) {
    if (!entry || !entry.html || isContentEmpty(entry.html)) return;
    const normalizedHtml = normalizeIncomingHtml(entry.html) || entry.html;
    if (isContentEmpty(normalizedHtml)) return;

    const cleanTrimmed = normalizedHtml.trim();
    const tid = entry.ticketId || currentTicketId || '_unassigned';
    const fld = entry.field || currentTargetField || 'work_notes';

    // Remove existing identical draft for the same ticket & field so it bubbles cleanly to index 0
    postHistory = postHistory.filter(existing => !(
      existing &&
      (existing.ticketId || '_unassigned') === tid &&
      (existing.field || 'work_notes') === fld &&
      (existing.html || '').trim() === cleanTrimmed
    ));

    const record = {
      id: 'rec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      ticketId: tid,
      field: fld,
      html: normalizedHtml,
      reason: entry.reason || 'Posted',
      timestamp: entry.timestamp || Date.now()
    };

    postHistory.unshift(record);
    if (postHistory.length > MAX_RECOVER_HISTORY) {
      postHistory.length = MAX_RECOVER_HISTORY;
    }
    lastPost = postHistory[0] || null;

    chrome.storage.local.set({
      snowcow_post_history: postHistory,
      psno_last_post: lastPost
    });
    updateRecoverButton();
    if (isRecoverHistoryMenuOpen()) {
      renderRecoverHistoryMenu();
    }
  }

  function updateRecoverButton() {
    const latest = postHistory[0] || null;
    lastPost = latest;
    const hasHistory = Boolean(latest && latest.html && !isContentEmpty(latest.html));

    if (btnRecoverPost) {
      btnRecoverPost.disabled = !hasHistory;
      if (hasHistory) {
        const snippet = stripHtmlForPreview(latest.html).slice(0, 38) || 'Embedded media';
        const tid = (latest.ticketId && latest.ticketId !== '_unassigned') ? latest.ticketId : 'ticket';
        btnRecoverPost.title = `Recover Latest (${tid}): "${snippet}${snippet.length >= 38 ? '...' : ''}"`;
      } else {
        btnRecoverPost.title = 'Recover Last Post (Disabled: no recent post)';
      }
    }

    if (btnRecoverHistory) {
      btnRecoverHistory.disabled = !hasHistory;
      btnRecoverHistory.title = hasHistory
        ? `Browse cached drafts (${postHistory.length} saved)`
        : 'Recent cached drafts (Disabled: empty)';
    }

    if (!hasHistory) {
      closeRecoverHistoryMenu();
    }
  }

  function updateExpandCodeButton() {
    if (!btnExpandCode) return;
    btnExpandCode.classList.toggle('active', isExpandCodeEnabled);
    btnExpandCode.title = isExpandCodeEnabled
      ? 'Expand Code is ON (Session only): formatting with line breaks. Click to disable.'
      : 'Toggle Expanded Code: output line-broken and sensibly spaced HTML to ServiceNow field (Session only)';
  }

  function closeExpandModal() {
    if (modalExpandWarning) {
      modalExpandWarning.classList.add('hidden');
    }
  }

  if (btnModalClose) btnModalClose.addEventListener('click', closeExpandModal);
  if (btnModalCancel) btnModalCancel.addEventListener('click', closeExpandModal);

  if (btnModalConfirm) {
    btnModalConfirm.addEventListener('click', () => {
      if (chkDontWarnExpand && chkDontWarnExpand.checked) {
        isExpandWarningSuppressed = true;
        chrome.storage.local.set({ snowcow_suppress_expand_warning: true });
      }
      closeExpandModal();
      isExpandCodeEnabled = true;
      updateExpandCodeButton();
      pushToServiceNowDebounced();
      showToast('Expand Code enabled (session only)', 'warning');
    });
  }

  // Unified Global & Modal Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    // 1. Enter key applies active crop if cropper is active
    if (e.key === 'Enter' && activeCropper) {
      e.preventDefault();
      e.stopPropagation();
      if (btnApplyCrop) btnApplyCrop.click();
      return;
    }

    // 2. Escape key cancels active crop first if cropping, else closes open menus/modals
    if (e.key === 'Escape') {
      if (isTableGridPopoverOpen()) {
        e.preventDefault();
        closeTableGridPopover();
        editor.focus();
        return;
      }
      if (isRecoverHistoryMenuOpen()) {
        e.preventDefault();
        closeRecoverHistoryMenu();
        return;
      }
      if (activeCropper) {
        e.preventDefault();
        e.stopPropagation();
        stopCropping();
        return;
      }
      if (modalSettings && !modalSettings.classList.contains('hidden')) {
        closeSettingsModal();
        return;
      }
      if (modalTemplates && !modalTemplates.classList.contains('hidden')) {
        if (viewTemplateEdit && !viewTemplateEdit.classList.contains('hidden')) {
          cancelTemplateEdit();
        } else {
          closeTemplatesModal();
        }
        return;
      }
      if (modalImageSuper && !modalImageSuper.classList.contains('hidden')) {
        closeImageModal();
        return;
      }
      if (modalExpandWarning && !modalExpandWarning.classList.contains('hidden')) {
        closeExpandModal();
        return;
      }
    }

    // 3. Productivity Hotkeys (Alt+T, Alt+I, Alt+X)
    // Clean and conflict-free in Chrome on Windows
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 't') {
        e.preventDefault();
        openTemplatesModal();
      } else if (k === 'i') {
        e.preventDefault();
        openImageModal('new');
      } else if (k === 'x') {
        e.preventDefault();
        switchTargetField(currentTargetField === 'comments' ? 'work_notes' : 'comments');
      }
    }
  });

  // Expand Code Toggle Button Click
  if (btnExpandCode) {
    btnExpandCode.addEventListener('click', () => {
      if (isExpandCodeEnabled) {
        // Turning OFF requires no warning
        isExpandCodeEnabled = false;
        updateExpandCodeButton();
        pushToServiceNowDebounced();
        showToast('Expand Code disabled (minified sync active)', 'info');
      } else {
        // Turning ON
        if (isExpandWarningSuppressed) {
          isExpandCodeEnabled = true;
          updateExpandCodeButton();
          pushToServiceNowDebounced();
          showToast('Expand Code enabled (session only)', 'warning');
        } else {
          if (chkDontWarnExpand) chkDontWarnExpand.checked = false;
          if (modalExpandWarning) modalExpandWarning.classList.remove('hidden');
        }
      }
    });
  }

  function normalizeIncomingHtml(html) {
    if (!html || !html.trim()) return '';
    return globalThis.SnowcowHtml ? globalThis.SnowcowHtml.normalizeImportedHtml(html) : html;
  }

  function recoverPostEntry(targetEntry) {
    if (!targetEntry || !targetEntry.html || isContentEmpty(targetEntry.html)) {
      showToast('No recent draft available to recover', 'error');
      return;
    }

    const normalizedTarget = normalizeIncomingHtml(targetEntry.html);

    // If editor currently holds unsaved content different from the target draft, archive it first
    if (!isContentEmpty(editor)) {
      const currentHtml = normalizeIncomingHtml(editor.innerHTML);
      if (currentHtml && currentHtml.trim() !== normalizedTarget.trim()) {
        pushToPostHistory({
          ticketId: currentTicketId,
          field: currentTargetField,
          html: currentHtml,
          reason: 'Saved'
        });
      }
    }

    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = normalizedTarget;
    draft.lastUpdated = Date.now();
    chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

    editor.innerHTML = normalizedTarget || '<p><br></p>';
    updateStats();

    closeRecoverHistoryMenu();
    pushToServiceNowImmediate();
    editor.focus();
    const tidLabel = (targetEntry.ticketId && targetEntry.ticketId !== '_unassigned') ? targetEntry.ticketId : 'ticket';
    showToast(`Recovered draft from ${tidLabel}`, 'success');
  }

  // Recover Last Post button action (1-click latest)
  if (btnRecoverPost) {
    btnRecoverPost.addEventListener('click', () => {
      recoverPostEntry(postHistory[0] || lastPost);
    });
  }

  // Adjacent Downward Caret button action (recent cached drafts menu)
  if (btnRecoverHistory) {
    btnRecoverHistory.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isRecoverHistoryMenuOpen()) {
        closeRecoverHistoryMenu();
      } else {
        openRecoverHistoryMenu();
      }
    });
  }

  if (btnClearRecoverHistory) {
    btnClearRecoverHistory.addEventListener('click', (e) => {
      e.stopPropagation();
      postHistory = [];
      lastPost = null;
      chrome.storage.local.remove(['snowcow_post_history', 'psno_last_post']);
      updateRecoverButton();
      closeRecoverHistoryMenu();
      showToast('Cleared cached draft history', 'info');
    });
  }

  document.addEventListener('click', (e) => {
    if (isRecoverHistoryMenuOpen() && recoverSplitGroup && !recoverSplitGroup.contains(e.target)) {
      closeRecoverHistoryMenu();
    }
  });

  window.addEventListener('resize', () => {
    if (isRecoverHistoryMenuOpen()) {
      positionRecoverHistoryMenu();
    }
  });

  function updateSegmentButtons(target) {
    segmentBtns.forEach((b) => {
      const isActive = b.dataset.target === target;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-checked', isActive.toString());
    });
  }

  // Target Field Selector
  segmentBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTargetField(btn.dataset.target);
    });
  });

  function switchTargetField(newTarget) {
    if (newTarget === currentTargetField) return;

    const draft = getTicketDraft(currentTicketId);

    // 1. Save current editor state into the old field's draft for this ticket
    draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
    draft.activeField = newTarget;
    draft.lastUpdated = Date.now();
    saveDraftsDebounced();

    // 2. Switch target field
    currentTargetField = newTarget;
    updateSegmentButtons(currentTargetField);

    // 3. Query ServiceNow for the new field's actual current content on this ticket
    pullFieldFromActiveTab(newTarget, (ticketData) => {
      let needsForwardPush = false;
      if (ticketData && ticketData.hasContent) {
        const incomingNorm = normalizeIncomingHtml(ticketData.html);
        archiveDisplacedDraftIfDifferent(currentTicketId, newTarget, draft[newTarget], incomingNorm);
        draft[newTarget] = incomingNorm;
      } else if (lastPost && lastPost.ticketId === currentTicketId && lastPost.field === newTarget && draft[newTarget] === lastPost.html) {
        draft[newTarget] = '';
      } else if (draft[newTarget]) {
        draft[newTarget] = normalizeIncomingHtml(draft[newTarget]);
        if (ticketData && !ticketData.hasContent && draft[newTarget]) {
          needsForwardPush = true;
        }
      }
      isInternalSync = true;
      editor.innerHTML = draft[newTarget] || '<p><br></p>';
      updateStats();
      setTimeout(() => {
        isInternalSync = false;
        if (needsForwardPush) {
          pushToServiceNowImmediate();
        }
      }, 80);
    });
  }

  // ==========================================================================
  // URL Self-Link Auto-Conversion (Discrete Ctrl+Z Undo Step)
  // ==========================================================================

  const AUTO_URL_GLOBAL_RE = /https?:\/\/[^\s<>"]+/gi;
  const AUTO_URL_TRAILING_RE = /(https?:\/\/[^\s<>"]+)$/i;

  function trimTrailingUrlPunctuation(rawUrl) {
    if (!rawUrl) return '';
    let url = rawUrl;
    while (url.length > 0) {
      const last = url[url.length - 1];
      if (/[.,;:!?]/.test(last)) {
        url = url.slice(0, -1);
        continue;
      }
      if (last === ')') {
        const opens = (url.match(/\(/g) || []).length;
        const closes = (url.match(/\)/g) || []).length;
        if (closes > opens) {
          url = url.slice(0, -1);
          continue;
        }
      }
      if (last === ']') {
        const opens = (url.match(/\[/g) || []).length;
        const closes = (url.match(/\]/g) || []).length;
        if (closes > opens) {
          url = url.slice(0, -1);
          continue;
        }
      }
      break;
    }
    // Require a non-empty host character after scheme://
    return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(url) ? url : '';
  }

  function isInsideExcludedLinkContext(node, rootEl) {
    if (!node) return true;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el || (rootEl && !rootEl.contains(el) && el !== rootEl)) return true;
    const hit = el.closest('a, code, pre');
    return Boolean(hit && (!rootEl || rootEl.contains(hit)));
  }

  function getBlockCaretSnapshot(rootEl) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!rootEl.contains(range.endContainer) && range.endContainer !== rootEl) return null;
    const startEl = range.endContainer.nodeType === Node.ELEMENT_NODE
      ? range.endContainer
      : range.endContainer.parentElement;
    const blockEl = (startEl && startEl.closest('p, li, h2, h3, h4, blockquote, td, th, div')) || rootEl;
    const measure = document.createRange();
    measure.selectNodeContents(blockEl);
    measure.setEnd(range.endContainer, range.endOffset);
    return {
      blockEl,
      charOffset: measure.toString().length
    };
  }

  function restoreBlockCaretSnapshot(snapshot) {
    if (!snapshot || !snapshot.blockEl || !snapshot.blockEl.isConnected) return;
    const sel = window.getSelection();
    if (!sel) return;
    const walker = document.createTreeWalker(snapshot.blockEl, NodeFilter.SHOW_TEXT, null);
    let remaining = snapshot.charOffset;
    let node = walker.nextNode();
    let lastText = null;

    while (node) {
      lastText = node;
      const len = node.nodeValue.length;
      if (remaining <= len) {
        const range = document.createRange();
        const anchorAncestor = node.parentElement && node.parentElement.closest('a');
        if (remaining === len && anchorAncestor && snapshot.blockEl.contains(anchorAncestor) && anchorAncestor.lastChild === node) {
          range.setStartAfter(anchorAncestor);
        } else {
          range.setStart(node, remaining);
        }
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
      remaining -= len;
      node = walker.nextNode();
    }

    const fallback = document.createRange();
    if (lastText) {
      const anchorAncestor = lastText.parentElement && lastText.parentElement.closest('a');
      if (anchorAncestor && snapshot.blockEl.contains(anchorAncestor)) {
        fallback.setStartAfter(anchorAncestor);
      } else {
        fallback.setStart(lastText, lastText.nodeValue.length);
      }
    } else {
      fallback.selectNodeContents(snapshot.blockEl);
    }
    fallback.collapse(false);
    sel.removeAllRanges();
    sel.addRange(fallback);
  }

  function syncEditorStateAfterAutoLink() {
    updateStats();
    const isEmpty = isContentEmpty(editor);
    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = isEmpty ? '' : editor.innerHTML;
    draft.lastUpdated = Date.now();
    saveDraftsDebounced();
    pushToServiceNowDebounced();
  }

  function scheduleTypedUrlAutoLinkOnSpace() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    if (isInsideExcludedLinkContext(node, editor)) return;

    const cursorOffset = range.startOffset;
    if (cursorOffset < 2) return;
    const beforeSpace = node.nodeValue.slice(0, cursorOffset - 1);
    const match = beforeSpace.match(AUTO_URL_TRAILING_RE);
    if (!match) return;

    const rawToken = match[1];
    const cleanUrl = trimTrailingUrlPunctuation(rawToken);
    if (!cleanUrl) return;

    const urlStart = beforeSpace.length - rawToken.length;
    const urlEnd = urlStart + cleanUrl.length;

    // Defer to next macrotask so CreateLink lands as a discrete step on Chromium's UndoStack
    setTimeout(() => {
      if (!node.isConnected || isInsideExcludedLinkContext(node, editor)) return;
      if (node.nodeValue.slice(urlStart, urlEnd) !== cleanUrl) return;

      const caretSnap = getBlockCaretSnapshot(editor);
      const linkRange = document.createRange();
      linkRange.setStart(node, urlStart);
      linkRange.setEnd(node, urlEnd);

      const activeSel = window.getSelection();
      if (!activeSel) return;
      activeSel.removeAllRanges();
      activeSel.addRange(linkRange);
      document.execCommand('createLink', false, cleanUrl);

      restoreBlockCaretSnapshot(caretSnap);
      syncEditorStateAfterAutoLink();
    }, 0);
  }

  function findLastTextNodeIn(el) {
    if (!el) return null;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    let last = null;
    let cur = walker.nextNode();
    while (cur) {
      if (cur.nodeValue && cur.nodeValue.trim().length > 0) {
        last = cur;
      }
      cur = walker.nextNode();
    }
    return last;
  }

  function scheduleTypedUrlAutoLinkOnEnter(inputType) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);

    let candidateTextNode = null;
    if (inputType === 'insertLineBreak') {
      const container = range.startContainer;
      if (container.nodeType === Node.ELEMENT_NODE && range.startOffset > 0) {
        const beforeNode = container.childNodes[range.startOffset - 1];
        const prev = (beforeNode && beforeNode.nodeName === 'BR') ? beforeNode.previousSibling : beforeNode;
        if (prev && prev.nodeType === Node.TEXT_NODE) {
          candidateTextNode = prev;
        }
      } else if (container.nodeType === Node.TEXT_NODE && container.previousSibling && container.previousSibling.nodeName === 'BR') {
        const prev = container.previousSibling.previousSibling;
        if (prev && prev.nodeType === Node.TEXT_NODE) {
          candidateTextNode = prev;
        }
      }
    } else {
      const curEl = range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer
        : range.startContainer.parentElement;
      const curBlock = curEl && curEl.closest('p, li, div, h2, h3, h4, blockquote');
      const prevBlock = (curBlock && editor.contains(curBlock)) ? curBlock.previousElementSibling : null;
      candidateTextNode = findLastTextNodeIn(prevBlock);
    }

    if (!candidateTextNode || isInsideExcludedLinkContext(candidateTextNode, editor)) return;
    const trimmedRight = candidateTextNode.nodeValue.replace(/[\s\u00a0]+$/, '');
    const match = trimmedRight.match(AUTO_URL_TRAILING_RE);
    if (!match) return;

    const rawToken = match[1];
    const cleanUrl = trimTrailingUrlPunctuation(rawToken);
    if (!cleanUrl) return;

    const urlStart = trimmedRight.length - rawToken.length;
    const urlEnd = urlStart + cleanUrl.length;

    setTimeout(() => {
      if (!candidateTextNode.isConnected || isInsideExcludedLinkContext(candidateTextNode, editor)) return;
      if (candidateTextNode.nodeValue.slice(urlStart, urlEnd) !== cleanUrl) return;

      const activeSel = window.getSelection();
      if (!activeSel || activeSel.rangeCount === 0) return;
      const savedCaretRange = activeSel.getRangeAt(0).cloneRange();

      const linkRange = document.createRange();
      linkRange.setStart(candidateTextNode, urlStart);
      linkRange.setEnd(candidateTextNode, urlEnd);
      activeSel.removeAllRanges();
      activeSel.addRange(linkRange);
      document.execCommand('createLink', false, cleanUrl);

      if (savedCaretRange.startContainer && savedCaretRange.startContainer.isConnected) {
        activeSel.removeAllRanges();
        activeSel.addRange(savedCaretRange);
      }
      syncEditorStateAfterAutoLink();
    }, 0);
  }

  // Editor Input & Live Forward-Sync
  editor.addEventListener('input', (e) => {
    // 1. If user typed a root text node, ensure it is formatted as a semantic <p>
    if (editor.firstChild && editor.firstChild.nodeType === 3 && editor.firstChild.textContent.trim() !== '') {
      document.execCommand('formatBlock', false, 'p');
    }

    // 2. Markdown list auto-conversion & typed URL auto-link on space
    if (e.inputType === 'insertText' && (e.data === ' ' || e.data === '\u00a0')) {
      let convertedToList = false;
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const node = range.startContainer;
        if (node && node.nodeType === Node.TEXT_NODE) {
          const blockParent = node.parentElement ? node.parentElement.closest('p, div') : null;
          if (blockParent && blockParent.firstChild === node) {
            const beforeCursor = node.textContent.substring(0, range.startOffset);
            if (/^\s*1\.[\s\u00a0]$/.test(beforeCursor)) {
              node.textContent = node.textContent.substring(range.startOffset);
              document.execCommand('insertOrderedList', false, null);
              convertedToList = true;
            } else if (/^\s*([*-])[\s\u00a0]$/.test(beforeCursor)) {
              node.textContent = node.textContent.substring(range.startOffset);
              document.execCommand('insertUnorderedList', false, null);
              convertedToList = true;
            }
          }
        }
      }
      if (!convertedToList) {
        scheduleTypedUrlAutoLinkOnSpace();
      }
    } else if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
      scheduleTypedUrlAutoLinkOnEnter(e.inputType);
    }

    updateStats();
    const isEmpty = isContentEmpty(editor);
    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = isEmpty ? '' : editor.innerHTML;
    draft.lastUpdated = Date.now();
    saveDraftsDebounced();
    pushToServiceNowDebounced();
  });

  let saveTimeout = null;
  function saveDraftsDebounced() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
      pruneTicketDrafts();
      chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
    }, 300);
  }

  // Real-time live forward sync (pSNo -> ServiceNow textarea) with Nuanced Sanitization & Ticket Safety Lock
  let pushTimeout = null;

  function pushToServiceNowImmediate() {
    clearTimeout(pushTimeout);
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const targetTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
      if (!targetTab || !targetTab.id) return;

      const exportRes = isContentEmpty(editor)
        ? { html: '', healed: false, diff: null }
        : globalThis.SnowcowHtml.sanitizeAndBalanceExportHtml(editor.innerHTML);

      chrome.tabs.sendMessage(targetTab.id, {
        action: 'SYNC_FIELD_VALUE',
        expectedTicketId: currentTicketId,
        targetField: currentTargetField,
        html: exportRes.html,
        healedDiff: exportRes.diff,
        expandCode: isExpandCodeEnabled
      }, () => {});
    });
  }

  function pushToServiceNowDebounced() {
    if (isInternalSync) return;
    clearTimeout(pushTimeout);
    pushTimeout = setTimeout(pushToServiceNowImmediate, 250);
  }

  // Pull a single field from ServiceNow
  function pullFieldFromActiveTab(targetField, callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const targetTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
      if (!targetTab || !targetTab.id) {
        if (callback) callback(null);
        return;
      }

      chrome.tabs.sendMessage(targetTab.id, {
        action: 'GET_FIELD_CONTENT',
        targetField: targetField
      }, (response) => {
        if (response && response.success && response.data) {
          if (callback) callback(response.data);
        } else {
          if (callback) callback(null);
        }
      });
    });
  }

  function archiveDisplacedDraftIfDifferent(ticketId, fieldName, existingHtml, incomingNormalizedHtml) {
    if (!existingHtml || isContentEmpty(existingHtml)) return;
    const normExisting = (normalizeIncomingHtml(existingHtml) || existingHtml).trim();
    const normIncoming = (incomingNormalizedHtml || '').trim();
    if (normExisting && normExisting !== normIncoming) {
      pushToPostHistory({
        ticketId: ticketId || currentTicketId,
        field: fieldName,
        html: normExisting,
        reason: 'Archived'
      });
    }
  }

  // Pull both fields from ServiceNow for the active ticket
  function pullAllFieldsFromActiveTab() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const targetTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
      if (!targetTab || !targetTab.id) return;

      chrome.tabs.sendMessage(targetTab.id, { action: 'GET_ALL_FIELDS_CONTENT' }, (response) => {
        if (response && response.success) {
          const resTicket = response.ticketId || currentTicketId;
          const draft = getTicketDraft(resTicket);
          let updated = false;

          if (response.workNotes) {
            if (response.workNotes.hasContent) {
              const incomingWn = normalizeIncomingHtml(response.workNotes.html);
              archiveDisplacedDraftIfDifferent(resTicket, 'work_notes', draft.work_notes, incomingWn);
              draft.work_notes = incomingWn;
              updated = true;
            } else if (lastPost && lastPost.ticketId === resTicket && lastPost.field === 'work_notes' && draft.work_notes === lastPost.html) {
              draft.work_notes = '';
              updated = true;
            }
          }
          if (response.comments) {
            if (response.comments.hasContent) {
              const incomingCm = normalizeIncomingHtml(response.comments.html);
              archiveDisplacedDraftIfDifferent(resTicket, 'comments', draft.comments, incomingCm);
              draft.comments = incomingCm;
              updated = true;
            } else if (lastPost && lastPost.ticketId === resTicket && lastPost.field === 'comments' && draft.comments === lastPost.html) {
              draft.comments = '';
              updated = true;
            }
          }

          if (updated) {
            draft.lastUpdated = Date.now();
            chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

            if (resTicket === currentTicketId) {
              isInternalSync = true;
              editor.innerHTML = draft[currentTargetField] || '<p><br></p>';
              updateStats();
              setTimeout(() => { isInternalSync = false; }, 80);
            }
          }
        }
      });
    });
  }

  // Swap Fields on Ticket and Editor
  if (btnSwapFields) {
    btnSwapFields.addEventListener('click', () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const targetTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
        if (!targetTab || !targetTab.id) {
          showToast('ServiceNow tab not active', 'error');
          return;
        }

        chrome.tabs.sendMessage(targetTab.id, {
          action: 'SWAP_FIELDS',
          expectedTicketId: currentTicketId
        }, (response) => {
          if (response && response.success) {
            const draft = getTicketDraft(currentTicketId);
            draft.work_notes = response.workNotes ? normalizeIncomingHtml(response.workNotes.html) : '';
            draft.comments = response.comments ? normalizeIncomingHtml(response.comments.html) : '';
            draft.lastUpdated = Date.now();
            chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

            isInternalSync = true;
            editor.innerHTML = draft[currentTargetField] || '<p><br></p>';
            updateStats();
            setTimeout(() => { isInternalSync = false; }, 80);

            showToast('Swapped Work Notes ⇄ Comments in place', 'success');
          }
        });
      });
    });
  }

  // Copy Work Notes to Comments
  if (btnCopyWnToCm) {
    btnCopyWnToCm.addEventListener('click', () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const targetTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
        if (!targetTab || !targetTab.id) {
          showToast('ServiceNow tab not active', 'error');
          return;
        }

        const sourceVal = isContentEmpty(editor) ? '' : sanitizeOutputHtml(editor.innerHTML);
        chrome.tabs.sendMessage(targetTab.id, {
          action: 'COPY_FIELD',
          expectedTicketId: currentTicketId,
          source: 'work_notes',
          target: 'comments',
          fallbackValue: sourceVal
        }, (response) => {
          if (response && response.success) {
            const draft = getTicketDraft(currentTicketId);
            draft.comments = response.comments ? normalizeIncomingHtml(response.comments.html) : normalizeIncomingHtml(sourceVal);
            draft.lastUpdated = Date.now();
            chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

            if (currentTargetField === 'comments') {
              isInternalSync = true;
              editor.innerHTML = draft.comments || '<p><br></p>';
              updateStats();
              setTimeout(() => { isInternalSync = false; }, 80);
            }
            showToast('Copied Work Notes ➔ Comments', 'success');
          }
        });
      });
    });
  }

  // Copy Comments to Work Notes
  if (btnCopyCmToWn) {
    btnCopyCmToWn.addEventListener('click', () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const targetTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
        if (!targetTab || !targetTab.id) {
          showToast('ServiceNow tab not active', 'error');
          return;
        }

        const sourceVal = isContentEmpty(editor) ? '' : sanitizeOutputHtml(editor.innerHTML);
        chrome.tabs.sendMessage(targetTab.id, {
          action: 'COPY_FIELD',
          expectedTicketId: currentTicketId,
          source: 'comments',
          target: 'work_notes',
          fallbackValue: sourceVal
        }, (response) => {
          if (response && response.success) {
            const draft = getTicketDraft(currentTicketId);
            draft.work_notes = response.workNotes ? normalizeIncomingHtml(response.workNotes.html) : normalizeIncomingHtml(sourceVal);
            draft.lastUpdated = Date.now();
            chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

            if (currentTargetField === 'work_notes') {
              isInternalSync = true;
              editor.innerHTML = draft.work_notes || '<p><br></p>';
              updateStats();
              setTimeout(() => { isInternalSync = false; }, 80);
            }
            showToast('Copied Comments ➔ Work Notes', 'success');
          }
        });
      });
    });
  }

  function updateStats() {
    const text = editor.innerText.trim();
    const chars = text.length;
    const words = text ? text.split(/\s+/).length : 0;
    statWords.textContent = `${words} word${words === 1 ? '' : 's'}`;
    statChars.textContent = `${chars} char${chars === 1 ? '' : 's'}`;
  }

  // Inline <code> & <pre> Block Helpers
  function escapeHtmlForExec(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function findActiveBlockTagInContainer(container, tagName) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const node = sel.anchorNode;
    if (!node) return null;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el || !container.contains(el)) return null;
    const hit = el.closest(tagName);
    return (hit && container.contains(hit)) ? hit : null;
  }

  function toggleInlineCodeInContainer(container) {
    if (!container) return;
    container.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer) && range.commonAncestorContainer !== container) return;

    const anchorEl = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
    const existingCode = anchorEl && anchorEl.closest('code');
    if (existingCode && container.contains(existingCode) && !existingCode.closest('pre')) {
      const unwrapRange = document.createRange();
      unwrapRange.selectNode(existingCode);
      sel.removeAllRanges();
      sel.addRange(unwrapRange);
      document.execCommand('insertText', false, existingCode.textContent || '');
      return;
    }

    if (range.collapsed) {
      document.execCommand('insertHTML', false, '<code>&#8203;</code>');
    } else {
      const selectedText = range.toString();
      document.execCommand('insertHTML', false, `<code>${escapeHtmlForExec(selectedText)}</code>`);
    }
  }

  function bindPreBlockEnterBehavior(container, onAfterMutate) {
    if (!container) return;
    container.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      const preEl = findActiveBlockTagInContainer(container, 'pre');
      if (!preEl) return;

      e.preventDefault();
      if (e.shiftKey) {
        // Shift+Enter exits <pre> cleanly into a fresh <p> below
        const nextP = document.createElement('p');
        nextP.innerHTML = '<br>';
        preEl.insertAdjacentElement('afterend', nextP);
        const range = document.createRange();
        range.setStart(nextP, 0);
        range.collapse(true);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } else {
        // Plain Enter inserts a line break inside the existing <pre> block
        document.execCommand('insertLineBreak', false, null);
      }
      if (typeof onAfterMutate === 'function') onAfterMutate();
    });
  }

  bindPreBlockEnterBehavior(editor, () => {
    updateStats();
    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
    draft.lastUpdated = Date.now();
    saveDraftsDebounced();
    pushToServiceNowDebounced();
  });

  if (btnInlineCode) {
    btnInlineCode.addEventListener('click', (e) => {
      e.preventDefault();
      toggleInlineCodeInContainer(editor);
      editor.focus();
      updateStats();
      const draft = getTicketDraft(currentTicketId);
      draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
      draft.lastUpdated = Date.now();
      saveDraftsDebounced();
      pushToServiceNowDebounced();
    });
  }

  // Toolbar Commands
  document.querySelectorAll('.tool-btn[data-command]').forEach((button) => {
    button.addEventListener('click', (e) => {
      e.preventDefault();
      const command = button.dataset.command;
      const val = button.dataset.val || null;

      if (command === 'createLink') {
        const url = prompt('Enter link URL (https://...):');
        if (url) {
          document.execCommand(command, false, url);
        }
      } else if (command === 'formatBlock' && val) {
        if ((val === 'pre' || val === 'blockquote') && findActiveBlockTagInContainer(editor, val)) {
          document.execCommand(command, false, '<p>');
        } else {
          document.execCommand(command, false, `<${val}>`);
        }
      } else if (command === 'insertHorizontalRule') {
        document.execCommand('insertHorizontalRule', false, null);
      } else {
        document.execCommand(command, false, val);
      }
      editor.focus();
      updateStats();
      const draft = getTicketDraft(currentTicketId);
      draft[currentTargetField] = editor.innerHTML;
      draft.lastUpdated = Date.now();
      saveDraftsDebounced();
      pushToServiceNowDebounced();
    });
  });

  // ==========================================================================
  // Interactive Table Builder (6×6 Grid Picker) & Contextual Row/Col Controls
  // ==========================================================================

  const TABLE_GRID_MAX_ROWS = 6;
  const TABLE_GRID_MAX_COLS = 6;
  let pickerHoverRows = 3;
  let pickerHoverCols = 3;
  let savedTableInsertRange = null;
  let activeTableState = null;

  function isTableGridPopoverOpen() {
    return Boolean(tableGridPopover && !tableGridPopover.classList.contains('hidden'));
  }

  function positionTableGridPopover() {
    if (!tableGridPopover || !btnInsertTable) return;
    const rect = btnInsertTable.getBoundingClientRect();
    const popWidth = 176;
    const clampedLeft = Math.max(8, Math.min(rect.left, window.innerWidth - popWidth - 8));
    tableGridPopover.style.left = `${Math.round(clampedLeft)}px`;
    tableGridPopover.style.top = `${Math.round(rect.bottom + 6)}px`;
  }

  function updateTablePickerHighlight(rows, cols) {
    pickerHoverRows = rows;
    pickerHoverCols = cols;
    const withHdr = chkTablePickerHeader ? chkTablePickerHeader.checked : true;
    if (tablePickerLabel) {
      tablePickerLabel.textContent = `${rows} × ${cols} Table`;
    }
    if (!tablePickerGrid) return;
    const cells = tablePickerGrid.querySelectorAll('.table-grid-cell');
    cells.forEach((cell) => {
      const r = Number(cell.dataset.row);
      const c = Number(cell.dataset.col);
      const active = r <= rows && c <= cols;
      cell.classList.toggle('highlighted', active);
      cell.classList.toggle('header-row', withHdr && r === 1);
    });
  }

  function initTablePickerGrid() {
    if (!tablePickerGrid) return;
    tablePickerGrid.innerHTML = '';
    for (let r = 1; r <= TABLE_GRID_MAX_ROWS; r++) {
      for (let c = 1; c <= TABLE_GRID_MAX_COLS; c++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'table-grid-cell';
        btn.dataset.row = String(r);
        btn.dataset.col = String(c);
        btn.title = `Insert ${r} × ${c} table`;
        btn.addEventListener('mouseenter', () => updateTablePickerHighlight(r, c));
        btn.addEventListener('focus', () => updateTablePickerHighlight(r, c));
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          insertCustomTableIntoEditor(r, c, chkTablePickerHeader ? chkTablePickerHeader.checked : true);
        });
        tablePickerGrid.appendChild(btn);
      }
    }
    updateTablePickerHighlight(3, 3);
  }

  function openTableGridPopover() {
    if (!tableGridPopover) return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
      savedTableInsertRange = sel.getRangeAt(0).cloneRange();
    } else {
      savedTableInsertRange = null;
    }
    updateTablePickerHighlight(3, 3);
    tableGridPopover.classList.remove('hidden');
    positionTableGridPopover();
    if (btnInsertTable) {
      btnInsertTable.classList.add('active');
      btnInsertTable.setAttribute('aria-expanded', 'true');
    }
  }

  function closeTableGridPopover() {
    if (tableGridPopover) tableGridPopover.classList.add('hidden');
    if (btnInsertTable) {
      btnInsertTable.classList.remove('active');
      btnInsertTable.setAttribute('aria-expanded', 'false');
    }
  }

  function focusTableCellAt(tableEl, targetRowIdx, targetColIdx) {
    if (!tableEl || !tableEl.isConnected) return;
    const rows = SnowcowTableOps.getDirectRows(tableEl);
    if (rows.length === 0) return;
    const rIdx = Math.max(0, Math.min(rows.length - 1, targetRowIdx));
    const cells = SnowcowTableOps.getRowCells(rows[rIdx]);
    if (cells.length === 0) return;
    const cIdx = Math.max(0, Math.min(cells.length - 1, targetColIdx));
    const cell = cells[cIdx];

    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(cell);
    // Collapse at start if empty placeholder <br>, else at end of existing cell text
    const isEmptyCell = (cell.textContent || '').trim() === '' && !cell.querySelector('img');
    range.collapse(isEmptyCell);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    updateTableContextBar();
  }

  function syncEditorAfterTableEdit() {
    updateStats();
    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
    draft.lastUpdated = Date.now();
    saveDraftsDebounced();
    pushToServiceNowDebounced();
  }

  function insertCustomTableIntoEditor(rows, cols, withHeader) {
    closeTableGridPopover();
    editor.focus();
    const sel = window.getSelection();
    if (savedTableInsertRange && sel && savedTableInsertRange.startContainer.isConnected && editor.contains(savedTableInsertRange.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedTableInsertRange);
    }

    const tableHtml = SnowcowTableOps.buildTableHtml(rows, cols, withHeader, 'data-snowcow-new="1"') + '<p><br></p>';
    document.execCommand('insertHTML', false, tableHtml);

    const inserted = editor.querySelector('table[data-snowcow-new="1"]');
    if (inserted) {
      inserted.removeAttribute('data-snowcow-new');
      focusTableCellAt(inserted, 0, 0);
    }
    syncEditorAfterTableEdit();
  }

  function detectActiveEditorTableState() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const node = sel.anchorNode;
    if (!node) return null;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el || !editor.contains(el)) return null;
    const cell = el.closest('td, th');
    if (!cell || !editor.contains(cell)) return null;
    const table = cell.closest('table');
    if (!table || !editor.contains(table)) return null;

    const rows = SnowcowTableOps.getDirectRows(table);
    const tr = cell.parentElement;
    const rowIdx = Math.max(0, rows.indexOf(tr));
    const cells = SnowcowTableOps.getRowCells(tr);
    const colIdx = Math.max(0, cells.indexOf(cell));
    return { table, cell, rowIdx, colIdx };
  }

  function updateTableContextBar() {
    if (!tableContextBar) return;
    const detected = detectActiveEditorTableState();
    if (detected) {
      activeTableState = detected;
      if (tableCtxBadge) {
        tableCtxBadge.textContent = `⊞ R${detected.rowIdx + 1}·C${detected.colIdx + 1}`;
      }
      if (btnTableToggleHdr) {
        const hasHdr = SnowcowTableOps.hasHeaderRow(detected.table);
        btnTableToggleHdr.classList.toggle('active', hasHdr);
      }
      tableContextBar.classList.remove('hidden');
    } else {
      activeTableState = null;
      tableContextBar.classList.add('hidden');
    }
  }

  function performTableAction(action, opts = {}) {
    const state = detectActiveEditorTableState() || activeTableState;
    if (!state || !state.table || !state.table.isConnected || !editor.contains(state.table)) {
      updateTableContextBar();
      return;
    }

    const { table, rowIdx, colIdx } = state;
    const clone = table.cloneNode(true);
    const res = SnowcowTableOps.mutateTableStructure(clone, rowIdx, colIdx, action, document, opts);

    editor.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const tableRange = document.createRange();
    tableRange.selectNode(table);
    sel.removeAllRanges();
    sel.addRange(tableRange);

    if (res.deletedTable) {
      document.execCommand('delete', false, null);
      ensureEditorParagraph();
      activeTableState = null;
      updateTableContextBar();
      syncEditorAfterTableEdit();
      return;
    }

    clone.setAttribute('data-snowcow-mutated', '1');
    const replaced = document.execCommand('insertHTML', false, clone.outerHTML);
    let liveTable = editor.querySelector('table[data-snowcow-mutated="1"]');
    if (!replaced && !liveTable && table.isConnected) {
      table.replaceWith(clone);
      liveTable = clone;
    }
    if (liveTable) {
      liveTable.removeAttribute('data-snowcow-mutated');
      focusTableCellAt(liveTable, res.targetRow, res.targetCol);
    } else {
      updateTableContextBar();
    }
    syncEditorAfterTableEdit();
  }

  initTablePickerGrid();

  if (chkTablePickerHeader) {
    chkTablePickerHeader.addEventListener('change', () => {
      updateTablePickerHighlight(pickerHoverRows, pickerHoverCols);
    });
  }

  if (btnInsertTable) {
    btnInsertTable.addEventListener('mousedown', (e) => {
      // Preserve current editor caret selection before opening popover
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
        savedTableInsertRange = sel.getRangeAt(0).cloneRange();
      }
      e.preventDefault();
    });
    btnInsertTable.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isTableGridPopoverOpen()) {
        closeTableGridPopover();
      } else {
        openTableGridPopover();
      }
    });
  }

  if (tableContextBar) {
    tableContextBar.addEventListener('mousedown', (e) => {
      // Keep selection anchored inside the active table cell
      e.preventDefault();
    });
    tableContextBar.querySelectorAll('[data-table-action]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        performTableAction(btn.dataset.tableAction);
      });
    });
  }

  // Tab / Shift+Tab cell navigation inside tables (Tab on last cell appends a new row)
  editor.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    const state = detectActiveEditorTableState();
    if (!state) return;

    e.preventDefault();
    const rows = SnowcowTableOps.getDirectRows(state.table);
    const orderedCells = [];
    rows.forEach((r, rIdx) => {
      SnowcowTableOps.getRowCells(r).forEach((c, cIdx) => {
        orderedCells.push({ cell: c, rIdx, cIdx });
      });
    });
    const curFlatIdx = orderedCells.findIndex(item => item.cell === state.cell);
    if (curFlatIdx === -1) return;

    if (!e.shiftKey) {
      if (curFlatIdx < orderedCells.length - 1) {
        const next = orderedCells[curFlatIdx + 1];
        focusTableCellAt(state.table, next.rIdx, next.cIdx);
      } else {
        performTableAction('row-below', { focusFirstCol: true });
      }
    } else if (curFlatIdx > 0) {
      const prev = orderedCells[curFlatIdx - 1];
      focusTableCellAt(state.table, prev.rIdx, prev.cIdx);
    }
  });

  document.addEventListener('selectionchange', () => {
    updateTableContextBar();
  });

  editor.addEventListener('input', () => {
    updateTableContextBar();
  });

  document.addEventListener('click', (e) => {
    if (isTableGridPopoverOpen() && tablePickerWrap && !tablePickerWrap.contains(e.target)) {
      closeTableGridPopover();
    }
  });

  window.addEventListener('resize', () => {
    if (isTableGridPopoverOpen()) {
      positionTableGridPopover();
    }
  });

  // ==========================================================================
  // minP Image Studio & 10-Slot Gallery Controller
  // ==========================================================================

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  function dataURLToBytes(dataUrl) {
    if (!dataUrl) return 0;
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return 0;
    const base64 = dataUrl.substring(commaIdx + 1);
    return Math.round((base64.length * 0.75) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0));
  }

  function updateGalleryBadgeAndStats() {
    let count = 0;
    for (let i = 1; i <= 10; i++) {
      if (gallerySlots && gallerySlots[i]) count++;
    }
    if (galleryCountBadge) galleryCountBadge.textContent = `(${count}/10)`;
    if (galleryUsageSummary) galleryUsageSummary.textContent = `${count} of 10 slots used`;
  }

  function openImageModal(initialTab = 'compressor', targetImg = null) {
    // Preserve current editor selection range if inside editor
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
      savedEditorRange = sel.getRangeAt(0).cloneRange();
    } else {
      savedEditorRange = null;
    }

    if (modalImageSuper) modalImageSuper.classList.remove('hidden');

    // Detect images in editor
    syncEditorImagesList(targetImg);

    switchImageModalTab(initialTab);
  }

  function closeImageModal() {
    stopCropping();
    if (modalImageSuper) modalImageSuper.classList.add('hidden');
  }

  function switchImageModalTab(tab) {
    if (tab === 'compressor') {
      if (tabBtnCompressor) tabBtnCompressor.classList.add('active');
      if (tabBtnGallery) tabBtnGallery.classList.remove('active');
      if (viewCompressor) viewCompressor.classList.remove('hidden');
      if (viewGallery) viewGallery.classList.add('hidden');
    } else if (tab === 'gallery') {
      if (tabBtnGallery) tabBtnGallery.classList.add('active');
      if (tabBtnCompressor) tabBtnCompressor.classList.remove('active');
      if (viewGallery) viewGallery.classList.remove('hidden');
      if (viewCompressor) viewCompressor.classList.add('hidden');
      renderGalleryGrid();
    }
  }

  // Sync / detect images in live editor
  function syncEditorImagesList(targetImgElement = null) {
    editorImagesList = Array.from(editor.querySelectorAll('img'));
    if (editorImagesList.length === 0) {
      if (editorImagesBar) editorImagesBar.classList.add('hidden');
      if (btnImageDeleteEditor) btnImageDeleteEditor.classList.add('hidden');
      modalImageMode = 'new';
      if (btnImageInsert) btnImageInsert.textContent = 'Insert Image';
      targetEditorImage = null;
      currentEditorImageIndex = -1;
      return;
    }

    if (editorImagesBar) editorImagesBar.classList.remove('hidden');

    if (targetImgElement && editorImagesList.includes(targetImgElement)) {
      currentEditorImageIndex = editorImagesList.indexOf(targetImgElement);
    } else if (currentEditorImageIndex < 0 || currentEditorImageIndex >= editorImagesList.length) {
      currentEditorImageIndex = 0;
    }

    loadEditorImageByIndex(currentEditorImageIndex);
  }

  function loadEditorImageByIndex(idx) {
    if (idx < 0 || idx >= editorImagesList.length) return;
    currentEditorImageIndex = idx;
    targetEditorImage = editorImagesList[idx];
    modalImageMode = 'edit-editor';

    // Update navigation indicator & buttons
    if (editorNavIndicator) {
      editorNavIndicator.textContent = `Image ${idx + 1} of ${editorImagesList.length}`;
    }
    if (btnEditorPrevImg) btnEditorPrevImg.disabled = (idx === 0);
    if (btnEditorNextImg) btnEditorNextImg.disabled = (idx === editorImagesList.length - 1);
    if (btnImageInsert) btnImageInsert.textContent = 'Update Image';
    if (btnImageDeleteEditor) btnImageDeleteEditor.classList.remove('hidden');

    // Load this image into compressor
    const src = targetEditorImage.src || '';
    const alt = targetEditorImage.alt || '';
    if (inputImageAlt) inputImageAlt.value = alt;

    loadImageFromSrc(src, alt || `Image #${idx + 1}`);
  }

  function switchToNewImageMode() {
    modalImageMode = 'new';
    targetEditorImage = null;
    currentEditorImageIndex = -1;
    if (btnImageInsert) btnImageInsert.textContent = 'Insert Image';
    if (btnImageDeleteEditor) btnImageDeleteEditor.classList.add('hidden');
    if (btnEditorPrevImg) btnEditorPrevImg.disabled = true;
    if (btnEditorNextImg) btnEditorNextImg.disabled = true;
    if (editorNavIndicator) editorNavIndicator.textContent = 'New Upload';

    // Reset staged image
    stopCropping();
    stagedImage = null;
    stagedOriginalBytes = 0;
    compressedDataUrl = '';
    if (previewCanvasImg) {
      previewCanvasImg.src = '';
      previewCanvasImg.classList.add('hidden');
    }
    if (previewEmpty) previewEmpty.classList.remove('hidden');
    if (statImgDims) statImgDims.textContent = '0 × 0 px';
    if (statImgSize) statImgSize.textContent = '0 KB';
    if (statImgSavings) statImgSavings.textContent = '0% Saved';
    if (inputImageAlt) inputImageAlt.value = '';
    if (btnImageInsert) btnImageInsert.disabled = true;
    if (btnSaveToSlot) btnSaveToSlot.disabled = true;
    if (btnStartCrop) btnStartCrop.disabled = true;
  }

  if (btnEditorPrevImg) {
    btnEditorPrevImg.addEventListener('click', () => {
      if (currentEditorImageIndex > 0) {
        loadEditorImageByIndex(currentEditorImageIndex - 1);
      }
    });
  }

  if (btnEditorNextImg) {
    btnEditorNextImg.addEventListener('click', () => {
      if (currentEditorImageIndex < editorImagesList.length - 1) {
        loadEditorImageByIndex(currentEditorImageIndex + 1);
      }
    });
  }

  if (btnNewImageMode) {
    btnNewImageMode.addEventListener('click', switchToNewImageMode);
  }

  // Delete image from editor button
  if (btnImageDeleteEditor) {
    btnImageDeleteEditor.addEventListener('click', () => {
      if (!targetEditorImage) return;
      if (confirm('Remove this image from ticket notes?')) {
        targetEditorImage.remove();
        showToast('Image removed from ticket', 'info');
        updateStats();
        const draft = getTicketDraft(currentTicketId);
        draft[currentTargetField] = editor.innerHTML;
        draft.lastUpdated = Date.now();
        chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
        pushToServiceNowDebounced();

        syncEditorImagesList();
        if (editorImagesList.length === 0) {
          closeImageModal();
        }
      }
    });
  }

  // Clicking an image in editor opens modal for it
  editor.addEventListener('click', (e) => {
    if (e.target && e.target.tagName === 'IMG') {
      e.stopPropagation();
      openImageModal('compressor', e.target);
    }
  });

  // Direct paste into editor automatically compresses with minP
  editor.addEventListener('paste', (e) => {
    const items = (e.clipboardData || window.clipboardData)?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (!blob) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            const configuredMaxDim = typeof appSettings.defaultMaxDimension === 'number'
              ? appSettings.defaultMaxDimension
              : 1200;
            const maxW = configuredMaxDim === 0
              ? img.naturalWidth
              : Math.min(configuredMaxDim, img.naturalWidth);
            const targetH = Math.max(1, Math.round((maxW / img.naturalWidth) * img.naturalHeight));
            const quality = (typeof appSettings.defaultCompressionQuality === 'number' && appSettings.defaultCompressionQuality > 0)
              ? (appSettings.defaultCompressionQuality > 1 ? appSettings.defaultCompressionQuality / 100 : appSettings.defaultCompressionQuality)
              : 0.80;
            const canvas = document.createElement('canvas');
            canvas.width = maxW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, maxW, targetH);
            let webpUrl = canvas.toDataURL('image/webp', quality);
            if (!webpUrl || !webpUrl.startsWith('data:image/webp')) {
              webpUrl = canvas.toDataURL('image/jpeg', quality);
            }

            const cleanImg = document.createElement('img');
            cleanImg.src = webpUrl;
            cleanImg.alt = 'Pasted Screenshot';
            cleanImg.style.maxWidth = '100%';
            cleanImg.style.height = 'auto';
            cleanImg.style.borderRadius = '4px';
            cleanImg.style.display = 'block';
            cleanImg.style.margin = '8px 0';

            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
              const range = sel.getRangeAt(0);
              range.deleteContents();
              range.insertNode(cleanImg);
              const pAfter = document.createElement('p');
              pAfter.innerHTML = '<br>';
              if (cleanImg.nextSibling) {
                cleanImg.parentNode.insertBefore(pAfter, cleanImg.nextSibling);
              } else {
                cleanImg.parentNode.appendChild(pAfter);
              }
              const newRange = document.createRange();
              newRange.setStart(pAfter, 0);
              newRange.collapse(true);
              sel.removeAllRanges();
              sel.addRange(newRange);
            } else {
              const p = document.createElement('p');
              p.appendChild(cleanImg);
              editor.appendChild(p);
              const pAfter = document.createElement('p');
              pAfter.innerHTML = '<br>';
              editor.appendChild(pAfter);
            }

            updateStats();
            const draft = getTicketDraft(currentTicketId);
            draft[currentTargetField] = editor.innerHTML;
            draft.lastUpdated = Date.now();
            chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
            pushToServiceNowDebounced();
            showToast('Pasted image compressed with minP and live-synced!', 'success');
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(blob);
        return;
      }
    }

    // Non-image paste:
    // 1. Snapshot existing text nodes prior to paste so Step 2 URL auto-linking only touches newly pasted text.
    // 2. If clipboard carries rich HTML (from web articles, forums, chatbots, KBs, or Office) and cursor is not
    //    inside <code>/<pre>, clean it immediately via SnowcowHtml.cleanPastedHtml + execCommand('insertHTML')
    //    (Undo step 1) so editor DOM matches [code] export 1:1 with zero hidden <form>/ad/toolbar wrappers.
    // 3. Auto-convert newly pasted bare http(s) URLs to self-links in a discrete macrotask (Undo step 2).
    const clipData = e.clipboardData || window.clipboardData;
    const clipboardHtml = clipData?.getData('text/html') || '';
    const clipboardText = clipData?.getData('text/plain') || '';

    const selBefore = window.getSelection();
    const anchorBefore = selBefore && selBefore.rangeCount > 0 ? selBefore.anchorNode : null;
    const anchorElBefore = anchorBefore
      ? (anchorBefore.nodeType === Node.ELEMENT_NODE ? anchorBefore : anchorBefore.parentElement)
      : null;
    const insideCodeOrPre = Boolean(anchorElBefore && editor.contains(anchorElBefore) && anchorElBefore.closest('code, pre'));

    const prePasteTextMap = new Map();
    if (/https?:\/\//i.test(clipboardText)) {
      const preWalker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null);
      let existingNode = preWalker.nextNode();
      while (existingNode) {
        prePasteTextMap.set(existingNode, existingNode.nodeValue);
        existingNode = preWalker.nextNode();
      }
    }

    if (insideCodeOrPre && clipboardHtml) {
      // Inside <pre>/<code>, force clean plain-text insertion so block HTML tags never break code blocks
      e.preventDefault();
      if (clipboardText) {
        document.execCommand('insertText', false, clipboardText);
      }
      updateStats();
      const draft = getTicketDraft(currentTicketId);
      draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
      draft.lastUpdated = Date.now();
      saveDraftsDebounced();
      pushToServiceNowDebounced();
      return;
    }

    if (!insideCodeOrPre && clipboardHtml && clipboardHtml.trim() && globalThis.SnowcowHtml && typeof globalThis.SnowcowHtml.cleanPastedHtml === 'function') {
      e.preventDefault();
      const cleanedPaste = globalThis.SnowcowHtml.cleanPastedHtml(clipboardHtml);
      if (cleanedPaste) {
        document.execCommand('insertHTML', false, cleanedPaste);
      } else if (clipboardText) {
        document.execCommand('insertText', false, clipboardText);
      }
      updateStats();
      const draft = getTicketDraft(currentTicketId);
      draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
      draft.lastUpdated = Date.now();
      saveDraftsDebounced();
      pushToServiceNowDebounced();
    }

    if (!/https?:\/\//i.test(clipboardText)) return;
    if (anchorBefore && isInsideExcludedLinkContext(anchorBefore, editor)) {
      return;
    }

    setTimeout(() => {
      const caretSnap = getBlockCaretSnapshot(editor);
      const targets = [];

      const postWalker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null);
      let tNode = postWalker.nextNode();
      while (tNode) {
        if (!isInsideExcludedLinkContext(tNode, editor)) {
          const val = tNode.nodeValue || '';
          if (/https?:\/\//i.test(val)) {
            let scanMin = 0;
            let scanMax = val.length;
            if (prePasteTextMap.has(tNode)) {
              const oldVal = prePasteTextMap.get(tNode);
              if (oldVal === val) {
                tNode = postWalker.nextNode();
                continue;
              }
              let prefix = 0;
              const maxPrefix = Math.min(oldVal.length, val.length);
              while (prefix < maxPrefix && oldVal[prefix] === val[prefix]) prefix++;
              let suffix = 0;
              while (
                suffix < (oldVal.length - prefix) &&
                suffix < (val.length - prefix) &&
                oldVal[oldVal.length - 1 - suffix] === val[val.length - 1 - suffix]
              ) {
                suffix++;
              }
              scanMin = prefix;
              scanMax = val.length - suffix;
            }

            if (scanMax > scanMin) {
              AUTO_URL_GLOBAL_RE.lastIndex = 0;
              let m;
              const nodeMatches = [];
              while ((m = AUTO_URL_GLOBAL_RE.exec(val)) !== null) {
                const rawMatch = m[0];
                const mStart = m.index;
                const mEnd = mStart + rawMatch.length;
                if (mEnd <= scanMin || mStart >= scanMax) continue;
                const cleanUrl = trimTrailingUrlPunctuation(rawMatch);
                if (cleanUrl) {
                  nodeMatches.push({
                    start: mStart,
                    end: mStart + cleanUrl.length,
                    url: cleanUrl
                  });
                }
              }
              if (nodeMatches.length > 0) {
                targets.push({ node: tNode, matches: nodeMatches });
              }
            }
          }
        }
        tNode = postWalker.nextNode();
      }

      if (targets.length === 0) return;

      const activeSel = window.getSelection();
      if (!activeSel) return;

      // Convert in reverse order per text node so earlier character offsets remain valid
      for (let i = targets.length - 1; i >= 0; i--) {
        const { node, matches } = targets[i];
        for (let j = matches.length - 1; j >= 0; j--) {
          if (!node.isConnected) break;
          const { start, end, url } = matches[j];
          if (node.nodeValue.slice(start, end) !== url) continue;
          const linkRange = document.createRange();
          linkRange.setStart(node, start);
          linkRange.setEnd(node, end);
          activeSel.removeAllRanges();
          activeSel.addRange(linkRange);
          document.execCommand('createLink', false, url);
        }
      }

      restoreBlockCaretSnapshot(caretSnap);
      syncEditorStateAfterAutoLink();
    }, 0);
  });

  // Open modal button
  if (btnOpenImageModal) {
    btnOpenImageModal.addEventListener('click', () => {
      openImageModal('compressor');
    });
  }

  // Close modal controls
  if (btnImageModalClose) btnImageModalClose.addEventListener('click', closeImageModal);
  if (btnImageCancel) btnImageCancel.addEventListener('click', closeImageModal);
  if (btnGalleryClose) btnGalleryClose.addEventListener('click', closeImageModal);

  if (modalImageSuper) {
    modalImageSuper.addEventListener('click', (e) => {
      if (e.target === modalImageSuper) closeImageModal();
    });
  }

  // Tab switcher
  if (tabBtnCompressor) {
    tabBtnCompressor.addEventListener('click', () => switchImageModalTab('compressor'));
  }
  if (tabBtnGallery) {
    tabBtnGallery.addEventListener('click', () => switchImageModalTab('gallery'));
  }

  // Source Mode Toggle (Local/Paste vs Online URL)
  radioSourceModes.forEach(radio => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        if (radio.value === 'local') {
          if (imageDropZone) imageDropZone.classList.remove('hidden');
          if (imageUrlZone) imageUrlZone.classList.add('hidden');
        } else {
          if (imageDropZone) imageDropZone.classList.add('hidden');
          if (imageUrlZone) imageUrlZone.classList.remove('hidden');
          if (imageUrlInput) imageUrlInput.focus();
        }
      }
    });
  });

  // Image Loading Core from Blob/File
  function loadImageFromBlobOrFile(fileOrBlob, sourceTitle = '') {
    if (!fileOrBlob || !fileOrBlob.type || !fileOrBlob.type.startsWith('image/')) {
      showToast('Selected file is not a supported image format', 'error');
      return;
    }

    stagedOriginalBytes = fileOrBlob.size || 0;
    const reader = new FileReader();
    reader.onload = (e) => {
      loadImageFromSrc(e.target.result, sourceTitle);
      showToast('Image loaded into minP engine', 'info');
    };
    reader.onerror = () => {
      showToast('Failed to read file', 'error');
    };
    reader.readAsDataURL(fileOrBlob);
  }

  // Image Loading Core from Data URL or remote URL
  function loadImageFromSrc(src, sourceTitle = '') {
    if (!src) return;
    stopCropping();
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      stagedImage = img;
      stagedOriginalBytes = src.startsWith('data:') ? dataURLToBytes(src) : 100000;
      if (sliderWidth) {
        sliderWidth.max = img.naturalWidth;
        const maxDim = typeof appSettings.defaultMaxDimension === 'number' ? appSettings.defaultMaxDimension : 1200;
        sliderWidth.value = maxDim === 0 ? img.naturalWidth : Math.min(maxDim, img.naturalWidth);
      }
      if (sliderQuality && appSettings.defaultCompressionQuality) {
        const qPct = appSettings.defaultCompressionQuality <= 1
          ? Math.round(appSettings.defaultCompressionQuality * 100)
          : Math.round(appSettings.defaultCompressionQuality);
        sliderQuality.value = qPct;
        if (labelQualityVal) labelQualityVal.textContent = qPct + '%';
      }
      if (inputImageAlt && !inputImageAlt.value.trim() && sourceTitle) {
        inputImageAlt.value = sourceTitle.replace(/\.[^/.]+$/, "");
      }
      applyCanvasCompression();
    };
    img.onerror = () => {
      showToast('Failed to decode image data', 'error');
    };
    img.src = src;
  }

  // Drag-and-Drop Dropzone
  if (imageDropZone) {
    imageDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      imageDropZone.classList.add('dragover');
    });

    imageDropZone.addEventListener('dragleave', () => {
      imageDropZone.classList.remove('dragover');
    });

    imageDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      imageDropZone.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        loadImageFromBlobOrFile(e.dataTransfer.files[0], e.dataTransfer.files[0].name);
      }
    });
  }

  // File Input Change
  if (imageFileInput) {
    imageFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        loadImageFromBlobOrFile(e.target.files[0], e.target.files[0].name);
        e.target.value = '';
      }
    });
  }

  // Paste Clipboard Button
  if (btnImagePaste) {
    btnImagePaste.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        if (navigator.clipboard && navigator.clipboard.read) {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const type = item.types.find(t => t.startsWith('image/'));
            if (type) {
              const blob = await item.getType(type);
              loadImageFromBlobOrFile(new File([blob], 'clipboard_screenshot.png', { type }), 'Clipboard Screenshot');
              return;
            }
          }
        }
        showToast('No image in clipboard. Press Ctrl+V inside panel.', 'warning');
      } catch (err) {
        console.warn('[Snowcow] Clipboard read error:', err);
        showToast('Clipboard access restricted. Press Ctrl+V inside panel to paste.', 'warning');
      }
    });
  }

  // Global Paste Sniffing when Modal is Open
  document.addEventListener('paste', (e) => {
    if (!modalImageSuper || modalImageSuper.classList.contains('hidden')) return;
    const items = (e.clipboardData || window.clipboardData)?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (blob) {
          loadImageFromBlobOrFile(blob, 'Pasted Screenshot');
          return;
        }
      }
    }
  });

  // Remote URL Fetch and Convert
  if (btnFetchUrl) {
    btnFetchUrl.addEventListener('click', async () => {
      const url = imageUrlInput ? imageUrlInput.value.trim() : '';
      if (!url) {
        showToast('Please enter an image URL', 'error');
        return;
      }
      btnFetchUrl.disabled = true;
      btnFetchUrl.textContent = 'Fetching...';
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) throw new Error('Remote URL did not return an image');
        loadImageFromBlobOrFile(blob, 'Remote Image');
        showToast('Remote image converted to WebP!', 'success');
      } catch (err) {
        console.warn('[Snowcow] Image fetch error:', err);
        showToast('Cannot convert remote image. You can click "Insert URL" to insert directly.', 'warning');
      } finally {
        btnFetchUrl.disabled = false;
        btnFetchUrl.textContent = 'Fetch & Convert';
      }
    });
  }

  // Direct URL Insert (online hotlinked image)
  if (btnDirectUrlInsert) {
    btnDirectUrlInsert.addEventListener('click', () => {
      const url = imageUrlInput ? imageUrlInput.value.trim() : '';
      if (!url) {
        showToast('Please enter an image URL', 'error');
        return;
      }
      const alt = inputImageAlt ? inputImageAlt.value.trim() : 'External Image';
      insertImageIntoEditor(url, alt);
    });
  }

  // Cropper Controls
  if (btnStartCrop) {
    btnStartCrop.addEventListener('click', () => {
      if (!previewCanvasImg || previewCanvasImg.classList.contains('hidden') || !stagedImage) {
        showToast('Load an image first before cropping', 'warning');
        return;
      }
      if (activeCropper) return;

      if (typeof Cropper === 'undefined') {
        showToast('Cropper library is loading...', 'warning');
        return;
      }

      btnStartCrop.classList.add('hidden');
      if (cropActiveActions) cropActiveActions.classList.remove('hidden');

      activeCropper = new Cropper(previewCanvasImg, {
        viewMode: 1,
        autoCropArea: 0.9,
        responsive: true,
        restore: false
      });
    });
  }

  function stopCropping() {
    if (activeCropper) {
      activeCropper.destroy();
      activeCropper = null;
    }
    if (btnStartCrop) btnStartCrop.classList.remove('hidden');
    if (cropActiveActions) cropActiveActions.classList.add('hidden');
  }

  if (btnCancelCrop) {
    btnCancelCrop.addEventListener('click', stopCropping);
  }

  if (btnApplyCrop) {
    btnApplyCrop.addEventListener('click', () => {
      if (!activeCropper) return;
      const croppedCanvas = activeCropper.getCroppedCanvas();
      stopCropping();
      if (!croppedCanvas) return;

      const newImg = new Image();
      newImg.onload = () => {
        stagedImage = newImg;
        if (sliderWidth) {
          sliderWidth.max = newImg.naturalWidth;
          sliderWidth.value = Math.min(sliderWidth.value, newImg.naturalWidth);
        }
        applyCanvasCompression();
        showToast('Crop applied!', 'success');
      };
      newImg.src = croppedCanvas.toDataURL('image/png');
    });
  }

  // Canvas Compression Pipeline
  function applyCanvasCompression() {
    if (!stagedImage) return;

    const qual = parseInt(sliderQuality.value, 10) / 100;
    if (labelQualityVal) labelQualityVal.textContent = `${sliderQuality.value}%`;

    // Highlight matching preset button if any
    presetBtns.forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.quality, 10) === parseInt(sliderQuality.value, 10));
    });

    targetWidth = parseInt(sliderWidth.value, 10);
    if (!targetWidth || isNaN(targetWidth)) targetWidth = stagedImage.naturalWidth;
    targetWidth = Math.min(targetWidth, stagedImage.naturalWidth);
    targetHeight = Math.max(1, Math.round((targetWidth / stagedImage.naturalWidth) * stagedImage.naturalHeight));

    const pct = Math.round((targetWidth / stagedImage.naturalWidth) * 100);
    if (labelWidthVal) labelWidthVal.textContent = `${targetWidth}px (${pct}%)`;

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(stagedImage, 0, 0, targetWidth, targetHeight);

    let dataUrl = canvas.toDataURL('image/webp', qual);
    // Fallback to JPEG if WebP produced an empty or unexpected format
    if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', qual);
    }

    compressedDataUrl = dataUrl;
    compressedSizeBytes = dataURLToBytes(compressedDataUrl);

    // Update Preview
    if (previewCanvasImg) {
      previewCanvasImg.src = compressedDataUrl;
      previewCanvasImg.classList.remove('hidden');
    }
    if (previewEmpty) {
      previewEmpty.classList.add('hidden');
    }

    // Update Stats
    if (statImgDims) statImgDims.textContent = `${targetWidth} × ${targetHeight} px`;
    if (statImgSize) statImgSize.textContent = formatBytes(compressedSizeBytes);
    const savings = stagedOriginalBytes > 0 ? Math.max(0, (1 - compressedSizeBytes / stagedOriginalBytes) * 100) : 0;
    if (statImgSavings) statImgSavings.textContent = `${savings.toFixed(1)}% Saved`;

    // Enable Action Buttons
    if (btnImageInsert) btnImageInsert.disabled = false;
    if (btnSaveToSlot) btnSaveToSlot.disabled = false;
    if (selectSlotTarget) selectSlotTarget.disabled = false;
    if (btnGallerySaveStaged) btnGallerySaveStaged.disabled = false;
    if (btnStartCrop) btnStartCrop.disabled = false;
  }

  // Sliders & Preset Event Listeners
  if (sliderQuality) {
    sliderQuality.addEventListener('input', applyCanvasCompression);
  }
  if (sliderWidth) {
    sliderWidth.addEventListener('input', applyCanvasCompression);
  }

  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (sliderQuality) {
        sliderQuality.value = btn.dataset.quality;
        applyCanvasCompression();
      }
    });
  });

  if (inputImageAlt) {
    inputImageAlt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !activeCropper) {
        e.preventDefault();
        if (btnImageInsert && !btnImageInsert.disabled) {
          btnImageInsert.click();
        }
      }
    });
  }

  // Direct Image Insertion / Update
  function insertImageIntoEditor(dataUrl, altText) {
    if (!dataUrl) return;

    const cleanAlt = (altText || '').replace(/"/g, '&quot;');
    const img = document.createElement('img');
    img.src = dataUrl;
    if (cleanAlt) img.alt = cleanAlt;
    img.style.maxWidth = '100%';
    img.style.height = 'auto';
    img.style.borderRadius = '4px';
    img.style.display = 'block';
    img.style.margin = '8px 0';

    editor.focus();
    let inserted = false;

    if (savedEditorRange) {
      try {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedEditorRange);
        savedEditorRange.deleteContents();
        savedEditorRange.insertNode(img);

        const pAfter = document.createElement('p');
        pAfter.innerHTML = '<br>';
        if (img.nextSibling) {
          img.parentNode.insertBefore(pAfter, img.nextSibling);
        } else {
          img.parentNode.appendChild(pAfter);
        }

        const newRange = document.createRange();
        newRange.setStart(pAfter, 0);
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);
        inserted = true;
      } catch (err) {
        console.warn('[Snowcow] Saved range insertion failed, appending to editor', err);
      }
    }

    if (!inserted) {
      const p = document.createElement('p');
      p.appendChild(img);
      editor.appendChild(p);
      const pAfter = document.createElement('p');
      pAfter.innerHTML = '<br>';
      editor.appendChild(pAfter);
    }

    closeImageModal();
    updateStats();

    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = editor.innerHTML;
    draft.lastUpdated = Date.now();
    chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
    pushToServiceNowDebounced();
    showToast('Image inserted and live-synced to ServiceNow!', 'success');
  }

  // Primary action button (Insert or Update in ticket)
  if (btnImageInsert) {
    btnImageInsert.addEventListener('click', () => {
      const alt = inputImageAlt ? inputImageAlt.value.trim() : '';

      if (modalImageMode === 'edit-editor' && targetEditorImage) {
        // Update in-place in editor
        targetEditorImage.src = compressedDataUrl;
        targetEditorImage.alt = alt;
        if (targetWidth) {
          targetEditorImage.style.width = `${targetWidth}px`;
          targetEditorImage.style.maxWidth = '100%';
          targetEditorImage.style.height = 'auto';
        }
        closeImageModal();
        updateStats();

        const draft = getTicketDraft(currentTicketId);
        draft[currentTargetField] = editor.innerHTML;
        draft.lastUpdated = Date.now();
        chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
        pushToServiceNowDebounced();
        showToast('Image updated in ticket notes and live-synced!', 'success');
      } else {
        insertImageIntoEditor(compressedDataUrl, alt);
      }
    });
  }

  // 10-Slot Gallery Engine
  function saveStagedImageToSlot(targetSlotNum) {
    if (!compressedDataUrl) {
      showToast('No compressed image ready to save', 'warning');
      return;
    }

    let slotId = parseInt(targetSlotNum, 10);
    if (isNaN(slotId) || slotId < 1 || slotId > 10) {
      slotId = 1;
      for (let i = 1; i <= 10; i++) {
        if (!gallerySlots[i]) {
          slotId = i;
          break;
        }
      }
    }

    const title = (inputImageAlt && inputImageAlt.value.trim()) || `Graphic #${slotId}`;
    gallerySlots[slotId] = {
      id: slotId,
      title: title,
      dataUrl: compressedDataUrl,
      width: targetWidth,
      height: targetHeight,
      sizeBytes: compressedSizeBytes,
      timestamp: Date.now()
    };

    chrome.storage.local.set({ snowcow_image_gallery: gallerySlots });
    updateGalleryBadgeAndStats();
    renderGalleryGrid();
    showToast(`Saved to Gallery Slot ${slotId}!`, 'success');
  }

  function deleteGallerySlot(slotId) {
    if (!gallerySlots[slotId]) return;
    delete gallerySlots[slotId];
    chrome.storage.local.set({ snowcow_image_gallery: gallerySlots });
    updateGalleryBadgeAndStats();
    renderGalleryGrid();
    showToast(`Slot ${slotId} cleared`, 'info');
  }

  function clearAllGallerySlots() {
    let hasSlots = false;
    for (let i = 1; i <= 10; i++) {
      if (gallerySlots[i]) { hasSlots = true; break; }
    }
    if (!hasSlots) {
      showToast('Gallery is already empty', 'info');
      return;
    }
    if (confirm('Clear all stored images from the 10-slot gallery?')) {
      gallerySlots = {};
      chrome.storage.local.set({ snowcow_image_gallery: gallerySlots });
      updateGalleryBadgeAndStats();
      renderGalleryGrid();
      showToast('All gallery slots cleared', 'info');
    }
  }

  function renderGalleryGrid() {
    if (!galleryGrid) return;
    galleryGrid.innerHTML = '';

    for (let i = 1; i <= 10; i++) {
      const slot = gallerySlots[i];
      const card = document.createElement('div');

      if (slot && slot.dataUrl) {
        card.className = 'gallery-slot-card occupied';
        card.innerHTML = `
          <div class="slot-header">
            <span class="slot-num-badge">#${i}</span>
            <span class="slot-size-badge">${formatBytes(slot.sizeBytes)}</span>
          </div>
          <div class="slot-thumb-wrap" title="Click to insert directly into editor">
            <img class="slot-thumb-img" src="${slot.dataUrl}" alt="${slot.title || ''}">
          </div>
          <div class="slot-meta-title" title="${slot.title || ''}">${slot.title || ('Slot ' + i)}</div>
          <div class="slot-actions">
            <button type="button" class="slot-btn insert" data-slot="${i}">Insert</button>
            <button type="button" class="slot-btn" data-action="edit" data-slot="${i}" title="Load into compressor for resizing">Edit</button>
            <button type="button" class="slot-btn icon-only" data-action="delete" data-slot="${i}" title="Delete slot">&times;</button>
          </div>
        `;

        const thumbWrap = card.querySelector('.slot-thumb-wrap');
        thumbWrap.addEventListener('click', () => {
          insertImageIntoEditor(slot.dataUrl, slot.title);
        });

        const btnInsert = card.querySelector('.slot-btn.insert');
        btnInsert.addEventListener('click', () => {
          insertImageIntoEditor(slot.dataUrl, slot.title);
        });

        const btnEdit = card.querySelector('[data-action="edit"]');
        btnEdit.addEventListener('click', () => {
          loadImageFromSrc(slot.dataUrl, slot.title || '');
          switchImageModalTab('compressor');
          showToast(`Loaded Slot ${i} into minP Compressor`, 'info');
        });

        const btnDel = card.querySelector('[data-action="delete"]');
        btnDel.addEventListener('click', () => {
          deleteGallerySlot(i);
        });

      } else {
        card.className = 'gallery-slot-card empty';
        card.innerHTML = `
          <div class="empty-slot-content">
            <span class="empty-slot-num">Slot ${i}</span>
            <span class="empty-slot-label">+ Empty</span>
          </div>
        `;

        card.addEventListener('click', () => {
          if (compressedDataUrl) {
            saveStagedImageToSlot(i);
          } else {
            switchImageModalTab('compressor');
            showToast(`Stage an image in Compressor first to fill Slot ${i}`, 'info');
          }
        });
      }

      galleryGrid.appendChild(card);
    }
  }

  // Save to Slot button in Compressor Footer
  if (btnSaveToSlot) {
    btnSaveToSlot.addEventListener('click', () => {
      const chosen = selectSlotTarget ? selectSlotTarget.value : 'auto';
      saveStagedImageToSlot(chosen);
    });
  }

  // Save Staged button in Gallery Toolbar
  if (btnGallerySaveStaged) {
    btnGallerySaveStaged.addEventListener('click', () => {
      saveStagedImageToSlot('auto');
    });
  }

  // Clear All Gallery Slots
  if (btnGalleryClearAll) {
    btnGalleryClearAll.addEventListener('click', clearAllGallerySlots);
  }

  // ==========================================================================
  // Templates & Snippets Management Controller
  // ==========================================================================

  const DEFAULT_TEMPLATES = [
    {
      id: 'default-resolution-summary',
      title: 'Issue Resolution Summary',
      category: 'customer',
      customTag: 'Summary',
      content: '<p><b>Resolution Summary:</b></p><ul><li><b>Root Cause:</b> [Describe underlying cause or misconfiguration]</li><li><b>Corrective Action:</b> [Detail steps taken to resolve the issue]</li><li><b>Verification:</b> User confirmed service restored and validated functionality.</li></ul><p>Closing ticket. Please reach out if further assistance is required.</p>',
      created: 1726617000000,
      updated: 1726617000000,
      isBuiltIn: true
    },
    {
      id: 'default-customer-info-req',
      title: 'Customer Information Request',
      category: 'customer',
      customTag: 'Follow-up',
      content: '<p>Hello,</p><p>Thank you for contacting IT Support. To help us investigate and resolve this promptly, could you please provide:</p><ul><li>A screenshot or exact wording of any error messages displayed.</li><li>The specific steps taken immediately prior to encountering the error.</li><li>The device name / asset tag and your best callback number.</li></ul><p>Thank you for your cooperation!</p>',
      created: 1726617100000,
      updated: 1726617100000,
      isBuiltIn: true
    },
    {
      id: 'default-tier2-escalation',
      title: 'Tier 2 Escalation & Handover',
      category: 'internal',
      customTag: 'Handover',
      content: '<p><b>Tier 2 Escalation &amp; Handover Notes:</b></p><p><b>Impact &amp; Urgency:</b> [e.g. Single user / Departmental / Critical]</p><p><b>Troubleshooting Performed:</b></p><ul><li>Verified network connectivity and account permissions.</li><li>Attempted client cache reset and application re-authentication.</li><li>Issue reproduces consistently across sessions.</li></ul><p><b>Escalation Path:</b> Handing over to Tier 2 Engineering for deeper system log review.</p>',
      created: 1726617200000,
      updated: 1726617200000,
      isBuiltIn: true
    },
    {
      id: 'default-troubleshooting-table',
      title: 'Standard Verification Checklist',
      category: 'internal',
      customTag: 'Checklist',
      content: '<p><b>Standard Troubleshooting Verification:</b></p><table><thead><tr><th>Check</th><th>Status</th><th>Notes</th></tr></thead><tbody><tr><td>Network Ping / DNS</td><td>Passed</td><td>Subnet responding</td></tr><tr><td>Service Running</td><td>Verified</td><td>Restarted service daemon</td></tr><tr><td>User Session</td><td>Active</td><td>Re-authenticated</td></tr></tbody></table><p><br></p>',
      created: 1726617300000,
      updated: 1726617300000,
      isBuiltIn: true
    }
  ];

  function stripHtmlForPreview(html) {
    if (!html) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
  }

  function updateTemplateCounts() {
    const total = userTemplates.length;
    let customer = 0, internal = 0, custom = 0;
    userTemplates.forEach(t => {
      const cat = (t.category || 'custom').toLowerCase();
      if (cat === 'customer') customer++;
      else if (cat === 'internal') internal++;
      else custom++;
    });

    if (catCountAll) catCountAll.textContent = total;
    if (catCountCustomer) catCountCustomer.textContent = customer;
    if (catCountInternal) catCountInternal.textContent = internal;
    if (catCountCustom) catCountCustom.textContent = custom;
  }

  function saveTemplatesToStorage({ skipFolderSync = false } = {}) {
    chrome.storage.local.set({
      snowcow_templates: userTemplates,
      snowcow_template_tombstones: templateTombstones
    });
    try {
      chrome.storage.sync.set({ snowcow_templates: userTemplates }).catch(() => {});
    } catch (e) {}
    if (!skipFolderSync && syncDirectoryHandle) {
      syncTemplatesTwoWayWithFolder({ silent: true });
    }
    updateTemplateCounts();
    renderTemplatesList();
  }

  function openTemplatesModal() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
      savedEditorRangeForTemplate = sel.getRangeAt(0).cloneRange();
    } else {
      savedEditorRangeForTemplate = null;
    }

    if (modalTemplates) modalTemplates.classList.remove('hidden');
    switchToTemplatesListView();
    if (inputTemplateSearch) inputTemplateSearch.value = '';
    templateSearchQuery = '';
    if (btnClearTemplateSearch) btnClearTemplateSearch.classList.add('hidden');
    activeTemplateCategory = 'all';
    templateCatPills.forEach(p => p.classList.toggle('active', p.dataset.cat === 'all'));
    updateTemplateCounts();
    renderTemplatesList();

    // Pull any fresh changes from connected OneDrive / shared folder in background
    if (syncDirectoryHandle) {
      syncTemplatesTwoWayWithFolder({ silent: true });
    }
  }

  function closeTemplatesModal() {
    if (modalTemplates) modalTemplates.classList.add('hidden');
    switchToTemplatesListView();
  }

  function switchToTemplatesListView() {
    if (viewTemplatesList) viewTemplatesList.classList.remove('hidden');
    if (viewTemplateEdit) viewTemplateEdit.classList.add('hidden');
    editingTemplateId = null;
  }

  const SVG_EYE_OPEN = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const SVG_EYE_OFF = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

  let isTemplateToolbarVisible = false;
  function setTemplateToolbarVisibility(visible) {
    isTemplateToolbarVisible = visible;
    if (templateFormattingToolbar) templateFormattingToolbar.classList.toggle('hidden', !visible);
    if (btnToggleTemplateToolbar) {
      btnToggleTemplateToolbar.classList.toggle('active', visible);
      btnToggleTemplateToolbar.title = visible ? 'Hide formatting toolbar (Aa)' : 'Show formatting toolbar (Aa)';
    }
    if (toggleEyeIcon) toggleEyeIcon.innerHTML = visible ? SVG_EYE_OPEN : SVG_EYE_OFF;
  }

  function switchToTemplateEditView(modeTitle = 'New Template', prefill = null) {
    if (viewTemplatesList) viewTemplatesList.classList.add('hidden');
    if (viewTemplateEdit) viewTemplateEdit.classList.remove('hidden');

    if (labelTemplateEditMode) labelTemplateEditMode.textContent = modeTitle;

    setTemplateToolbarVisibility(false);

    if (prefill) {
      if (inputTemplateTitle) inputTemplateTitle.value = prefill.title || '';
      if (selectTemplateCategory) selectTemplateCategory.value = prefill.category || 'internal';
      if (inputTemplateCustomCat) inputTemplateCustomCat.value = prefill.customTag || '';
      if (editorTemplateContent) editorTemplateContent.innerHTML = prefill.content || '<p><br></p>';
    } else {
      if (inputTemplateTitle) inputTemplateTitle.value = '';
      if (selectTemplateCategory) selectTemplateCategory.value = currentTargetField === 'comments' ? 'customer' : 'internal';
      if (inputTemplateCustomCat) inputTemplateCustomCat.value = '';
      if (editorTemplateContent) editorTemplateContent.innerHTML = '<p><br></p>';
    }

    if (inputTemplateTitle) {
      setTimeout(() => inputTemplateTitle.focus(), 50);
    }
  }

  function cancelTemplateEdit() {
    switchToTemplatesListView();
  }

  function renderTemplatesList() {
    if (!templatesCardContainer) return;
    templatesCardContainer.innerHTML = '';

    const query = templateSearchQuery.toLowerCase().trim();
    const filtered = userTemplates.filter(t => {
      // Category filter
      if (activeTemplateCategory !== 'all') {
        const cat = (t.category || 'custom').toLowerCase();
        if (activeTemplateCategory === 'custom') {
          if (['customer', 'internal'].includes(cat)) return false;
        } else if (cat !== activeTemplateCategory) {
          return false;
        }
      }

      // Search query filter
      if (query) {
        const titleMatch = (t.title || '').toLowerCase().includes(query);
        const tagMatch = (t.customTag || '').toLowerCase().includes(query);
        const textMatch = stripHtmlForPreview(t.content).toLowerCase().includes(query);
        if (!titleMatch && !tagMatch && !textMatch) return false;
      }

      return true;
    });

    if (filtered.length === 0) {
      if (templatesEmptyState) templatesEmptyState.classList.remove('hidden');
      return;
    }

    if (templatesEmptyState) templatesEmptyState.classList.add('hidden');

    filtered.forEach(tmpl => {
      const card = document.createElement('div');
      card.className = 'template-card';
      const catClass = ['customer', 'internal'].includes((tmpl.category || '').toLowerCase())
        ? tmpl.category.toLowerCase()
        : 'custom';
      const catLabel = tmpl.customTag ? tmpl.customTag : (tmpl.category ? tmpl.category.toUpperCase() : 'CUSTOM');
      const previewText = stripHtmlForPreview(tmpl.content) || '(Empty template)';

      card.innerHTML = `
        <div class="template-card-header">
          <div class="template-card-title-group">
            <span class="template-card-title" title="${tmpl.title}">${tmpl.title}</span>
            <span class="cat-badge ${catClass}">${catLabel}</span>
          </div>
        </div>
        <div class="template-card-preview" title="Preview">${previewText}</div>
        <div class="template-card-actions">
          <div class="card-actions-left">
            <button type="button" class="template-btn primary" data-action="replace" title="Replace active editor contents with this template">Replace Note</button>
            <button type="button" class="template-btn" data-action="insert-caret" title="Insert this snippet at current cursor position in editor">+ Caret</button>
          </div>
          <div class="card-actions-right">
            <button type="button" class="template-btn" data-action="edit" title="Edit this template">✏️ Edit</button>
            <button type="button" class="template-btn danger" data-action="delete" title="Delete this template">&times;</button>
          </div>
        </div>
      `;

      // Event listeners for actions
      const btnReplace = card.querySelector('[data-action="replace"]');
      if (btnReplace) {
        btnReplace.addEventListener('click', () => {
          insertTemplateContent(tmpl.content, 'replace');
        });
      }

      const btnCaret = card.querySelector('[data-action="insert-caret"]');
      if (btnCaret) {
        btnCaret.addEventListener('click', () => {
          insertTemplateContent(tmpl.content, 'caret');
        });
      }

      const btnEdit = card.querySelector('[data-action="edit"]');
      if (btnEdit) {
        btnEdit.addEventListener('click', () => {
          editingTemplateId = tmpl.id;
          switchToTemplateEditView(`Edit Template: ${tmpl.title}`, tmpl);
        });
      }

      const btnDelete = card.querySelector('[data-action="delete"]');
      if (btnDelete) {
        btnDelete.addEventListener('click', () => {
          if (confirm(`Delete template "${tmpl.title}"?`)) {
            templateTombstones[tmpl.id] = Date.now();
            userTemplates = userTemplates.filter(t => t.id !== tmpl.id);
            saveTemplatesToStorage();
            showToast(`Template "${tmpl.title}" deleted`, 'info');
          }
        });
      }

      templatesCardContainer.appendChild(card);
    });
  }

  function insertTemplateContent(contentHtml, mode = 'replace') {
    if (!contentHtml) return;
    const normalizedHtml = normalizeIncomingHtml(contentHtml) || contentHtml;

    if (mode === 'replace') {
      if (!isContentEmpty(editor)) {
        const prevHtml = normalizeIncomingHtml(editor.innerHTML);
        if (prevHtml && prevHtml.trim() !== normalizedHtml.trim()) {
          pushToPostHistory({
            ticketId: currentTicketId,
            field: currentTargetField,
            html: prevHtml,
            reason: 'Replaced'
          });
        }
      }
      editor.innerHTML = normalizedHtml;
    } else {
      // Caret insertion
      editor.focus();
      let inserted = false;
      if (savedEditorRangeForTemplate) {
        try {
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(savedEditorRangeForTemplate);
          savedEditorRangeForTemplate.deleteContents();

          const tempDiv = document.createElement('div');
          tempDiv.innerHTML = normalizedHtml;
          const frag = document.createDocumentFragment();
          let lastNode = null;
          while (tempDiv.firstChild) {
            lastNode = tempDiv.firstChild;
            frag.appendChild(tempDiv.firstChild);
          }
          savedEditorRangeForTemplate.insertNode(frag);

          if (lastNode) {
            const newRange = document.createRange();
            newRange.setStartAfter(lastNode);
            newRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(newRange);
          }
          inserted = true;
        } catch (e) {
          console.warn('[Snowcow] Caret insertion fallback:', e);
        }
      }

      if (!inserted) {
        // Fallback: append
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = normalizedHtml;
        while (tempDiv.firstChild) {
          editor.appendChild(tempDiv.firstChild);
        }
      }
    }

    closeTemplatesModal();
    editor.focus();
    updateStats();

    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
    draft.lastUpdated = Date.now();
    chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
    pushToServiceNowDebounced();

    showToast(mode === 'replace' ? 'Template loaded into ticket!' : 'Snippet inserted at cursor!', 'success');
  }

  // Template Top Bar Snippets Button
  if (btnSnippets) {
    btnSnippets.addEventListener('click', openTemplatesModal);
  }

  if (btnTemplatesModalClose) {
    btnTemplatesModalClose.addEventListener('click', closeTemplatesModal);
  }

  if (btnTemplatesCloseBottom) {
    btnTemplatesCloseBottom.addEventListener('click', closeTemplatesModal);
  }

  // Save Note as Template button
  if (btnSaveNoteAsTemplate) {
    btnSaveNoteAsTemplate.addEventListener('click', () => {
      if (isContentEmpty(editor)) {
        showToast('Active editor is empty. Write or paste a note first to save it as a template.', 'warning');
        return;
      }
      editingTemplateId = null;
      openTemplatesModal();
      switchToTemplateEditView('Save Current Note as Template', {
        title: '',
        category: currentTargetField === 'comments' ? 'customer' : 'internal',
        customTag: '',
        content: editor.innerHTML
      });
    });
  }

  // Create Blank Template button
  if (btnCreateBlankTemplate) {
    btnCreateBlankTemplate.addEventListener('click', () => {
      editingTemplateId = null;
      switchToTemplateEditView('Create New Template', null);
    });
  }

  // Cancel edit
  if (btnTemplateEditCancel) {
    btnTemplateEditCancel.addEventListener('click', cancelTemplateEdit);
  }

  // Toggle Template Toolbar button
  if (btnToggleTemplateToolbar) {
    btnToggleTemplateToolbar.addEventListener('click', () => {
      setTemplateToolbarVisibility(!isTemplateToolbarVisible);
    });
  }

  bindPreBlockEnterBehavior(editorTemplateContent, null);

  if (editorTemplateContent) {
    editorTemplateContent.addEventListener('paste', (e) => {
      const clipData = e.clipboardData || window.clipboardData;
      if (!clipData) return;
      const items = clipData.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type && items[i].type.startsWith('image/')) return;
        }
      }
      const clipHtml = clipData.getData('text/html') || '';
      const clipText = clipData.getData('text/plain') || '';
      if (!clipHtml || !clipHtml.trim() || !globalThis.SnowcowHtml || typeof globalThis.SnowcowHtml.cleanPastedHtml !== 'function') {
        return;
      }
      const sel = window.getSelection();
      const anc = sel && sel.rangeCount > 0 ? sel.anchorNode : null;
      const ancEl = anc ? (anc.nodeType === Node.ELEMENT_NODE ? anc : anc.parentElement) : null;
      const inCode = Boolean(ancEl && editorTemplateContent.contains(ancEl) && ancEl.closest('code, pre'));
      e.preventDefault();
      if (inCode) {
        if (clipText) document.execCommand('insertText', false, clipText);
        return;
      }
      const cleaned = globalThis.SnowcowHtml.cleanPastedHtml(clipHtml);
      if (cleaned) {
        document.execCommand('insertHTML', false, cleaned);
      } else if (clipText) {
        document.execCommand('insertText', false, clipText);
      }
    });
  }

  if (btnTmplInlineCode) {
    btnTmplInlineCode.addEventListener('click', (e) => {
      e.preventDefault();
      if (!editorTemplateContent) return;
      toggleInlineCodeInContainer(editorTemplateContent);
      editorTemplateContent.focus();
    });
  }

  // Template Toolbar formatting buttons
  document.querySelectorAll('.tmpl-tool-btn[data-tmpl-cmd]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!editorTemplateContent) return;
      editorTemplateContent.focus();
      const cmd = btn.dataset.tmplCmd;
      const val = btn.dataset.val || null;
      if (cmd === 'createLink') {
        const url = prompt('Enter link URL (https://...):');
        if (url) document.execCommand(cmd, false, url);
      } else if (cmd === 'formatBlock' && val) {
        if ((val === 'pre' || val === 'blockquote') && findActiveBlockTagInContainer(editorTemplateContent, val)) {
          document.execCommand(cmd, false, '<p>');
        } else {
          document.execCommand(cmd, false, `<${val}>`);
        }
      } else {
        document.execCommand(cmd, false, val);
      }
      editorTemplateContent.focus();
    });
  });

  if (btnTmplInsertTable) {
    btnTmplInsertTable.addEventListener('click', (e) => {
      e.preventDefault();
      if (!editorTemplateContent) return;
      editorTemplateContent.focus();
      const tableHtml = `<table><thead><tr><th>Item</th><th>Status</th><th>Notes</th></tr></thead><tbody><tr><td>Check 1</td><td>Active</td><td>Details</td></tr></tbody></table><p><br></p>`;
      document.execCommand('insertHTML', false, tableHtml);
      editorTemplateContent.focus();
    });
  }

  // Save edit
  if (btnTemplateEditSave) {
    btnTemplateEditSave.addEventListener('click', () => {
      const title = inputTemplateTitle ? inputTemplateTitle.value.trim() : '';
      if (!title) {
        showToast('Please enter a template title', 'error');
        if (inputTemplateTitle) inputTemplateTitle.focus();
        return;
      }

      const content = editorTemplateContent ? editorTemplateContent.innerHTML.trim() : '';
      if (!content || isContentEmpty(content)) {
        showToast('Please enter content for this template', 'error');
        if (editorTemplateContent) editorTemplateContent.focus();
        return;
      }

      const category = selectTemplateCategory ? selectTemplateCategory.value : 'custom';
      const customTag = inputTemplateCustomCat ? inputTemplateCustomCat.value.trim() : '';

      if (editingTemplateId) {
        // Update existing
        const idx = userTemplates.findIndex(t => t.id === editingTemplateId);
        if (idx !== -1) {
          delete templateTombstones[editingTemplateId];
          userTemplates[idx] = {
            ...userTemplates[idx],
            title,
            category,
            customTag,
            content,
            updated: Date.now()
          };
          showToast(`Template "${title}" updated!`, 'success');
        }
      } else {
        // Create new
        const newId = 'tmpl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
        delete templateTombstones[newId];
        const newTemplate = {
          id: newId,
          title,
          category,
          customTag,
          content,
          created: Date.now(),
          updated: Date.now(),
          isBuiltIn: false
        };
        userTemplates.unshift(newTemplate);
        showToast(`Template "${title}" saved!`, 'success');
      }

      saveTemplatesToStorage();
      switchToTemplatesListView();
    });
  }

  // Search input
  if (inputTemplateSearch) {
    inputTemplateSearch.addEventListener('input', () => {
      templateSearchQuery = inputTemplateSearch.value;
      if (btnClearTemplateSearch) {
        btnClearTemplateSearch.classList.toggle('hidden', !templateSearchQuery);
      }
      renderTemplatesList();
    });
  }

  if (btnClearTemplateSearch) {
    btnClearTemplateSearch.addEventListener('click', () => {
      if (inputTemplateSearch) inputTemplateSearch.value = '';
      templateSearchQuery = '';
      btnClearTemplateSearch.classList.add('hidden');
      renderTemplatesList();
      if (inputTemplateSearch) inputTemplateSearch.focus();
    });
  }

  // Category filter pills
  templateCatPills.forEach(pill => {
    pill.addEventListener('click', () => {
      templateCatPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeTemplateCategory = pill.dataset.cat || 'all';
      renderTemplatesList();
    });
  });

  // Export JSON Backup
  if (btnExportTemplatesJson) {
    btnExportTemplatesJson.addEventListener('click', () => {
      if (!userTemplates || userTemplates.length === 0) {
        showToast('No templates available to export', 'warning');
        return;
      }
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(userTemplates, null, 2));
      const dlAnchor = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      dlAnchor.setAttribute('href', dataStr);
      dlAnchor.setAttribute('download', `snowcow_templates_${dateStr}.json`);
      document.body.appendChild(dlAnchor);
      dlAnchor.click();
      dlAnchor.remove();
      showToast('Exported templates to JSON backup file!', 'success');
    });
  }

  // Import JSON Trigger & File Handling
  if (btnImportTemplatesTrigger && inputImportTemplatesFile) {
    btnImportTemplatesTrigger.addEventListener('click', () => {
      inputImportTemplatesFile.value = '';
      inputImportTemplatesFile.click();
    });

    inputImportTemplatesFile.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const payload = SnowcowSync.parseTemplateSyncPayload(ev.target.result);
          const validTemplates = payload.templates.filter(t => t && t.title && t.content);
          if (validTemplates.length === 0) {
            showToast('No valid templates found in the JSON file', 'warning');
            return;
          }

          let added = 0;
          let updated = 0;
          validTemplates.forEach(item => {
            const existingIdx = userTemplates.findIndex(t => t.id === item.id);
            if (existingIdx !== -1) {
              delete templateTombstones[item.id];
              userTemplates[existingIdx] = {
                ...userTemplates[existingIdx],
                ...item,
                updated: Date.now()
              };
              updated++;
            } else {
              const newId = item.id || ('tmpl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5));
              delete templateTombstones[newId];
              userTemplates.push({
                id: newId,
                title: item.title,
                category: item.category || 'custom',
                customTag: item.customTag || '',
                content: item.content,
                created: item.created || Date.now(),
                updated: Date.now(),
                isBuiltIn: !!item.isBuiltIn
              });
              added++;
            }
          });

          saveTemplatesToStorage();
          showToast(`Imported ${added} new, updated ${updated} templates!`, 'success');
        } catch (err) {
          console.error('[Snowcow] Import error:', err);
          showToast('Invalid JSON template file', 'error');
        }
      };
      reader.readAsText(file);
    });
  }

  // --- Hardened DOMParser Sanitization & Structural Balancing (delegated to SnowcowHtml) ---
  function sanitizeOutputHtml(rawHtml) {
    if (!rawHtml || !rawHtml.trim()) return '';
    if (isContentEmpty(rawHtml)) return '';
    return globalThis.SnowcowHtml.sanitizeOutputHtml(rawHtml);
  }

  // Clean Styles (strips messy inline styles & Word artifacts while preserving balanced semantic HTML)
  btnCleanStyles.addEventListener('click', () => {
    editor.innerHTML = globalThis.SnowcowHtml.cleanHtmlForEditor(editor.innerHTML);
    updateStats();

    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
    draft.lastUpdated = Date.now();
    chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
    pushToServiceNowDebounced();
    showToast('Cleaned non-standard styles & structure', 'success');
  });

  // Clear Editor
  btnClear.addEventListener('click', () => {
    const wasEmpty = isContentEmpty(editor);
    if (wasEmpty || confirm('Clear the current editor text?')) {
      if (!wasEmpty) {
        pushToPostHistory({
          ticketId: currentTicketId,
          field: currentTargetField,
          html: editor.innerHTML,
          reason: 'Cleared'
        });
      }
      editor.innerHTML = '<p><br></p>';
      updateStats();

      const draft = getTicketDraft(currentTicketId);
      draft[currentTargetField] = '';
      draft.lastUpdated = Date.now();
      chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
      pushToServiceNowDebounced();
      editor.focus();
    }
  });

  // Comprehensive ServiceNow Ticket Detection (INC, RITM, SCTASK, CHG, PRB, etc.)
  function checkActiveTab() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
      if (!activeTab || !activeTab.url) return;

      activeTabInfo = activeTab;
      const url = activeTab.url;
      const title = activeTab.title || '';

      if (url.includes('service-now.com')) {
        if (overlayNonSn) overlayNonSn.classList.add('hidden');
        ticketBadge.className = 'ticket-status connected';

        const ticketNumMatch = title.match(/\b([A-Z]{2,10}\d{6,10})\b/i) || url.match(/\b([A-Z]{2,10}\d{6,10})\b/i);

        let detectedTicketId = '_unassigned';
        let label = 'ServiceNow Active';

        if (ticketNumMatch && ticketNumMatch[1]) {
          detectedTicketId = ticketNumMatch[1].toUpperCase();
          label = `${detectedTicketId} Active`;
        } else if (url.includes('sc_req_item.do')) {
          label = 'RITM Active';
        } else if (url.includes('sc_request.do')) {
          label = 'Request Active';
        } else if (url.includes('incident.do')) {
          label = 'Incident Active';
        } else if (url.includes('sc_task.do')) {
          label = 'Task Active';
        } else if (url.includes('change_request.do')) {
          label = 'Change Active';
        }

        ticketIdText.textContent = label;

        // If the ticket ID or page URL changed, cleanly switch context
        if (detectedTicketId !== currentTicketId || lastTicketUrl !== url) {
          switchToTicketContext(detectedTicketId, url);
        }
      } else {
        if (overlayNonSn) overlayNonSn.classList.remove('hidden');
        ticketBadge.className = 'ticket-status';
        ticketIdText.textContent = 'Not ServiceNow';
        if (currentTicketId !== '_unassigned') {
          switchToTicketContext('_unassigned', null);
        }
      }
    });
  }

  // Smooth Context Switcher between Tickets
  function switchToTicketContext(newTicketId, newUrl) {
    // 1. Commit active editor content to the prior ticket bucket
    if (currentTicketId) {
      const prevDraft = getTicketDraft(currentTicketId);
      prevDraft[currentTargetField] = isContentEmpty(editor) ? '' : editor.innerHTML;
      prevDraft.activeField = currentTargetField;
      prevDraft.lastUpdated = Date.now();
      chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
    }

    currentTicketId = newTicketId;
    lastTicketUrl = newUrl;

    // 2. Load draft for the new ticket
    const newDraft = getTicketDraft(currentTicketId);
    currentTargetField = newDraft.activeField || 'work_notes';
    updateSegmentButtons(currentTargetField);

    if (newDraft[currentTargetField]) {
      newDraft[currentTargetField] = normalizeIncomingHtml(newDraft[currentTargetField]);
    }

    isInternalSync = true;
    editor.innerHTML = newDraft[currentTargetField] || '<p><br></p>';
    updateStats();
    setTimeout(() => { isInternalSync = false; }, 80);

    // 3. Query active tab for fresh field data
    pullAllFieldsFromActiveTab();
  }

  checkActiveTab();
  setInterval(checkActiveTab, 2000);

  if (chrome.tabs && chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener(() => checkActiveTab());
  }
  if (chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (changeInfo.status === 'complete' || changeInfo.url) {
        checkActiveTab();
      }
    });
  }
  if (chrome.windows && chrome.windows.onFocusChanged) {
    chrome.windows.onFocusChanged.addListener(() => checkActiveTab());
  }

  // Runtime message listener for field events from ServiceNow
  chrome.runtime.onMessage.addListener((message) => {
    // Initial field data announced by ServiceNow page on load
    if (message.action === 'SN_INITIAL_FIELDS_DATA') {
      const tid = message.ticketId || currentTicketId;
      const draft = getTicketDraft(tid);
      let updated = false;

      if (message.workNotes) {
        if (message.workNotes.hasContent) {
          const incomingWn = normalizeIncomingHtml(message.workNotes.html);
          archiveDisplacedDraftIfDifferent(tid, 'work_notes', draft.work_notes, incomingWn);
          draft.work_notes = incomingWn;
          updated = true;
        } else if (lastPost && lastPost.ticketId === tid && lastPost.field === 'work_notes' && draft.work_notes === lastPost.html) {
          draft.work_notes = '';
          updated = true;
        }
      }
      if (message.comments) {
        if (message.comments.hasContent) {
          const incomingCm = normalizeIncomingHtml(message.comments.html);
          archiveDisplacedDraftIfDifferent(tid, 'comments', draft.comments, incomingCm);
          draft.comments = incomingCm;
          updated = true;
        } else if (lastPost && lastPost.ticketId === tid && lastPost.field === 'comments' && draft.comments === lastPost.html) {
          draft.comments = '';
          updated = true;
        }
      }

      if (updated) {
        draft.lastUpdated = Date.now();
        chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

        // Only update active editor if message belongs to the currently focused ticket
        if (tid === currentTicketId) {
          isInternalSync = true;
          editor.innerHTML = draft[currentTargetField] || '<p><br></p>';
          updateStats();
          setTimeout(() => { isInternalSync = false; }, 80);
        }
      }
    }

    // When ServiceNow clears or posts a field
    if (message.action === 'SN_FIELD_CLEARED_OR_POSTED') {
      const tid = message.ticketId || currentTicketId;
      const draft = getTicketDraft(tid);
      const isViewingThisField = (tid === currentTicketId && message.field === currentTargetField);

      // Snapshot Snowcow's own full editor DOM / per-ticket draft buffer FIRST (true pre-sanitizer source)
      const editorBufferHtml = (isViewingThisField && !isContentEmpty(editor))
        ? editor.innerHTML
        : ((draft[message.field] && !isContentEmpty(draft[message.field])) ? draft[message.field] : '');

      const snTextareaHtml = (message.previousHtml && !isContentEmpty(message.previousHtml))
        ? message.previousHtml
        : '';

      const reasonLabel = message.isPost ? 'Posted' : 'Cleared';

      // If ServiceNow's textarea held different text from Snowcow's editor buffer, archive both
      // with Snowcow's full editor buffer at index 0 ("Recover last") so user text is never lost.
      if (editorBufferHtml && snTextareaHtml) {
        const normEd = (normalizeIncomingHtml(editorBufferHtml) || editorBufferHtml).trim();
        const normSn = (normalizeIncomingHtml(snTextareaHtml) || snTextareaHtml).trim();
        if (normSn && normEd && normSn !== normEd) {
          pushToPostHistory({
            ticketId: tid,
            field: message.field,
            html: snTextareaHtml,
            reason: `${reasonLabel} (SN Field)`,
            timestamp: Date.now() - 1
          });
        }
      }

      const primaryRecoveryHtml = editorBufferHtml || snTextareaHtml;
      if (primaryRecoveryHtml) {
        pushToPostHistory({
          ticketId: tid,
          field: message.field,
          html: primaryRecoveryHtml,
          reason: reasonLabel,
          timestamp: Date.now()
        });
      }

      // Clear draft for this field
      draft[message.field] = '';
      draft.lastUpdated = Date.now();
      chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

      // If active editor is currently viewing this ticket and field, clear the editor
      if (isViewingThisField) {
        isInternalSync = true;
        editor.innerHTML = '<p><br></p>';
        updateStats();
        setTimeout(() => { isInternalSync = false; }, 80);
        showToast(message.isPost ? 'Post detected in ServiceNow. Editor cleared.' : 'Field cleared in ServiceNow. Editor updated.', 'info');
      }
    }

    // When user focuses a field in ServiceNow
    if (message.action === 'SN_FIELD_FOCUSED' && message.field) {
      if (message.ticketId === currentTicketId && message.field !== currentTargetField) {
        console.log(`[Snowcow] ServiceNow field focused: ${message.field}`);
        switchTargetField(message.field);
      }
    }

    // When user types directly inside ServiceNow's textarea
    if (message.action === 'SN_FIELD_INPUT') {
      const tid = message.ticketId || currentTicketId;
      const draft = getTicketDraft(tid);
      const incomingHtml = (message.html && !isContentEmpty(message.html))
        ? normalizeIncomingHtml(message.html)
        : '';
      draft[message.field] = incomingHtml;
      draft.lastUpdated = Date.now();
      chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

      // Only update active editor if message belongs to the currently focused ticket and field
      if (tid === currentTicketId && message.field === currentTargetField) {
        const currentClean = isContentEmpty(editor) ? '' : editor.innerHTML.trim();
        if (currentClean !== incomingHtml.trim()) {
          isInternalSync = true;
          editor.innerHTML = incomingHtml || '<p><br></p>';
          updateStats();
          setTimeout(() => { isInternalSync = false; }, 80);
        }
      }
    }
  });

  // ==========================================================================
  // Settings & Reference Modal Controller
  // ==========================================================================

  function openSettingsModal() {
    if (modalSettings) modalSettings.classList.remove('hidden');
    switchSettingsTab('prefs');
  }

  function closeSettingsModal() {
    if (modalSettings) modalSettings.classList.add('hidden');
    if (editor) editor.focus();
  }

  function switchSettingsTab(tab) {
    if (tab === 'prefs') {
      if (tabBtnPrefs) tabBtnPrefs.classList.add('active');
      if (tabBtnGuide) tabBtnGuide.classList.remove('active');
      if (settingsTabPrefs) settingsTabPrefs.classList.remove('hidden');
      if (settingsTabGuide) settingsTabGuide.classList.add('hidden');
    } else {
      if (tabBtnGuide) tabBtnGuide.classList.add('active');
      if (tabBtnPrefs) tabBtnPrefs.classList.remove('active');
      if (settingsTabGuide) settingsTabGuide.classList.remove('hidden');
      if (settingsTabPrefs) settingsTabPrefs.classList.add('hidden');
    }
  }

  if (btnSettings) {
    btnSettings.addEventListener('click', openSettingsModal);
  }

  if (btnSettingsModalClose) {
    btnSettingsModalClose.addEventListener('click', closeSettingsModal);
  }

  if (btnSettingsCloseBottom) {
    btnSettingsCloseBottom.addEventListener('click', closeSettingsModal);
  }

  if (tabBtnPrefs) {
    tabBtnPrefs.addEventListener('click', () => switchSettingsTab('prefs'));
  }

  if (tabBtnGuide) {
    tabBtnGuide.addEventListener('click', () => switchSettingsTab('guide'));
  }

  // Local Folder Sync logic (with IndexedDB FileSystemDirectoryHandle persistence + auto-mirroring)
  const SYNC_IDB_NAME = 'snowcow_fs_handles';
  const SYNC_IDB_STORE = 'handles';
  const SYNC_IDB_KEY = 'template_sync_dir';

  function openSyncHandleDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(SYNC_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SYNC_IDB_STORE)) {
          db.createObjectStore(SYNC_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveSyncHandleToIdb(handle) {
    try {
      const db = await openSyncHandleDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(SYNC_IDB_STORE, 'readwrite');
        tx.objectStore(SYNC_IDB_STORE).put(handle, SYNC_IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (err) {
      console.warn('[Snowcow] Could not persist sync folder handle to IndexedDB:', err);
    }
  }

  async function loadSyncHandleFromIdb() {
    try {
      const db = await openSyncHandleDb();
      const handle = await new Promise((resolve, reject) => {
        const tx = db.transaction(SYNC_IDB_STORE, 'readonly');
        const getReq = tx.objectStore(SYNC_IDB_STORE).get(SYNC_IDB_KEY);
        getReq.onsuccess = () => resolve(getReq.result || null);
        getReq.onerror = () => reject(getReq.error);
      });
      db.close();
      return handle;
    } catch (err) {
      return null;
    }
  }

  async function clearSyncHandleFromIdb() {
    try {
      const db = await openSyncHandleDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(SYNC_IDB_STORE, 'readwrite');
        tx.objectStore(SYNC_IDB_STORE).delete(SYNC_IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (err) {}
  }

  function updateSyncFolderUI(folderName, permissionPending = false) {
    if (!syncFolderStatus) return;
    if (folderName) {
      syncFolderStatus.textContent = permissionPending
        ? `Paused (Click Sync Now): ${folderName}`
        : `Connected: ${folderName}`;
      syncFolderStatus.className = permissionPending
        ? 'sync-status-badge disconnected'
        : 'sync-status-badge connected';
      if (btnSyncFolderNow) btnSyncFolderNow.classList.remove('hidden');
      if (btnDisconnectSyncFolder) btnDisconnectSyncFolder.classList.remove('hidden');
      if (btnConnectSyncFolder) btnConnectSyncFolder.textContent = 'Change Folder';
    } else {
      syncFolderStatus.textContent = 'Not Connected';
      syncFolderStatus.className = 'sync-status-badge disconnected';
      if (btnSyncFolderNow) btnSyncFolderNow.classList.add('hidden');
      if (btnDisconnectSyncFolder) btnDisconnectSyncFolder.classList.add('hidden');
      if (btnConnectSyncFolder) btnConnectSyncFolder.textContent = 'Connect Local Folder';
    }
  }

  async function restorePersistedSyncFolderHandle() {
    const persistedHandle = await loadSyncHandleFromIdb();
    if (!persistedHandle) {
      if (syncFolderName) updateSyncFolderUI(syncFolderName, true);
      return;
    }
    syncDirectoryHandle = persistedHandle;
    syncFolderName = persistedHandle.name || syncFolderName;
    try {
      const perm = persistedHandle.queryPermission
        ? await persistedHandle.queryPermission({ mode: 'readwrite' })
        : 'granted';
      const granted = perm === 'granted';
      updateSyncFolderUI(syncFolderName, !granted);
      if (granted) {
        await syncTemplatesTwoWayWithFolder({ silent: true, notifyOnPull: true });
      }
    } catch (err) {
      updateSyncFolderUI(syncFolderName, true);
    }
  }

  let folderSyncQueue = Promise.resolve();

  function syncTemplatesTwoWayWithFolder(options = {}) {
    const run = () => performTwoWayFolderSync(options);
    const next = folderSyncQueue.then(run, run);
    folderSyncQueue = next.catch(() => {});
    return next;
  }

  async function performTwoWayFolderSync({ silent = false, requestIfNeeded = false, notifyOnPull = false } = {}) {
    if (!syncDirectoryHandle) {
      if (!silent) {
        showToast('Please click "Connect Local Folder" to select a sync directory.', 'warning');
      }
      return false;
    }
    try {
      let perm = syncDirectoryHandle.queryPermission
        ? await syncDirectoryHandle.queryPermission({ mode: 'readwrite' })
        : 'granted';
      if (perm !== 'granted' && requestIfNeeded && syncDirectoryHandle.requestPermission) {
        perm = await syncDirectoryHandle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') {
        updateSyncFolderUI(syncFolderName || syncDirectoryHandle.name, true);
        if (!silent) {
          showToast('Folder access paused after browser restart — click "Sync Now" to re-authorize.', 'warning');
        }
        return false;
      }

      // 1. Read existing snowcow_templates.json from folder if present
      let remoteExists = false;
      let remotePayload = { schemaVersion: 2, templates: [], tombstones: {} };
      try {
        const existingHandle = await syncDirectoryHandle.getFileHandle('snowcow_templates.json', { create: false });
        const file = await existingHandle.getFile();
        const rawText = (await file.text()).trim();
        if (rawText.length > 0) {
          try {
            remotePayload = SnowcowSync.parseTemplateSyncPayload(rawText);
            remoteExists = true;
          } catch (parseErr) {
            console.error('[Snowcow] Invalid JSON in snowcow_templates.json; aborting overwrite:', parseErr);
            if (!silent) {
              showToast('snowcow_templates.json has invalid JSON — sync aborted to prevent data loss.', 'error');
            }
            return false;
          }
        }
      } catch (readErr) {
        if (readErr && readErr.name !== 'NotFoundError') {
          throw readErr;
        }
      }

      // 2. Reconcile per-template by ID + updated timestamp + deletion tombstones
      const merged = SnowcowSync.reconcileTemplatesTwoWay(
        userTemplates,
        templateTombstones,
        remotePayload.templates,
        remotePayload.tombstones
      );

      // 3. Apply any newer remote changes to local storage & UI
      if (merged.localChanged) {
        userTemplates = merged.templates;
        templateTombstones = merged.tombstones;
        saveTemplatesToStorage({ skipFolderSync: true });
      }

      // 4. Write merged v2 payload back to disk whenever disk is missing, outdated, or legacy v1
      if (!remoteExists || merged.remoteChanged || remotePayload.schemaVersion < 2) {
        const writeHandle = await syncDirectoryHandle.getFileHandle('snowcow_templates.json', { create: true });
        const writable = await writeHandle.createWritable();
        await writable.write(SnowcowSync.serializeTemplateSyncPayload(merged.templates, merged.tombstones));
        await writable.close();
      }

      updateSyncFolderUI(syncFolderName || syncDirectoryHandle.name, false);

      const pulledCount = merged.pulledAdded + merged.pulledUpdated + merged.pulledDeleted;
      if (!silent) {
        if (pulledCount > 0) {
          const parts = [];
          if (merged.pulledAdded > 0) parts.push(`${merged.pulledAdded} new`);
          if (merged.pulledUpdated > 0) parts.push(`${merged.pulledUpdated} updated`);
          if (merged.pulledDeleted > 0) parts.push(`${merged.pulledDeleted} removed`);
          showToast(`2-way sync complete (${parts.join(', ')} from "${syncFolderName}")!`, 'success');
        } else {
          showToast(`Templates in sync with "${syncFolderName}"!`, 'success');
        }
      } else if (notifyOnPull && pulledCount > 0) {
        showToast(`Synced ${pulledCount} template update${pulledCount === 1 ? '' : 's'} from "${syncFolderName}"`, 'info');
      }

      return true;
    } catch (err) {
      console.warn('[Snowcow] Folder sync error:', err);
      updateSyncFolderUI(syncFolderName || (syncDirectoryHandle && syncDirectoryHandle.name) || '', true);
      if (!silent) {
        showToast('Sync error: ' + (err.message || 'Permission expired. Please re-connect folder.'), 'error');
      }
      return false;
    }
  }

  if (btnConnectSyncFolder) {
    btnConnectSyncFolder.addEventListener('click', async () => {
      if (!('showDirectoryPicker' in window)) {
        showToast('File System Access API is not supported in this browser.', 'error');
        return;
      }
      try {
        const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
        if (!handle) return;
        syncDirectoryHandle = handle;
        syncFolderName = handle.name;
        chrome.storage.local.set({ snowcow_sync_folder_name: syncFolderName });
        await saveSyncHandleToIdb(handle);
        updateSyncFolderUI(syncFolderName, false);

        await syncTemplatesTwoWayWithFolder({ silent: false, requestIfNeeded: true });
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error('[Snowcow] Folder sync connect error:', err);
          showToast('Failed to connect folder: ' + (err.message || 'Access denied'), 'error');
        }
      }
    });
  }

  if (btnSyncFolderNow) {
    btnSyncFolderNow.addEventListener('click', async () => {
      await syncTemplatesTwoWayWithFolder({ silent: false, requestIfNeeded: true });
    });
  }

  if (btnDisconnectSyncFolder) {
    btnDisconnectSyncFolder.addEventListener('click', () => {
      syncDirectoryHandle = null;
      syncFolderName = '';
      chrome.storage.local.remove(['snowcow_sync_folder_name']);
      clearSyncHandleFromIdb();
      updateSyncFolderUI('');
      showToast('Disconnected local sync folder.', 'info');
    });
  }

  // Ticket Auto-Linker Settings listeners
  function normalizePrefixListInput(rawStr) {
    const seen = new Set();
    const out = [];
    for (const part of String(rawStr || '').split(/[,;\s]+/)) {
      const clean = part.trim().toUpperCase();
      if (/^[A-Z][A-Z0-9]{1,9}$/.test(clean) && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out.length > 0 ? out.join(', ') : DEFAULT_AUTOLINK_PREFIXES;
  }

  if (chkAutolinkTickets) {
    chkAutolinkTickets.addEventListener('change', () => {
      appSettings.autoLinkTickets = chkAutolinkTickets.checked;
      if (wrapAutolinkPrefixes) {
        wrapAutolinkPrefixes.classList.toggle('disabled-group', !chkAutolinkTickets.checked);
      }
      chrome.storage.local.set({ snowcow_settings: appSettings });
      showToast(
        chkAutolinkTickets.checked
          ? 'Ticket auto-linking enabled on ServiceNow notes & comments'
          : 'Ticket auto-linking disabled (restored plain text)',
        'info'
      );
    });
  }

  if (inputAutolinkPrefixes) {
    inputAutolinkPrefixes.addEventListener('change', () => {
      const formatted = normalizePrefixListInput(inputAutolinkPrefixes.value);
      inputAutolinkPrefixes.value = formatted;
      appSettings.autoLinkPrefixes = formatted;
      chrome.storage.local.set({ snowcow_settings: appSettings });
      showToast('Updated recognized ticket prefixes', 'success');
    });
  }

  if (btnResetAutolinkPrefixes) {
    btnResetAutolinkPrefixes.addEventListener('click', () => {
      appSettings.autoLinkPrefixes = DEFAULT_AUTOLINK_PREFIXES;
      if (inputAutolinkPrefixes) inputAutolinkPrefixes.value = DEFAULT_AUTOLINK_PREFIXES;
      chrome.storage.local.set({ snowcow_settings: appSettings });
      showToast('Restored default ServiceNow ticket prefixes', 'info');
    });
  }

  // Image Defaults listeners
  if (selectDefaultMaxDim) {
    selectDefaultMaxDim.addEventListener('change', () => {
      appSettings.defaultMaxDimension = parseInt(selectDefaultMaxDim.value, 10) || 0;
      chrome.storage.local.set({ snowcow_settings: appSettings });
      showToast(`Default max dimension set to ${selectDefaultMaxDim.value === '0' ? 'Original' : selectDefaultMaxDim.value + 'px'}`, 'info');
    });
  }

  if (selectDefaultQuality) {
    selectDefaultQuality.addEventListener('change', () => {
      appSettings.defaultCompressionQuality = parseFloat(selectDefaultQuality.value) || 0.80;
      chrome.storage.local.set({ snowcow_settings: appSettings });
      showToast(`Default quality set to ${Math.round(appSettings.defaultCompressionQuality * 100)}%`, 'info');
    });
  }

  // Chrome Appearance Settings button
  if (btnOpenChromeAppearance) {
    btnOpenChromeAppearance.addEventListener('click', () => {
      chrome.tabs.create({ url: 'chrome://settings/appearance' }).catch(() => {
        navigator.clipboard.writeText('chrome://settings/appearance');
        showToast('Copied "chrome://settings/appearance" to clipboard!', 'info');
      });
    });
  }

  // Warning reset
  if (btnResetSuppressedWarnings) {
    btnResetSuppressedWarnings.addEventListener('click', () => {
      isExpandWarningSuppressed = false;
      chrome.storage.local.remove(['snowcow_suppress_expand_warning']);
      showToast('Reset complete: Expand Code warning will display again.', 'success');
    });
  }

  // Sync version badge dynamically from manifest & apply Canary 2px border when version contains "canary"
  const settingsVersionLabel = document.getElementById('settings-version-label');
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
    const mf = chrome.runtime.getManifest();
    const displayVer = mf.version_name || mf.version || '';
    if (settingsVersionLabel && displayVer) {
      settingsVersionLabel.textContent = `Snowcow v${displayVer} \u2022 MV3 Side Panel`;
    }
    const isCanaryBuild = /canary/i.test(`${mf.version_name || ''} ${mf.version || ''}`);
    document.body.classList.toggle('is-canary', isCanaryBuild);
  }

  // Non-blocking Toast Notification Helper
  let toastTimer = null;
  function showToast(message, type = 'success') {
    let toast = document.getElementById('psno-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'psno-toast';
      document.body.appendChild(toast);
    }

    toast.className = `toast-notification ${type} show`;
    toast.innerHTML = `<span>${message}</span>`;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3000);
  }

  // Sync OS/browser light vs. dark theme so toolbar icon uses black border on light themes
  if (typeof window.matchMedia === 'function' && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
    const reportTheme = () => {
      chrome.runtime.sendMessage({ action: 'SYNC_COLOR_SCHEME', isDark: Boolean(darkMq.matches) }).catch(() => {});
    };
    reportTheme();
    if (typeof darkMq.addEventListener === 'function') {
      darkMq.addEventListener('change', reportTheme);
    }
  }
});
