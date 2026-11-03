// Snowcow - UI Controller & Two-Way ServiceNow Bridge

document.addEventListener('DOMContentLoaded', () => {
  const editor = document.getElementById('editor');
  const statWords = document.getElementById('stat-words');
  const statChars = document.getElementById('stat-chars');
  const btnClear = document.getElementById('btn-clear');
  const btnRecoverPost = document.getElementById('btn-recover-post');
  const btnExpandCode = document.getElementById('btn-expand-code');
  const modalExpandWarning = document.getElementById('modal-expand-warning');
  const btnModalClose = document.getElementById('btn-modal-close');
  const btnModalCancel = document.getElementById('btn-modal-cancel');
  const btnModalConfirm = document.getElementById('btn-modal-confirm');
  const chkDontWarnExpand = document.getElementById('chk-dont-warn-expand');
  const btnCleanStyles = document.getElementById('btn-clean-styles');
  const btnInsertTable = document.getElementById('btn-insert-table');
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
  const btnOpenChromeAppearance = document.getElementById('btn-open-chrome-appearance');
  const btnResetSuppressedWarnings = document.getElementById('btn-reset-suppressed-warnings');

  // Settings & Sync State
  let syncDirectoryHandle = null;
  let syncFolderName = '';
  let appSettings = {
    defaultMaxDimension: 1200,
    defaultCompressionQuality: 0.80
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

  // Restore Ticket Drafts, Last Post, image gallery, and warning suppressions from local storage
  chrome.storage.local.get([
    'psno_ticket_drafts',
    'psno_field_drafts',
    'psno_target_field',
    'psno_last_post',
    'snowcow_suppress_expand_warning',
    'snowcow_image_gallery',
    'psno_image_gallery',
    'snowcow_templates',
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

    if (result.psno_last_post) {
      lastPost = result.psno_last_post;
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
      if (selectDefaultMaxDim) selectDefaultMaxDim.value = appSettings.defaultMaxDimension;
      if (selectDefaultQuality) selectDefaultQuality.value = appSettings.defaultCompressionQuality;
    }

    if (result.snowcow_image_gallery) {
      gallerySlots = result.snowcow_image_gallery;
    } else if (result.psno_image_gallery) {
      gallerySlots = result.psno_image_gallery;
    }
    updateGalleryBadgeAndStats();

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

    updateExpandCodeButton();
    checkActiveTab();
  });

  function updateRecoverButton() {
    if (!btnRecoverPost) return;
    if (lastPost && lastPost.html && !isContentEmpty(lastPost.html)) {
      btnRecoverPost.disabled = false;
      const snippet = lastPost.html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 36);
      btnRecoverPost.title = `Recover Last Post (${lastPost.ticketId || 'ticket'}): "${snippet}..."`;
    } else {
      btnRecoverPost.disabled = true;
      btnRecoverPost.title = 'Recover Last Post (Disabled: no recent post)';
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

    // 2. Escape key cancels active crop first if cropping, else closes open modals
    if (e.key === 'Escape') {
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

  // Recover Last Post button action
  if (btnRecoverPost) {
    btnRecoverPost.addEventListener('click', () => {
      if (!lastPost || !lastPost.html || isContentEmpty(lastPost.html)) {
        showToast('No recent post available to recover', 'error');
        return;
      }

      const draft = getTicketDraft(currentTicketId);
      draft[currentTargetField] = lastPost.html;
      draft.lastUpdated = Date.now();
      chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

      isInternalSync = true;
      editor.innerHTML = lastPost.html;
      updateStats();
      setTimeout(() => { isInternalSync = false; }, 80);

      pushToServiceNowDebounced();
      editor.focus();
      showToast(`Recovered post from ${lastPost.ticketId || 'ticket'}`, 'success');
    });
  }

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
      if (ticketData && ticketData.hasContent) {
        draft[newTarget] = ticketData.html;
      } else if (lastPost && lastPost.ticketId === currentTicketId && lastPost.field === newTarget && draft[newTarget] === lastPost.html) {
        draft[newTarget] = '';
      }
      isInternalSync = true;
      editor.innerHTML = draft[newTarget] || '<p><br></p>';
      updateStats();
      setTimeout(() => { isInternalSync = false; }, 80);
    });
  }

  // Editor Input & Live Forward-Sync
  editor.addEventListener('input', (e) => {
    // 1. If user typed a root text node, ensure it is formatted as a semantic <p>
    if (editor.firstChild && editor.firstChild.nodeType === 3 && editor.firstChild.textContent.trim() !== '') {
      document.execCommand('formatBlock', false, 'p');
    }

    // 2. Markdown list auto-conversion on space (* or 1.)
    if (e.inputType === 'insertText' && (e.data === ' ' || e.data === '\u00a0')) {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const text = range.startContainer.textContent.substring(0, range.startOffset);
        if (text.endsWith('1.')) {
          document.execCommand('insertOrderedList', false, null);
          const parent = range.startContainer.parentNode;
          if (parent) parent.innerHTML = parent.innerHTML.replace('1.&nbsp;', '').replace('1. ', '');
        } else if (text.endsWith('*') || text.endsWith('-')) {
          document.execCommand('insertUnorderedList', false, null);
          const parent = range.startContainer.parentNode;
          if (parent) parent.innerHTML = parent.innerHTML.replace(/(\*|-)(&nbsp;| )/, '');
        }
      }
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
  function pushToServiceNowDebounced() {
    if (isInternalSync) return;
    clearTimeout(pushTimeout);
    pushTimeout = setTimeout(() => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const targetTab = tabs && (tabs.find(t => t.url && t.url.includes('service-now.com')) || tabs[0]);
        if (!targetTab || !targetTab.id) return;

        const htmlToSend = isContentEmpty(editor) ? '' : sanitizeOutputHtml(editor.innerHTML);

        chrome.tabs.sendMessage(targetTab.id, {
          action: 'SYNC_FIELD_VALUE',
          expectedTicketId: currentTicketId,
          targetField: currentTargetField,
          html: htmlToSend,
          expandCode: isExpandCodeEnabled
        }, () => {});
      });
    }, 250);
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
              draft.work_notes = response.workNotes.html;
              updated = true;
            } else if (lastPost && lastPost.ticketId === resTicket && lastPost.field === 'work_notes' && draft.work_notes === lastPost.html) {
              draft.work_notes = '';
              updated = true;
            }
          }
          if (response.comments) {
            if (response.comments.hasContent) {
              draft.comments = response.comments.html;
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
            draft.work_notes = response.workNotes ? response.workNotes.html : '';
            draft.comments = response.comments ? response.comments.html : '';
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

        const sourceVal = editor.innerHTML;
        chrome.tabs.sendMessage(targetTab.id, {
          action: 'COPY_FIELD',
          expectedTicketId: currentTicketId,
          source: 'work_notes',
          target: 'comments',
          fallbackValue: sourceVal
        }, (response) => {
          if (response && response.success) {
            const draft = getTicketDraft(currentTicketId);
            draft.comments = response.comments ? response.comments.html : sourceVal;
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

        const sourceVal = editor.innerHTML;
        chrome.tabs.sendMessage(targetTab.id, {
          action: 'COPY_FIELD',
          expectedTicketId: currentTicketId,
          source: 'comments',
          target: 'work_notes',
          fallbackValue: sourceVal
        }, (response) => {
          if (response && response.success) {
            const draft = getTicketDraft(currentTicketId);
            draft.work_notes = response.workNotes ? response.workNotes.html : sourceVal;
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
        document.execCommand(command, false, `<${val}>`);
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

  // Table Insertion
  btnInsertTable.addEventListener('click', () => {
    const tableHtml = `
      <table>
        <thead>
          <tr><th>Item</th><th>Status</th><th>Notes</th></tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>Active</td><td>Details</td></tr>
          <tr><td>2</td><td>Pending</td><td>Details</td></tr>
        </tbody>
      </table><p><br></p>
    `;
    document.execCommand('insertHTML', false, tableHtml);
    editor.focus();
    updateStats();

    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = editor.innerHTML;
    draft.lastUpdated = Date.now();
    saveDraftsDebounced();
    pushToServiceNowDebounced();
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
            const maxDim = typeof appSettings.defaultMaxDimension === 'number' ? appSettings.defaultMaxDimension : 1200;
            const maxW = maxDim === 0 ? img.naturalWidth : Math.min(maxDim, img.naturalWidth);
            const targetH = Math.max(1, Math.round((maxW / img.naturalWidth) * img.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = maxW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, maxW, targetH);
            const qual = typeof appSettings.defaultCompressionQuality === 'number'
              ? (appSettings.defaultCompressionQuality > 1 ? appSettings.defaultCompressionQuality / 100 : appSettings.defaultCompressionQuality)
              : 0.80;
            let webpUrl = canvas.toDataURL('image/webp', qual);
            if (!webpUrl || !webpUrl.startsWith('data:image/webp')) {
              webpUrl = canvas.toDataURL('image/jpeg', qual);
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
        const qualPct = appSettings.defaultCompressionQuality <= 1
          ? Math.round(appSettings.defaultCompressionQuality * 100)
          : Math.round(appSettings.defaultCompressionQuality);
        sliderQuality.value = qualPct;
        if (labelQualityVal) labelQualityVal.textContent = qualPct + '%';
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

  function saveTemplatesToStorage() {
    chrome.storage.local.set({ snowcow_templates: userTemplates });
    try {
      chrome.storage.sync.set({ snowcow_templates: userTemplates }).catch(() => {});
    } catch (e) {}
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

    if (mode === 'replace') {
      editor.innerHTML = contentHtml;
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
          tempDiv.innerHTML = contentHtml;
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
        tempDiv.innerHTML = contentHtml;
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
        document.execCommand(cmd, false, `<${val}>`);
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
        const newTemplate = {
          id: 'tmpl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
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
          const imported = JSON.parse(ev.target.result);
          if (!Array.isArray(imported)) {
            throw new Error('Root JSON must be an array of templates');
          }
          const validTemplates = imported.filter(t => t && t.title && t.content);
          if (validTemplates.length === 0) {
            showToast('No valid templates found in the JSON file', 'warning');
            return;
          }

          let added = 0;
          let updated = 0;
          validTemplates.forEach(item => {
            const existingIdx = userTemplates.findIndex(t => t.id === item.id);
            if (existingIdx !== -1) {
              userTemplates[existingIdx] = {
                ...userTemplates[existingIdx],
                ...item,
                updated: Date.now()
              };
              updated++;
            } else {
              userTemplates.push({
                id: item.id || ('tmpl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5)),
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

  // --- Nuanced Semantic Ruleset Ported from Original pSNo 2.0 ---
  function semanticCleanup(container) {
    // 1. MS Word & Inline CSS Pre-processor: convert styled spans/divs into semantic tags
    container.querySelectorAll('*').forEach(el => {
      if (el.style) {
        const fontWeight = el.style.fontWeight || '';
        const fontStyle = el.style.fontStyle || '';
        const textDec = el.style.textDecoration || '';

        if (fontWeight === 'bold' || fontWeight === 'bolder' || parseInt(fontWeight) >= 700) {
          if (el.tagName !== 'B' && el.tagName !== 'STRONG' && !/^H[1-6]$/.test(el.tagName)) {
            el.innerHTML = `<b>${el.innerHTML}</b>`;
          }
        }
        if (fontStyle === 'italic' || fontStyle === 'oblique') {
          if (el.tagName !== 'I' && el.tagName !== 'EM') {
            el.innerHTML = `<i>${el.innerHTML}</i>`;
          }
        }
        if (textDec.includes('underline')) {
          if (el.tagName !== 'U') {
            el.innerHTML = `<u>${el.innerHTML}</u>`;
          }
        }

        if (el.style.fontSize && !/^H[1-6]$/.test(el.tagName)) {
          let sizePx = parseFloat(el.style.fontSize);
          if (el.style.fontSize.includes('pt')) sizePx *= 1.333;
          if (el.style.fontSize.includes('em') || el.style.fontSize.includes('rem')) sizePx *= 16;

          if (sizePx >= 24) {
            el.innerHTML = `<h3>${el.innerHTML}</h3>`;
          } else if (sizePx >= 18) {
            el.innerHTML = `<h4>${el.innerHTML}</h4>`;
          }
        }
      }
    });

    // 2. Whitelist of permitted tags
    const allowedTags = [
      'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'b', 'i', 'u', 'strong', 'em', 'strike', 's',
      'ul', 'ol', 'li', 'a', 'br', 'hr',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'blockquote'
    ];

    const traverseAndClean = (node) => {
      for (let i = node.childNodes.length - 1; i >= 0; i--) {
        const child = node.childNodes[i];

        // Nuke comments
        if (child.nodeType === Node.COMMENT_NODE) {
          child.remove();
          continue;
        }

        if (child.nodeType === Node.ELEMENT_NODE) {
          const tagName = child.tagName.toLowerCase();

          // Nuke MS Word namespaces and unwanted tags
          if (tagName.includes(':') || ['style', 'xml', 'meta', 'link', 'script', 'title'].includes(tagName)) {
            child.remove();
            continue;
          }

          traverseAndClean(child);

          // Strip all attributes except src, href, target, alt
          for (let j = child.attributes.length - 1; j >= 0; j--) {
            const attr = child.attributes[j];
            if (!['src', 'href', 'target', 'alt'].includes(attr.name.toLowerCase())) {
              child.removeAttribute(attr.name);
            }
          }

          if (!allowedTags.includes(tagName)) {
            child.replaceWith(...child.childNodes);
          }
        }
      }
    };

    traverseAndClean(container);

    const replaceTag = (element, newTagName) => {
      if (!element || !element.parentNode) return null;
      const newElement = document.createElement(newTagName);
      newElement.innerHTML = element.innerHTML;
      element.parentNode.replaceChild(newElement, element);
      return newElement;
    };

    // Promote headers nested in <p>
    const headers = container.querySelectorAll('p > h1, p > h2, p > h3, p > h4, p > h5, p > h6');
    headers.forEach(header => {
      const parent = header.parentNode;
      if (parent.nodeName === 'P' && parent.childNodes.length === 1) {
        parent.replaceWith(header);
      }
    });

    // Force target="_blank" on links
    container.querySelectorAll('a').forEach(link => link.setAttribute('target', '_blank'));

    // Convert all divs into paragraphs
    container.querySelectorAll('div').forEach(el => {
      replaceTag(el, 'p');
    });

    // Auto-convert markdown bullet / ordered lines in paragraphs
    let children = Array.from(container.children);
    let currentList = null;
    let listType = null;
    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (!el || ['UL', 'OL'].includes(el.tagName)) {
        currentList = null;
        continue;
      }
      const text = el.textContent.trim();
      const isUnordered = /^\s*([*•-])\s+/.exec(text);
      const isOrdered = /^\s*(\d+\.|[a-z][.)])\s+/.exec(text);
      if (['P', 'DIV'].includes(el.tagName) && (isUnordered || isOrdered)) {
        const marker = isUnordered ? isUnordered[0] : isOrdered[0];
        const newType = isUnordered ? 'ul' : 'ol';
        if (!currentList || listType !== newType) {
          currentList = document.createElement(newType);
          listType = newType;
          container.insertBefore(currentList, el);
        }
        const listItem = document.createElement('li');
        el.innerHTML = el.innerHTML.trim().replace(new RegExp('^' + marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '').trim();
        listItem.innerHTML = el.innerHTML;
        currentList.appendChild(listItem);
        el.remove();
      } else {
        currentList = null;
      }
    }

    // Wrap any loose root text or inline nodes into <p>
    const rootChildren = Array.from(container.childNodes);
    let currentP = null;
    rootChildren.forEach(child => {
      const isBlock = child.nodeType === Node.ELEMENT_NODE &&
        /^(P|H[1-6]|UL|OL|LI|TABLE|THEAD|TBODY|TR|TH|TD|BLOCKQUOTE|HR|PRE)$/i.test(child.tagName);
      if (isBlock) {
        currentP = null;
      } else {
        if (!currentP) {
          currentP = document.createElement('p');
          child.parentNode.insertBefore(currentP, child);
        }
        currentP.appendChild(child);
      }
    });

    // Preserve empty paragraphs with &nbsp; so ServiceNow does not collapse them
    container.querySelectorAll('p').forEach(el => {
      const hasText = el.textContent.trim().length > 0;
      const hasMedia = el.querySelector('img, iframe, canvas, svg, hr');
      if (!hasText && !hasMedia && el.parentNode) {
        el.innerHTML = '&nbsp;';
      }
    });
  }

  function sanitizeOutputHtml(rawHtml) {
    if (!rawHtml || !rawHtml.trim()) return '';
    if (isContentEmpty(rawHtml)) return '';
    const temp = document.createElement('div');
    temp.innerHTML = rawHtml;
    semanticCleanup(temp);
    if (isContentEmpty(temp)) return '';
    return temp.innerHTML;
  }

  // Clean Styles (strips messy inline styles & Word artifacts while preserving semantic HTML)
  btnCleanStyles.addEventListener('click', () => {
    semanticCleanup(editor);
    updateStats();

    const draft = getTicketDraft(currentTicketId);
    draft[currentTargetField] = editor.innerHTML;
    draft.lastUpdated = Date.now();
    chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });
    pushToServiceNowDebounced();
    showToast('Cleaned non-standard styles & structure', 'success');
  });

  // Clear Editor
  btnClear.addEventListener('click', () => {
    if (isContentEmpty(editor) || confirm('Clear the current editor text?')) {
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

        const ticketNumMatch = title.match(/\b([A-Z]{2,6}\d{6,8})\b/i) || url.match(/\b([A-Z]{2,6}\d{6,8})\b/i);

        let detectedTicketId = '_unassigned';
        let label = 'ServiceNow Active';

        if (ticketNumMatch && ticketNumMatch[1]) {
          detectedTicketId = ticketNumMatch[1].toUpperCase();
          label = `${detectedTicketId} Active`;
        } else if (url.includes('sc_req_item.do')) {
          label = 'RITM Active';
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
          draft.work_notes = message.workNotes.html;
          updated = true;
        } else if (lastPost && lastPost.ticketId === tid && lastPost.field === 'work_notes' && draft.work_notes === lastPost.html) {
          draft.work_notes = '';
          updated = true;
        }
      }
      if (message.comments) {
        if (message.comments.hasContent) {
          draft.comments = message.comments.html;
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

      // Save previous content as lastPost for recovery
      if (message.previousHtml && !isContentEmpty(message.previousHtml)) {
        lastPost = {
          ticketId: tid,
          field: message.field,
          html: message.previousHtml,
          timestamp: Date.now()
        };
        chrome.storage.local.set({ psno_last_post: lastPost });
        updateRecoverButton();
      }

      // Clear draft for this field
      draft[message.field] = '';
      draft.lastUpdated = Date.now();
      chrome.storage.local.set({ psno_ticket_drafts: ticketDrafts });

      // If active editor is currently viewing this ticket and field, clear the editor
      if (tid === currentTicketId && message.field === currentTargetField) {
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
      const incomingHtml = (message.html && !isContentEmpty(message.html)) ? message.html : '';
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

  // Local Folder Sync logic
  function updateSyncFolderUI(folderName) {
    if (!syncFolderStatus) return;
    if (folderName) {
      syncFolderStatus.textContent = `Connected: ${folderName}`;
      syncFolderStatus.className = 'sync-status-badge connected';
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
        updateSyncFolderUI(syncFolderName);

        // Auto-export templates to folder
        const fileHandle = await syncDirectoryHandle.getFileHandle('snowcow_templates.json', { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(JSON.stringify(userTemplates, null, 2));
        await writable.close();

        showToast(`Connected & mirrored templates to "${syncFolderName}"!`, 'success');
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
      if (!syncDirectoryHandle) {
        showToast('Please click "Connect Local Folder" to re-authorize sync.', 'warning');
        return;
      }
      try {
        const fileHandle = await syncDirectoryHandle.getFileHandle('snowcow_templates.json', { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(JSON.stringify(userTemplates, null, 2));
        await writable.close();
        showToast('Templates synced with local folder successfully!', 'success');
      } catch (err) {
        console.error('[Snowcow] Folder sync error:', err);
        showToast('Sync error: ' + (err.message || 'Permission expired. Please re-connect folder.'), 'error');
      }
    });
  }

  if (btnDisconnectSyncFolder) {
    btnDisconnectSyncFolder.addEventListener('click', () => {
      syncDirectoryHandle = null;
      syncFolderName = '';
      chrome.storage.local.remove(['snowcow_sync_folder_name']);
      updateSyncFolderUI('');
      showToast('Disconnected local sync folder.', 'info');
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
});
