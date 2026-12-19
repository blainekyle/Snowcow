// Snowcow - Headless ServiceNow Content Bridge

// Pure Ticket Auto-Linker Pattern & Agent Shell URL Engine
const SnowcowTicketLinker = (() => {
  const DEFAULT_TICKET_PREFIXES = 'INC, RITM, REQ, SCTASK, CHG, PRB, TASK, CTASK, PTASK, IMS';

  const PREFIX_TO_TABLE_DO = {
    INC: 'incident.do',
    RITM: 'sc_req_item.do',
    REQ: 'sc_request.do',
    SCTASK: 'sc_task.do',
    CHG: 'change_request.do',
    CTASK: 'change_task.do',
    PRB: 'problem.do',
    PTASK: 'problem_task.do',
    IMS: 'interaction.do',
    TASK: 'task.do'
  };

  function parseTicketPrefixes(rawInput) {
    const src = typeof rawInput === 'string' && rawInput.trim()
      ? rawInput
      : DEFAULT_TICKET_PREFIXES;
    const seen = new Set();
    const out = [];
    for (const token of src.split(/[,;\s]+/)) {
      const clean = token.trim().toUpperCase();
      if (!clean) continue;
      if (/^[A-Z][A-Z0-9]{1,9}$/.test(clean) && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    // Sort longest prefix first so SCTASK / CTASK / PTASK match before TASK
    out.sort((a, b) => b.length - a.length || a.localeCompare(b));
    return out;
  }

  function buildTicketRegex(prefixesInput) {
    const prefixes = Array.isArray(prefixesInput)
      ? prefixesInput
      : parseTicketPrefixes(prefixesInput);
    if (prefixes.length === 0) return null;
    const escaped = prefixes.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`\\b(${escaped.join('|')})(\\d{6,10})\\b`, 'gi');
  }

  function buildAgentTicketUrl(origin, prefixUpper, ticketUpper, { newTab = true } = {}) {
    const cleanOrigin = String(origin || '').replace(/\/+$/, '');
    const pfx = String(prefixUpper || '').toUpperCase();
    const num = String(ticketUpper || '').toUpperCase();

    let innerUri;
    if (pfx === 'KB') {
      innerUri = `kb_view.do?sysparm_article=${num}`;
    } else {
      const tableDo = PREFIX_TO_TABLE_DO[pfx] || 'task.do';
      innerUri = `${tableDo}?sysparm_query=number=${num}`;
    }

    if (!newTab) {
      return `${cleanOrigin}/${innerUri}`;
    }
    return `${cleanOrigin}/nav_to.do?uri=${encodeURIComponent(innerUri)}`;
  }

  function findTicketMatchesInText(text, ticketRegex, currentTicketUpper = '') {
    if (!text || text.length < 8 || !ticketRegex || !/\d{6}/.test(text)) {
      return [];
    }

    // Identify bare http(s):// URL spans in plain text so we never split a raw URL mid-string
    const urlSpans = [];
    const urlRe = /https?:\/\/\S+/gi;
    let um;
    while ((um = urlRe.exec(text)) !== null) {
      urlSpans.push([um.index, um.index + um[0].length]);
    }

    ticketRegex.lastIndex = 0;
    const matches = [];
    let m;
    while ((m = ticketRegex.exec(text)) !== null) {
      const start = m.index;
      const rawText = m[0];
      const end = start + rawText.length;

      // Skip if embedded inside a plain-text URL
      if (urlSpans.some(([uStart, uEnd]) => start >= uStart && end <= uEnd)) {
        continue;
      }

      // Skip hostname / email / filename tokens like srv-inc1234567, user@inc1234567, file.inc1234567
      const prevChar = start > 0 ? text[start - 1] : '';
      const nextChar = end < text.length ? text[end] : '';
      if (prevChar === '-' || prevChar === '@' || prevChar === '.' || nextChar === '@') {
        continue;
      }

      const prefixUpper = m[1].toUpperCase();
      const ticketUpper = (m[1] + m[2]).toUpperCase();

      // Never self-link the currently open ticket
      if (currentTicketUpper && ticketUpper === currentTicketUpper) {
        continue;
      }

      matches.push({
        start,
        end,
        rawText,
        prefixUpper,
        ticketUpper
      });
    }
    return matches;
  }

  return {
    DEFAULT_TICKET_PREFIXES,
    PREFIX_TO_TABLE_DO,
    parseTicketPrefixes,
    buildTicketRegex,
    buildAgentTicketUrl,
    findTicketMatchesInText
  };
})();
globalThis.SnowcowTicketLinker = SnowcowTicketLinker;

(() => {
  const currentUrl = window.location.href;
  if (!currentUrl) return;

  // Determine if this frame is a ticket / journal / non-form ServiceNow content frame
  function isTicketFrame() {
    const isKnownDo = /(incident|sc_req_item|sc_request|sc_task|change_request|change_task|problem|problem_task|task|interaction|kb_view)\.do/i.test(currentUrl);
    const hasFormElements = !!(typeof document !== 'undefined' && document.querySelector && document.querySelector('textarea[id*="comments"], textarea[id*="work_notes"], [id*="activity-stream"], .sn-widget-textblock-body'));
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
    // 1. Prefer canonical ServiceNow record number inputs (*.number / sys_readonly.*.number)
    //    before broad *number* inputs so custom phone/serial/PO fields never false-match.
    const numInputs = document.querySelectorAll(
      'input[id$=".number"], [id*="sys_readonly."][id$="number"], input[name$=".number"], input[id*="number"], [id*="sys_readonly.number"]'
    );
    for (const numInput of numInputs) {
      if (numInput && numInput.value) {
        const match = numInput.value.match(/\b([A-Z]{2,10}\d{6,10})\b/i);
        if (match) return match[1].toUpperCase();
      }
    }
    // 2. Check document title or URL
    const titleMatch = document.title.match(/\b([A-Z]{2,10}\d{6,10})\b/i);
    if (titleMatch) return titleMatch[1].toUpperCase();

    const urlMatch = currentUrl.match(/\b([A-Z]{2,10}\d{6,10})\b/i);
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

  function detectSingleStreamTextareaField(singleEl) {
    if (!singleEl) return null;
    const labelStr = `${singleEl.getAttribute('placeholder') || ''} ${singleEl.getAttribute('aria-label') || ''}`;
    if (/work[\s_-]*notes/i.test(labelStr)) return 'work_notes';
    if (/comments/i.test(labelStr)) return 'comments';

    const container = singleEl.closest('.sn-stream, .sn-form-inline-stream-container, .activity-stream-textarea-container') || document;
    const checkedToggle = container.querySelector('input[type="checkbox"][ng-model*="checked"]:checked, input[name*="work_notes"]:checked');
    if (checkedToggle) return 'work_notes';
    return null;
  }

  // Find target textarea based on target type ('work_notes' or 'comments')
  function findTargetField(targetType, { allowActivate = false } = {}) {
    const isWorkNotes = targetType === 'work_notes';
    const keyword = isWorkNotes ? 'work_notes' : 'comments';

    // 1. Dual-input activity stream textarea (#activity-stream-comments-textarea / #activity-stream-work_notes-textarea)
    const dualEl = document.getElementById(`activity-stream-${keyword}-textarea`);
    const singleEl = document.getElementById('activity-stream-textarea');
    if (dualEl && (isVisible(dualEl) || !singleEl || !isVisible(singleEl))) {
      return dualEl;
    }

    // 2. Single-input UI16 activity stream (#activity-stream-textarea bound to Angular inputTypeValue)
    if (singleEl && isVisible(singleEl)) {
      let activeSingle = detectSingleStreamTextareaField(singleEl);
      if (activeSingle === targetType) {
        return singleEl;
      }
      if (allowActivate) {
        activateStreamTab(isWorkNotes);
        activeSingle = detectSingleStreamTextareaField(singleEl);
        if (activeSingle === targetType) {
          return singleEl;
        }
      }
      // Do not fall through to hidden legacy g_form textareas while sn-stream single-input mode owns the journal
      return null;
    }

    // 3. Query textareas matching keyword in ID or name (classic non-stream forms)
    const candidates = Array.from(document.querySelectorAll(`textarea[id*="${keyword}"], textarea[name*="${keyword}"]`));

    // Prefer visible candidate first so hidden legacy inputs never shadow live visible ones
    const visible = candidates.find(c => isVisible(c));
    if (visible) return visible;

    const withVal = candidates.find(c => c.value && c.value.trim().length > 0);
    if (withVal) return withVal;

    // 4. If hidden due to tab/checkbox toggle and caller requested activation, try activating
    if (allowActivate) {
      activateStreamTab(isWorkNotes);
      const afterToggleDual = document.getElementById(`activity-stream-${keyword}-textarea`);
      if (afterToggleDual && isVisible(afterToggleDual)) return afterToggleDual;
      for (const cand of candidates) {
        if (isVisible(cand)) return cand;
      }
    }

    return candidates[0] || null;
  }

  function getFieldData(targetType) {
    const el = findTargetField(targetType, { allowActivate: false });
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
    const toggle = document.querySelector(
      `input[name*="stream_action"][value*="${keyword}"], button[data-tab*="${keyword}"], [aria-label*="${keyword}"], .sn-stream input[type="checkbox"][ng-change*="changeInputType"]`
    );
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
      const targetEl = findTargetField(targetType, { allowActivate: true });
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

  function resolveTextareaFieldType(el) {
    if (!el || el.tagName !== 'TEXTAREA') return null;
    const id = (el.id || '').toLowerCase();
    if (id.includes('work_notes')) return 'work_notes';
    if (id.includes('comments')) return 'comments';
    if (id === 'activity-stream-textarea') return detectSingleStreamTextareaField(el);
    return null;
  }

  // Track focused field to inform pSNo of user's active context
  function onFocusIn(e) {
    if (!isContextAlive()) { teardownBridge(); return; }
    const fieldType = resolveTextareaFieldType(e.target);
    if (fieldType) {
      chrome.runtime.sendMessage({ action: 'SN_FIELD_FOCUSED', ticketId: extractTicketId(), field: fieldType }).catch(() => {});
    }
  }
  document.addEventListener('focusin', onFocusIn, true);

  // Track direct user typing inside ServiceNow textarea to update pSNo in real time
  function onFieldInput(e) {
    if (!isContextAlive()) { teardownBridge(); return; }
    if (suppressNextInput) return;
    const el = e.target;
    const fieldType = resolveTextareaFieldType(el);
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

  // =========================================================================
  // Scoped DOM Ticket Number Auto-Linker (Comments, Work Notes & Non-Form HTML)
  // =========================================================================

  // Strictly target posted comments, work notes, activity stream bodies, and non-form HTML blocks
  // (intentionally skipping ticket form fields, reference inputs, and related-list tables).
  const AUTOLINK_ROOT_SELECTOR = [
    'sn-html-content-wrapper',
    '.sn-widget-textblock-body',
    '.sn-card-component_records',
    '.sn-card-component_summary',
    '.sn-card-component-content',
    '.h-card_comments',
    'ul.activities-form .activity_data',
    '.journal-field-text',
    '.journal-output',
    '.activity-stream-entry',
    '.kb-article-content',
    '.kb_article_body',
    '.sc_item_description',
    '.cat_item_desc',
    '.html_field_readonly',
    '.render_html',
    '.email-body',
    '.sn-act-body'
  ].join(', ');

  const AUTOLINK_EXCLUDED_SELECTOR = [
    'a',
    'button',
    'input',
    'textarea',
    'select',
    'option',
    'label',
    'script',
    'style',
    'noscript',
    'template',
    'code',
    'pre',
    'svg',
    'canvas',
    '[contenteditable="true"]',
    '[contenteditable=""]',
    '.sn-stream-input-container',
    '.journal-input',
    '.form-control',
    '.element_reference',
    '.input_controls'
  ].join(', ');

  const AUTOLINK_STYLE_ID = 'snowcow-ticket-autolink-styles';
  const AUTOLINK_CLASS = 'snowcow-ticket-autolink';
  const AUTOLINK_CSS_TEXT = `
    a.${AUTOLINK_CLASS},
    .polaris a.${AUTOLINK_CLASS} {
      color: #1d6ce0;
      text-decoration: underline;
      text-decoration-style: dotted;
      text-underline-offset: 2px;
      cursor: pointer;
    }
    a.${AUTOLINK_CLASS}:hover,
    .polaris a.${AUTOLINK_CLASS}:hover {
      color: #134ea8;
      text-decoration-style: solid;
    }
  `;

  let autoLinkEnabled = true;
  let autoLinkPrefixesStr = SnowcowTicketLinker.DEFAULT_TICKET_PREFIXES;
  let activeTicketRegex = SnowcowTicketLinker.buildTicketRegex(autoLinkPrefixesStr);
  let autoLinkObserver = null;
  let autoLinkFlushTimer = null;
  let pendingAutoLinkNodes = new Set();
  let isMutatingAutoLinks = false;
  const observedStreamIframes = new WeakSet();
  const observedShadowRoots = new WeakSet();
  const shadowRootObservers = [];
  const trackedShadowRoots = new Set();

  // Works for both Document (injects into <head>) and open ShadowRoot (injects directly into shadowRoot)
  function ensureAutoLinkStylesInTarget(styleTarget, ownerDoc = document) {
    if (!styleTarget || !ownerDoc) return;
    const isShadow = styleTarget.nodeType === 11;
    const container = isShadow ? styleTarget : (styleTarget.head || styleTarget.documentElement);
    if (!container) return;
    if (styleTarget.querySelector && styleTarget.querySelector(`#${AUTOLINK_STYLE_ID}`)) return;
    const styleEl = ownerDoc.createElement('style');
    styleEl.id = AUTOLINK_STYLE_ID;
    styleEl.textContent = AUTOLINK_CSS_TEXT;
    container.appendChild(styleEl);
  }

  function removeAutoLinkStylesInTarget(styleTarget) {
    if (!styleTarget || !styleTarget.querySelector) return;
    const el = styleTarget.querySelector(`#${AUTOLINK_STYLE_ID}`);
    if (el) el.remove();
  }

  function observeOpenShadowRoot(shadowRoot, ownerDoc = document) {
    if (!shadowRoot || observedShadowRoots.has(shadowRoot)) return;
    observedShadowRoots.add(shadowRoot);
    trackedShadowRoots.add(shadowRoot);

    let srTimer = null;
    const srObs = new MutationObserver((mutations) => {
      if (isTornDown || !autoLinkEnabled || isMutatingAutoLinks) return;
      let relevant = false;
      for (const mut of mutations) {
        for (const added of mut.addedNodes) {
          if (added.nodeType === 1) {
            if (added.id === AUTOLINK_STYLE_ID || (added.classList && added.classList.contains(AUTOLINK_CLASS))) {
              continue;
            }
            relevant = true;
            break;
          } else if (added.nodeType === 3) {
            if (!added.parentElement || !added.parentElement.classList.contains(AUTOLINK_CLASS)) {
              relevant = true;
              break;
            }
          }
        }
        if (relevant) break;
      }
      if (relevant && !srTimer) {
        srTimer = setTimeout(() => {
          srTimer = null;
          if (!isTornDown && autoLinkEnabled) {
            linkifyContainerSubtree(shadowRoot, ownerDoc, shadowRoot);
          }
        }, 80);
      }
    });
    srObs.observe(shadowRoot, { childList: true, subtree: true });
    shadowRootObservers.push({
      observer: srObs,
      cancelTimer: () => { if (srTimer) { clearTimeout(srTimer); srTimer = null; } }
    });
  }

  function getAccessibleStreamIframeDocs() {
    const docs = [];
    const iframes = document.querySelectorAll('.h-card iframe, .sn-card-component iframe, .email-body iframe');
    for (const frame of iframes) {
      try {
        const subDoc = frame.contentDocument;
        if (subDoc && subDoc.body) {
          docs.push(subDoc);
          if (!observedStreamIframes.has(frame)) {
            observedStreamIframes.add(frame);
            frame.addEventListener('load', () => {
              if (!isTornDown && autoLinkEnabled) {
                try {
                  if (frame.contentDocument && frame.contentDocument.body) {
                    linkifyContainerSubtree(frame.contentDocument.body, frame.contentDocument, null);
                  }
                } catch (e) {}
              }
            });
          }
        }
      } catch (e) {
        // Cross-origin frame — ignore safely
      }
    }
    return docs;
  }

  function linkifyContainerSubtree(rootNode, ownerDoc = document, enclosingShadowRoot = null) {
    if (!rootNode || !autoLinkEnabled || !activeTicketRegex || !ownerDoc) return;
    const nType = rootNode.nodeType;
    if (nType !== 1 && nType !== 11) return;
    if (nType === 1 && rootNode.closest && rootNode.closest(AUTOLINK_EXCLUDED_SELECTOR)) return;

    const currentTicket = extractTicketId();
    const currentTicketUpper = (currentTicket && currentTicket !== 'SN_TICKET') ? currentTicket.toUpperCase() : '';
    const hostOrigin = window.location.origin;

    const childShadowRoots = [];
    if (nType === 1 && rootNode.shadowRoot) {
      childShadowRoots.push(rootNode.shadowRoot);
    }

    const walker = ownerDoc.createTreeWalker(
      rootNode,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (node.nodeType === 1) {
            if (node.matches && node.matches(AUTOLINK_EXCLUDED_SELECTOR)) {
              return NodeFilter.FILTER_REJECT;
            }
            if (node.shadowRoot) {
              childShadowRoots.push(node.shadowRoot);
            }
            return NodeFilter.FILTER_SKIP;
          }
          if (node.nodeType === 3) {
            const val = node.nodeValue;
            if (!val || val.length < 8 || !/\d{6}/.test(val)) {
              return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_SKIP;
        }
      }
    );

    const textNodes = [];
    let cur = walker.nextNode();
    while (cur) {
      textNodes.push(cur);
      cur = walker.nextNode();
    }

    if (textNodes.length > 0) {
      isMutatingAutoLinks = true;
      try {
        let injectedAny = false;
        for (const tNode of textNodes) {
          if (!tNode.parentNode) continue;
          const text = tNode.nodeValue || '';
          const matches = SnowcowTicketLinker.findTicketMatchesInText(text, activeTicketRegex, currentTicketUpper);
          if (matches.length === 0) continue;

          const frag = ownerDoc.createDocumentFragment();
          let lastIdx = 0;

          for (const hit of matches) {
            if (hit.start > lastIdx) {
              frag.appendChild(ownerDoc.createTextNode(text.slice(lastIdx, hit.start)));
            }
            const anchor = ownerDoc.createElement('a');
            anchor.className = AUTOLINK_CLASS;
            anchor.dataset.snowcowTicket = hit.ticketUpper;
            anchor.href = SnowcowTicketLinker.buildAgentTicketUrl(hostOrigin, hit.prefixUpper, hit.ticketUpper, { newTab: true });
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            anchor.title = `Open ${hit.ticketUpper} in ServiceNow Agent View (new tab)`;
            anchor.textContent = hit.rawText;
            frag.appendChild(anchor);
            lastIdx = hit.end;
          }

          if (lastIdx < text.length) {
            frag.appendChild(ownerDoc.createTextNode(text.slice(lastIdx)));
          }

          tNode.parentNode.replaceChild(frag, tNode);
          injectedAny = true;
        }

        if (injectedAny) {
          ensureAutoLinkStylesInTarget(enclosingShadowRoot || ownerDoc, ownerDoc);
        }
      } finally {
        isMutatingAutoLinks = false;
      }
    }

    // Descend into open Shadow Roots (e.g. ServiceNow <sn-html-content-wrapper> #shadow-root)
    for (const sr of childShadowRoots) {
      trackedShadowRoots.add(sr);
      observeOpenShadowRoot(sr, ownerDoc);
      linkifyContainerSubtree(sr, ownerDoc, sr);
    }
  }

  function scanAllScopedTicketRegions() {
    if (isTornDown || !autoLinkEnabled || !activeTicketRegex) return;
    const roots = Array.from(document.querySelectorAll(AUTOLINK_ROOT_SELECTOR));
    for (const root of roots) {
      linkifyContainerSubtree(root, document, null);
    }
    // Also linkify accessible same-origin email / HTML stream iframes inside activity cards
    const iframeDocs = getAccessibleStreamIframeDocs();
    for (const subDoc of iframeDocs) {
      linkifyContainerSubtree(subDoc.body, subDoc, null);
    }
  }

  function unwrapAutoLinksInRoot(queryRoot, ownerDoc = document) {
    if (!queryRoot || !queryRoot.querySelectorAll) return;
    const links = Array.from(queryRoot.querySelectorAll(`a.${AUTOLINK_CLASS}`));
    if (links.length === 0) {
      removeAutoLinkStylesInTarget(queryRoot);
      return;
    }
    isMutatingAutoLinks = true;
    try {
      const parentsToNormalize = new Set();
      for (const a of links) {
        const parent = a.parentNode;
        if (!parent) continue;
        parent.replaceChild(ownerDoc.createTextNode(a.textContent || ''), a);
        parentsToNormalize.add(parent);
      }
      for (const p of parentsToNormalize) {
        if (p && typeof p.normalize === 'function') p.normalize();
      }
      removeAutoLinkStylesInTarget(queryRoot);
    } finally {
      isMutatingAutoLinks = false;
    }
  }

  function collectExistingShadowRootsInScopedRegions() {
    const roots = document.querySelectorAll(AUTOLINK_ROOT_SELECTOR);
    const visit = (el) => {
      if (!el) return;
      if (el.shadowRoot) {
        trackedShadowRoots.add(el.shadowRoot);
        for (const inner of el.shadowRoot.querySelectorAll('*')) {
          if (inner.shadowRoot) visit(inner);
        }
      }
      if (el.querySelectorAll) {
        for (const child of el.querySelectorAll('*')) {
          if (child.shadowRoot) visit(child);
        }
      }
    };
    for (const r of roots) visit(r);
  }

  function unwrapAllAutoLinks() {
    collectExistingShadowRootsInScopedRegions();
    unwrapAutoLinksInRoot(document, document);
    for (const sr of trackedShadowRoots) {
      unwrapAutoLinksInRoot(sr, sr.ownerDocument || document);
    }
    for (const subDoc of getAccessibleStreamIframeDocs()) {
      unwrapAutoLinksInRoot(subDoc, subDoc);
    }
  }

  function flushPendingAutoLinkMutations() {
    autoLinkFlushTimer = null;
    if (isTornDown || !autoLinkEnabled || !activeTicketRegex) {
      pendingAutoLinkNodes.clear();
      return;
    }
    const batch = Array.from(pendingAutoLinkNodes);
    pendingAutoLinkNodes.clear();

    const targetsToScan = new Set();
    for (const node of batch) {
      if (!node || !node.isConnected || node.nodeType !== 1) continue;
      if (node.classList && node.classList.contains(AUTOLINK_CLASS)) continue;

      // Case 1: Added/updated node is inside (or is itself) a comment/note/non-form HTML region
      const enclosingRoot = node.matches && node.matches(AUTOLINK_ROOT_SELECTOR)
        ? node
        : (node.closest ? node.closest(AUTOLINK_ROOT_SELECTOR) : null);
      if (enclosingRoot) {
        targetsToScan.add(node);
        continue;
      }

      // Case 2: Added node is a wrapper containing newly hydrated comment/note regions
      if (node.querySelectorAll) {
        const innerRoots = node.querySelectorAll(AUTOLINK_ROOT_SELECTOR);
        for (const r of innerRoots) targetsToScan.add(r);
      }
    }

    for (const el of targetsToScan) {
      linkifyContainerSubtree(el, document, null);
    }

    // Check if any newly added stream cards contain HTML email iframes
    for (const subDoc of getAccessibleStreamIframeDocs()) {
      linkifyContainerSubtree(subDoc.body, subDoc, null);
    }
  }

  function startAutoLinkObserver() {
    if (autoLinkObserver || !document.body) return;
    autoLinkObserver = new MutationObserver((mutations) => {
      if (isTornDown || !autoLinkEnabled || isMutatingAutoLinks) return;
      let queued = false;
      for (const mut of mutations) {
        if (mut.type === 'attributes' && mut.target && mut.target.nodeType === 1) {
          pendingAutoLinkNodes.add(mut.target);
          queued = true;
          continue;
        }
        for (const added of mut.addedNodes) {
          if (added.nodeType === 1) {
            if (added.id === AUTOLINK_STYLE_ID || (added.classList && added.classList.contains(AUTOLINK_CLASS))) {
              continue;
            }
            pendingAutoLinkNodes.add(added);
            queued = true;
          } else if (added.nodeType === 3 && added.parentElement) {
            if (!added.parentElement.classList.contains(AUTOLINK_CLASS)) {
              pendingAutoLinkNodes.add(added.parentElement);
              queued = true;
            }
          }
        }
      }
      if (queued && !autoLinkFlushTimer) {
        autoLinkFlushTimer = setTimeout(flushPendingAutoLinkMutations, 120);
      }
    });
    autoLinkObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['content']
    });
  }

  function stopAutoLinkObserver() {
    if (autoLinkFlushTimer) {
      clearTimeout(autoLinkFlushTimer);
      autoLinkFlushTimer = null;
    }
    pendingAutoLinkNodes.clear();
    if (autoLinkObserver) {
      autoLinkObserver.disconnect();
      autoLinkObserver = null;
    }
    while (shadowRootObservers.length > 0) {
      const entry = shadowRootObservers.pop();
      entry.cancelTimer();
      entry.observer.disconnect();
    }
  }

  function applyAutoLinkSettings(settingsObj) {
    const enabled = settingsObj && typeof settingsObj.autoLinkTickets === 'boolean'
      ? settingsObj.autoLinkTickets
      : true; // Default ON
    const prefixes = settingsObj && typeof settingsObj.autoLinkPrefixes === 'string' && settingsObj.autoLinkPrefixes.trim()
      ? settingsObj.autoLinkPrefixes
      : SnowcowTicketLinker.DEFAULT_TICKET_PREFIXES;

    const prevEnabled = autoLinkEnabled;
    const prevPrefixes = autoLinkPrefixesStr;

    autoLinkEnabled = enabled;
    autoLinkPrefixesStr = prefixes;
    activeTicketRegex = SnowcowTicketLinker.buildTicketRegex(autoLinkPrefixesStr);

    if (!autoLinkEnabled) {
      stopAutoLinkObserver();
      unwrapAllAutoLinks();
      return;
    }

    if (prevEnabled && prevPrefixes !== autoLinkPrefixesStr) {
      unwrapAllAutoLinks();
    }

    scanAllScopedTicketRegions();
    startAutoLinkObserver();
  }

  function onStorageChanged(changes, areaName) {
    if (!isContextAlive()) { teardownBridge(); return; }
    if (areaName === 'local' && changes.snowcow_settings) {
      applyAutoLinkSettings(changes.snowcow_settings.newValue || {});
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(['snowcow_settings'], (res) => {
      if (isTornDown) return;
      applyAutoLinkSettings((res && res.snowcow_settings) || {});
    });
    if (chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(onStorageChanged);
    }
  } else {
    applyAutoLinkSettings({});
  }

  // Report browser color-scheme preference so toolbar action icon adapts on light vs. dark themes
  let darkSchemeMq = null;
  function reportBrowserColorScheme() {
    if (!isContextAlive() || !darkSchemeMq) return;
    chrome.runtime.sendMessage({ action: 'SYNC_COLOR_SCHEME', isDark: Boolean(darkSchemeMq.matches) }).catch(() => {});
  }
  if (typeof window.matchMedia === 'function') {
    darkSchemeMq = window.matchMedia('(prefers-color-scheme: dark)');
    reportBrowserColorScheme();
    if (typeof darkSchemeMq.addEventListener === 'function') {
      darkSchemeMq.addEventListener('change', reportBrowserColorScheme);
    }
  }

  function teardownBridge() {
    if (isTornDown) return;
    isTornDown = true;
    if (monitorTimer) {
      clearInterval(monitorTimer);
      monitorTimer = null;
    }
    if (darkSchemeMq && typeof darkSchemeMq.removeEventListener === 'function') {
      try { darkSchemeMq.removeEventListener('change', reportBrowserColorScheme); } catch (e) {}
    }
    stopAutoLinkObserver();
    unwrapAllAutoLinks();
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch (e) {}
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
  setTimeout(scanAllScopedTicketRegions, 700);
  window.addEventListener('load', () => {
    announceInitialContent();
    scanAllScopedTicketRegions();
  });
})();
