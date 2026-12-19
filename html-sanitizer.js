// Snowcow - Hardened HTML Import Normalizer & [code] Export Sanitizer
// Shared by panel.js (Side Panel UI) and content.js (ServiceNow Frame Bridge)

(() => {
  function createSnowcowHtml(CustomDOMParser) {
    const getParser = () => {
      const ParserCls = CustomDOMParser || globalThis.DOMParser;
      if (!ParserCls) {
        throw new Error('[Snowcow] DOMParser is not available in this environment');
      }
      return new ParserCls();
    };

    // Node type constants (safe in both Browser and Node/DOM harnesses)
    const ELEMENT_NODE = 1;
    const TEXT_NODE = 3;
    const COMMENT_NODE = 8;

    // Solo void elements emitted in clean slashless HTML4/HTML5 format (<br>, <hr>, <img ...>)
    const VOID_TAGS = new Set(['br', 'hr', 'img', 'source']);

    // Block-level & structural tags
    const BLOCK_TAGS = new Set([
      'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li',
      'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
      'blockquote', 'hr', 'pre',
      'section', 'article', 'header', 'footer', 'aside', 'nav', 'main', 'figure', 'figcaption'
    ]);

    // Inline formatting tags that must never wrap block-level elements
    const INLINE_TAGS = new Set([
      'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'a', 'span', 'code'
    ]);

    // Non-content, metadata, embedded-plugin, and form-control tags whose entire subtree must be removed.
    // Note: Container <form>/<fieldset> and <summary>/<details> are handled contextually so web-app
    // <form> wrappers and forum/KB <details> spoilers never amputate real prose.
    const DROP_SUBTREE_TAGS = new Set([
      'script', 'style', 'xml', 'meta', 'link', 'title', 'head', 'noscript', 'template',
      'iframe', 'object', 'embed', 'applet', 'svg', 'math', 'canvas', 'audio', 'map', 'area',
      'datalist', 'optgroup', 'option', 'input', 'select', 'textarea', 'nav'
    ]);

    const DROPPED_LANDMARK_ROLES = new Set([
      'navigation', 'toolbar', 'search', 'menubar', 'banner', 'contentinfo', 'complementary', 'dialog'
    ]);

    // Word/hyphen-bounded ad, promo, related-link, newsletter, share, and forum/code UI chrome tokens
    const BOILERPLATE_CHROME_TOKEN_RE = /\b(ad-unit|ad-slot|ad-container|ad-wrapper|ad-banner|ad-box|advert|advertisement|adsbygoogle|dfp-ad|outbrain|taboola|sponsored-content|related-articles|related-posts|read-next|recommended-posts|newsletter-signup|newsletter-box|subscribe-box|social-share|share-buttons|cookie-banner|bbcodeblock-expandlink|copy-code|code-copy)\b/i;

    const WIDGET_FORM_TOKEN_RE = /\b(newsletter|subscribe|search-form|site-search|login-form|signin|signup|comment-form|quick-reply|poll-form)\b/i;

    const METADATA_COLON_TAGS = new Set([
      'o:smarttagtype', 'w:latentstyles', 'w:worddocument', 'w:lsdexception',
      'v:shapetype', 'v:formulas', 'v:f', 'v:path', 'v:stroke', 'v:handles', 'o:lock'
    ]);

    // Snowcow allowed export tag whitelist
    // Core ServiceNow [code] tags: p, h2, h3, h4, b, i, br, hr, img, video, a, ul, ol, li, code, pre
    // Plus Snowcow toolbar tags: u, s, blockquote, table, thead, tbody, tr, th, td, and source (inside video)
    const ALLOWED_EXPORT_TAGS = new Set([
      'p', 'h2', 'h3', 'h4',
      'b', 'i', 'u', 's',
      'code', 'pre',
      'br', 'hr',
      'img', 'video', 'source',
      'a',
      'ul', 'ol', 'li',
      'blockquote',
      'table', 'thead', 'tbody', 'tr', 'th', 'td'
    ]);

    const VIDEO_BOOLEAN_ATTRS = new Set(['controls', 'loop', 'muted', 'playsinline']);

    function escapeTextNode(str) {
      if (!str) return '';
      return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\u00a0/g, '&nbsp;');
    }

    function escapeAttrValue(str) {
      if (!str) return '';
      return str
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    // Pre-escape raw angle-bracketed emails (<helpdesk@example.edu>), URLs (<https://...>),
    // and Windows drive paths (<C:\...>) before DOMParser parses them so they are not mistaken
    // for unknown or colon-namespaced HTML tags.
    function protectRawAngleBracketEmails(html) {
      if (!html) return '';
      return html
        .replace(/<([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>/g, '&lt;$1&gt;')
        .replace(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/gi, '&lt;$1&gt;')
        .replace(/<([a-zA-Z]:\\[^\r\n<>]+)>/g, '&lt;$1&gt;');
    }

    function normalizePortableUrl(url, { allowDataMedia = false, allowMailto = false } = {}) {
      if (!url) return '';
      let trimmed = url.trim();
      if (!trimmed) return '';
      if (trimmed.startsWith('//') && trimmed.length > 2 && !trimmed.startsWith('///')) {
        trimmed = 'https:' + trimmed;
      }
      const lower = trimmed.replace(/[\s\x00-\x1f]+/g, '').toLowerCase();
      if (
        lower.startsWith('javascript:') ||
        lower.startsWith('vbscript:') ||
        lower.startsWith('file:') ||
        lower.startsWith('blob:') ||
        lower.startsWith('cid:')
      ) {
        return '';
      }
      if (lower.startsWith('data:')) {
        if (allowDataMedia && /^data:image\/(png|jpeg|jpg|webp|gif|bmp);base64,/i.test(trimmed)) {
          return trimmed;
        }
        if (allowDataMedia && /^data:video\/(mp4|webm|ogg);base64,/i.test(trimmed)) {
          return trimmed;
        }
        return '';
      }
      if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) {
        return trimmed;
      }
      if (allowMailto && /^mailto:[^\s]+$/i.test(trimmed)) {
        return trimmed;
      }
      // Reject relative paths (e.g. /kb_view.do, /sys_attachment.do) and bare anchors (#toc)
      // because they break or cross-wire when posted into a different ServiceNow instance/email.
      return '';
    }

    function isSafeUrl(url, allowDataImage = false) {
      return Boolean(normalizePortableUrl(url, { allowDataMedia: allowDataImage, allowMailto: !allowDataImage }));
    }

    function isDomEmpty(root) {
      if (!root) return true;
      if (root.querySelector && root.querySelector('img, video, table, hr')) {
        return false;
      }
      const text = (root.textContent || '').replace(/[\s\u00a0\u200B]+/g, '');
      return text.length === 0;
    }

    function hasBlockDescendant(el) {
      if (!el || !el.children) return false;
      for (let i = 0; i < el.children.length; i++) {
        const child = el.children[i];
        const tag = child.tagName.toLowerCase();
        if (BLOCK_TAGS.has(tag) || hasBlockDescendant(child)) {
          return true;
        }
      }
      return false;
    }

    // HTML5 DOMParser turns orphaned </p> tags into 0-child <p></p> elements.
    // Remove 0-child <p></p> artifacts so orphaned closing tags don't add phantom blank lines.
    function removeZeroChildParagraphs(root) {
      let removed = false;
      const ps = Array.from(root.querySelectorAll('p'));
      for (const p of ps) {
        if (p.childNodes.length === 0 && p.attributes.length === 0) {
          p.remove();
          removed = true;
        }
      }
      return removed;
    }

    // Clone an inline element shell (tag + attributes, without children)
    function cloneInlineShell(el, doc) {
      const clone = doc.createElement(el.tagName.toLowerCase());
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes[i];
        clone.setAttribute(attr.name, attr.value);
      }
      return clone;
    }

    // Push an inline formatting shell inside a block element's inline content
    function applyInlineShellToBlock(blockEl, shellSource, doc) {
      const tag = blockEl.tagName.toLowerCase();
      if (tag === 'hr' || VOID_TAGS.has(tag)) return;

      if (['ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr'].includes(tag)) {
        Array.from(blockEl.children).forEach(child => {
          applyInlineShellToBlock(child, shellSource, doc);
        });
        return;
      }

      // If block itself has block children, recurse into block children and wrap inline runs
      if (hasBlockDescendant(blockEl)) {
        const nodes = Array.from(blockEl.childNodes);
        let inlineRun = [];
        const flushRun = (beforeNode) => {
          if (inlineRun.length === 0) return;
          const hasMeaningful = inlineRun.some(n =>
            n.nodeType === ELEMENT_NODE || (n.nodeType === TEXT_NODE && /\S/.test(n.nodeValue))
          );
          if (hasMeaningful) {
            const wrapper = cloneInlineShell(shellSource, doc);
            blockEl.insertBefore(wrapper, beforeNode);
            inlineRun.forEach(n => wrapper.appendChild(n));
          }
          inlineRun = [];
        };

        for (const n of nodes) {
          if (n.nodeType === ELEMENT_NODE && (BLOCK_TAGS.has(n.tagName.toLowerCase()) || hasBlockDescendant(n))) {
            flushRun(n);
            applyInlineShellToBlock(n, shellSource, doc);
          } else {
            inlineRun.push(n);
          }
        }
        flushRun(null);
        return;
      }

      // Leaf block (e.g. <p>, <li>, <td>, <h2>): wrap non-empty children in inline shell
      const hasContent = Array.from(blockEl.childNodes).some(n =>
        (n.nodeType === ELEMENT_NODE && n.tagName.toLowerCase() !== 'br') ||
        (n.nodeType === TEXT_NODE && /\S/.test(n.nodeValue))
      );
      if (!hasContent) return;

      const wrapper = cloneInlineShell(shellSource, doc);
      while (blockEl.firstChild) {
        wrapper.appendChild(blockEl.firstChild);
      }
      blockEl.appendChild(wrapper);
    }

    // Split/unwrap inline elements (<b>, <i>, <a>, <span>, etc.) that illegally wrap block elements
    function healInlineWrappingBlocks(root, doc) {
      let mutated = false;
      let guard = 0;

      while (guard++ < 25) {
        const allEls = Array.from(root.querySelectorAll('*'));
        const offending = allEls.find(el =>
          INLINE_TAGS.has(el.tagName.toLowerCase()) && hasBlockDescendant(el)
        );
        if (!offending) break;

        mutated = true;
        const tag = offending.tagName.toLowerCase();
        const isSpanWithoutSemantic = (tag === 'span' && !offending.getAttribute('style'));

        const frag = doc.createDocumentFragment();
        const children = Array.from(offending.childNodes);
        let inlineRun = [];

        const flushInlineRun = () => {
          if (inlineRun.length === 0) return;
          const hasMeaningful = inlineRun.some(n =>
            n.nodeType === ELEMENT_NODE || (n.nodeType === TEXT_NODE && (/\S/.test(n.nodeValue) || n.nodeValue.includes('\u00a0')))
          );
          if (hasMeaningful) {
            if (isSpanWithoutSemantic) {
              inlineRun.forEach(n => frag.appendChild(n));
            } else {
              const shell = cloneInlineShell(offending, doc);
              inlineRun.forEach(n => shell.appendChild(n));
              frag.appendChild(shell);
            }
          }
          inlineRun = [];
        };

        for (const child of children) {
          if (child.nodeType === ELEMENT_NODE && (BLOCK_TAGS.has(child.tagName.toLowerCase()) || hasBlockDescendant(child))) {
            flushInlineRun();
            if (!isSpanWithoutSemantic) {
              applyInlineShellToBlock(child, offending, doc);
            }
            frag.appendChild(child);
          } else {
            inlineRun.push(child);
          }
        }
        flushInlineRun();

        offending.replaceWith(frag);
      }

      return mutated;
    }

    function nextElementSiblingOf(el) {
      let cur = el ? el.nextSibling : null;
      while (cur) {
        if (cur.nodeType === ELEMENT_NODE) return cur;
        cur = cur.nextSibling;
      }
      return null;
    }

    function isCodeBlockToolbarHeader(el, tag) {
      if (tag !== 'div' && tag !== 'header' && tag !== 'span') return false;
      if (!el.querySelector || !el.querySelector('button')) return false;
      if (el.querySelector('pre, p, table, ul, ol, blockquote, img, video')) return false;

      const nextEl = nextElementSiblingOf(el);
      if (!nextEl) return false;
      const nextTag = nextEl.tagName.toLowerCase();
      const precedesPre = nextTag === 'pre' || Boolean(nextEl.querySelector && nextEl.querySelector('pre'));
      if (!precedesPre) return false;

      // Measure non-button text (e.g. language label "bash", "PowerShell", "JSON")
      let nonBtnChars = 0;
      const countText = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === TEXT_NODE) {
            nonBtnChars += (c.nodeValue || '').trim().length;
          } else if (c.nodeType === ELEMENT_NODE && c.tagName.toLowerCase() !== 'button' && c.tagName.toLowerCase() !== 'svg') {
            countText(c);
          }
        }
      };
      countText(el);
      return nonBtnChars <= 32;
    }

    function shouldDropBoilerplateElement(el, tag) {
      if (el.hasAttribute('hidden')) return true;
      const ariaHidden = (el.getAttribute('aria-hidden') || '').trim().toLowerCase();
      if (ariaHidden === 'true') return true;

      const style = el.style;
      if (style) {
        const disp = (style.display || '').trim().toLowerCase();
        const vis = (style.visibility || '').trim().toLowerCase();
        if (disp === 'none' || vis === 'hidden') return true;
      }

      const role = (el.getAttribute('role') || '').trim().toLowerCase();
      if (role && DROPPED_LANDMARK_ROLES.has(role)) return true;

      if (
        el.hasAttribute('data-ad') ||
        el.hasAttribute('data-ad-client') ||
        el.hasAttribute('data-ad-slot') ||
        el.hasAttribute('data-google-query-id')
      ) {
        return true;
      }

      const cls = el.getAttribute('class') || '';
      const id = el.getAttribute('id') || '';
      const testId = el.getAttribute('data-testid') || '';
      const metaTokens = `${cls} ${id} ${testId}`;

      if (tag === 'ins' && /\badsbygoogle\b/i.test(cls)) return true;
      if (BOILERPLATE_CHROME_TOKEN_RE.test(metaTokens)) return true;

      // Chatbot citation footnote badges (e.g. <sup class="citation"><button>1</button></sup>)
      if (tag === 'sup') {
        if (/\b(citation|footnote|reference)\b/i.test(metaTokens)) return true;
        if (el.querySelector && el.querySelector('button') && (el.textContent || '').trim().length <= 6) {
          return true;
        }
      }

      if (tag === 'form' || tag === 'fieldset') {
        const action = el.getAttribute('action') || '';
        if (WIDGET_FORM_TOKEN_RE.test(`${metaTokens} ${action}`)) return true;
      }

      if (isCodeBlockToolbarHeader(el, tag)) return true;

      return false;
    }

    function normalizePreInternalStructure(preEl, doc) {
      // Convert code-line <div>/<p> wrappers inside <pre> (Monaco, VS Code, GitHub, Discourse)
      // into newline boundaries before normalizeDivsToParagraphs runs, preventing illegal <p> inside <pre>.
      const innerBlocks = Array.from(preEl.querySelectorAll('div, p')).reverse();
      for (const blk of innerBlocks) {
        if (!blk.parentNode) continue;
        const frag = doc.createDocumentFragment();
        const needsLeadingBreak = Boolean(blk.previousSibling);
        if (needsLeadingBreak) {
          frag.appendChild(doc.createTextNode('\n'));
        }
        while (blk.firstChild) {
          frag.appendChild(blk.firstChild);
        }
        blk.replaceWith(frag);
      }
      // Deduplicate <br> followed immediately by a raw newline inside <pre> so single-line export doesn't double-break
      const walkPre = (n) => {
        for (let i = 0; i < n.childNodes.length; i++) {
          const cur = n.childNodes[i];
          if (cur.nodeType === ELEMENT_NODE) {
            if (cur.tagName.toLowerCase() === 'br') {
              const nxt = n.childNodes[i + 1];
              if (nxt && nxt.nodeType === TEXT_NODE && /^\r?\n/.test(nxt.nodeValue || '')) {
                nxt.nodeValue = nxt.nodeValue.replace(/^\r?\n/, '');
              }
            } else {
              walkPre(cur);
            }
          }
        }
      };
      walkPre(preEl);
    }

    function stripCommentsAndDroppedSubtrees(node, doc) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) {
        const child = node.childNodes[i];
        if (child.nodeType === COMMENT_NODE) {
          child.remove();
          continue;
        }
        if (child.nodeType === ELEMENT_NODE) {
          const tag = child.tagName.toLowerCase();

          if (DROP_SUBTREE_TAGS.has(tag) || shouldDropBoilerplateElement(child, tag)) {
            child.remove();
            continue;
          }

          // Collapsible <summary> headings (forums, GitHub, ServiceNow KBs): rescue title text
          // even when wrapped in <button> inside <summary>, then emit as <p><b>Title</b></p>.
          if (tag === 'summary') {
            stripCommentsAndDroppedSubtrees(child, doc);
            let titleText = (child.textContent || '').replace(/\s+/g, ' ').trim();
            if (!titleText) {
              child.remove();
            } else if (doc) {
              const p = doc.createElement('p');
              const b = doc.createElement('b');
              b.textContent = titleText;
              p.appendChild(b);
              child.replaceWith(p);
            }
            continue;
          }

          // UI <button> controls: drop outside <summary> (inside <summary>, allow text rescue if no other text)
          if (tag === 'button') {
            const inSummary = Boolean(child.closest && child.closest('summary'));
            if (inSummary) {
              child.replaceWith(...child.childNodes);
            } else {
              child.remove();
            }
            continue;
          }

          // XML-namespaced tags (e.g. <o:p>, <w:sdt>, <st1:place>): drop empty/metadata tags,
          // but unwrap non-empty content wrappers so pasted prose is never amputated.
          if (tag.includes(':')) {
            if (METADATA_COLON_TAGS.has(tag)) {
              child.remove();
              continue;
            }
            stripCommentsAndDroppedSubtrees(child, doc);
            const hasContent =
              Boolean(child.querySelector && child.querySelector('img, video, table, hr, br')) ||
              Boolean((child.textContent || '').replace(/[\s\u00a0\u200B]+/g, '').length > 0);
            if (!hasContent) {
              child.remove();
            } else {
              child.replaceWith(...child.childNodes);
            }
            continue;
          }

          stripCommentsAndDroppedSubtrees(child, doc);

          if (tag === 'pre' && doc) {
            normalizePreInternalStructure(child, doc);
          }
        }
      }
    }

    // Rescue inline CSS styles (from MS Word, Outlook, or Chromium contenteditable merges)
    // into semantic HTML tags before attributes are stripped, without creating block-in-inline leaks.
    function rescueInlineCssToSemanticTags(root, doc) {
      const styledEls = Array.from(root.querySelectorAll('[style]'));
      for (const el of styledEls) {
        if (!el.isConnected && !root.contains(el)) continue;
        if (hasBlockDescendant(el)) continue;

        const tag = el.tagName.toLowerCase();
        if (VOID_TAGS.has(tag) || tag === 'table' || tag === 'tr') continue;

        const style = el.style;
        if (!style) continue;

        const fontWeight = (style.fontWeight || '').toLowerCase();
        const fontStyle = (style.fontStyle || '').toLowerCase();
        const textDec = ((style.textDecoration || '') + ' ' + (style.textDecorationLine || '')).toLowerCase();
        const fontSize = (style.fontSize || '').toLowerCase();

        // Rescue large font sizes to headings only when appropriate (not inside list/table/heading)
        if (fontSize && !/^h[1-6]$/.test(tag) && !el.closest('h1, h2, h3, h4, h5, h6, li, td, th, a')) {
          let sizePx = parseFloat(fontSize);
          if (!isNaN(sizePx)) {
            if (fontSize.includes('pt')) sizePx *= 1.333;
            else if (fontSize.includes('em') || fontSize.includes('rem')) sizePx *= 16;

            let targetHeading = null;
            if (sizePx >= 24) targetHeading = 'h3';
            else if (sizePx >= 18) targetHeading = 'h4';

            if (targetHeading) {
              if (tag === 'p' || tag === 'div') {
                replaceElementTag(el, targetHeading, doc);
                continue;
              } else if (
                el.parentElement &&
                ['p', 'div'].includes(el.parentElement.tagName.toLowerCase()) &&
                el.parentElement.childNodes.length === 1
              ) {
                replaceElementTag(el.parentElement, targetHeading, doc);
                continue;
              }
            }
          }
        }

        const wrapChildrenIn = (wrapperTag) => {
          const wrapper = doc.createElement(wrapperTag);
          while (el.firstChild) {
            wrapper.appendChild(el.firstChild);
          }
          el.appendChild(wrapper);
        };

        const numericWeight = parseInt(fontWeight, 10);
        if (fontWeight === 'bold' || fontWeight === 'bolder' || (!isNaN(numericWeight) && numericWeight >= 700)) {
          if (!['b', 'strong', 'th'].includes(tag) && !/^h[1-6]$/.test(tag) && !el.closest('b, strong, h1, h2, h3, h4, h5, h6, th')) {
            wrapChildrenIn('b');
          }
        }

        if (fontStyle === 'italic' || fontStyle === 'oblique') {
          if (!['i', 'em'].includes(tag) && !el.closest('i, em')) {
            wrapChildrenIn('i');
          }
        }

        if (textDec.includes('underline')) {
          if (!['u', 'a'].includes(tag) && !el.closest('u, a')) {
            wrapChildrenIn('u');
          }
        }

        if (textDec.includes('line-through')) {
          if (!['s', 'strike', 'del'].includes(tag) && !el.closest('s, strike, del')) {
            wrapChildrenIn('s');
          }
        }
      }
    }

    function replaceElementTag(el, newTagName, doc) {
      if (!el || !el.parentNode) return null;
      const replacement = doc.createElement(newTagName);
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes[i];
        replacement.setAttribute(attr.name, attr.value);
      }
      while (el.firstChild) {
        replacement.appendChild(el.firstChild);
      }
      el.parentNode.replaceChild(replacement, el);
      return replacement;
    }

    // Normalize <div> wrappers to <p> bottom-up without nesting <p> inside <p>
    function normalizeDivsToParagraphs(root, doc, { forEditor = false } = {}) {
      const divs = Array.from(root.querySelectorAll('div')).reverse();
      for (const div of divs) {
        if (!div.parentNode) continue;

        // If this div wraps block-level elements, unwrap it cleanly
        const hasBlockChild = Array.from(div.children).some(c =>
          BLOCK_TAGS.has(c.tagName.toLowerCase())
        );
        if (hasBlockChild) {
          div.replaceWith(...div.childNodes);
          continue;
        }

        const parentTag = div.parentElement ? div.parentElement.tagName.toLowerCase() : '';

        // Never place a <p> inside another <p> or heading
        if (parentTag === 'p' || /^h[1-6]$/.test(parentTag)) {
          const frag = doc.createDocumentFragment();
          if (div.previousSibling) {
            frag.appendChild(doc.createElement('br'));
          }
          while (div.firstChild) {
            frag.appendChild(div.firstChild);
          }
          div.replaceWith(frag);
          continue;
        }

        // Inside <li>, <td>, <th>: unwrap single leaf div to keep clean <li>text</li>
        if (['li', 'td', 'th'].includes(parentTag)) {
          const frag = doc.createDocumentFragment();
          if (div.previousSibling) {
            frag.appendChild(doc.createElement('br'));
          }
          while (div.firstChild) {
            frag.appendChild(div.firstChild);
          }
          div.replaceWith(frag);
          continue;
        }

        // Inside <pre>, never convert divs to <p>
        if (div.closest && div.closest('pre')) {
          div.replaceWith(...div.childNodes);
          continue;
        }

        // Empty 0-child <div></div> (e.g. layout/toolbar/ad wrapper whose UI children were stripped)
        // must be removed rather than turned into a phantom <p>&nbsp;</p> blank line.
        // Intentional blank lines in HTML/contenteditable always have <br> or &nbsp; child nodes.
        if (div.childNodes.length === 0) {
          div.remove();
          continue;
        }

        const p = doc.createElement('p');
        while (div.firstChild) {
          p.appendChild(div.firstChild);
        }
        div.replaceWith(p);
      }
    }

    function canonicalizeEquivalentTags(root, doc) {
      const mapping = {
        strong: 'b',
        em: 'i',
        strike: 's',
        del: 's',
        h1: 'h2',
        h5: 'h4',
        h6: 'h4'
      };
      const selector = Object.keys(mapping).join(',');
      const els = Array.from(root.querySelectorAll(selector));
      for (const el of els) {
        const target = mapping[el.tagName.toLowerCase()];
        if (target) {
          replaceElementTag(el, target, doc);
        }
      }
    }

    function promoteNestedHeadings(root) {
      const headers = Array.from(root.querySelectorAll('p > h1, p > h2, p > h3, p > h4, p > h5, p > h6'));
      for (const header of headers) {
        const parent = header.parentElement;
        if (parent && parent.tagName.toLowerCase() === 'p') {
          const nonWsNodes = Array.from(parent.childNodes).filter(n =>
            !(n.nodeType === TEXT_NODE && !/\S/.test(n.nodeValue))
          );
          if (nonWsNodes.length === 1 && nonWsNodes[0] === header) {
            parent.replaceWith(header);
          }
        }
      }
    }

    function enforceAllowedTagsAndAttributes(root, doc) {
      const cleanNode = (node) => {
        for (let i = node.childNodes.length - 1; i >= 0; i--) {
          const child = node.childNodes[i];
          if (child.nodeType !== ELEMENT_NODE) continue;

          // Clean descendants first (bottom-up)
          cleanNode(child);

          const tag = child.tagName.toLowerCase();

          // Strip non-whitelisted tags by unwrapping their children
          if (!ALLOWED_EXPORT_TAGS.has(tag)) {
            child.replaceWith(...child.childNodes);
            continue;
          }

          // Context rules for sub-elements
          if (tag === 'source') {
            const parentTag = child.parentElement ? child.parentElement.tagName.toLowerCase() : '';
            if (parentTag !== 'video') {
              child.remove();
              continue;
            }
          }

          if (['thead', 'tbody', 'tr', 'th', 'td'].includes(tag)) {
            if (!child.closest('table')) {
              child.replaceWith(...child.childNodes);
              continue;
            }
          }

          // Strict attribute stripping & sanitization per tag
          const rawAttrs = {};
          for (let j = child.attributes.length - 1; j >= 0; j--) {
            const attr = child.attributes[j];
            rawAttrs[attr.name.toLowerCase()] = attr.value;
            child.removeAttribute(attr.name);
          }

          if (tag === 'a') {
            const cleanHref = normalizePortableUrl(rawAttrs.href, { allowDataMedia: false, allowMailto: true });
            if (!cleanHref) {
              child.replaceWith(...child.childNodes);
              continue;
            }
            child.setAttribute('href', cleanHref);
            child.setAttribute('target', '_blank');
          } else if (tag === 'img') {
            const cleanSrc = normalizePortableUrl(rawAttrs.src, { allowDataMedia: true, allowMailto: false });
            if (!cleanSrc) {
              const parentEl = child.parentElement;
              child.remove();
              if (parentEl && parentEl.tagName.toLowerCase() === 'p' && parentEl.childNodes.length === 0) {
                parentEl.remove();
              }
              continue;
            }
            child.setAttribute('src', cleanSrc);
            if (typeof rawAttrs.alt === 'string' && rawAttrs.alt.trim()) {
              child.setAttribute('alt', rawAttrs.alt.trim());
            }
          } else if (tag === 'video') {
            const cleanSrc = normalizePortableUrl(rawAttrs.src, { allowDataMedia: true, allowMailto: false });
            if (cleanSrc) {
              child.setAttribute('src', cleanSrc);
            }
            const cleanPoster = normalizePortableUrl(rawAttrs.poster, { allowDataMedia: true, allowMailto: false });
            if (cleanPoster) {
              child.setAttribute('poster', cleanPoster);
            }
            if (rawAttrs.width && /^\d+$/.test(rawAttrs.width.trim())) {
              child.setAttribute('width', rawAttrs.width.trim());
            }
            if (rawAttrs.height && /^\d+$/.test(rawAttrs.height.trim())) {
              child.setAttribute('height', rawAttrs.height.trim());
            }
            for (const boolAttr of VIDEO_BOOLEAN_ATTRS) {
              if (Object.prototype.hasOwnProperty.call(rawAttrs, boolAttr)) {
                child.setAttribute(boolAttr, '');
              }
            }
            // Ensure video has controls if it has src or <source> children so it is playable in ServiceNow
            if ((child.hasAttribute('src') || child.querySelector('source')) && !child.hasAttribute('controls')) {
              child.setAttribute('controls', '');
            }
            if (!child.hasAttribute('src') && !child.querySelector('source')) {
              child.remove();
              continue;
            }
          } else if (tag === 'source') {
            const cleanSrc = normalizePortableUrl(rawAttrs.src, { allowDataMedia: true, allowMailto: false });
            if (!cleanSrc) {
              child.remove();
              continue;
            }
            child.setAttribute('src', cleanSrc);
            if (rawAttrs.type && /^[a-zA-Z0-9.+/-]+$/.test(rawAttrs.type.trim())) {
              child.setAttribute('type', rawAttrs.type.trim());
            }
          } else if (tag === 'th' || tag === 'td') {
            if (rawAttrs.colspan && /^[1-9]\d*$/.test(rawAttrs.colspan.trim())) {
              child.setAttribute('colspan', rawAttrs.colspan.trim());
            }
            if (rawAttrs.rowspan && /^[1-9]\d*$/.test(rawAttrs.rowspan.trim())) {
              child.setAttribute('rowspan', rawAttrs.rowspan.trim());
            }
          } else if (tag === 'pre' || tag === 'blockquote' || tag === 'ul' || tag === 'ol' || tag === 'table') {
            const hasInnerMedia = Boolean(child.querySelector && child.querySelector('img, video, hr, br'));
            const hasInnerText = (child.textContent || '').replace(/[\s\u00a0\u200B]+/g, '').length > 0;
            if (!hasInnerMedia && !hasInnerText) {
              child.remove();
              continue;
            }
          }
        }
      };

      cleanNode(root);

      // Wrap any orphaned <li> elements outside <ul>/<ol> into a <ul>
      const lis = Array.from(root.querySelectorAll('li'));
      for (const li of lis) {
        if (!li.parentNode) continue;
        const parentTag = li.parentElement ? li.parentElement.tagName.toLowerCase() : '';
        if (parentTag !== 'ul' && parentTag !== 'ol') {
          const ul = doc.createElement('ul');
          li.parentNode.insertBefore(ul, li);
          let cursor = li;
          while (cursor && cursor.nodeType === ELEMENT_NODE && cursor.tagName.toLowerCase() === 'li') {
            const next = cursor.nextSibling;
            ul.appendChild(cursor);
            cursor = next;
          }
        }
      }
    }

    // Safely strip leading list marker from the first text node of an element
    function stripLeadingTextMarker(el, markerLength) {
      let remaining = markerLength;
      const walk = (node) => {
        for (const child of Array.from(node.childNodes)) {
          if (remaining <= 0) return;
          if (child.nodeType === TEXT_NODE) {
            const val = child.nodeValue || '';
            if (val.length <= remaining) {
              remaining -= val.length;
              child.remove();
            } else {
              child.nodeValue = val.slice(remaining);
              remaining = 0;
            }
          } else if (child.nodeType === ELEMENT_NODE) {
            walk(child);
            if (child.childNodes.length === 0 && !VOID_TAGS.has(child.tagName.toLowerCase())) {
              child.remove();
            }
          }
        }
      };
      walk(el);
    }

    function convertMarkdownListParagraphs(root, doc) {
      const children = Array.from(root.children);
      let currentList = null;
      let listType = null;

      for (const el of children) {
        const tag = el.tagName.toLowerCase();
        if (tag === 'ul' || tag === 'ol') {
          currentList = null;
          listType = null;
          continue;
        }
        if (tag !== 'p') {
          currentList = null;
          listType = null;
          continue;
        }

        const rawText = el.textContent || '';
        const unorderedMatch = /^(\s*[*•-]\s+)/.exec(rawText);
        const orderedMatch = /^(\s*(?:\d+\.|[a-z][.)])\s+)/.exec(rawText);

        if (unorderedMatch || orderedMatch) {
          const marker = unorderedMatch ? unorderedMatch[1] : orderedMatch[1];
          const newType = unorderedMatch ? 'ul' : 'ol';
          if (!currentList || listType !== newType) {
            currentList = doc.createElement(newType);
            listType = newType;
            root.insertBefore(currentList, el);
          }
          stripLeadingTextMarker(el, marker.length);
          const li = doc.createElement('li');
          while (el.firstChild) {
            li.appendChild(el.firstChild);
          }
          currentList.appendChild(li);
          el.remove();
        } else {
          currentList = null;
          listType = null;
        }
      }
    }

    // Wrap loose inline or text nodes at container root into <p>, and remove stray inter-block whitespace text nodes
    function wrapLooseInlineNodes(container, doc) {
      const children = Array.from(container.childNodes);
      let currentP = null;

      for (const child of children) {
        const isBlock = child.nodeType === ELEMENT_NODE && BLOCK_TAGS.has(child.tagName.toLowerCase());
        if (isBlock) {
          currentP = null;
          if (child.tagName.toLowerCase() === 'blockquote') {
            wrapLooseInlineNodes(child, doc);
          }
          continue;
        }

        // Remove pure ASCII whitespace text nodes sitting between block elements
        if (child.nodeType === TEXT_NODE && currentP === null && !/[^\t\r\n ]/.test(child.nodeValue || '')) {
          child.remove();
          continue;
        }

        if (!currentP) {
          currentP = doc.createElement('p');
          container.insertBefore(currentP, child);
        }
        currentP.appendChild(child);
      }
    }

    // Strip pure-whitespace text nodes inside structural list/table containers
    function stripContainerWhitespaceNodes(root) {
      const containers = [root, ...Array.from(root.querySelectorAll('ul, ol, table, thead, tbody, tr'))];
      for (const container of containers) {
        for (const child of Array.from(container.childNodes)) {
          if (child.nodeType === TEXT_NODE && !/[^\t\r\n ]/.test(child.nodeValue || '')) {
            child.remove();
          }
        }
      }
    }

    // Deterministic DOM serializer:
    // - Entity-escapes all literal < and > inside text nodes and attributes
    // - Emits solo void tags in slashless HTML4/HTML5 format (<br>, <hr>, <img ...>)
    // - Inside <pre>, converts raw newlines to <br> when collapseTextNewlines=true so single-line [code]
    //   output preserves exact multi-line code structure without triggering ServiceNow nl2br double-spacing.
    function serializeCleanDom(root, { collapseTextNewlines = false } = {}) {
      const serializeNode = (node, insidePre = false) => {
        if (node.nodeType === TEXT_NODE) {
          let val = node.nodeValue || '';
          if (insidePre) {
            if (collapseTextNewlines) {
              return escapeTextNode(val).replace(/\r?\n/g, '<br>');
            }
            return escapeTextNode(val);
          }
          if (collapseTextNewlines) {
            val = val.replace(/\r?\n/g, ' ');
          }
          return escapeTextNode(val);
        }
        if (node.nodeType !== ELEMENT_NODE) {
          return '';
        }

        const tag = node.tagName.toLowerCase();
        let attrStr = '';
        for (let i = 0; i < node.attributes.length; i++) {
          const attr = node.attributes[i];
          const name = attr.name.toLowerCase();
          if (tag === 'video' && VIDEO_BOOLEAN_ATTRS.has(name) && attr.value === '') {
            attrStr += ` ${name}`;
          } else {
            attrStr += ` ${name}="${escapeAttrValue(attr.value)}"`;
          }
        }

        if (VOID_TAGS.has(tag)) {
          return `<${tag}${attrStr}>`;
        }

        const nextInsidePre = insidePre || tag === 'pre';
        let inner = '';
        for (let i = 0; i < node.childNodes.length; i++) {
          inner += serializeNode(node.childNodes[i], nextInsidePre);
        }
        if (tag === 'pre' && collapseTextNewlines) {
          // Strip a single trailing <br> right before </pre> if it came from a trailing newline
          inner = inner.replace(/<br>$/, '');
        }
        return `<${tag}${attrStr}>${inner}</${tag}>`;
      };

      let out = '';
      for (let i = 0; i < root.childNodes.length; i++) {
        out += serializeNode(root.childNodes[i], false);
      }
      return out;
    }

    // DOM-based pretty printer for Expand Code inspection mode (no fragile regex splitting)
    function serializePrettyDom(root) {
      const tab = '  ';
      const topSpacedTags = new Set(['p', 'h2', 'h3', 'h4', 'table', 'ul', 'ol', 'blockquote', 'pre']);
      const containerBlockTags = new Set(['ul', 'ol', 'table', 'thead', 'tbody', 'tr', 'blockquote']);

      const formatChildren = (parent, depth) => {
        const lines = [];
        const nodes = Array.from(parent.childNodes);

        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          if (node.nodeType === TEXT_NODE) {
            const txt = escapeTextNode((node.nodeValue || '').replace(/\r?\n/g, ' '));
            if (txt.trim()) {
              lines.push(tab.repeat(depth) + txt);
            }
            continue;
          }
          if (node.nodeType !== ELEMENT_NODE) continue;

          const tag = node.tagName.toLowerCase();
          let attrStr = '';
          for (let j = 0; j < node.attributes.length; j++) {
            const attr = node.attributes[j];
            const name = attr.name.toLowerCase();
            if (tag === 'video' && VIDEO_BOOLEAN_ATTRS.has(name) && attr.value === '') {
              attrStr += ` ${name}`;
            } else {
              attrStr += ` ${name}="${escapeAttrValue(attr.value)}"`;
            }
          }

          if (depth === 0 && lines.length > 0 && topSpacedTags.has(tag)) {
            lines.push('');
          }

          if (VOID_TAGS.has(tag)) {
            lines.push(`${tab.repeat(depth)}<${tag}${attrStr}>`);
          } else if (tag === 'pre') {
            // Preserve exact internal whitespace/newlines of <pre> without adding indent tabs inside code
            let preInner = '';
            for (let k = 0; k < node.childNodes.length; k++) {
              preInner += serializeCleanDom({ childNodes: [node.childNodes[k]] }, { collapseTextNewlines: false });
            }
            lines.push(`${tab.repeat(depth)}<pre${attrStr}>${preInner}</pre>`);
          } else if (containerBlockTags.has(tag)) {
            lines.push(`${tab.repeat(depth)}<${tag}${attrStr}>`);
            const childLines = formatChildren(node, depth + 1);
            lines.push(...childLines);
            lines.push(`${tab.repeat(depth)}</${tag}>`);
          } else {
            // Leaf block (<p>, <h2>-<h4>, <li>, <th>, <td>) or inline element
            let inlineInner = '';
            for (let k = 0; k < node.childNodes.length; k++) {
              inlineInner += serializeCleanDom({ childNodes: [node.childNodes[k]] }, { collapseTextNewlines: true });
            }
            lines.push(`${tab.repeat(depth)}<${tag}${attrStr}>${inlineInner}</${tag}>`);
          }
        }
        return lines;
      };

      return formatChildren(root, 0).join('\n').trim();
    }

    // =========================================================================
    // 1. IMPORT PIPELINE: Unwrap [code] & Normalize Template HTML for Editor
    // =========================================================================

    function plainTextToParagraphs(text) {
      if (!text || !text.trim()) return '';
      const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const lines = escaped.split(/\r?\n/);
      return lines.map(line => line.trim() ? `<p>${line}</p>` : '<p><br></p>').join('');
    }

    // Collapse inter-tag newlines adjacent to block/break tags (>\s*\n+\s*< -> ><) while converting
    // line wraps between two inline tags (e.g. </b>\n  <i>) into a single space (> <), and preserving <pre> newlines.
    const STRUCTURAL_OR_BREAK_TAGS = new Set([
      ...BLOCK_TAGS, 'br', 'source', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'
    ]);

    function collapseTemplateNewlines(html) {
      if (!html) return '';
      const preBlocks = [];
      const shielded = html.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, (match) => {
        // Trim only a single formatting newline right after <pre>/<pre><code> and before </code>/</pre>
        const cleanedPre = match
          .replace(/^(<pre\b[^>]*>(?:<code\b[^>]*>)?)\r?\n/i, '$1')
          .replace(/\r?\n((?:<\/code>)?<\/pre>)$/i, '$1');
        const token = `__SNOWCOW_PRE_${preBlocks.length}__`;
        preBlocks.push(cleanedPre);
        return token;
      });
      const collapsed = shielded
        .replace(/(<\/?([a-zA-Z0-9]+)\b[^>]*>)\s*(?:\r?\n)+\s*(?=<\/?([a-zA-Z0-9]+)\b)/g, (_, leftFull, leftName, rightName) => {
          const lTag = leftName.toLowerCase();
          const rTag = rightName.toLowerCase();
          if (STRUCTURAL_OR_BREAK_TAGS.has(lTag) || STRUCTURAL_OR_BREAK_TAGS.has(rTag)) {
            return leftFull;
          }
          return leftFull + ' ';
        })
        .replace(/[ \t]*(?:\r?\n)+\s*(?=<\/?(?:p|div|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|th|td|blockquote|hr|pre)\b)/gi, '');
      return collapsed.replace(/__SNOWCOW_PRE_(\d+)__/g, (_, idx) => preBlocks[Number(idx)]);
    }

    function normalizeImportedHtml(rawHtml) {
      if (!rawHtml || !rawHtml.trim()) return '';

      const trimmed = rawHtml.trim();
      if (/\[code\][\s\S]*?\[\/code\]/i.test(trimmed)) {
        return unwrapAndNormalizeImport(trimmed);
      }

      // 1. Protect raw angle-bracket email addresses & collapse inter-tag newlines (>\s*\n+\s*< -> ><)
      let preCleaned = protectRawAngleBracketEmails(trimmed);
      preCleaned = collapseTemplateNewlines(preCleaned).trim();
      if (!preCleaned) return '';

      // 2. Pass through DOMParser first so malformed template markup is healed before editor touches it
      const parser = getParser();
      let doc = parser.parseFromString(preCleaned, 'text/html');

      stripCommentsAndDroppedSubtrees(doc.body, doc);
      removeZeroChildParagraphs(doc.body);

      if (healInlineWrappingBlocks(doc.body, doc)) {
        doc = parser.parseFromString(doc.body.innerHTML, 'text/html');
        removeZeroChildParagraphs(doc.body);
      }

      // 3. Rescue inline styles, normalize <div> wrappers to <p>, enforce tag/attribute hygiene
      rescueInlineCssToSemanticTags(doc.body, doc);
      normalizeDivsToParagraphs(doc.body, doc, { forEditor: true });
      canonicalizeEquivalentTags(doc.body, doc);
      promoteNestedHeadings(doc.body);
      enforceAllowedTagsAndAttributes(doc.body, doc);

      if (healInlineWrappingBlocks(doc.body, doc)) {
        doc = parser.parseFromString(doc.body.innerHTML, 'text/html');
        removeZeroChildParagraphs(doc.body);
        enforceAllowedTagsAndAttributes(doc.body, doc);
      }

      wrapLooseInlineNodes(doc.body, doc);
      stripContainerWhitespaceNodes(doc.body);

      if (isDomEmpty(doc.body)) {
        return '';
      }

      // Normalize spacer paragraphs (<p>&nbsp;</p> or empty <p>) to <p><br></p> for clean cursor editing
      doc.body.querySelectorAll('p').forEach(p => {
        const hasMedia = p.querySelector('img, video, hr');
        const nonWs = (p.textContent || '').replace(/[\s\u00a0\u200B]+/g, '');
        if (!hasMedia && nonWs.length === 0) {
          p.innerHTML = '<br>';
        }
      });

      return serializeCleanDom(doc.body, { collapseTextNewlines: false });
    }

    function unwrapAndNormalizeImport(rawVal) {
      if (!rawVal || !rawVal.trim()) return '';
      const trimmed = rawVal.trim();

      const codeRegex = /\[code\]([\s\S]*?)\[\/code\]/gi;
      if (!codeRegex.test(trimmed)) {
        return plainTextToParagraphs(rawVal);
      }

      codeRegex.lastIndex = 0;
      const segments = [];
      let lastIndex = 0;
      let match;

      while ((match = codeRegex.exec(trimmed)) !== null) {
        if (match.index > lastIndex) {
          const outsideText = trimmed.slice(lastIndex, match.index).replace(/^\r?\n|\r?\n$/g, '');
          if (outsideText.trim()) {
            segments.push(plainTextToParagraphs(outsideText));
          }
        }

        let codeInner = match[1] || '';
        codeInner = protectRawAngleBracketEmails(codeInner);
        // Collapse inter-tag newlines before feeding into DOMParser / editor
        codeInner = collapseTemplateNewlines(codeInner).trim();
        if (codeInner) {
          segments.push(codeInner);
        }

        lastIndex = codeRegex.lastIndex;
      }

      if (lastIndex < trimmed.length) {
        const trailingText = trimmed.slice(lastIndex).replace(/^\r?\n|\r?\n$/g, '');
        if (trailingText.trim()) {
          segments.push(plainTextToParagraphs(trailingText));
        }
      }

      const combined = segments.join('');
      if (!combined.trim()) return '';
      return normalizeImportedHtml(combined);
    }

    // =========================================================================
    // 2. EXPORT PIPELINE: Heal via DOMParser, Log Structural Repairs,
    //    Re-apply Whitelist & Attribute Stripping, Escape Entities & Format Void Tags
    // =========================================================================

    function normalizeForStructuralDiff(html) {
      return (html || '')
        .replace(/\r\n/g, '\n')
        .replace(/<(br|hr)\s*\/?>/gi, (_, tag) => `<${tag.toLowerCase()}>`)
        .trim();
    }

    function prepareSanitizedExportDom(rawHtml, options = {}) {
      if (!rawHtml || !rawHtml.trim()) {
        return { doc: null, empty: true, healed: false, diff: null };
      }

      let inner = rawHtml.trim();
      if (inner.toLowerCase().startsWith('[code]') && inner.toLowerCase().endsWith('[/code]')) {
        inner = inner.slice(6, -7).trim();
      }
      if (!inner) {
        return { doc: null, empty: true, healed: false, diff: null };
      }

      const before = inner;
      const protectedInner = protectRawAngleBracketEmails(inner);

      // Step 1: Pass through DOMParser to heal unclosed tags, orphaned closing tags,
      // and cross-block inline tag leaks (e.g. <a> or <b> spanning across </p><p>).
      const parser = getParser();
      let doc = parser.parseFromString(protectedInner, 'text/html');

      removeZeroChildParagraphs(doc.body);
      if (healInlineWrappingBlocks(doc.body, doc)) {
        doc = parser.parseFromString(doc.body.innerHTML, 'text/html');
        removeZeroChildParagraphs(doc.body);
      }

      const after = doc.body.innerHTML;
      const healed = normalizeForStructuralDiff(before) !== normalizeForStructuralDiff(after);
      let diff = null;

      if (healed) {
        diff = { before, after };
        if (!options.silent) {
          console.warn('[Snowcow] Healed malformed HTML before [code] export:', diff);
        }
      }

      // Step 2: Re-apply boilerplate/chrome removal, semantic style rescue, allowed-tag whitelist,
      // and attribute stripping AFTER DOMParser normalization so no browser-injected attributes or disallowed tags survive.
      stripCommentsAndDroppedSubtrees(doc.body, doc);
      rescueInlineCssToSemanticTags(doc.body, doc);
      normalizeDivsToParagraphs(doc.body, doc, { forEditor: false });
      canonicalizeEquivalentTags(doc.body, doc);
      promoteNestedHeadings(doc.body);
      enforceAllowedTagsAndAttributes(doc.body, doc);

      // Second structural guard in case unwrapping a non-whitelisted wrapper exposed nested blocks
      if (healInlineWrappingBlocks(doc.body, doc)) {
        doc = parser.parseFromString(doc.body.innerHTML, 'text/html');
        removeZeroChildParagraphs(doc.body);
        enforceAllowedTagsAndAttributes(doc.body, doc);
      }

      // Ensure no <p> contains a block element after tag unwrapping
      if (doc.body.querySelector('p p, p h2, p h3, p h4, p ul, p ol, p table, p blockquote, p hr, p pre')) {
        doc = parser.parseFromString(doc.body.innerHTML, 'text/html');
        removeZeroChildParagraphs(doc.body);
        enforceAllowedTagsAndAttributes(doc.body, doc);
      }

      convertMarkdownListParagraphs(doc.body, doc);
      wrapLooseInlineNodes(doc.body, doc);
      stripContainerWhitespaceNodes(doc.body);

      if (isDomEmpty(doc.body)) {
        return { doc: null, empty: true, healed, diff };
      }

      // Preserve intentional blank paragraphs with &nbsp; so ServiceNow does not collapse them
      doc.body.querySelectorAll('p').forEach(p => {
        const hasMedia = p.querySelector('img, video, hr');
        const nonWs = (p.textContent || '').replace(/[\s\u00a0\u200B]+/g, '');
        if (!hasMedia && nonWs.length === 0) {
          p.textContent = '\u00a0';
        }
      });

      return { doc, empty: false, healed, diff };
    }

    function sanitizeAndBalanceExportHtml(rawHtml, options = {}) {
      const { doc, empty, healed, diff } = prepareSanitizedExportDom(rawHtml, options);
      if (empty || !doc) {
        return { html: '', healed, diff };
      }
      const html = serializeCleanDom(doc.body, { collapseTextNewlines: true }).trim();
      return { html, healed, diff };
    }

    function sanitizeOutputHtml(rawHtml, options = {}) {
      return sanitizeAndBalanceExportHtml(rawHtml, options).html;
    }

    // Clean HTML for in-editor "Clean Styles" button (keeps <p><br></p> for blank lines in contenteditable)
    function cleanHtmlForEditor(rawHtml) {
      const { doc, empty } = prepareSanitizedExportDom(rawHtml, { silent: true });
      if (empty || !doc) {
        return '<p><br></p>';
      }
      doc.body.querySelectorAll('p').forEach(p => {
        const hasMedia = p.querySelector('img, video, hr');
        const nonWs = (p.textContent || '').replace(/[\s\u00a0\u200B]+/g, '');
        if (!hasMedia && nonWs.length === 0) {
          p.innerHTML = '<br>';
        }
      });
      return serializeCleanDom(doc.body, { collapseTextNewlines: false }) || '<p><br></p>';
    }

    function escapeClosingCodeTagInBody(html) {
      if (!html) return '';
      return html.replace(/\[\/code\]/gi, '&#91;/code&#93;');
    }

    // Clean clipboard HTML on paste into contenteditable so editor DOM matches [code] export 1:1
    // (no hidden <form>/toolbar wrappers, ad blocks, "Copy code" buttons, or dark-on-dark inline colors).
    function cleanPastedHtml(rawHtml) {
      if (!rawHtml || !rawHtml.trim()) return '';
      const hadBlockMarkup = /<(?:p|div|h[1-6]|ul|ol|li|table|pre|blockquote|hr|form|article|section|details|aside|tr|td|th)\b/i.test(rawHtml);
      const { doc, empty } = prepareSanitizedExportDom(rawHtml, { silent: true });
      if (empty || !doc) return '';

      doc.body.querySelectorAll('p').forEach(p => {
        const hasMedia = p.querySelector('img, video, hr');
        const nonWs = (p.textContent || '').replace(/[\s\u00a0\u200B]+/g, '');
        if (!hasMedia && nonWs.length === 0) {
          p.innerHTML = '<br>';
        }
      });

      if (
        !hadBlockMarkup &&
        doc.body.children.length === 1 &&
        doc.body.children[0].tagName.toLowerCase() === 'p'
      ) {
        return serializeCleanDom(doc.body.children[0], { collapseTextNewlines: false });
      }
      return serializeCleanDom(doc.body, { collapseTextNewlines: false });
    }

    function krunchToCode(rawHtml, options = {}) {
      const { html } = sanitizeAndBalanceExportHtml(rawHtml, options);
      if (!html) return '';
      return `[code]${escapeClosingCodeTagInBody(html)}[/code]`;
    }

    function beautifyToCode(rawHtml, options = {}) {
      const { doc, empty } = prepareSanitizedExportDom(rawHtml, options);
      if (empty || !doc) return '';
      const pretty = serializePrettyDom(doc.body);
      if (!pretty) return '';
      return `[code]\n${escapeClosingCodeTagInBody(pretty)}\n[/code]`;
    }

    return {
      ALLOWED_EXPORT_TAGS,
      VOID_TAGS,
      isDomEmpty,
      normalizeImportedHtml,
      unwrapAndNormalizeImport,
      sanitizeAndBalanceExportHtml,
      sanitizeOutputHtml,
      cleanHtmlForEditor,
      cleanPastedHtml,
      krunchToCode,
      beautifyToCode
    };
  }

  if (typeof globalThis !== 'undefined' && typeof globalThis.DOMParser !== 'undefined') {
    globalThis.SnowcowHtml = createSnowcowHtml(globalThis.DOMParser);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createSnowcowHtml };
  }
})();
