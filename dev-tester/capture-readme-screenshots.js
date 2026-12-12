#!/usr/bin/env node
/**
 * Snowcow README Screenshot Generator
 *
 * Serves a rigged ServiceNow UI16 incident page (INC0984210) paired side-by-side
 * with the real Snowcow v6.1 Side Panel (panel.html / panel.css / panel.js /
 * html-sanitizer.js / content.js) bridged via an isolated in-memory Chrome API shim.
 *
 * Captures 4 HiDPI (1440x900 @2x) showcase PNGs in docs/screenshots/ using an
 * isolated background CDP target so open user tabs and storage remain untouched.
 */

const fs = require('fs');
const http = require('http');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(PROJECT_ROOT, 'docs', 'screenshots');
const CONFIG_PATH = path.join(__dirname, 'tester.config.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function loadCdpPort() {
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    return Number(cfg.cdpPort) || 9333;
  } catch {
    return 9333;
  }
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(3000, () => {
      req.destroy(new Error('HTTP timeout connecting to CDP'));
    });
  });
}

class CdpSession {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (e) => reject(new Error(e?.message || 'WebSocket connection failed')));
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve: res, reject: rej } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
            else res(msg.result || {});
          }
        } catch {}
      });
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      if (this.ws) this.ws.close();
    } catch {}
  }
}

function buildHarnessOuterHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>ServiceNow + Snowcow v6.1 Live Workspace</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 1440px;
      height: 900px;
      overflow: hidden;
      background: #0f1117;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .workspace-shell {
      display: flex;
      width: 1440px;
      height: 900px;
    }
    .sn-Stage {
      width: 972px;
      height: 900px;
      border: none;
      background: #f4f5f7;
      flex-shrink: 0;
    }
    .chrome-sidepanel-frame-wrap {
      width: 468px;
      height: 900px;
      background: #18181f;
      border-left: 1px solid #2b2d38;
      display: flex;
      flex-direction: column;
      flex-shrink: 0;
    }
    .chrome-sidepanel-titlebar {
      height: 36px;
      background: #202124;
      border-bottom: 1px solid #2f3138;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 12px;
      color: #e8eaed;
      font-size: 12.5px;
      font-weight: 600;
      flex-shrink: 0;
    }
    .chrome-sp-brand {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .chrome-sp-brand img {
      width: 16px;
      height: 16px;
    }
    .chrome-sp-controls {
      display: flex;
      align-items: center;
      gap: 10px;
      color: #9aa0a6;
      font-size: 13px;
    }
    .panel-iframe {
      width: 100%;
      flex: 1;
      border: none;
      background: #1a1a20;
    }
  </style>
  <script>
    // Shared isolated in-memory Chrome Extension Message & Storage Bus
    window.__snowcowStorage = {
      snowcow_suppress_expand_warning: true,
      snowcow_sync_folder_name: 'OneDrive - SnowcowSync',
      snowcow_post_history: [
        {
          id: 'rec_demo_1',
          ticketId: 'INC0984210',
          field: 'comments',
          html: '<p>Greetings Elena,</p><p>We identified a stale PanGPS credential token on your endpoint. Please run <code>gpupdate /force</code> and reconnect to GlobalProtect.</p>',
          reason: 'Posted',
          timestamp: Date.now() - 2 * 60 * 1000
        },
        {
          id: 'rec_demo_2',
          ticketId: 'RITM0482190',
          field: 'work_notes',
          html: '<p><b>Provisioning Check:</b> Verified SSO LTI role mapping and AD security group membership for Fall term cohort.</p>',
          reason: 'Posted',
          timestamp: Date.now() - 19 * 60 * 1000
        },
        {
          id: 'rec_demo_3',
          ticketId: 'SCTASK0411902',
          field: 'comments',
          html: '<p>Your hardware replacement request has been staged at the TechBar pickup desk (Room 114). Bring your campus badge to sign out the loaner.</p>',
          reason: 'Cleared',
          timestamp: Date.now() - 54 * 60 * 1000
        },
        {
          id: 'rec_demo_4',
          ticketId: 'INC0981004',
          field: 'work_notes',
          html: '<pre>Test-NetConnection -ComputerName vpn-gw2.campus.edu -Port 443</pre><p>TLS handshake succeeded in 18ms; escalated split-tunnel route mismatch.</p>',
          reason: 'Replaced',
          timestamp: Date.now() - 2 * 3600 * 1000
        }
      ]
    };

    window.__snowcowBus = {
      contentListeners: [],
      panelListeners: [],
      activeTicketTitle: 'INC0984210 | Incident | ServiceNow',
      activeTicketUrl: 'https://enterprise.service-now.com/incident.do?sys_id=984210',
      sendToContent(msg, cb) {
        let handledAsync = false;
        for (const fn of this.contentListeners) {
          try {
            const res = fn(msg, { id: 'snowcow-demo' }, (reply) => {
              if (typeof cb === 'function') cb(reply);
            });
            if (res === true) handledAsync = true;
          } catch (e) {
            console.error('Bus sendToContent error:', e);
          }
        }
        if (!handledAsync && typeof cb === 'function') {
          setTimeout(() => cb(undefined), 0);
        }
      },
      sendToPanel(msg, cb) {
        for (const fn of this.panelListeners) {
          try {
            fn(msg, { id: 'snowcow-demo', tab: { id: 101 } }, (reply) => {
              if (typeof cb === 'function') cb(reply);
            });
          } catch (e) {
            console.error('Bus sendToPanel error:', e);
          }
        }
      }
    };
  </script>
</head>
<body>
  <div class="workspace-shell">
    <iframe id="sn-frame" class="sn-Stage" src="/dummy-sn/incident.do?sys_id=984210"></iframe>
    <div class="chrome-sidepanel-frame-wrap">
      <div class="chrome-sidepanel-titlebar">
        <div class="chrome-sp-brand">
          <img src="/raw/icons/icon48.png" alt="Snowcow">
          <span>Snowcow</span>
        </div>
        <div class="chrome-sp-controls">
          <span>&#8599;</span>
          <span>&times;</span>
        </div>
      </div>
      <iframe id="panel-frame" class="panel-iframe" src="/ext/panel.html"></iframe>
    </div>
  </div>
</body>
</html>`;
}

function buildDummyServiceNowHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>INC0984210 | Incident | ServiceNow</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Source Sans Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f3f4f6;
      color: #1e293b;
      font-size: 13px;
      height: 900px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    /* Classic UI16 Enterprise Top Nav */
    .sn-banner {
      height: 44px;
      background: #133c26;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 16px;
      border-bottom: 2px solid #0d2b1b;
      flex-shrink: 0;
    }
    .sn-banner-left {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .sn-logo {
      font-weight: 700;
      font-size: 15px;
      letter-spacing: -0.01em;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .sn-logo-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #4ade80;
      display: inline-block;
    }
    .sn-nav-pill {
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 4px 12px;
      border-radius: 14px;
      font-size: 12px;
      font-weight: 600;
    }
    .sn-banner-right {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 12px;
    }
    .sn-search {
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.22);
      border-radius: 4px;
      padding: 4px 10px;
      color: #dcfce7;
      font-size: 12px;
      width: 190px;
    }
    .sn-avatar {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: #22c55e;
      color: #052e16;
      font-weight: 700;
      font-size: 11px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    /* Subheader Form Action Bar */
    .sn-subbar {
      height: 40px;
      background: #ffffff;
      border-bottom: 1px solid #d1d5db;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 18px;
      flex-shrink: 0;
    }
    .sn-subbar-title {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 600;
      font-size: 14px;
      color: #111827;
    }
    .sn-state-pill {
      font-size: 11px;
      font-weight: 600;
      background: #dbeafe;
      color: #1d4ed8;
      border: 1px solid #bfdbfe;
      padding: 2px 8px;
      border-radius: 10px;
    }
    .sn-subbar-btns {
      display: flex;
      gap: 6px;
    }
    .sn-btn {
      background: #ffffff;
      border: 1px solid #9ca3af;
      color: #1f2937;
      border-radius: 3px;
      padding: 4px 11px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .sn-btn.primary {
      background: #1a5632;
      border-color: #144327;
      color: #ffffff;
    }
    /* Form Body */
    .sn-main-scroll {
      flex: 1;
      padding: 14px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .sn-card {
      background: #ffffff;
      border: 1px solid #d1d5db;
      border-radius: 4px;
      padding: 12px 16px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
    }
    .sn-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 22px;
    }
    .sn-field-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .sn-field-row.full {
      grid-column: 1 / -1;
    }
    .sn-label {
      width: 120px;
      text-align: right;
      font-size: 12px;
      color: #4b5563;
      font-weight: 600;
      flex-shrink: 0;
    }
    .sn-input {
      flex: 1;
      height: 27px;
      border: 1px solid #cbd5e1;
      border-radius: 3px;
      padding: 0 8px;
      font-size: 12.5px;
      color: #111827;
      background: #ffffff;
    }
    .sn-input[readonly] {
      background: #f1f5f9;
      color: #334155;
      font-weight: 600;
    }
    /* Journal Compose Section */
    .sn-journal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .sn-journal-title {
      font-size: 12.5px;
      font-weight: 700;
      color: #1e293b;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .sn-live-sync-tag {
      font-size: 11px;
      color: #15803d;
      background: #dcfce7;
      border: 1px solid #bbf7d0;
      padding: 2px 8px;
      border-radius: 10px;
      font-weight: 600;
    }
    .sn-compose-stack {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .sn-textarea-wrap {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .sn-textarea-label {
      font-size: 11.5px;
      font-weight: 600;
      color: #475569;
      display: flex;
      justify-content: space-between;
    }
    .sn-textarea {
      width: 100%;
      min-height: 76px;
      border: 1px solid #cbd5e1;
      border-radius: 3px;
      padding: 7px 10px;
      font-family: "Cascadia Code", Consolas, monospace;
      font-size: 11.5px;
      line-height: 1.45;
      color: #0f172a;
      background: #fffdf7;
      resize: vertical;
    }
    #activity-stream-work_notes-textarea {
      border-left: 4px solid #f59e0b;
      background: #fffbeb;
    }
    #activity-stream-comments-textarea {
      border-left: 4px solid #7c3aed;
      background: #faf5ff;
      min-height: 98px;
    }
    .sn-post-row {
      display: flex;
      justify-content: flex-end;
      margin-top: 8px;
    }
    /* Activity Stream History Cards */
    .sn-stream-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .sn-activity-card {
      background: #ffffff;
      border: 1px solid #d1d5db;
      border-left: 4px solid #f59e0b;
      border-radius: 4px;
      padding: 10px 14px;
    }
    .sn-activity-card.comments {
      border-left-color: #7c3aed;
    }
    .sn-act-meta {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: #64748b;
      margin-bottom: 6px;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 5px;
    }
    .sn-act-author {
      font-weight: 700;
      color: #1e293b;
    }
    .sn-act-body {
      font-size: 12.5px;
      line-height: 1.5;
      color: #1f2937;
    }
    .sn-act-body p { margin: 0 0 6px 0; }
    .sn-act-body p:last-child { margin-bottom: 0; }
    .sn-act-body h3, .sn-act-body h4 { margin: 2px 0 6px; color: #111827; }
    .sn-act-body code {
      font-family: Consolas, monospace;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 11.5px;
    }
    .sn-act-body pre {
      font-family: Consolas, monospace;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      padding: 8px 10px;
      border-radius: 4px;
      font-size: 11.5px;
      margin: 6px 0;
      white-space: pre-wrap;
    }
    .sn-act-body table {
      border-collapse: collapse;
      width: 100%;
      margin: 6px 0;
      font-size: 12px;
    }
    .sn-act-body th, .sn-act-body td {
      border: 1px solid #cbd5e1;
      padding: 4px 8px;
      text-align: left;
    }
    .sn-act-body th {
      background: #f1f5f9;
      font-weight: 600;
    }
    .sn-act-body a { color: #2563eb; }
  </style>
  <script>
    // Wire Chrome Extension Content-Script API Shim to parent.__snowcowBus
    (() => {
      const bus = window.parent.__snowcowBus;
      const store = window.parent.__snowcowStorage;
      window.chrome = {
        runtime: {
          id: 'snowcow-demo',
          onMessage: {
            addListener(fn) {
              bus.contentListeners.push(fn);
            }
          },
          sendMessage(msg) {
            bus.sendToPanel(msg);
            return Promise.resolve();
          }
        },
        storage: {
          local: {
            get(keys, cb) {
              const out = {};
              const arr = Array.isArray(keys) ? keys : Object.keys(keys || store);
              arr.forEach(k => { if (store[k] !== undefined) out[k] = store[k]; });
              if (cb) setTimeout(() => cb(out), 0);
              return Promise.resolve(out);
            },
            set(obj, cb) {
              Object.assign(store, obj);
              if (cb) setTimeout(cb, 0);
              return Promise.resolve();
            },
            remove(keys, cb) {
              (Array.isArray(keys) ? keys : [keys]).forEach(k => delete store[k]);
              if (cb) setTimeout(cb, 0);
              return Promise.resolve();
            }
          }
        }
      };
    })();
  </script>
</head>
<body>
  <header class="sn-banner">
    <div class="sn-banner-left">
      <div class="sn-logo"><span class="sn-logo-dot"></span> enterprise<b>ServiceDesk</b></div>
      <div class="sn-nav-pill">Incident &bull; INC0984210</div>
    </div>
    <div class="sn-banner-right">
      <div class="sn-search">Search Global Incidents...</div>
      <span class="sn-avatar">KE</span>
    </div>
  </header>

  <div class="sn-subbar">
    <div class="sn-subbar-title">
      <span>&larr;</span>
      <span>Incident</span>
      <span class="sn-state-pill">In Progress &bull; Priority 2</span>
    </div>
    <div class="sn-subbar-btns">
      <button type="button" class="sn-btn">Save</button>
      <button type="button" class="sn-btn">Resolve</button>
      <button type="button" class="sn-btn primary">Update</button>
    </div>
  </div>

  <main class="sn-main-scroll">
    <section class="sn-card">
      <div class="sn-grid">
        <div class="sn-field-row">
          <label class="sn-label">Number</label>
          <input id="sys_readonly.incident.number" class="sn-input" value="INC0984210" readonly>
        </div>
        <div class="sn-field-row">
          <label class="sn-label">Assignment group</label>
          <input class="sn-input" value="Tier 2 Endpoint &amp; Network Engineering" readonly>
        </div>
        <div class="sn-field-row">
          <label class="sn-label">Caller</label>
          <input class="sn-input" value="Dr. Elena Vance (Biomedical Informatics)" readonly>
        </div>
        <div class="sn-field-row">
          <label class="sn-label">Configuration item</label>
          <input class="sn-input" value="PanGPS GlobalProtect Client v6.2" readonly>
        </div>
        <div class="sn-field-row full">
          <label class="sn-label">Short description</label>
          <input class="sn-input" value="GlobalProtect VPN tunnel drops immediately after SAML SSO token refresh on Windows 11 24H2" readonly>
        </div>
      </div>
    </section>

    <section class="sn-card">
      <div class="sn-journal-header">
        <span class="sn-journal-title">Notes &amp; Activity Compose</span>
        <span class="sn-live-sync-tag">&#9889; Snowcow [code] Bridge Connected</span>
      </div>
      <div class="sn-compose-stack">
        <div class="sn-textarea-wrap" id="wrap-work-notes">
          <div class="sn-textarea-label">
            <span>Work notes (Internal Only)</span>
            <span style="color:#b45309;font-size:10.5px;">Receives sanitized [code]...[/code]</span>
          </div>
          <textarea id="activity-stream-work_notes-textarea" class="sn-textarea" placeholder="Work notes (Internal Only)"></textarea>
        </div>
        <div class="sn-textarea-wrap" id="wrap-comments">
          <div class="sn-textarea-label">
            <span>Additional comments (Customer visible)</span>
            <span style="color:#6d28d9;font-size:10.5px;">Customer-facing [code] journal</span>
          </div>
          <textarea id="activity-stream-comments-textarea" class="sn-textarea" placeholder="Additional comments (Customer visible)"></textarea>
        </div>
      </div>
      <div class="sn-post-row">
        <button type="button" id="sn-post-btn" class="sn-btn primary activity-submit">Post</button>
      </div>
    </section>

    <section class="sn-stream-list" id="sn-activity-stream">
      <article class="sn-activity-card comments">
        <div class="sn-act-meta">
          <span class="sn-act-author">Kyle Evans &bull; Additional comments (Customer visible)</span>
          <span>2026-12-11 21:48:10 &bull; 2m ago</span>
        </div>
        <div class="sn-act-body">
          <p>Greetings Elena,</p>
          <p>We identified a stale PanGPS credential token on your endpoint. Please open Command Prompt and run <code>gpupdate /force</code>, then sign back in via <a href="https://status.campus.edu/vpn">https://status.campus.edu/vpn</a> to verify tunnel stability.</p>
        </div>
      </article>
      <article class="sn-activity-card">
        <div class="sn-act-meta">
          <span class="sn-act-author">Automated Monitoring &bull; Work notes</span>
          <span>2026-12-11 21:31:04 &bull; 19m ago</span>
        </div>
        <div class="sn-act-body">
          <p><b>Endpoint Telemetry:</b> Host <code>BIO-WKS-4419</code> reported 3 consecutive PanGPS service restarts following IdP SAML assertion renewal.</p>
        </div>
      </article>
    </section>
  </main>

  <script>
    document.getElementById('sn-post-btn').addEventListener('click', () => {
      const wn = document.getElementById('activity-stream-work_notes-textarea');
      const cm = document.getElementById('activity-stream-comments-textarea');
      const target = (cm.value && cm.value.trim()) ? { el: cm, type: 'comments' } : { el: wn, type: 'work_notes' };
      if (!target.el.value.trim()) return;

      const raw = target.el.value.trim();
      const inner = raw.replace(/^\\[code\\]/i, '').replace(/\\[\\/code\\]$/i, '');
      const card = document.createElement('article');
      card.className = 'sn-activity-card' + (target.type === 'comments' ? ' comments' : '');
      card.innerHTML =
        '<div class="sn-act-meta"><span class="sn-act-author">Kyle Evans &bull; ' +
        (target.type === 'comments' ? 'Additional comments (Customer visible)' : 'Work notes') +
        '</span><span>just now</span></div><div class="sn-act-body">' + inner + '</div>';
      const stream = document.getElementById('sn-activity-stream');
      stream.insertBefore(card, stream.firstChild);

      target.el.value = '';
      target.el.dispatchEvent(new Event('input', { bubbles: true }));
      target.el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  </script>
  <script src="/raw/html-sanitizer.js"></script>
  <script src="/raw/content.js"></script>
</body>
</html>`;
}

function buildPanelChromeShimJs(manifestJson) {
  return `(() => {
  const bus = window.parent.__snowcowBus;
  const store = window.parent.__snowcowStorage;
  const manifestData = ${JSON.stringify(manifestJson)};

  window.chrome = {
    runtime: {
      id: 'snowcow-demo',
      getManifest: () => manifestData,
      onMessage: {
        addListener(fn) {
          bus.panelListeners.push(fn);
        }
      },
      sendMessage(msg, cb) {
        bus.sendToContent(msg, cb);
        return Promise.resolve();
      }
    },
    tabs: {
      query(q, cb) {
        const tabs = [{
          id: 101,
          active: true,
          url: bus.activeTicketUrl,
          title: bus.activeTicketTitle
        }];
        if (cb) setTimeout(() => cb(tabs), 0);
        return Promise.resolve(tabs);
      },
      sendMessage(tabId, msg, cb) {
        bus.sendToContent(msg, cb);
      },
      create(opts) {
        return Promise.resolve(opts);
      },
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} }
    },
    windows: {
      onFocusChanged: { addListener() {} }
    },
    storage: {
      local: {
        get(keys, cb) {
          const out = {};
          const arr = Array.isArray(keys) ? keys : (typeof keys === 'string' ? [keys] : Object.keys(keys || store));
          arr.forEach(k => { if (store[k] !== undefined) out[k] = store[k]; });
          if (cb) setTimeout(() => cb(out), 0);
          return Promise.resolve(out);
        },
        set(obj, cb) {
          Object.assign(store, obj);
          if (cb) setTimeout(cb, 0);
          return Promise.resolve();
        },
        remove(keys, cb) {
          (Array.isArray(keys) ? keys : [keys]).forEach(k => delete store[k]);
          if (cb) setTimeout(cb, 0);
          return Promise.resolve();
        }
      },
      sync: {
        get(keys, cb) {
          if (cb) setTimeout(() => cb({}), 0);
          return Promise.resolve({});
        },
        set(obj) {
          return Promise.resolve();
        }
      }
    }
  };
})();`;
}

function startHarnessServer() {
  const manifest = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'manifest.json'), 'utf8'));
  const rawPanelHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'panel.html'), 'utf8');
  const shimmedPanelHtml = rawPanelHtml.replace(
    '<script src="cropper.min.js"></script>',
    '<script src="/shim-panel-chrome.js"></script>\n  <script src="/raw/cropper.min.js"></script>'
  )
    .replace('href="cropper.min.css"', 'href="/raw/cropper.min.css"')
    .replace('href="panel.css"', 'href="/raw/panel.css"')
    .replace('src="html-sanitizer.js"', 'src="/raw/html-sanitizer.js"')
    .replace('src="panel.js"', 'src="/raw/panel.js"');

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/harness.html' || urlPath === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildHarnessOuterHtml());
      return;
    }

    if (urlPath.startsWith('/dummy-sn/')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildDummyServiceNowHtml());
      return;
    }

    if (urlPath === '/shim-panel-chrome.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(buildPanelChromeShimJs(manifest));
      return;
    }

    if (urlPath === '/ext/panel.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(shimmedPanelHtml);
      return;
    }

    if (urlPath.startsWith('/raw/')) {
      const rel = urlPath.slice('/raw/'.length);
      const safePath = path.resolve(PROJECT_ROOT, rel);
      if (!safePath.startsWith(PROJECT_ROOT) || !fs.existsSync(safePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(fs.readFileSync(safePath));
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capturePng(pageCdp, filename) {
  const { data } = await pageCdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false
  });
  const dest = path.join(OUT_DIR, filename);
  fs.writeFileSync(dest, Buffer.from(data, 'base64'));
  const kb = (fs.statSync(dest).size / 1024).toFixed(1);
  console.log(` 📸 Saved ${filename} (${kb} KB)`);
}

async function evalInHarness(pageCdp, fnBody) {
  const res = await pageCdp.send('Runtime.evaluate', {
    expression: `(async () => { ${fnBody} })()`,
    awaitPromise: true,
    returnByValue: true
  });
  if (res.exceptionDetails) {
    throw new Error(`Runtime eval error: ${JSON.stringify(res.exceptionDetails)}`);
  }
  return res.result?.value;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cdpPort = loadCdpPort();
  const browserVersion = await fetchJson(`http://127.0.0.1:${cdpPort}/json/version`);
  if (!browserVersion.webSocketDebuggerUrl) {
    throw new Error('Could not read webSocketDebuggerUrl from running Chromium Tester');
  }

  const { server, port } = await startHarnessServer();
  const browserCdp = new CdpSession(browserVersion.webSocketDebuggerUrl);
  await browserCdp.connect();

  let targetId = null;
  let pageCdp = null;

  try {
    const created = await browserCdp.send('Target.createTarget', {
      url: 'about:blank',
      background: true
    });
    targetId = created.targetId;

    const targets = await fetchJson(`http://127.0.0.1:${cdpPort}/json/list`);
    const targetMeta = targets.find(t => t.id === targetId);
    if (!targetMeta || !targetMeta.webSocketDebuggerUrl) {
      throw new Error('Could not locate WebSocket URL for screenshot target');
    }

    pageCdp = new CdpSession(targetMeta.webSocketDebuggerUrl);
    await pageCdp.connect();

    await pageCdp.send('Page.enable');
    await pageCdp.send('Runtime.enable');
    await pageCdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 2,
      mobile: false
    });

    await pageCdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/harness.html` });
    await sleep(1200);

    // =========================================================================
    // SHOT 1: Live Real-Time [code] Sync Workspace (Rich Note + <pre> + Table)
    // =========================================================================
    await evalInHarness(pageCdp, `
      const panelWin = document.getElementById('panel-frame').contentWindow;
      const panelDoc = panelWin.document;
      const editor = panelDoc.getElementById('editor');

      editor.innerHTML = [
        '<h3>Tier 2 PanGPS Endpoint Triage</h3>',
        '<p>Inspected SAML token cache on <code>BIO-WKS-4419</code> &rarr; confirmed service stall when <code>retryCount &lt; 3</code>:</p>',
        '<pre>$svc = Get-Service -Name "PanGPS"\\nif ($svc.Status -ne "Running") {\\n    Restart-Service -Name "PanGPS" -Force\\n}</pre>',
        '<table><thead><tr><th>Check</th><th>Result</th><th>Notes</th></tr></thead>',
        '<tbody><tr><td>TLS 1.3 Gateway</td><td><b>Passed</b></td><td>18ms RTT to vpn-gw2</td></tr>',
        '<tr><td>SAML Assertion</td><td><b>Refreshed</b></td><td>Cleared stale PanGPS cache</td></tr></tbody></table>',
        '<p>Telemetry dashboard: <a href="https://status.campus.edu/vpn">https://status.campus.edu/vpn</a></p>'
      ].join('');
      editor.dispatchEvent(new panelWin.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    `);
    await sleep(600);
    await capturePng(pageCdp, '01-live-sync-workspace.png');

    // =========================================================================
    // SHOT 2: 10-Draft Recovery Dropdown (▾) & [</>] Expand Code Inspection
    // =========================================================================
    await evalInHarness(pageCdp, `
      const panelWin = document.getElementById('panel-frame').contentWindow;
      const panelDoc = panelWin.document;

      // Switch to Additional Comments (Customer)
      const commentsBtn = panelDoc.querySelector('.segment-btn[data-target="comments"]');
      if (commentsBtn) commentsBtn.click();
      await new Promise(r => setTimeout(r, 180));

      const editor = panelDoc.getElementById('editor');
      editor.innerHTML = [
        '<p>Hello Dr. Vance,</p>',
        '<p>We pushed a configuration refresh to <code>PanGPS</code> on your workstation so your VPN tunnel stays connected across SSO renewals:</p>',
        '<ul><li>Cleared expired SAML credential token</li><li>Verified split-tunnel routing to Biomedical cluster</li></ul>',
        '<p>Please let us know if any disconnects recur over the next 24 hours!</p>'
      ].join('');

      // Enable [</>] Expand Code (warning already suppressed in harness store)
      const btnExpand = panelDoc.getElementById('btn-expand-code');
      if (btnExpand && !btnExpand.classList.contains('active')) {
        btnExpand.click();
      }
      editor.dispatchEvent(new panelWin.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      await new Promise(r => setTimeout(r, 350));

      // Open the new 10-Slot Cached Drafts (▾) dropdown menu
      const btnCaret = panelDoc.getElementById('btn-recover-history');
      if (btnCaret) btnCaret.click();
      const toast = panelDoc.getElementById('psno-toast');
      if (toast) toast.classList.remove('show');
    `);
    await sleep(450);
    await capturePng(pageCdp, '02-recovery-and-expand-code.png');

    // =========================================================================
    // SHOT 3: minP Image Studio & Canvas WebP Compressor
    // =========================================================================
    await evalInHarness(pageCdp, `
      const panelWin = document.getElementById('panel-frame').contentWindow;
      const panelDoc = panelWin.document;

      // Close recovery menu first
      const menu = panelDoc.getElementById('recover-history-menu');
      if (menu && !menu.classList.contains('hidden')) {
        panelDoc.getElementById('btn-recover-history').click();
      }

      // Generate a crisp high-res synthetic VPN Diagnostic Screenshot on a canvas
      const c = document.createElement('canvas');
      c.width = 1280;
      c.height = 740;
      const ctx = c.getContext('2d');

      // Dark diagnostic card background
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(36, 36, 1208, 668);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, 36, 1208, 668);

      // Header bar
      ctx.fillStyle = '#166534';
      ctx.fillRect(36, 36, 1208, 74);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 30px Segoe UI, sans-serif';
      ctx.fillText('GlobalProtect Tunnel Telemetry — BIO-WKS-4419', 68, 84);

      // Metric boxes
      const cards = [
        { label: 'GATEWAY RTT', val: '18.4 ms', color: '#4ade80' },
        { label: 'TLS CIPHER', val: 'TLS 1.3 / AES-GCM', color: '#38bdf8' },
        { label: 'SAML TOKEN', val: 'VALID (8h TTL)', color: '#fbbf24' }
      ];
      cards.forEach((m, idx) => {
        const x = 68 + idx * 392;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x, 142, 360, 128);
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(x, 142, 360, 128);
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 20px Segoe UI, sans-serif';
        ctx.fillText(m.label, x + 24, 182);
        ctx.fillStyle = m.color;
        ctx.font = 'bold 34px Consolas, monospace';
        ctx.fillText(m.val, x + 24, 236);
      });

      // Throughput waveform
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(68, 304, 1144, 364);
      ctx.strokeStyle = '#1e293b';
      for (let gy = 360; gy < 640; gy += 60) {
        ctx.beginPath(); ctx.moveTo(90, gy); ctx.lineTo(1190, gy); ctx.stroke();
      }
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      const pts = [560, 520, 540, 460, 420, 445, 390, 370, 385, 355, 365, 348];
      pts.forEach((py, i) => {
        const px = 100 + i * 98;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();

      const pngBlob = await new Promise(r => c.toBlob(r, 'image/png'));

      // Open minP Image Modal & feed synthetic screenshot file into file input
      panelDoc.getElementById('btn-open-image-modal').click();
      await new Promise(r => setTimeout(r, 150));

      const fileInput = panelDoc.getElementById('image-file-input');
      const dt = new panelWin.DataTransfer();
      dt.items.add(new panelWin.File([pngBlob], 'vpn-tunnel-telemetry.png', { type: 'image/png' }));
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new panelWin.Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      const toast = panelDoc.getElementById('psno-toast');
      if (toast) toast.classList.remove('show');
    `);
    await sleep(700);
    await capturePng(pageCdp, '03-minp-image-studio.png');

    // =========================================================================
    // SHOT 4: Templates Library & Two-Way Sync Settings Showcase
    // =========================================================================
    await evalInHarness(pageCdp, `
      const panelWin = document.getElementById('panel-frame').contentWindow;
      const panelDoc = panelWin.document;
      const snDoc = document.getElementById('sn-frame').contentDocument;

      // Close Image Modal & post current comment on dummy SN so stream shows live rendered post
      panelDoc.getElementById('btn-image-modal-close').click();
      snDoc.getElementById('sn-post-btn').click();
      await new Promise(r => setTimeout(r, 250));

      // Open Templates & Snippets Modal
      panelDoc.getElementById('btn-snippets').click();
    `);
    await sleep(450);
    await capturePng(pageCdp, '04-templates-library.png');

    console.log('✅ All 4 README showcase screenshots captured cleanly!');
  } finally {
    if (pageCdp) pageCdp.close();
    if (targetId) {
      await browserCdp.send('Target.closeTarget', { targetId }).catch(() => {});
    }
    browserCdp.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('❌ Screenshot capture failed:', err);
  process.exit(1);
});
