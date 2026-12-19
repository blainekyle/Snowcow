#!/usr/bin/env node
/**
 * Snowcow Automated HTML Import / Export Sanitizer Regression Suite
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createSnowcowHtml } = require(path.resolve(__dirname, '..', 'html-sanitizer.js'));

const VOID_ELEMENTS = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const P_AUTOCLOSE_BLOCKS = new Set([
  'address','article','aside','blockquote','details','div','dl','fieldset','figcaption','figure',
  'footer','form','h1','h2','h3','h4','h5','h6','header','hgroup','hr','li','main','menu','nav',
  'ol','p','pre','section','table','ul'
]);
const ACTIVE_FORMAT_TAGS = new Set(['a','b','big','code','em','font','i','nobr','s','small','strike','strong','tt','u']);

function decodeEntities(str) {
  return str
    .replace(/&nbsp;/gi, '\u00a0')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function encodeHtmlText(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/\u00a0/g, '&nbsp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function encodeHtmlAttr(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/\u00a0/g, '&nbsp;')
    .replace(/"/g, '&quot;');
}

class MiniNode {
  constructor(nodeType) {
    this.nodeType = nodeType;
    this.parentNode = null;
    this.childNodes = [];
  }
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 && idx < this.parentNode.childNodes.length - 1 ? this.parentNode.childNodes[idx + 1] : null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? this.parentNode.childNodes[idx - 1] : null;
  }
  get isConnected() {
    let cur = this;
    while (cur.parentNode) cur = cur.parentNode;
    return cur.tagName === 'BODY' || cur.nodeType === 9;
  }
  contains(other) {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  appendChild(node) {
    if (node.nodeType === 11) {
      for (const c of [...node.childNodes]) this.appendChild(c);
      return node;
    }
    if (node.parentNode) node.remove();
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }
  insertBefore(newNode, refNode) {
    if (!refNode) return this.appendChild(newNode);
    if (newNode.nodeType === 11) {
      for (const c of [...newNode.childNodes]) this.insertBefore(c, refNode);
      return newNode;
    }
    if (newNode.parentNode) newNode.remove();
    const idx = this.childNodes.indexOf(refNode);
    if (idx === -1) throw new Error('refNode not found');
    newNode.parentNode = this;
    this.childNodes.splice(idx, 0, newNode);
    return newNode;
  }
  replaceChild(newNode, oldNode) {
    this.insertBefore(newNode, oldNode);
    oldNode.remove();
    return oldNode;
  }
  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.childNodes.indexOf(this);
    if (idx !== -1) this.parentNode.childNodes.splice(idx, 1);
    this.parentNode = null;
  }
  replaceWith(...nodes) {
    if (!this.parentNode) return;
    const parent = this.parentNode;
    for (const n of nodes) {
      const nodeObj = typeof n === 'string' ? new MiniText(n) : n;
      parent.insertBefore(nodeObj, this);
    }
    this.remove();
  }
}

class MiniText extends MiniNode {
  constructor(text) {
    super(3);
    this.nodeValue = text;
  }
  get textContent() { return this.nodeValue; }
  set textContent(v) { this.nodeValue = String(v); }
}

class MiniComment extends MiniNode {
  constructor(text) {
    super(8);
    this.nodeValue = text;
  }
  get textContent() { return ''; }
}

class MiniFragment extends MiniNode {
  constructor() { super(11); }
}

function parseStyleObject(cssText) {
  const obj = {};
  if (!cssText) return obj;
  for (const part of cssText.split(';')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const prop = part.slice(0, colon).trim().toLowerCase().replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const val = part.slice(colon + 1).trim();
    if (prop) obj[prop] = val;
  }
  return obj;
}

class MiniElement extends MiniNode {
  constructor(tagName) {
    super(1);
    this.tagName = tagName.toUpperCase();
    this.nodeName = this.tagName;
    this._attrs = new Map();
  }
  get attributes() {
    const arr = [];
    for (const [name, value] of this._attrs.entries()) arr.push({ name, value });
    return arr;
  }
  get style() { return parseStyleObject(this._attrs.get('style') || ''); }
  setAttribute(name, val) { this._attrs.set(name.toLowerCase(), String(val)); }
  getAttribute(name) { return this._attrs.has(name.toLowerCase()) ? this._attrs.get(name.toLowerCase()) : null; }
  hasAttribute(name) { return this._attrs.has(name.toLowerCase()); }
  removeAttribute(name) { this._attrs.delete(name.toLowerCase()); }
  get children() { return this.childNodes.filter(c => c.nodeType === 1); }
  get textContent() { return this.childNodes.map(c => c.textContent || '').join(''); }
  set textContent(val) {
    this.childNodes = [];
    if (val !== '' && val !== null && val !== undefined) {
      this.appendChild(new MiniText(String(val)));
    }
  }
  get innerHTML() { return this.childNodes.map(serializeHtml5Node).join(''); }
  set innerHTML(html) {
    this.childNodes = [];
    const parsed = parseHtml5Fragment(html);
    for (const c of [...parsed.childNodes]) this.appendChild(c);
  }
  matches(selector) {
    return selector.split(',').some(sel => matchSimpleSelector(this, sel.trim()));
  }
  closest(selector) {
    let cur = this;
    while (cur && cur.nodeType === 1) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.nodeType === 1) {
          if (c.matches(selector)) out.push(c);
          walk(c);
        }
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

function matchSingleToken(el, token) {
  if (!el || el.nodeType !== 1) return false;
  if (token === '*') return true;
  const attrMatch = token.match(/^\[([a-z0-9_-]+)\]$/i);
  if (attrMatch) return el.hasAttribute(attrMatch[1]);
  return el.tagName.toLowerCase() === token.toLowerCase();
}

function matchSimpleSelector(el, sel) {
  if (sel.includes('>')) {
    const [parentSel, childSel] = sel.split('>').map(s => s.trim());
    return matchSingleToken(el, childSel) && el.parentElement && matchSingleToken(el.parentElement, parentSel);
  }
  const parts = sel.split(/\s+/);
  if (parts.length === 1) return matchSingleToken(el, parts[0]);
  if (parts.length === 2) {
    if (!matchSingleToken(el, parts[1])) return false;
    let p = el.parentElement;
    while (p) {
      if (matchSingleToken(p, parts[0])) return true;
      p = p.parentElement;
    }
    return false;
  }
  return false;
}

function serializeHtml5Node(node) {
  if (node.nodeType === 3) return encodeHtmlText(node.nodeValue || '');
  if (node.nodeType === 8) return `<!--${node.nodeValue || ''}-->`;
  if (node.nodeType === 1) {
    const tag = node.tagName.toLowerCase();
    let attrs = '';
    for (const { name, value } of node.attributes) {
      attrs += ` ${name}="${encodeHtmlAttr(value)}"`;
    }
    if (VOID_ELEMENTS.has(tag)) return `<${tag}${attrs}>`;
    return `<${tag}${attrs}>${node.innerHTML}</${tag}>`;
  }
  return '';
}

function parseAttributes(attrStr) {
  const attrs = [];
  const re = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    const val = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    attrs.push([m[1].toLowerCase(), decodeEntities(val)]);
  }
  return attrs;
}

function parseHtml5Fragment(html) {
  const body = new MiniElement('body');
  const openStack = [body];
  const activeFormats = [];
  const currentNode = () => openStack[openStack.length - 1];

  const reconstructActiveFormats = () => {
    for (const fmt of activeFormats) {
      const alreadyOpen = openStack.some(el => el.tagName && el.tagName.toLowerCase() === fmt.tag);
      if (!alreadyOpen) {
        const clone = new MiniElement(fmt.tag);
        for (const [k, v] of fmt.attrs) clone.setAttribute(k, v);
        currentNode().appendChild(clone);
        openStack.push(clone);
      }
    }
  };

  const closeOpenTag = (targetTag) => {
    for (let i = openStack.length - 1; i >= 1; i--) {
      if (openStack[i].tagName.toLowerCase() === targetTag) {
        openStack.length = i;
        return true;
      }
    }
    return false;
  };

  let i = 0;
  const len = html.length;

  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      const text = decodeEntities(html.slice(i));
      if (text) {
        if (/\S/.test(text)) reconstructActiveFormats();
        currentNode().appendChild(new MiniText(text));
      }
      break;
    }
    if (lt > i) {
      const text = decodeEntities(html.slice(i, lt));
      if (text) {
        if (/\S/.test(text)) reconstructActiveFormats();
        currentNode().appendChild(new MiniText(text));
      }
    }
    if (html.startsWith('<!--', lt)) {
      const endComment = html.indexOf('-->', lt + 4);
      if (endComment === -1) break;
      currentNode().appendChild(new MiniComment(html.slice(lt + 4, endComment)));
      i = endComment + 3;
      continue;
    }
    const tagMatch = html.slice(lt).match(/^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/);
    if (!tagMatch) {
      reconstructActiveFormats();
      currentNode().appendChild(new MiniText('<'));
      i = lt + 1;
      continue;
    }
    const isClosing = tagMatch[1] === '/';
    const tag = tagMatch[2].toLowerCase();
    const rawAttrPart = tagMatch[3].replace(/\/\s*$/, '');
    i = lt + tagMatch[0].length;

    if (!isClosing) {
      if (tag === 'script' || tag === 'style') {
        const closeRe = new RegExp(`</${tag}\\s*>`, 'i');
        const rest = html.slice(i);
        const cm = closeRe.exec(rest);
        const el = new MiniElement(tag);
        if (cm) {
          el.appendChild(new MiniText(rest.slice(0, cm.index)));
          i += cm.index + cm[0].length;
        } else {
          el.appendChild(new MiniText(rest));
          i = len;
        }
        currentNode().appendChild(el);
        continue;
      }
      if (P_AUTOCLOSE_BLOCKS.has(tag)) closeOpenTag('p');
      if (tag === 'li') {
        for (let k = openStack.length - 1; k >= 1; k--) {
          const t = openStack[k].tagName.toLowerCase();
          if (t === 'ul' || t === 'ol') break;
          if (t === 'li') { openStack.length = k; break; }
        }
      }
      if (!P_AUTOCLOSE_BLOCKS.has(tag)) reconstructActiveFormats();
      const el = new MiniElement(tag);
      const attrs = parseAttributes(rawAttrPart);
      for (const [k, v] of attrs) el.setAttribute(k, v);
      currentNode().appendChild(el);
      if (!VOID_ELEMENTS.has(tag)) {
        openStack.push(el);
        if (ACTIVE_FORMAT_TAGS.has(tag)) activeFormats.push({ tag, attrs });
      }
    } else {
      if (VOID_ELEMENTS.has(tag)) continue;
      if (ACTIVE_FORMAT_TAGS.has(tag)) {
        for (let f = activeFormats.length - 1; f >= 0; f--) {
          if (activeFormats[f].tag === tag) { activeFormats.splice(f, 1); break; }
        }
      }
      if (tag === 'p') {
        if (!closeOpenTag('p')) currentNode().appendChild(new MiniElement('p'));
      } else {
        closeOpenTag(tag);
      }
    }
  }
  return body;
}

class MockDOMParser {
  parseFromString(html) {
    return {
      body: parseHtml5Fragment(html),
      createElement: (tag) => new MiniElement(tag),
      createTextNode: (txt) => new MiniText(txt),
      createDocumentFragment: () => new MiniFragment()
    };
  }
}

function runSanitizerTests() {
  const S = createSnowcowHtml(MockDOMParser);
  const warnCalls = [];
  const origWarn = console.warn;
  console.warn = (...args) => warnCalls.push(args);

  try {
    // 1. Multi-line pre-populated ServiceNow [code] template normalization (including inline-tag newline space preservation)
    const snTemplate = `[code]\n<div class="sn">\n  <p style="color:#000">Hello <b>Valued</b>\n    <i>Customer</i>,</p>\n\n  <div>Path: Menu -> Settings</div>\n  <hr />\n  <div>Contact <helpdesk@example.edu><br />Thanks</div>\n</div>\n[/code]`;
    assert.strictEqual(
      S.unwrapAndNormalizeImport(snTemplate),
      '<p>Hello <b>Valued</b> <i>Customer</i>,</p><p>Path: Menu -&gt; Settings</p><hr><p>Contact &lt;helpdesk@example.edu&gt;<br>Thanks</p>'
    );

    // 2. Valid editor HTML emits zero warnings
    warnCalls.length = 0;
    assert.strictEqual(
      S.krunchToCode('<p>Hello <b>world</b> <i>today</i></p><p><br></p>'),
      '[code]<p>Hello <b>world</b> <i>today</i></p><p>&nbsp;</p>[/code]'
    );
    assert.strictEqual(warnCalls.length, 0);

    // 3. Cross-block inline leaks & orphaned tags healed + logged
    warnCalls.length = 0;
    assert.strictEqual(
      S.krunchToCode('<p>Start <a href="https://example.com" class="x">link 1</p><p>link 2</a></p></div></p>'),
      '[code]<p>Start <a href="https://example.com" target="_blank">link 1</a></p><p><a href="https://example.com" target="_blank">link 2</a></p>[/code]'
    );
    assert.strictEqual(warnCalls.length, 1);

    // 4. Block-inside-inline inversion
    assert.strictEqual(
      S.krunchToCode('<b><p>One</p><p>Two</p></b>', { silent: true }),
      '[code]<p><b>One</b></p><p><b>Two</b></p>[/code]'
    );

    // 5. Whitelist + video + entity escaping + slashless void tags
    assert.strictEqual(
      S.krunchToCode('<p id="x">x < 5 -> <admin@example.edu><br/></p><hr/><video src="https://cdn.example.com/a.mp4" class="v"></video>', { silent: true }),
      '[code]<p>x &lt; 5 -&gt; &lt;admin@example.edu&gt;<br></p><hr><p><video src="https://cdn.example.com/a.mp4" controls></video></p>[/code]'
    );

    // 6. Inline <code> and multi-line <pre> import & single-line [code] export
    const preTemplate = '[code]\n<p>Run <code class="hl">gpupdate /force</code>:</p>\n<pre class="sh">if ($x < 5) {\n  Write-Host "&lt;ok&gt;"\n}</pre>\n[/code]';
    const importedPre = S.unwrapAndNormalizeImport(preTemplate);
    assert.strictEqual(
      importedPre,
      '<p>Run <code>gpupdate /force</code>:</p><pre>if ($x &lt; 5) {\n  Write-Host "&lt;ok&gt;"\n}</pre>'
    );
    assert.strictEqual(
      S.krunchToCode(importedPre, { silent: true }),
      '[code]<p>Run <code>gpupdate /force</code>:</p><pre>if ($x &lt; 5) {<br>  Write-Host "&lt;ok&gt;"<br>}</pre>[/code]'
    );

    // 7. Two-Way Timestamp & Tombstone Template Sync Reconciliation (SnowcowSync in panel.js)
    const panelSrc = fs.readFileSync(path.resolve(__dirname, '..', 'panel.js'), 'utf8');
    const syncSandbox = { document: { addEventListener: () => {} } };
    syncSandbox.globalThis = syncSandbox;
    vm.runInNewContext(panelSrc, syncSandbox);
    const Sync = syncSandbox.SnowcowSync;
    assert.ok(Sync && typeof Sync.reconcileTemplatesTwoWay === 'function', 'SnowcowSync missing on panel.js');

    // Legacy v1 array + v2 envelope parsing
    const v1Parsed = Sync.parseTemplateSyncPayload('[{"id":"a","title":"A","content":"<p>1</p>","updated":100}]');
    assert.strictEqual(v1Parsed.schemaVersion, 1);
    assert.strictEqual(v1Parsed.templates.length, 1);

    // Multi-machine merge:
    // - "shared_old_local": updated on remote (2000 > 1000) -> remote wins
    // - "shared_new_local": updated locally (3000 > 1500) -> local wins
    // - "local_only_new": created locally (2500), not on remote -> preserved
    // - "remote_only_new": created on remote (2600), not local -> pulled in
    // - "deleted_on_remote": local at 1000, remote tombstone at 2200 -> deleted locally
    // - "deleted_locally": remote at 1200, local tombstone at 2400 -> stays deleted
    const nowRef = 1765500000000;
    const localList = [
      { id: 'shared_old_local', title: 'Old Local', category: 'internal', content: '<p>v1</p>', created: 1000, updated: 1000 },
      { id: 'shared_new_local', title: 'New Local', category: 'customer', content: '<p>v2-local</p>', created: 1000, updated: 3000 },
      { id: 'local_only_new', title: 'Local Only', category: 'custom', content: '<p>loc</p>', created: 2500, updated: 2500 },
      { id: 'deleted_on_remote', title: 'Kill Me', category: 'internal', content: '<p>bye</p>', created: 1000, updated: 1000 }
    ];
    const localTombs = { deleted_locally: nowRef - 5000 };
    const remoteList = [
      { id: 'shared_old_local', title: 'Newer Remote', category: 'internal', content: '<p>v2-rem</p>', created: 1000, updated: 2000 },
      { id: 'shared_new_local', title: 'Stale Remote', category: 'customer', content: '<p>v1</p>', created: 1000, updated: 1500 },
      { id: 'remote_only_new', title: 'Remote Only', category: 'customer', content: '<p>rem</p>', created: 2600, updated: 2600 },
      { id: 'deleted_locally', title: 'Ghost', category: 'custom', content: '<p>ghost</p>', created: 1200, updated: 1200 }
    ];
    const remoteTombs = { deleted_on_remote: nowRef - 4000 };

    const merged = Sync.reconcileTemplatesTwoWay(localList, localTombs, remoteList, remoteTombs, nowRef);
    assert.strictEqual(merged.pulledAdded, 1);
    assert.strictEqual(merged.pulledUpdated, 1);
    assert.strictEqual(merged.pulledDeleted, 1);
    assert.strictEqual(merged.localChanged, true);
    assert.strictEqual(merged.remoteChanged, true);
    assert.deepStrictEqual(
      Array.from(merged.templates, t => `${t.id}:${t.title}`),
      [
        'remote_only_new:Remote Only',
        'shared_old_local:Newer Remote',
        'shared_new_local:New Local',
        'local_only_new:Local Only'
      ]
    );
    assert.ok(merged.tombstones.deleted_locally && merged.tombstones.deleted_on_remote);

    // Idempotency check: re-running merge on already-converged state triggers zero writes
    const secondPass = Sync.reconcileTemplatesTwoWay(
      merged.templates,
      merged.tombstones,
      merged.templates,
      merged.tombstones,
      nowRef
    );
    assert.strictEqual(secondPass.localChanged, false);
    assert.strictEqual(secondPass.remoteChanged, false);

    // 8. Scoped ServiceNow Ticket Number Auto-Linker (SnowcowTicketLinker in content.js)
    const contentSrc = fs.readFileSync(path.resolve(__dirname, '..', 'content.js'), 'utf8');
    const contentSandbox = {
      window: { location: { href: 'https://example.com/' } },
      document: { querySelector: () => null }
    };
    contentSandbox.globalThis = contentSandbox;
    vm.runInNewContext(contentSrc, contentSandbox);
    const Linker = contentSandbox.SnowcowTicketLinker;
    assert.ok(Linker && typeof Linker.findTicketMatchesInText === 'function', 'SnowcowTicketLinker missing on content.js');

    const parsedPfx = Array.from(Linker.parseTicketPrefixes('task, inc, sctask, req, ritm'));
    assert.strictEqual(parsedPfx[0], 'SCTASK', 'Longest prefix SCTASK must sort ahead of TASK');

    assert.strictEqual(
      Linker.buildAgentTicketUrl('https://acme.service-now.com/', 'RITM', 'RITM1234567', { newTab: true }),
      'https://acme.service-now.com/nav_to.do?uri=sc_req_item.do%3Fsysparm_query%3Dnumber%3DRITM1234567'
    );
    assert.strictEqual(
      Linker.buildAgentTicketUrl('https://acme.service-now.com', 'REQ', 'REQ0045120', { newTab: true }),
      'https://acme.service-now.com/nav_to.do?uri=sc_request.do%3Fsysparm_query%3Dnumber%3DREQ0045120'
    );
    assert.strictEqual(
      Linker.buildAgentTicketUrl('https://acme.service-now.com', 'HRC', 'HRC0102030', { newTab: true }),
      'https://acme.service-now.com/nav_to.do?uri=task.do%3Fsysparm_query%3Dnumber%3DHRC0102030'
    );
    assert.strictEqual(
      Linker.buildAgentTicketUrl('https://acme.service-now.com', 'INC', 'INC1234567', { newTab: false }),
      'https://acme.service-now.com/incident.do?sysparm_query=number=INC1234567'
    );

    const defRe = Linker.buildTicketRegex(Linker.DEFAULT_TICKET_PREFIXES);
    const sampleNote = 'Related to INC9999999 (current), see RITM1234567/REQ7654321, sctask00112233, patch KB5034441, host srv-inc2223334.local, and https://acme.service-now.com/incident.do?number=INC5556667.';
    const hits = Array.from(Linker.findTicketMatchesInText(sampleNote, defRe, 'INC9999999'), h => h.ticketUpper);
    assert.deepStrictEqual(
      hits,
      ['RITM1234567', 'REQ7654321', 'SCTASK00112233'],
      'Should match RITM/REQ/SCTASK while skipping current ticket, Windows KB, hostname, and raw URLs'
    );

    // 9. Interactive Table Builder & Structural Row/Column/Header Operations (SnowcowTableOps in panel.js)
    const TableOps = syncSandbox.SnowcowTableOps;
    assert.ok(TableOps && typeof TableOps.mutateTableStructure === 'function', 'SnowcowTableOps missing on panel.js');

    const built2x2 = TableOps.buildTableHtml(2, 2, true);
    assert.strictEqual(
      built2x2,
      '<table><thead><tr><th><br></th><th><br></th></tr></thead><tbody><tr><td><br></td><td><br></td></tr></tbody></table>'
    );

    const mockDoc = new MockDOMParser().parseFromString(built2x2);
    const tbl = mockDoc.body.querySelector('table');
    assert.strictEqual(TableOps.hasHeaderRow(tbl), true);

    // row-below from thead row (row 0) should insert a <td> row at the top of <tbody>
    const rBelow = TableOps.mutateTableStructure(tbl, 0, 1, 'row-below', mockDoc, { focusFirstCol: true });
    assert.strictEqual(rBelow.deletedTable, false);
    assert.strictEqual(rBelow.targetRow, 1);
    assert.strictEqual(rBelow.targetCol, 0);
    assert.strictEqual(TableOps.getDirectRows(tbl).length, 3);

    // col-right at col 0 should insert column 1 (<th> in thead, <td> in tbody)
    const cRight = TableOps.mutateTableStructure(tbl, 1, 0, 'col-right', mockDoc);
    assert.strictEqual(cRight.targetCol, 1);
    assert.strictEqual(TableOps.getRowCells(TableOps.getDirectRows(tbl)[0]).length, 3);
    assert.strictEqual(TableOps.getRowCells(TableOps.getDirectRows(tbl)[0])[1].tagName, 'TH');
    assert.strictEqual(TableOps.getRowCells(TableOps.getDirectRows(tbl)[1])[1].tagName, 'TD');

    // toggle-header demotes <th> to <td> and removes empty <thead>, then promotes back
    TableOps.mutateTableStructure(tbl, 0, 0, 'toggle-header', mockDoc);
    assert.strictEqual(TableOps.hasHeaderRow(tbl), false);
    TableOps.mutateTableStructure(tbl, 0, 0, 'toggle-header', mockDoc);
    assert.strictEqual(TableOps.hasHeaderRow(tbl), true);

    // 10. Modern Web / Forum / Chatbot / Cross-Instance KB Paste & Export Hardening
    // 10a. Document <form> wrapper unwraps cleanly without amputating nested prose, while newsletter <form> is dropped
    const crossFormHtml =
      '<p>This student was either never enrolled in the source course&nbsp;</p>' +
      '<form id="course_form"><p>42985-202610-1-QL, or had zero graded submissions.</p><p>Presumably this is expected.</p></form>' +
      '<form class="newsletter-signup"><h4>Subscribe</h4><input type="email"><button type="submit">Sign Up</button></form>';
    assert.strictEqual(
      S.krunchToCode(crossFormHtml, { silent: true }),
      '[code]<p>This student was either never enrolled in the source course&nbsp;</p><p>42985-202610-1-QL, or had zero graded submissions.</p><p>Presumably this is expected.</p>[/code]'
    );

    // 10b. Ad-heavy tech site + Chatbot UI chrome (ads, related aside, Copy code header, citation pills, response toolbar)
    const webAndBotPaste =
      '<p>Run command<sup class="citation"><button type="button">1</button></sup>:</p>' +
      '<div class="code-block"><div class="code-toolbar"><span>PowerShell</span><button class="copy-btn">Copy code</button></div><pre><code>ipconfig /flushdns</code></pre></div>' +
      '<div class="ad-unit" data-ad-client="ca-pub-1"><div>Advertisement</div><iframe src="about:blank"></iframe></div>' +
      '<aside class="related-articles"><div>RELATED</div><a href="https://example.com/promo"> Clickbait </a></aside>' +
      '<p>Then verify DNS resolution.</p>' +
      '<div class="response-actions" role="toolbar"><button>Copy</button><button>Thumbs Up</button></div>';
    assert.strictEqual(
      S.krunchToCode(webAndBotPaste, { silent: true }),
      '[code]<p>Run command:</p><pre><code>ipconfig /flushdns</code></pre><p>Then verify DNS resolution.</p>[/code]'
    );

    // 10c. Forum quote ("Click to expand...") & <details><summary><button>Spoiler</button></summary> heading rescue
    const forumHtml =
      '<blockquote class="bbCodeBlock"><div><a href="https://forum.example.com/p/1">User said:</a></div><div>Check BIOS Gen3.</div><div class="bbCodeBlock-expandLink"><a>Click to expand...</a></div></blockquote>' +
      '<details><summary><button type="button"><span>Spoiler: HWiNFO Log</span></button></summary><div><pre>PCIe 8.0 GT/s</pre></div></details>' +
      '<pre>   </pre>';
    assert.strictEqual(
      S.krunchToCode(forumHtml, { silent: true }),
      '[code]<blockquote><p><a href="https://forum.example.com/p/1" target="_blank">User said:</a></p><p>Check BIOS Gen3.</p></blockquote><p><b>Spoiler: HWiNFO Log</b></p><pre>PCIe 8.0 GT/s</pre>[/code]'
    );

    // 10d. External ServiceNow KB relative links/images, non-portable blob:/file: URLs, and literal [/code] escaping + round-trip
    const externalKbHtml =
      '<h3>Eduroam Setup</h3>' +
      '<p>See <a href="/kb_view.do?sysparm_article=KB0010455">KB0010455</a> or <a href="file:///tmp/local-doc.pdf">local doc</a>:</p>' +
      '<p><img src="/sys_attachment.do?sys_id=12345" alt="Diagram"></p>' +
      '<p><img src="blob:https://chatgpt.com/abc-123" alt="Blob"></p>' +
      '<p>Avoid literal <code>[/code]</code> and <https://status.example.edu> breaks.</p>';
    const exportedKb = S.krunchToCode(externalKbHtml, { silent: true });
    assert.strictEqual(
      exportedKb,
      '[code]<h3>Eduroam Setup</h3><p>See KB0010455 or local doc:</p><p>Avoid literal <code>&#91;/code&#93;</code> and &lt;https://status.example.edu&gt; breaks.</p>[/code]'
    );
    assert.strictEqual(
      S.unwrapAndNormalizeImport(exportedKb),
      '<h3>Eduroam Setup</h3><p>See KB0010455 or local doc:</p><p>Avoid literal <code>[/code]</code> and &lt;https://status.example.edu&gt; breaks.</p>'
    );

    // 10e. cleanPastedHtml keeps inline snippets inline and multi-block pastes structured
    assert.strictEqual(
      S.cleanPastedHtml('<span style="color:#000"><a href="https://example.edu/courses/1">Course 1</a></span>'),
      '<a href="https://example.edu/courses/1" target="_blank">Course 1</a>'
    );
  } finally {
    console.warn = origWarn;
  }
  return 10;
}

if (require.main === module) {
  const count = runSanitizerTests();
  console.log(`✅ All ${count} HTML sanitizer regression test groups passed!`);
}

module.exports = { runSanitizerTests };
