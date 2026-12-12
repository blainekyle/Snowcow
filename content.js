// Snowcow - Headless ServiceNow Content Bridge
(() => {
  const currentUrl = window.location.href;

  // Determine if this frame is a ticket form context
  function isTicketFrame() {
    const isKnownDo = /(incident|sc_req_item|sc_task|change_request|problem|task|interaction)\.do/i.test(currentUrl);
    const hasFormElements = !!document.querySelector('textarea[id*="comments"], textarea[id*="work_notes"], [id*="activity-stream"]');
    return isKnownDo || hasFormElements;
  }

  if (!isTicketFrame()) {
    return;
  }

  // Tear down any prior Snowcow bridge instance in this frame on hot-reload / re-injection
  window.dispatchEvent(new CustomEvent('__snowcow_bridge_teardown__'));

  console.log("%c [Snowcow] Headless Bridge Active in Frame: " + currentUrl, "color: #fff; background: #1A5632; padding: 2px 6px; border-radius: 3px; font-weight: bold;");

  let isTornDown = false;
  let monitorTimer = null;

  function isContextAlive() {
    if (isTornDown) return false;
    try {
      return !!(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch (e) {
      return false;
    }
  }

  let suppressNextInput = false;
  let lastPostClickTimestamp = 0;
  let prePostSnapshot = null;
  let lastKnownFieldValues = {
    work_notes: null,
    comments: null
  };

  // Extract specific ticket identifier (e.g. INC0010001, RITM0010001)
  function extractTicketId() {
    // 1. Check ticket number input (e.g. incident.number, sc_req_item.number)
    const numInput = document.querySelector('input[id*="number"], [id*="sys_readonly.number"]');
    if (numInput && numInput.value) {
      const match = numInput.value.match(/\b([A-Z]{2,6}\d{6,8})\b/i);
      if (match) return match[1].toUpperCase();
    }
    // 2. Check document title or URL
    const titleMatch = document.title.match(/\b([A-Z]{2,6}\d{6,8})\b/i);
    if (titleMatch) return titleMatch[1].toUpperCase();

    const urlMatch = currentUrl.match(/\b([A-Z]{2,6}\d{6,8})\b/i);
    if (urlMatch) return urlMatch[1].toUpperCase();

    return 'SN_TICKET';
  }

  // Single-line Krunch minification + DOMParser structural balancing & whitelist export
  function krunchHtml(rawHtml, options = {}) {
    if (!rawHtml || !rawHtml.trim()) return '';
    return globalThis.SnowcowHtml.krunchToCode(rawHtml, options);
  }

  // Multi-line expanded formatting logic for inspection & training (Expand Code mode)
  function beautifyHtml(rawHtml, options = {}) {
    if (!rawHtml || !rawHtml.trim()) return '';
    return globalThis.SnowcowHtml.beautifyToCode(rawHtml, options);
  }

  // Reverse unwrap [code] tags, collapse inter-tag newlines, heal via DOMParser, and normalize <div> -> <p>
  function unwrapCode(val) {
    if (!val || !val.trim()) return '';
    return globalThis.SnowcowHtml.unwrapAndNormalizeImport(val);
  }

  // Find target textarea based on target type ('work_notes' or 'comments')
  function findTargetField(targetType) {
    const isWorkNotes = targetType === 'work_notes';
    const keyword = isWorkNotes ? 'work_notes' : 'comments';

    // 1. Direct activity stream selectors
    let el = document.getElementById(`activity-stream-${keyword}-textarea`);
    if (el) return el;

    // 2. Query textareas matching keyword in ID or name
    const candidates = Array.from(document.querySelectorAll(`textarea[id*="${keyword}"], textarea[name*="${keyword}"]`));
    
    // Check candidate with non-empty content first
    const withVal = candidates.find(c => c.value && c.value.trim().length > 0);
    if (withVal) return withVal;

    // Check visible candidate
    const visible = candidates.find(c => isVisible(c));
    if (visible) return visible;

    // 3. If hidden due to tab/checkbox toggle, check if tab needs activating
    activateStreamTab(isWorkNotes);

    for (const cand of candidates) {
      if (cand.value && cand.value.trim().length > 0) return cand;
      if (isVisible(cand)) return cand;
    }

    return candidates[0] || null;
  }

  function getFieldData(targetType) {
    const el = findTargetField(targetType);
    if (!el) return null;
    const rawVal = el.value || '';
    const htmlVal = unwrapCode(rawVal);
    return {
      hasContent: !!htmlVal.trim(),
      raw: rawVal,
      html: htmlVal
    };
  }

  function isVisible(el) {
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function activateStreamTab(isWorkNotes) {
    const keyword = isWorkNotes ? 'work_notes' : 'comments';
    const toggle = document.querySelector(`input[name*="stream_action"][value*="${keyword}"], button[data-tab*="${keyword}"], [aria-label*="${keyword}"]`);
    if (toggle && typeof toggle.click === 'function') {
      try { toggle.click(); } catch(e) {}
    }
  }

  // Listen for execution commands from pSNo side panel
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'PING_TARGET') {
      const workNotesField = findTargetField('work_notes');
      const commentsField = findTargetField('comments');
      const hasAnyTarget = !!(workNotesField || commentsField);

      sendResponse({
        active: true,
        ticketId: extractTicketId(),
        url: currentUrl,
        hasWorkNotes: !!workNotesField,
        hasComments: !!commentsField,
        ready: hasAnyTarget
      });
      return true;
    }

    // Pull current content from ServiceNow textarea into pSNo
    if (message.action === 'GET_FIELD_CONTENT') {
      const targetType = message.targetField || 'work_notes';
      const targetEl = findTargetField(targetType);
      if (!targetEl) {
        return false;
      }

      const data = getFieldData(targetType);
      sendResponse({
        success: true,
        ticketId: extractTicketId(),
        targetField: targetType,
        data: data
      });
      return true;
    }

    // Pull both fields simultaneously (used on load/sync)
    if (message.action === 'GET_ALL_FIELDS_CONTENT') {
      const wn = getFieldData('work_notes');
      const cm = getFieldData('comments');
      if (!wn && !cm) return false;

      sendResponse({
        success: true,
        ticketId: extractTicketId(),
        workNotes: wn,
        comments: cm
      });
      return true;
    }

    // Swap Work Notes and Comments contents in place on ticket
    if (message.action === 'SWAP_FIELDS') {
      const currentFrameTicket = extractTicketId();
      if (message.expectedTicketId && message.expectedTicketId !== '_unassigned' && message.expectedTicketId !== currentFrameTicket) {
        return false;
      }

      const wnEl = findTargetField('work_notes');
      const cmEl = findTargetField('comments');
      if (!wnEl && !cmEl) return false;

      suppressNextInput = true;
      const wnVal = wnEl ? wnEl.value : '';
      const cmVal = cmEl ? cmEl.value : '';

      if (wnEl) {
        wnEl.value = cmVal;
        wnEl.dispatchEvent(new Event('input', { bubbles: true }));
        wnEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (cmEl) {
        cmEl.value = wnVal;
        cmEl.dispatchEvent(new Event('input', { bubbles: true }));
        cmEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      setTimeout(() => { suppressNextInput = false; }, 80);

      sendResponse({
        success: true,
        ticketId: currentFrameTicket,
        workNotes: getFieldData('work_notes'),
        comments: getFieldData('comments')
      });
      return true;
    }

    // Copy from one field to another in place on ticket
    if (message.action === 'COPY_FIELD') {
      const currentFrameTicket = extractTicketId();
      if (message.expectedTicketId && message.expectedTicketId !== '_unassigned' && message.expectedTicketId !== currentFrameTicket) {
        return false;
      }

      const srcType = message.source;
      const dstType = message.target;
      const srcEl = findTargetField(srcType);
      const dstEl = findTargetField(dstType);
      if (!dstEl) return false;

      suppressNextInput = true;
      let srcVal = srcEl ? srcEl.value : '';
      if (!srcVal && message.fallbackValue) {
        srcVal = krunchHtml(message.fallbackValue);
      }
      dstEl.value = srcVal;
      dstEl.dispatchEvent(new Event('input', { bubbles: true }));
      dstEl.dispatchEvent(new Event('change', { bubbles: true }));
      setTimeout(() => { suppressNextInput = false; }, 80);

      sendResponse({
        success: true,
        ticketId: currentFrameTicket,
        workNotes: getFieldData('work_notes'),
        comments: getFieldData('comments')
      });
      return true;
    }

    // Live continuous forward-sync (pSNo -> ServiceNow) without posting
    if (message.action === 'SYNC_FIELD_VALUE') {
      const currentFrameTicket = extractTicketId();
      if (message.expectedTicketId && message.expectedTicketId !== '_unassigned' && message.expectedTicketId !== currentFrameTicket) {
        console.warn(`[Snowcow] SYNC_FIELD_VALUE aborted: Target ticket mismatch (${message.expectedTicketId} !== ${currentFrameTicket})`);
        sendResponse({ success: false, reason: 'TICKET_MISMATCH', currentTicket: currentFrameTicket });
        return true;
      }

      const targetType = message.targetField || 'work_notes';
      const rawHtml = message.html || '';
      const targetEl = findTargetField(targetType);
      if (!targetEl) {
        return false;
      }

      if (message.healedDiff) {
        console.warn('[Snowcow] Healed malformed HTML before [code] export:', message.healedDiff);
      }

      const isExpanded = !!message.expandCode;
      const exportOpts = { silent: !!message.healedDiff };
      const formattedCode = rawHtml.trim()
        ? (isExpanded ? beautifyHtml(rawHtml, exportOpts) : krunchHtml(rawHtml, exportOpts))
        : '';
      if (targetEl.value !== formattedCode) {
        suppressNextInput = true;
        targetEl.value = formattedCode;
        lastKnownFieldValues[targetType] = formattedCode;
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
        targetEl.dispatchEvent(new Event('change', { bubbles: true }));
        setTimeout(() => { suppressNextInput = false; }, 80);
      }
      sendResponse({ success: true, ticketId: currentFrameTicket });
      return true;
    }
  });

  // Track focused field to inform pSNo of user's active context
  function onFocusIn(e) {
    if (!isContextAlive()) { teardownBridge(); return; }
    const el = e.target;
    if (el && el.tagName === 'TEXTAREA') {
      const id = (el.id || '').toLowerCase();
      if (id.includes('work_notes')) {
        chrome.runtime.sendMessage({ action: 'SN_FIELD_FOCUSED', ticketId: extractTicketId(), field: 'work_notes' }).catch(() => {});
      } else if (id.includes('comments')) {
        chrome.runtime.sendMessage({ action: 'SN_FIELD_FOCUSED', ticketId: extractTicketId(), field: 'comments' }).catch(() => {});
      }
    }
  }
  document.addEventListener('focusin', onFocusIn, true);

  // Track direct user typing inside ServiceNow textarea to update pSNo in real time
  function onFieldInput(e) {
    if (!isContextAlive()) { teardownBridge(); return; }
    if (suppressNextInput) return;
    const el = e.target;
    if (el && el.tagName === 'TEXTAREA') {
      const id = (el.id || '').toLowerCase();
      let fieldType = null;
      if (id.includes('work_notes')) fieldType = 'work_notes';
      else if (id.includes('comments')) fieldType = 'comments';

      if (fieldType) {
        lastKnownFieldValues[fieldType] = el.value || '';
        chrome.runtime.sendMessage({
          action: 'SN_FIELD_INPUT',
          ticketId: extractTicketId(),
          field: fieldType,
          html: unwrapCode(el.value),
          raw: el.value
        }).catch(() => {});
      }
    }
  }
  document.addEventListener('input', onFieldInput, true);

  // Capture current state of fields before a Post/Save action completes
  function capturePrePostSnapshot() {
    if (!isContextAlive()) return;
    const wn = getFieldData('work_notes');
    const cm = getFieldData('comments');
    if ((wn && wn.hasContent) || (cm && cm.hasContent)) {
      prePostSnapshot = {
        ticketId: extractTicketId(),
        workNotes: wn,
        comments: cm,
        timestamp: Date.now()
      };
      const activeField = (wn && wn.hasContent) ? 'work_notes' : 'comments';
      const activeHtml = (wn && wn.hasContent) ? wn.html : (cm ? cm.html : '');
      chrome.storage.local.set({
        psno_last_post: {
          ticketId: prePostSnapshot.ticketId,
          field: activeField,
          html: activeHtml,
          timestamp: Date.now()
        }
      });
    }
  }

  // Intercept clicks on ServiceNow action buttons (Post, Save, Update)
  function onActionClick(e) {
    if (!isContextAlive()) { teardownBridge(); return; }
    const btn = e.target.closest('button, input[type="submit"], input[type="button"], a.btn');
    if (!btn) return;

    const text = (btn.textContent || btn.value || '').trim().toLowerCase();
    const id = (btn.id || '').toLowerCase();
    const isPost = text === 'post' || id.includes('post') || btn.classList.contains('activity-submit');
    const isSaveOrUpdate = text === 'save' || text === 'update' || id.includes('sysverb_update') || id.includes('sysverb_insert');

    if (isPost || isSaveOrUpdate) {
      lastPostClickTimestamp = Date.now();
      capturePrePostSnapshot();
    }
  }
  document.addEventListener('click', onActionClick, true);

  // If page unloads right after clicking Save / Update, persist snapshot for recovery
  function onBeforeUnload() {
    if (!isContextAlive()) return;
    if (Date.now() - lastPostClickTimestamp < 4000 && prePostSnapshot) {
      const activeField = (prePostSnapshot.workNotes && prePostSnapshot.workNotes.hasContent) ? 'work_notes' : 'comments';
      const activeHtml = (prePostSnapshot.workNotes && prePostSnapshot.workNotes.hasContent) ? prePostSnapshot.workNotes.html : (prePostSnapshot.comments ? prePostSnapshot.comments.html : '');
      chrome.storage.local.set({
        psno_last_post: {
          ticketId: prePostSnapshot.ticketId,
          field: activeField,
          html: activeHtml,
          timestamp: Date.now()
        }
      });
    }
  }
  window.addEventListener('beforeunload', onBeforeUnload);

  // Background monitor detecting when ServiceNow textareas are programmatically emptied (e.g. on Post)
  function monitorFieldValues() {
    if (!isContextAlive()) { teardownBridge(); return; }
    if (suppressNextInput) return;

    const checkField = (fieldName) => {
      const el = findTargetField(fieldName);
      if (!el) return;

      const currentVal = el.value || '';
      const prevVal = lastKnownFieldValues[fieldName];

      // Detect transition from non-empty to empty
      if (prevVal !== null && prevVal.trim() !== '' && currentVal.trim() === '') {
        const timeSincePost = Date.now() - lastPostClickTimestamp;
        const isPost = timeSincePost < 10000;
        const previousHtml = unwrapCode(prevVal);

        console.log(`[Snowcow] Detected ${fieldName} cleared in ServiceNow (isPost: ${isPost})`);
        chrome.runtime.sendMessage({
          action: 'SN_FIELD_CLEARED_OR_POSTED',
          ticketId: extractTicketId(),
          field: fieldName,
          previousHtml: previousHtml,
          isPost: isPost
        }).catch(() => {});
      }

      lastKnownFieldValues[fieldName] = currentVal;
    };

    checkField('work_notes');
    checkField('comments');
  }

  monitorTimer = setInterval(monitorFieldValues, 500);

  // Broadcast initial field data on load so pSNo can ingest immediately
  function announceInitialContent() {
    if (!isContextAlive()) { teardownBridge(); return; }
    const wn = getFieldData('work_notes');
    const cm = getFieldData('comments');
    if (wn) lastKnownFieldValues.work_notes = wn.raw;
    if (cm) lastKnownFieldValues.comments = cm.raw;
    if ((wn && wn.hasContent) || (cm && cm.hasContent)) {
      chrome.runtime.sendMessage({
        action: 'SN_INITIAL_FIELDS_DATA',
        ticketId: extractTicketId(),
        workNotes: wn,
        comments: cm
      }).catch(() => {});
    }
  }

  function teardownBridge() {
    if (isTornDown) return;
    isTornDown = true;
    if (monitorTimer) {
      clearInterval(monitorTimer);
      monitorTimer = null;
    }
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('input', onFieldInput, true);
    document.removeEventListener('click', onActionClick, true);
    window.removeEventListener('beforeunload', onBeforeUnload);
    window.removeEventListener('load', announceInitialContent);
    window.removeEventListener('__snowcow_bridge_teardown__', teardownBridge);
  }

  window.addEventListener('__snowcow_bridge_teardown__', teardownBridge);

  setTimeout(announceInitialContent, 200);
  window.addEventListener('load', announceInitialContent);
})();
