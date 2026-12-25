import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const ROOT = process.cwd();
const FRONTEND_DIR = path.join(ROOT, 'frontend');

interface FakeNode {
  tagName: string;
  id: string;
  className: string;
  textContent: string;
  innerHTML: string;
  children: FakeNode[];
  parentElement: FakeNode | null;
  attributes: Record<string, string>;
  style: Record<string, string>;
  disabled: boolean;
  hidden: boolean;
  isConnected: boolean;
  classList: {
    add: (...names: string[]) => void;
    remove: (...names: string[]) => void;
    toggle: (name: string, force?: boolean) => boolean;
    contains: (name: string) => boolean;
  };
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  appendChild: (child: FakeNode) => FakeNode;
  append: (...items: Array<FakeNode | string>) => void;
  prepend: (child: FakeNode) => void;
  remove: () => void;
  addEventListener: (type: string, fn: (...args: unknown[]) => void) => void;
  removeEventListener: () => void;
  querySelector: (selector: string) => FakeNode | null;
  querySelectorAll: (selector: string) => FakeNode[];
  contains: (other: unknown) => boolean;
  closest: () => null;
  focus: () => void;
  click: () => void;
  removeAttribute: (k: string) => void;
  dispatch: (type: string, evt?: unknown) => void;
}

function createFakeDom() {
  const listeners = new Map<FakeNode, Map<string, Array<(...args: unknown[]) => void>>>();
  let activeElement: FakeNode | null = null;
  const createdNodes: FakeNode[] = [];

  function makeNode(tagName: string): FakeNode {
    const classes = new Set<string>();
    const node: FakeNode = {
      tagName: tagName.toUpperCase(),
      id: '',
      get className() {
        return Array.from(classes).join(' ');
      },
      set className(val: string) {
        classes.clear();
        for (const c of String(val || '').split(/\s+/).filter(Boolean)) classes.add(c);
      },
      textContent: '',
      get innerHTML() {
        return '';
      },
      set innerHTML(val: string) {
        if (val === '') {
          for (const ch of node.children) ch.parentElement = null;
          node.children = [];
        }
      },
      children: [],
      parentElement: null,
      attributes: {},
      style: {},
      disabled: false,
      hidden: false,
      isConnected: true,
      classList: {
        add(...names: string[]) {
          for (const n of names) if (n) classes.add(n);
        },
        remove(...names: string[]) {
          for (const n of names) classes.delete(n);
        },
        toggle(name: string, force?: boolean) {
          if (force === undefined) {
            if (classes.has(name)) {
              classes.delete(name);
              return false;
            }
            classes.add(name);
            return true;
          }
          if (force) classes.add(name);
          else classes.delete(name);
          return Boolean(force);
        },
        contains(name: string) {
          return classes.has(name);
        },
      },
      setAttribute(k: string, v: string) {
        node.attributes[k] = String(v);
      },
      getAttribute(k: string) {
        return Object.prototype.hasOwnProperty.call(node.attributes, k) ? node.attributes[k] : null;
      },
      removeAttribute(k: string) {
        delete node.attributes[k];
      },
      appendChild(child: FakeNode) {
        if (child && typeof child === 'object') {
          child.parentElement = node;
          node.children.push(child);
        }
        return child;
      },
      append(...items: Array<FakeNode | string>) {
        for (const item of items) {
          if (typeof item === 'string') {
            node.textContent += item;
          } else if (item) {
            node.appendChild(item);
          }
        }
      },
      prepend(child: FakeNode) {
        if (child && typeof child === 'object') {
          child.parentElement = node;
          node.children.unshift(child);
        }
      },
      remove() {
        if (node.parentElement) {
          node.parentElement.children = node.parentElement.children.filter((c) => c !== node);
          node.parentElement = null;
        }
      },
      addEventListener(type: string, fn: (...args: unknown[]) => void) {
        let map = listeners.get(node);
        if (!map) {
          map = new Map();
          listeners.set(node, map);
        }
        const arr = map.get(type) || [];
        arr.push(fn);
        map.set(type, arr);
      },
      removeEventListener() {},
      querySelector(selector: string) {
        return node.querySelectorAll(selector)[0] || null;
      },
      querySelectorAll(selector: string) {
        const cls = selector.startsWith('.') ? selector.slice(1) : null;
        const focusableQuery = selector.includes('button:not([disabled])');
        const results: FakeNode[] = [];
        const walk = (cur: FakeNode) => {
          for (const ch of cur.children) {
            if (cls && ch.classList.contains(cls)) results.push(ch);
            else if (
              focusableQuery &&
              ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(ch.tagName)
            ) {
              results.push(ch);
            }
            walk(ch);
          }
        };
        walk(node);
        return results;
      },
      contains(other: unknown) {
        if (other === node) return true;
        return node.children.some((c) => c.contains(other));
      },
      closest: () => null,
      focus() {
        activeElement = node;
      },
      click() {
        node.dispatch('click', {});
      },
      dispatch(type: string, evt: unknown = {}) {
        const arr = listeners.get(node)?.get(type) || [];
        for (const fn of arr) fn(evt);
      },
    };
    createdNodes.push(node);
    return node;
  }

  const body = makeNode('body');
  const doc = {
    body,
    get activeElement() {
      return activeElement;
    },
    set activeElement(v: FakeNode | null) {
      activeElement = v;
    },
    createElement: (tag: string) => makeNode(tag),
    createElementNS: (_ns: string, tag: string) => makeNode(tag),
    createDocumentFragment: () => makeNode('fragment'),
    createTextNode: (text: string) => {
      const n = makeNode('#text');
      n.textContent = text;
      return n;
    },
    getElementById: (id: string) => createdNodes.find((n) => n.id === id) || null,
    querySelectorAll: (selector: string) => body.querySelectorAll(selector),
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  return { doc, makeNode, body };
}

describe('UX/UI Audit Fixes & Regressions', () => {
  it('icons.js: setButtonIcon marks decorative composer labels aria-hidden="true"', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { setButtonIcon } = await import('../frontend/icons.js');
      const btn = makeNode('button');
      setButtonIcon(btn, 'paperclip', 'Файл', 18, 'composer-btn-label');
      assert.equal(btn.children.length, 2);
      const span = btn.children[1];
      assert.equal(span.textContent, 'Файл');
      assert.equal(span.classList.contains('composer-btn-label'), true);
      assert.equal(span.getAttribute('aria-hidden'), 'true');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('ui.js: showToast deduplicates previous toasts and sets status live region', async () => {
    const { doc, body } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { showToast } = await import('../frontend/ui.js');
      showToast('Первое уведомление');
      showToast('Второе уведомление');
      const toasts = body.querySelectorAll('.toast');
      assert.equal(toasts.length, 1);
      assert.equal(toasts[0].textContent, 'Второе уведомление');
      assert.equal(toasts[0].getAttribute('role'), 'status');
      assert.equal(toasts[0].getAttribute('aria-live'), 'polite');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('ui.js: createModalController toggles aria-hidden and restores trigger focus', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { createModalController } = await import('../frontend/ui.js');
      const trigger = makeNode('button');
      doc.activeElement = trigger;
      const backdrop = makeNode('div');
      backdrop.setAttribute('aria-hidden', 'true');
      const title = makeNode('h3');
      const modalBody = makeNode('div');
      const { openModal, closeModal } = createModalController(backdrop, title, modalBody);

      let inputEl: FakeNode | null = null;
      openModal('Тест', (b) => {
        inputEl = makeNode('input');
        b.appendChild(inputEl);
      });
      assert.equal(backdrop.style.display, 'flex');
      assert.equal(backdrop.getAttribute('aria-hidden'), 'false');
      assert.equal(doc.activeElement, inputEl);

      closeModal();
      assert.equal(backdrop.style.display, 'none');
      assert.equal(backdrop.getAttribute('aria-hidden'), 'true');
      assert.equal(doc.activeElement, trigger);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('message-window.js: renderLoadingState renders spinner status without leaving blank screen', async () => {
    const { doc, makeNode } = createFakeDom();
    const { createMessageWindowRenderer } = await import('../frontend/message-window.js');
    const messagesEl = makeNode('div');
    const renderer = createMessageWindowRenderer({
      documentRef: doc,
      performanceRef: null,
      messagesElement: messagesEl,
      getLoadedMessages: () => [],
      getWindowEnd: () => null,
      setWindowEnd: () => {},
      getHasMoreOlder: () => false,
      getIsSearchView: () => false,
      getFirstUnreadMsgId: () => null,
      setUnreadWhileScrolled: () => {},
      defaultMessageWindow: 80,
      renderMetrics: { chatsMs: 0, messagesMs: 0 },
      computeMessageWindow: () => ({ start: 0, end: 0, hiddenBefore: 0, hiddenAfter: 0 }),
      computeMessageGroupRoles: () => [],
      getMessageDateKey: () => '',
      formatDayLabel: () => '',
      buildMessageElement: () => makeNode('div'),
      createIcon: () => makeNode('svg'),
      loadOlderMessages: () => {},
      updateScrollBottomButton: () => {},
    });

    renderer.renderLoadingState('Загрузка сообщений…');
    assert.equal(messagesEl.children.length, 1);
    const box = messagesEl.children[0];
    assert.equal(box.classList.contains('messages-loading'), true);
    assert.equal(box.getAttribute('role'), 'status');
    assert.equal(box.children[0].classList.contains('loading-spinner'), true);
    assert.equal(box.children[1].textContent, 'Загрузка сообщений…');
  });

  it('state.js: loadInlineImageThumbnail shows visible fallback when thumbnail fetch fails', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevFetch = globalThis.fetch;
    (globalThis as { document?: unknown }).document = doc;
    globalThis.fetch = (async () => ({ ok: false })) as unknown as typeof fetch;
    try {
      const { createAppState, createMediaTransport } = await import('../frontend/state.js');
      const state = createAppState('');
      const media = createMediaTransport({
        state,
        getAuthHeaders: () => ({}),
        getFilePreviewKind: () => 'image',
        openModal: () => {},
        triggerFileSave: () => {},
        showToast: () => {},
      });
      const wrap = makeNode('div');
      const img = makeNode('img');
      wrap.appendChild(img);
      media.loadInlineImageThumbnail({ id: 999 }, img);
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(img.style.display, 'none');
      const fb = wrap.querySelector('.msg-thumb-fallback');
      assert.ok(fb, 'Fallback message should be rendered');
      assert.equal(fb?.textContent, 'Превью недоступно');
    } finally {
      globalThis.fetch = prevFetch;
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('modals/search-help.js: Alt+M invokes dom.sharedMediaBtn.click()', async () => {
    const { doc } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { handleGlobalShortcut } = await import('../frontend/modals/search-help.js');
      let clicked = false;
      let prevented = false;
      handleGlobalShortcut(
        {
          key: 'm',
          altKey: true,
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
          preventDefault: () => {
            prevented = true;
          },
        },
        {
          state: { currentUser: { id: 1 }, currentChatId: 42 },
          dom: {
            sharedMediaBtn: {
              click: () => {
                clicked = true;
              },
            },
          },
          lightbox: { handleKeydown: () => false },
          composer: {},
          feed: {},
          chatController: {},
          filterChatsByFolder: () => [],
          filterChatsByWorkspace: () => [],
          getAdjacentChatId: () => null,
          renderChatList: () => {},
          closeModal: () => {},
          openModal: () => {},
        }
      );
      assert.equal(prevented, true);
      assert.equal(clicked, true);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('lightbox.js: renders visible error banner in stage if image load fails', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { createLightboxController } = await import('../frontend/lightbox.js');
      const overlay = makeNode('div');
      overlay.classList.add('hidden');
      const stage = makeNode('div');
      stage.className = 'lightbox-stage';
      const img = makeNode('img');
      stage.appendChild(img);
      overlay.appendChild(stage);
      const lb = createLightboxController({
        state: { lightboxSlides: [], lightboxIndex: 0, thumbUrlCache: new Map() },
        dom: { lightboxOverlay: overlay, lightboxImg: img },
        media: { fetchFileBlob: async () => { throw new Error('404'); } },
        triggerFileSave: () => {},
        actions: {},
        showToast: () => {},
      });
      lb.openLightbox([{ file: { id: 10, filename: 'bad.png' }, messageId: 1 }], 0);
      await new Promise((r) => setTimeout(r, 20));
      const err = stage.querySelector('.lightbox-error');
      assert.ok(err);
      assert.equal(err?.textContent, 'Не удалось загрузить изображение');
      lb.closeLightbox();
      assert.equal(stage.querySelector('.lightbox-error'), null);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('HTML and CSS structural regressions: accessible tabs, no composer ::after leak, full mobile header actions', () => {
    const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');

    assert.match(html, /<main id="main" class="no-chat">/);
    assert.match(html, /<div id="sidebarTabs"[^>]*role="tablist"/);
    assert.match(html, /role="tab"[^>]*aria-selected="false"[^>]*data-folder="archived"/);
    assert.match(html, /data-md="bold"[^>]*aria-label="Жирный"/);

    assert.ok(!css.includes('#attachBtn::after { content:'), 'Composer pseudo-element text leak must stay removed');
    assert.ok(css.includes('.composer-btn-label'), 'Composer mobile labels must use aria-hidden spans');
    assert.ok(css.includes('grid-template-columns: repeat(3, minmax(0, 1fr))'), 'Mobile folder tabs must fit without horizontal clipping');
    assert.ok(css.includes('.messages-loading'), 'Loading state style must exist');
    assert.ok(css.includes('.lightbox-error'), 'Lightbox error state style must exist');
  });
});
