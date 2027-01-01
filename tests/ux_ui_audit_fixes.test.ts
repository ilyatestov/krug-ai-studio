import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
  value: string;
  type: string;
  readOnly: boolean;
  checked: boolean;
  dataset: Record<string, string>;
  select: () => void;
  scrollIntoView: () => void;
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
      value: '',
      type: '',
      readOnly: false,
      checked: false,
      dataset: {},
      select() {},
      scrollIntoView() {},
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
        const upperTag = /^[a-z]+$/i.test(selector) ? selector.toUpperCase() : null;
        const results: FakeNode[] = [];
        const walk = (cur: FakeNode) => {
          for (const ch of cur.children) {
            if (cls && ch.classList.contains(cls)) results.push(ch);
            else if (upperTag && ch.tagName === upperTag) results.push(ch);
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
    assert.match(css, /\.md-link\s*\{[^}]*overflow-wrap:\s*anywhere;/);
    assert.match(css, /\.md-link\s*\{[^}]*word-break:\s*normal;/);
    assert.ok(!/\.md-link\s*\{[^}]*word-break:\s*break-all/.test(css), '.md-link must not break URLs mid-word');
    assert.match(css, /@media\s*\(max-width:\s*900px\)\s*and\s*\(min-width:\s*721px\)\s*\{[\s\S]*?#chatHeader\s*\{[^}]*flex-wrap:\s*wrap;/);
    assert.match(css, /@media\s*\(max-width:\s*400px\)\s*\{[\s\S]*?#formatToolbar\s*\{[^}]*flex-wrap:\s*wrap;[^}]*overflow-x:\s*visible;/);
  });

  it('sw.js: bumps shell cache to v41+, sanitizes notification URLs, and navigates focused window', async () => {
    const swCode = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    const cacheMatch = swCode.match(/const CACHE_NAME = 'krug-shell-v(\d+)';/);
    assert.ok(cacheMatch, 'CACHE_NAME must follow krug-shell-vN format');
    assert.ok(Number(cacheMatch[1]) >= 41, `Expected CACHE_NAME >= v41, got v${cacheMatch[1]}`);

    const listeners = new Map<string, (event: unknown) => void>();
    const navigated: string[] = [];
    const opened: string[] = [];
    let focusedCount = 0;

    const fakeClient = {
      async navigate(url: string) {
        navigated.push(url);
        return {
          focus() {
            focusedCount += 1;
          },
        };
      },
      focus() {
        focusedCount += 1;
      },
    };

    const sandbox = {
      URL,
      Response: { error: () => ({ ok: false }) },
      caches: {
        open: async () => ({ addAll: async () => {}, match: async () => null, put: async () => {}, delete: async () => {}, keys: async () => [] }),
        keys: async () => [],
        delete: async () => true,
        match: async () => null,
      },
      fetch: async () => ({ ok: true, status: 200, headers: { get: () => '0' }, clone() { return this; } }),
      self: {
        location: { origin: 'https://krug.test' },
        addEventListener(type: string, fn: (event: unknown) => void) {
          listeners.set(type, fn);
        },
        skipWaiting() {},
        clients: {
          claim() {},
          matchAll: async () => [fakeClient],
          openWindow: async (u: string) => { opened.push(u); },
        },
        registration: { showNotification: async () => {} },
      },
    };

    vm.runInNewContext(swCode, sandbox);
    const sanitize = vm.runInNewContext('sanitizeNotificationUrl', sandbox) as (raw: unknown) => string;
    assert.equal(sanitize('/ui?chat=12'), '/ui?chat=12');
    assert.equal(sanitize('https://krug.test/ui?chat=7#m3'), '/ui?chat=7#m3');
    assert.equal(sanitize('https://evil.example/phish'), '/');
    assert.equal(sanitize('//evil.example/phish'), '/');
    assert.equal(sanitize('\\\\evil.example\\phish'), '/');
    assert.equal(sanitize('   '), '/');
    assert.equal(sanitize(null), '/');

    const onClick = listeners.get('notificationclick');
    assert.ok(onClick, 'notificationclick listener must be registered');
    let pending: Promise<unknown> = Promise.resolve();
    let closed = false;
    onClick({
      notification: { data: { url: '/ui?chat=55' }, close: () => { closed = true; } },
      waitUntil: (p: Promise<unknown>) => { pending = p; },
    });
    await pending;
    assert.equal(closed, true);
    assert.deepEqual(navigated, ['/ui?chat=55']);
    assert.equal(focusedCount, 1);
    assert.equal(opened.length, 0);

    // Unsafe external URL should sanitize to '/' and focus existing client without navigating to evil host
    onClick({
      notification: { data: { url: 'https://evil.example/x' }, close: () => {} },
      waitUntil: (p: Promise<unknown>) => { pending = p; },
    });
    await pending;
    assert.deepEqual(navigated, ['/ui?chat=55']);
    assert.equal(focusedCount, 2);
  });

  it('task-modals.js: filter group sets aria-pressed and adding a task from Done filter switches to All', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openChatTasksModal } = await import('../frontend/modals/task-modals.js');
      const modalBody = makeNode('div');
      await openChatTasksModal({
        chatId: 10,
        state: { currentUser: { id: 1, role: 'user' }, currentChatInfo: { members: [], my_role: 'member' } },
        api: async (url: string, opts?: { method?: string }) => {
          if (opts?.method === 'POST') return { task: { id: 2, title: 'Новая', is_done: 0, created_by: 1 } };
          return { tasks: [{ id: 1, title: 'Старая', is_done: 1, created_by: 1 }] };
        },
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        showToast: () => {},
      });
      const filters = modalBody.querySelector('.tasks-filters');
      assert.ok(filters);
      assert.equal(filters?.getAttribute('role'), 'group');
      assert.equal(filters?.getAttribute('aria-label'), 'Фильтр задач');
      const btns = filters!.querySelectorAll('button');
      assert.equal(btns[0].getAttribute('aria-pressed'), 'true');
      assert.equal(btns[2].getAttribute('aria-pressed'), 'false');

      btns[2].click(); // switch to 'done'
      assert.equal(btns[2].getAttribute('aria-pressed'), 'true');
      assert.equal(btns[0].getAttribute('aria-pressed'), 'false');

      const titleInput = modalBody.children[0].querySelector('input')!;
      titleInput.value = 'Новая';
      const form = modalBody.children[0].children[1];
      form.dispatch('submit', { preventDefault: () => {} });
      await new Promise((r) => setTimeout(r, 20));

      assert.equal(btns[0].getAttribute('aria-pressed'), 'true', 'Should switch back to All filter');
      assert.equal(btns[2].getAttribute('aria-pressed'), 'false');
      const listEl = modalBody.querySelector('.tasks-list')!;
      assert.equal(listEl.children.length, 2, 'Newly added open task should be visible');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('bot-modals.js: webhook deliveries shows error+retry on failure and bot token modal supports copy fallback', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    (globalThis as { document?: unknown }).document = doc;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { clipboard: { writeText: async () => { throw new Error('denied'); } } },
    });
    try {
      const { openWebhookDeliveriesModal, openBotsCatalogModal } = await import('../frontend/modals/bot-modals.js');
      const modalBody = makeNode('div');
      let attempts = 0;
      await openWebhookDeliveriesModal({
        api: async () => {
          attempts += 1;
          if (attempts === 1) throw new Error('Сервер недоступен');
          return { deliveries: [{ id: 1, webhook_id: 2, ok: true, event: 'message.created', created_at: new Date().toISOString() }] };
        },
        formatTime: () => '12:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        showToast: () => {},
      });
      await new Promise((r) => setTimeout(r, 20));
      const filterRow = modalBody.children[0].children[0];
      assert.equal(filterRow.getAttribute('role'), 'group');
      assert.equal(filterRow.querySelectorAll('button')[0].getAttribute('aria-pressed'), 'true');
      const errRetryBtn = modalBody.children[0].children[1].querySelector('button');
      assert.ok(errRetryBtn, 'Retry button should be rendered on error');
      assert.equal(errRetryBtn?.textContent, 'Повторить');
      errRetryBtn!.click();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(attempts, 2);
      const renderedList = modalBody.children[0].children[1];
      assert.equal(renderedList.children.length, 1);
      assert.equal(renderedList.querySelector('button'), null, 'Error retry button must be replaced by delivery row');
      assert.ok(renderedList.children[0].children[0].children[0].textContent.includes('message.created'));

      const modals: FakeNode[] = [];
      await openBotsCatalogModal({
        api: async (_u: string, opts?: { method?: string }) => {
          if (opts?.method === 'POST') return { api_token: 'tok_secret_123' };
          return { bots: [] };
        },
        currentChatId: 1,
        isAdmin: true,
        openModal: (_t: string, render: (b: FakeNode) => void) => {
          const b = makeNode('div');
          modals.push(b);
          render(b);
        },
        closeModal: () => {},
        showToast: () => {},
        onReopen: () => {},
      });
      const createInputs = modals[0].children[0].querySelectorAll('input');
      createInputs[0].value = 'deploy_bot';
      createInputs[1].value = 'Deploy Bot';
      const createBtn = modals[0].children[0].querySelectorAll('button')[0];
      createBtn.click();
      await new Promise((r) => setTimeout(r, 20));
      const tokStack = modals[1].children[0];
      const tokInput = tokStack.querySelector('input')!;
      let selected = false;
      tokInput.select = () => { selected = true; };
      const copyBtn = tokStack.querySelectorAll('button').find((b) => b.textContent === 'Копировать токен');
      assert.ok(copyBtn, 'Copy token button must exist');
      copyBtn!.click();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(selected, true, 'Clipboard failure must fall back to selecting token input');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    }
  });

  it('scheduled-modals.js: focuses invalid field and skips reopen if closed mid-request', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openScheduledMessagesModal } = await import('../frontend/modals/scheduled-modals.js');
      const modalBody = makeNode('div');
      let openCount = 0;
      let resolvePost: (() => void) | null = null;
      await openScheduledMessagesModal({
        currentChatId: 5,
        getDraftText: () => '',
        clearDraftText: () => {},
        api: async (_url: string, opts?: { method?: string }) => {
          if (opts?.method === 'POST') {
            await new Promise<void>((r) => { resolvePost = r; });
            return { ok: true };
          }
          return { scheduled: [] };
        },
        openModal: (_t: string, render: (b: FakeNode) => void) => {
          openCount += 1;
          render(modalBody);
        },
        closeModal: () => {},
        showToast: () => {},
        onSentNow: () => {},
      });

      const stack = modalBody.children[0];
      const textArea = stack.querySelector('textarea') || stack.children.find((c) => c.tagName === 'TEXTAREA')!;
      const dtInput = stack.children.find((c) => c.tagName === 'INPUT')!;
      const submitBtn = stack.children.find((c) => c.id === 'scheduledSubmitBtn')!;

      submitBtn.click();
      assert.equal(doc.activeElement, textArea, 'Empty body must focus textarea');

      textArea.value = 'Напоминание';
      dtInput.value = '2000-01-01T10:00';
      submitBtn.click();
      assert.equal(doc.activeElement, dtInput, 'Past timestamp must focus datetime input');

      dtInput.value = '2099-01-01T10:00';
      submitBtn.click();
      assert.equal(openCount, 1);
      // Simulate user closing modal while POST is still in flight
      stack.isConnected = false;
      resolvePost?.();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(openCount, 1, 'Closed modal must not reopen after async submit resolves');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('chat-actions.js: poll error uses role="alert" + focuses empty option; caption preview hides broken image', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openCreatePollModal, openAttachmentCaptionModal } = await import('../frontend/modals/chat-actions.js');
      const pollBody = makeNode('div');
      openCreatePollModal({
        currentChatId: 1,
        api: async () => ({}),
        openModal: (_t: string, render: (b: FakeNode) => void) => render(pollBody),
        closeModal: () => {},
        showToast: () => {},
        onCreated: () => {},
      });
      const pollStack = pollBody.children[0];
      const qInput = pollStack.children.find((c) => c.id === 'pollQuestionInput')!;
      const errBox = pollStack.children.find((c) => c.getAttribute('role') === 'alert');
      assert.ok(errBox, 'Poll error box must have role="alert"');
      qInput.value = 'Когда созвон?';
      const optInputs = pollStack.children[3].querySelectorAll('input');
      optInputs[0].value = 'Сейчас';
      const createBtn = pollStack.children.find((c) => c.tagName === 'BUTTON' && c.textContent === 'Создать опрос')!;
      createBtn.click();
      assert.equal(doc.activeElement, optInputs[1], 'Must focus first empty option when < 2 options provided');

      const capBody = makeNode('div');
      openAttachmentCaptionModal({
        file: { name: 'broken.png', size: 100 },
        previewUrl: 'blob:broken',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(capBody),
        closeModal: () => {},
        onSubmit: () => {},
      });
      const img = capBody.children[0].children.find((c) => c.tagName === 'IMG')!;
      assert.ok(img);
      img.dispatch('error');
      assert.equal(img.style.display, 'none');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('media-modals.js: workspace media tile renders fallback when thumbnail fetch fails', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openWorkspaceMediaModal } = await import('../frontend/modals/media-modals.js');
      const modalBody = makeNode('div');
      await openWorkspaceMediaModal({
        workspaceId: 9,
        workspaceName: 'Тест',
        api: async () => ({
          counts: { media: 1, files: 0, voice: 0, links: 0 },
          items: [{ kind: 'media', file: { id: 77, filename: 'photo.jpg' }, chat_title: 'Общий', message_id: 1, chat_id: 2 }],
        }),
        fetchFileBlob: async () => { throw new Error('404'); },
        thumbUrlCache: new Map(),
        formatTime: () => '12:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        closeModal: () => {},
        showToast: () => {},
        onOpenLightbox: () => {},
        onJumpToChatMessage: () => {},
      });
      await new Promise((r) => setTimeout(r, 20));
      const tile = modalBody.querySelector('.shared-media-tile')!;
      assert.ok(tile, 'Media tile should render');
      assert.equal(tile.textContent, 'Нет фото');
      assert.equal(tile.classList.contains('muted-text'), true);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('e2ee-modals.js: recovery phrase modal includes copy button and selects phrase on focus', async () => {
    const src = fs.readFileSync(path.join(FRONTEND_DIR, 'modals/e2ee-modals.js'), 'utf8');
    assert.match(src, /phraseInp\.addEventListener\('focus',\s*\(\)\s*=>\s*phraseInp\.select\(\)\)/);
    assert.match(src, /copyBtn\.textContent = 'Копировать фразу'/);
    assert.match(src, /navigator\.clipboard\.writeText\(phrase\)/);
    assert.match(src, /phraseInp\.select\(\);/);
  });

  it('ai-modals.js: validates thread message ID before POST and exposes polite live regions', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openAiToolsModal } = await import('../frontend/modals/ai-modals.js');
      const modalBody = makeNode('div');
      const apiCalls: string[] = [];
      const toasts: string[] = [];
      await openAiToolsModal({
        api: async (url: string) => {
          apiCalls.push(url);
          return {
            api_configured: true,
            is_admin: false,
            user_opt_in: true,
            policy: {
              enabled: true,
              summaries_enabled: true,
              semantic_search_enabled: true,
              transcription_enabled: true,
              translation_enabled: true,
            },
            supported_langs: [{ code: 'ru', label: 'русский' }],
          };
        },
        currentChatId: 7,
        currentChatTitle: 'Общий',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        showToast: (m: string) => toasts.push(m),
      });

      const root = modalBody.children[0];
      const liveRegions = root.querySelectorAll('div').filter((d) => d.getAttribute('role') === 'status' && d.getAttribute('aria-live') === 'polite');
      assert.equal(liveRegions.length, 3, 'Summary, search, and message AI outputs must be polite status regions');

      const threadBtn = root.querySelectorAll('button').find((b) => b.textContent === 'Сводка треда')!;
      const parentInp = root.querySelectorAll('input').find((i) => i.getAttribute('aria-label') === 'ID сообщения для сводки треда')!;
      assert.equal(threadBtn.disabled, false);
      threadBtn.click();
      await new Promise((r) => setTimeout(r, 10));
      assert.deepEqual(apiCalls, ['/ai/status'], 'Empty thread ID must not POST summary request');
      assert.equal(doc.activeElement, parentInp, 'Invalid thread ID must focus input');
      assert.equal(toasts.includes('Укажите ID сообщения для сводки треда'), true);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('wiki-modals.js: shows retryable error card in history and guards back button fetch failures', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openWorkspaceWikiModal } = await import('../frontend/modals/wiki-modals.js');
      const modalBody = makeNode('div');
      const toasts: string[] = [];
      let failList = false;
      let revCalls = 0;
      await openWorkspaceWikiModal({
        workspaceId: 3,
        workspaceName: 'Команда',
        api: async (url: string) => {
          if (url === '/workspaces/3/wiki') {
            if (failList) throw new Error('Сеть недоступна');
            return { pages: [{ id: 10, title: 'Регламент', version: 2, updated_by_name: 'Илья', updated_at: '2026-12-25T10:00:00Z' }] };
          }
          if (url === '/workspaces/3/wiki/10') {
            return { page: { id: 10, title: 'Регламент', content: 'Текст', version: 2, updated_by_name: 'Илья', updated_at: '2026-12-25T10:00:00Z' } };
          }
          if (url === '/workspaces/3/wiki/10/revisions') {
            revCalls += 1;
            if (revCalls === 1) throw new Error('Ошибка истории');
            return { revisions: [{ id: 1, version: 2, title: 'Регламент', editor_name: 'Илья', created_at: '2026-12-25T10:00:00Z' }] };
          }
          return {};
        },
        getAuthHeaders: () => ({}),
        state: { chats: [] },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        closeModal: () => {},
        showToast: (m: string) => toasts.push(m),
        onOpenChat: () => {},
      });

      const root = modalBody.children[0];
      const pageCard = root.querySelectorAll('button').find((b) => b.textContent === '' || b.classList.contains('card-item'))!;
      pageCard.click();
      await new Promise((r) => setTimeout(r, 20));

      // Test back button error guard
      failList = true;
      const backBtn = root.querySelectorAll('button').find((b) => b.textContent === '← Список')!;
      backBtn.click();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(backBtn.disabled, false, 'Back button must re-enable after failed list refresh');
      assert.equal(toasts.includes('Сеть недоступна'), true);

      // Test history error card + retry
      const histBtn = root.querySelectorAll('button').find((b) => b.textContent.startsWith('История'))!;
      histBtn.click();
      await new Promise((r) => setTimeout(r, 20));
      const retryBtn = root.querySelectorAll('button').find((b) => b.textContent === 'Повторить');
      assert.ok(retryBtn, 'Failed history load must render Retry button');
      retryBtn!.click();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(revCalls, 2);
      assert.equal(root.querySelectorAll('button').find((b) => b.textContent === 'Повторить'), undefined);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('org-modals.js: guards back button fetch failure and re-enables button', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openOrganizationsModal } = await import('../frontend/modals/org-modals.js');
      const modalBody = makeNode('div');
      const toasts: string[] = [];
      let failList = false;
      await openOrganizationsModal({
        api: async (url: string) => {
          if (url === '/orgs') {
            if (failList) throw new Error('Нет связи');
            return { organizations: [{ id: 1, name: 'Acme', slug: 'acme', storage_quota_mb: 100, retention_days: 30, workspace_count: 1, quota: { used_bytes: 0 } }] };
          }
          if (url === '/orgs/1') {
            return { organization: { id: 1, name: 'Acme', slug: 'acme', storage_quota_mb: 100, retention_days: 30, my_role: 'member', members: [], workspaces: [], quota: { used_bytes: 0, used_percent: 0 } } };
          }
          throw new Error('forbidden');
        },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        closeModal: () => {},
        showToast: (m: string) => toasts.push(m),
      });
      const root = modalBody.children[0];
      root.querySelectorAll('button').find((b) => b.textContent === 'Открыть')!.click();
      await new Promise((r) => setTimeout(r, 20));
      failList = true;
      const backBtn = root.querySelectorAll('button').find((b) => b.textContent === '← Список')!;
      backBtn.click();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(backBtn.disabled, false);
      assert.equal(toasts.includes('Нет связи'), true);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('workspace-modals.js: color picker exposes and updates aria-pressed', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openWorkspacesModal } = await import('../frontend/modals/workspace-modals.js');
      const modalBody = makeNode('div');
      await openWorkspacesModal({
        state: { workspaces: [], activeWorkspaceId: null, chats: [], currentUser: { id: 1, role: 'user' } },
        api: async () => ({ workspaces: [] }),
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        showToast: () => {},
        onSelectWorkspace: () => {},
        onWorkspacesChanged: () => {},
        onOpenWorkspaceMedia: () => {},
        onOpenWorkspaceWiki: () => {},
      });
      const colorBtns = modalBody.querySelectorAll('.ws-color-pick');
      assert.ok(colorBtns.length >= 2);
      assert.equal(colorBtns[0].getAttribute('aria-pressed'), 'true');
      assert.equal(colorBtns[1].getAttribute('aria-pressed'), 'false');
      colorBtns[1].click();
      assert.equal(colorBtns[0].getAttribute('aria-pressed'), 'false');
      assert.equal(colorBtns[1].getAttribute('aria-pressed'), 'true');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('chat-list.js & voice.js: expose aria-current, unread aria-label, and voice seek aria-valuetext', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { createChatListRenderer } = await import('../frontend/chat-list.js');
      const listEl = makeNode('div');
      const renderChats = createChatListRenderer({
        documentRef: doc,
        performanceRef: null,
        listElement: listEl,
        getChats: () => [
          { chat: { id: 1, title: 'Активный', kind: 'group' }, unread_count: 0, is_pinned: false },
          { chat: { id: 2, title: 'Непрочитанный', kind: 'direct' }, unread_count: 4, is_pinned: false },
        ],
        getActiveFolder: () => 'all',
        getShowArchived: () => 0,
        getCurrentChatId: () => 1,
        getCurrentUser: () => ({ id: 1 }),
        localStorageRef: { getItem: () => null },
        renderMetrics: { chatsMs: 0 },
        syncDocumentTitleAndUnreadTab: () => {},
        filterChatsByFolder: (items: unknown[]) => items,
        createAvatarElement: () => makeNode('div'),
        fetchAvatarUrl: async () => null,
        localizeChatKind: (k: string) => k,
        readChatDraft: () => '',
        selectChat: () => {},
        toggleChatPin: async () => {},
        setButtonIcon: () => {},
      });
      renderChats();
      const mainBtns = listEl.querySelectorAll('.chat-item-main');
      assert.equal(mainBtns[0].getAttribute('aria-current'), 'true');
      assert.equal(mainBtns[1].getAttribute('aria-current'), null);
      const badge = listEl.querySelector('.unread-pill')!;
      assert.equal(badge.getAttribute('aria-label'), 'Непрочитанных сообщений: 4');

      const { buildVoicePlayerElement } = await import('../frontend/voice.js');
      const fakeAudio = {
        duration: 65,
        currentTime: 12,
        paused: true,
        ended: false,
        preload: '',
        playbackRate: 1,
        listeners: new Map<string, () => void>(),
        addEventListener(type: string, fn: () => void) {
          this.listeners.set(type, fn);
        },
        async play() {
          this.paused = false;
          this.listeners.get('play')?.();
        },
        pause() {
          this.paused = true;
          this.listeners.get('pause')?.();
        },
      };
      const prevAudio = (globalThis as { Audio?: unknown }).Audio;
      const prevCreateObj = URL.createObjectURL;
      (globalThis as { Audio?: unknown }).Audio = class {
        constructor() {
          return fakeAudio;
        }
      };
      URL.createObjectURL = () => 'blob:voice';
      try {
        const player = buildVoicePlayerElement({
          file: { id: 91 },
          durationSec: 65,
          fetchFileBlob: async () => new Blob(['x']),
          thumbUrlCache: new Map(),
          showToast: () => {},
        });
        const seek = player.querySelector('.voice-seek')!;
        seek.value = '20';
        seek.dispatch('input');
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(seek.getAttribute('aria-valuetext'), '0:13 / 1:05');
      } finally {
        (globalThis as { Audio?: unknown }).Audio = prevAudio;
        URL.createObjectURL = prevCreateObj;
      }
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('search-help.js: failed global search shows status notice instead of silently hiding statusLine', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openQuickSwitcherModal } = await import('../frontend/modals/search-help.js');
      const modalBody = makeNode('div');
      openQuickSwitcherModal({
        chats: [{ chat: { id: 1, title: 'Общий', kind: 'group' } }],
        api: async () => {
          throw new Error('500');
        },
        openModal: (_t: string, render: (b: FakeNode, onCleanup: (fn: () => void) => void) => void) => render(modalBody, () => {}),
        closeModal: () => {},
        onSelectChat: () => {},
      });
      const stack = modalBody.children[0];
      const input = stack.querySelector('input')!;
      const statusLine = stack.children[1];
      assert.equal(statusLine.getAttribute('role'), 'status');
      assert.equal(statusLine.getAttribute('aria-live'), 'polite');
      input.value = 'тест';
      input.dispatch('input');
      await new Promise((r) => setTimeout(r, 240));
      assert.equal(statusLine.classList.contains('hidden'), false, 'Status notice must stay visible on server search failure');
      assert.equal(statusLine.textContent, 'Не удалось выполнить поиск на сервере — показаны локальные чаты');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('offline.js: distinguishes delivered vs 4xx-rejected messages instead of claiming dropped messages were sent', async () => {
    const { createOfflineQueueController } = await import('../frontend/offline.js');
    let stored = [
      { id: '1', chatId: 10, payload: { body: 'ok' } },
      { id: '2', chatId: 10, payload: { body: 'forbidden' } },
      { id: '3', chatId: 10, payload: { body: 'retry' } },
    ];
    const toasts: string[] = [];
    let refreshedMessages = 0;
    let refreshedChats = 0;
    const ctrl = createOfflineQueueController({
      api: async (_url: string, opts?: { body?: string }) => {
        const body = JSON.parse(opts?.body || '{}').body;
        if (body === 'forbidden') {
          throw Object.assign(new Error('Нет прав'), { status: 403 });
        }
        if (body === 'retry') {
          throw Object.assign(new Error('Временно недоступен'), { status: 503 });
        }
        return { id: 99 };
      },
      queueStore: {
        read: () => stored.slice(),
        enqueue: (_u: number, chatId: number, payload: { body: string }) => {
          stored.push({ id: String(stored.length + 1), chatId, payload });
          return stored.slice();
        },
        remove: (_u: number, ids: string[]) => {
          stored = stored.filter((i) => !ids.includes(i.id));
          return stored.slice();
        },
      },
      getCurrentUser: () => ({ id: 1 }),
      getCurrentChatId: () => 10,
      loadMessages: async () => { refreshedMessages += 1; },
      loadChats: async () => { refreshedChats += 1; },
      showToast: (m: string) => toasts.push(m),
      banner: null,
      navigatorRef: { onLine: true },
      windowRef: undefined,
    });

    const summary = await ctrl.flush();
    assert.deepEqual(summary, { sent: 1, dropped: 1, remaining: 1 });
    assert.equal(refreshedMessages, 1);
    assert.equal(refreshedChats, 1);
    assert.equal(toasts[0], 'Отправлено: 1, отклонено сервером: 1');

    // All-rejected queue must NOT claim messages were delivered or trigger unnecessary reloads
    stored = [{ id: '4', chatId: 10, payload: { body: 'forbidden' } }];
    toasts.length = 0;
    const summary2 = await ctrl.flush();
    assert.deepEqual(summary2, { sent: 0, dropped: 1, remaining: 0 });
    assert.equal(refreshedMessages, 1);
    assert.equal(refreshedChats, 1);
    assert.equal(toasts[0], 'Не удалось отправить отложенные сообщения (1) — отклонено сервером');
  });

  it('draft-sync.js: mirrors empty draft clear to Android DraftSyncWorker when offline or DELETE fails', async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const mirrored: Array<[number, string, string, string]> = [];
    (globalThis as { window?: unknown }).window = {
      KrugAndroid: {
        enqueueBackgroundDraft(chatId: number, text: string, updatedAt: string, clientId: string) {
          mirrored.push([chatId, text, updatedAt, clientId]);
        },
      },
    };
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    try {
      const { createDraftSyncController } = await import('../frontend/draft-sync.js');
      const ctrl = createDraftSyncController({
        state: { currentUser: { id: 1 }, currentChatId: 42 },
        dom: {},
        api: async () => { throw new Error('network error'); },
        actions: {},
        storage,
      });

      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
      ctrl.clearDraft(42);
      assert.equal(mirrored.length, 1);
      assert.equal(mirrored[0][0], 42);
      assert.equal(mirrored[0][1], '');

      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
      ctrl.clearDraft(42);
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(mirrored.length, 2);
      assert.equal(mirrored[1][0], 42);
      assert.equal(mirrored[1][1], '');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    }
  });

  it('stage 5 visual polish: semantic toast tone, circular avatars, structured file cards, and DESIGN_SYSTEM.md', async () => {
    const { doc, body } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { showToast } = await import('../frontend/ui.js');
      showToast('Сообщение отправлено');
      const okToast = body.querySelector('.toast');
      assert.ok(okToast);
      assert.equal(okToast?.textContent, 'Сообщение отправлено');
      assert.match(String(okToast?.className || ''), /\btoast-ok\b/);

      showToast('Не удалось отправить файл');
      const errToast = body.querySelector('.toast');
      assert.ok(errToast);
      assert.equal(errToast?.textContent, 'Не удалось отправить файл');
      assert.match(String(errToast?.className || ''), /\btoast-err\b/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    const msgItem = fs.readFileSync(path.join(FRONTEND_DIR, 'message-item.js'), 'utf8');
    const designDoc = fs.readFileSync(path.join(FRONTEND_DIR, 'DESIGN_SYSTEM.md'), 'utf8');

    assert.match(css, /\.avatar\s*\{[^}]*border-radius:\s*999px;/);
    assert.match(css, /\.msg-file-icon\s*\{/);
    assert.match(css, /\.msg-file-dl\s*\{/);
    assert.match(css, /\.toast\.toast-ok\s*\{/);
    assert.match(css, /\.toast\.toast-err\s*\{/);
    assert.ok(msgItem.includes("import { createIcon, setButtonIcon } from './icons.js';"));
    assert.ok(msgItem.includes("msg-file-icon"));
    assert.ok(msgItem.includes("msg-file-name"));
    assert.ok(msgItem.includes("msg-file-size"));
    assert.ok(msgItem.includes("msg-file-dl"));
    assert.ok(designDoc.includes('--accent'));
    assert.ok(designDoc.includes('999px'));
  });

  it('task-modals.js Kanban view toggle, release-apk v3 workflow bump, and desktop #profileBtn E2E compatibility', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openChatTasksModal } = await import('../frontend/modals/task-modals.js');
      const modalBody = makeNode('div');
      await openChatTasksModal({
        chatId: 10,
        state: {
          currentUser: { id: 1, role: 'user' },
          currentChatInfo: { members: [{ user_id: 2, display_name: 'Андрей' }], my_role: 'member' },
        },
        api: async () => ({
          tasks: [
            { id: 1, title: 'Новая задача', is_done: 0, created_by: 1 },
            { id: 2, title: 'В работе задача', is_done: 0, assignee_id: 2, assignee_name: 'Андрей', created_by: 1 },
            { id: 3, title: 'Закрытая задача', is_done: 1, created_by: 1 },
          ],
        }),
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        showToast: () => {},
      });

      const viewBtns = modalBody.querySelectorAll('.tasks-view-btn');
      const kanbanBtn = viewBtns.find((b) => b.dataset.view === 'kanban');
      const listBtn = viewBtns.find((b) => b.dataset.view === 'list');
      assert.ok(kanbanBtn, 'Kanban view toggle button must exist');
      assert.ok(listBtn, 'List view toggle button must exist');
      assert.equal(kanbanBtn.getAttribute('aria-pressed'), 'false');

      await kanbanBtn.dispatch('click');
      assert.equal(kanbanBtn.getAttribute('aria-pressed'), 'true');

      const board = modalBody.querySelector('.tasks-kanban');
      assert.ok(board, 'Kanban board must render after clicking Kanban toggle');
      const cols = modalBody.querySelectorAll('.kanban-col');
      assert.equal(cols.length, 3);
      const colHasTitle = (key: string, title: string) => {
        const col = cols.find((c) => c.dataset.kanbanCol === key);
        return Boolean(col?.querySelectorAll('.kanban-card-title').some((el) => el.textContent === title));
      };
      assert.equal(colHasTitle('new', 'Новая задача'), true);
      assert.equal(colHasTitle('progress', 'В работе задача'), true);
      assert.equal(colHasTitle('done', 'Закрытая задача'), true);

      await listBtn.dispatch('click');
      assert.ok(modalBody.querySelector('.tasks-list'), 'Switching back must restore list view');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }

    const wf = fs.readFileSync(path.join(path.dirname(FRONTEND_DIR), '.github/workflows/release-apk.yml'), 'utf8');
    assert.match(wf, /softprops\/action-gh-release@v3/);

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(
      !/body:has\(#app\[style\*="flex"\]\)\s*#sidebarNav\s*#profileBtn\s*\{\s*display:\s*none/s.test(css),
      '#profileBtn must remain visible on desktop >= 1040px so E2E profile/2FA flow passes'
    );
  });

  it('stage 6: responsive info drawer, rail active state, file tones, Wiki/Files switchers, settings sections, and sw.js', async () => {
    const { getFileTone, renderSafeMarkdownHtml } = await import('../frontend/format.js');
    assert.equal(getFileTone('report.xlsx'), 'tone-sheet');
    assert.equal(getFileTone('cover.png'), 'tone-img');
    assert.equal(getFileTone('release.zip'), 'tone-archive');
    assert.equal(getFileTone('demo.mp4'), 'tone-media');
    assert.equal(getFileTone('spec.pdf'), 'tone-doc');

    const safeHtml = renderSafeMarkdownHtml('**Важно** <script>alert(1)</script>');
    assert.match(safeHtml, /<strong>Важно<\/strong>/);
    assert.ok(!safeHtml.includes('<script>'));
    assert.ok(safeHtml.includes('&lt;script&gt;'));

    const { doc, makeNode } = createFakeDom();
    const docListeners = new Map<string, Array<(e: unknown) => void>>();
    const docProxy = {
      ...doc,
      documentElement: makeNode('html'),
      addEventListener(type: string, fn: (e: unknown) => void) {
        const arr = docListeners.get(type) || [];
        arr.push(fn);
        docListeners.set(type, arr);
      },
      removeEventListener() {},
    };
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevInnerWidth = (globalThis as { innerWidth?: unknown }).innerWidth;
    (globalThis as { document?: unknown }).document = docProxy;
    (globalThis as { innerWidth?: number }).innerWidth = 900;
    try {
      const makeId = (tag: string, id: string, text = '') => {
        const el = makeNode(tag);
        el.id = id;
        el.textContent = text;
        doc.body.appendChild(el);
        return el;
      };
      const mainEl = makeId('div', 'main');
      const rail = makeId('aside', 'chatInfoRail');
      makeId('div', 'chatHeaderAvatar');
      makeId('div', 'chatHeaderTitle', 'Общий круг');
      makeId('div', 'chatHeaderMeta', '12 участников');
      const closeBtn = makeId('button', 'infoRailCloseBtn');
      const openBtn = makeId('button', 'infoRailOpenBtn');
      const backdrop = makeId('div', 'infoRailBackdrop');
      makeId('div', 'modalBackdrop');
      const railChatsBtn = makeId('button', 'railChatsBtn');
      railChatsBtn.classList.add('active');
      const railWikiBtn = makeId('button', 'railWikiBtn');
      makeId('button', 'railFilesBtn');
      makeId('button', 'railWorkspacesBtn');
      makeId('button', 'railTasksBtn');
      makeId('button', 'railNotifBtn');
      makeId('button', 'railSettingsBtn');

      const { initChatInfoRail } = await import('../frontend/chat-info-rail.js');
      initChatInfoRail(docProxy as unknown as Document, {
        state: { chats: [], loadedMessages: [], currentChatId: 5 },
        onOpenWiki: () => {},
        onOpenFiles: () => {},
      });

      assert.equal(mainEl.classList.contains('no-chat'), false);
      assert.equal(openBtn.classList.contains('hidden'), false);
      assert.equal(openBtn.getAttribute('aria-expanded'), 'false');
      assert.equal(rail.classList.contains('is-drawer-open'), false);

      openBtn.click();
      assert.equal(rail.classList.contains('is-drawer-open'), true);
      assert.equal(backdrop.classList.contains('open'), true);
      assert.equal(openBtn.getAttribute('aria-expanded'), 'true');

      for (const fn of docListeners.get('keydown') || []) fn({ key: 'Escape' });
      assert.equal(rail.classList.contains('is-drawer-open'), false);
      assert.equal(backdrop.classList.contains('open'), false);

      openBtn.click();
      assert.equal(rail.classList.contains('is-drawer-open'), true);
      backdrop.click();
      assert.equal(rail.classList.contains('is-drawer-open'), false);
      closeBtn.click();

      railWikiBtn.click();
      assert.equal(railWikiBtn.classList.contains('active'), true);
      assert.equal(railWikiBtn.getAttribute('aria-current'), 'page');
      assert.equal(railChatsBtn.classList.contains('active'), false);

      // Workspace Media switcher & structured file cards
      const { openWorkspaceMediaModal } = await import('../frontend/modals/media-modals.js');
      const mediaBody = makeNode('div');
      await openWorkspaceMediaModal({
        workspaceId: 1,
        workspaceName: 'Команда',
        workspaces: [{ id: 1, name: 'Команда' }, { id: 2, name: 'Дизайн' }],
        api: async () => ({
          counts: { media: 0, files: 1, voice: 0, links: 0 },
          items: [{
            kind: 'files',
            chat_id: 3,
            chat_title: 'Финансы',
            message_id: 41,
            sender_username: 'anna',
            created_at: '2026-12-25T10:00:00Z',
            file: { id: 88, filename: 'budget.xlsx', size: 4096 },
          }],
        }),
        fetchFileBlob: async () => new Blob(['x']),
        thumbUrlCache: new Map(),
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(mediaBody),
        closeModal: () => {},
        showToast: () => {},
        onOpenLightbox: () => {},
        onJumpToChatMessage: () => {},
      });
      const mediaWsSel = mediaBody.querySelector('select');
      assert.ok(mediaWsSel, 'Workspace media modal should render workspace switcher select');
      assert.equal(mediaWsSel.querySelectorAll('option').length, 2);
      const filesTab = mediaBody.querySelectorAll('button').find((b) => b.textContent.startsWith('Файлы'))!;
      filesTab.click();
      const fileCard = mediaBody.querySelector('.media-file-card');
      assert.ok(fileCard, 'Files tab must render .media-file-card');
      assert.ok(fileCard.querySelector('.tone-sheet'), 'XLSX card must use tone-sheet icon class');
      const dlBtn = fileCard.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Скачать budget.xlsx');
      assert.ok(dlBtn, 'File card must include labeled download button');

      // Workspace Wiki switcher, icon cards & document view
      const { openWorkspaceWikiModal } = await import('../frontend/modals/wiki-modals.js');
      const wikiBody = makeNode('div');
      await openWorkspaceWikiModal({
        workspaceId: 1,
        workspaceName: 'Команда',
        api: async (url: string) => {
          if (url === '/workspaces/1/wiki') {
            return { pages: [{ id: 10, title: 'Регламент', version: 1, updated_by_name: 'Илья', updated_at: '2026-12-25T10:00:00Z' }] };
          }
          if (url === '/workspaces/1/wiki/10') {
            return { page: { id: 10, title: 'Регламент', content: '**Важно**', version: 1, updated_by_name: 'Илья', updated_at: '2026-12-25T10:00:00Z' } };
          }
          return {};
        },
        getAuthHeaders: () => ({}),
        state: { workspaces: [{ id: 1, name: 'Команда' }, { id: 2, name: 'Дизайн' }], chats: [] },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(wikiBody),
        closeModal: () => {},
        showToast: () => {},
        onOpenChat: () => {},
      });
      assert.ok(wikiBody.querySelector('.wiki-modal-view'));
      assert.ok(wikiBody.querySelector('select'));
      const wikiCard = wikiBody.querySelector('.wiki-page-card')!;
      assert.ok(wikiCard);
      wikiCard.click();
      await new Promise((r) => setTimeout(r, 20));
      assert.ok(wikiBody.querySelector('.wiki-breadcrumb'));
      assert.ok(wikiBody.querySelector('.wiki-doc-title'));
      assert.ok(wikiBody.querySelector('.wiki-content-view'));

      // Profile & settings grouped section headings
      const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
      const memStore = new Map<string, string>();
      (globalThis as { localStorage?: unknown }).localStorage = {
        getItem: (k: string) => memStore.get(k) ?? null,
        setItem: (k: string, v: string) => { memStore.set(k, v); },
        removeItem: (k: string) => { memStore.delete(k); },
      };
      try {
        const { openProfileModal } = await import('../frontend/modals/user-modals.js');
        const profileBody = makeNode('div');
        await openProfileModal({
          currentUser: { id: 1, username: 'ilya', role: 'user' },
          setCurrentUser: () => {},
          api: async (url: string) => {
            if (url === '/auth/me') return { id: 1, username: 'ilya', role: 'user', notify_enabled: 1, privacy_online_visible: 1, privacy_show_email: 0 };
            return { sessions: [] };
          },
          fetchAvatarUrl: async () => null,
          openModal: (_t: string, render: (b: FakeNode) => void) => render(profileBody),
          closeModal: () => {},
          showToast: () => {},
          enableWebPush: async () => {},
          initSession: () => {},
          hasAndroidSettings: false,
          onAndroidSettings: () => {},
        });
        const headings = profileBody.querySelectorAll('.modal-section-heading').map((h) => h.textContent);
        assert.deepEqual(headings, ['Профиль', 'Приватность и уведомления', 'Внешний вид', 'Безопасность и устройства']);
      } finally {
        (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
      }
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { innerWidth?: unknown }).innerWidth = prevInnerWidth;
    }

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /'krug-shell-v\d+'/);
    assert.ok(swSrc.includes("'/modals/file-cards.js'"));
  });

  it('stage 7: rail workspace switcher, tasks search/Mine/inline Kanban assign/Wiki link, quick switcher hint, and sw v52', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const makeId = (tag: string, id: string) => {
        const el = makeNode(tag);
        el.id = id;
        doc.body.appendChild(el);
        return el;
      };
      makeId('div', 'main');
      makeId('aside', 'chatInfoRail');
      makeId('div', 'chatHeaderTitle');
      makeId('div', 'chatHeaderMeta');
      const wsBtn = makeId('button', 'railWorkspaceBtn');
      const wsDot = makeNode('span');
      wsDot.id = 'railWorkspaceDot';
      const wsName = makeNode('span');
      wsName.id = 'railWorkspaceName';
      wsBtn.append(wsDot, wsName);

      let openedWorkspaces = 0;
      const { initChatInfoRail } = await import('../frontend/chat-info-rail.js');
      initChatInfoRail(doc as unknown as Document, {
        state: {
          chats: [],
          loadedMessages: [],
          currentChatId: 1,
          activeWorkspaceId: 2,
          workspaces: [
            { id: 1, name: 'Команда', color: '#2563eb' },
            { id: 2, name: 'Дизайн', color: '#16a34a' },
          ],
        },
        onOpenWorkspaces: () => { openedWorkspaces += 1; },
      });
      assert.equal(wsName.textContent, 'Дизайн');
      assert.equal(wsBtn.classList.contains('is-filtered'), true);
      assert.equal(wsDot.style.backgroundColor, '#16a34a');
      wsBtn.click();
      assert.equal(openedWorkspaces, 1);

      const { openChatTasksModal } = await import('../frontend/modals/task-modals.js');
      const modalBody = makeNode('div');
      const putCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
      let wikiOpened = 0;
      await openChatTasksModal({
        chatId: 10,
        state: {
          currentUser: { id: 1, role: 'user' },
          currentChatInfo: {
            my_role: 'member',
            members: [
              { user_id: 1, display_name: 'Илья' },
              { user_id: 2, display_name: 'Андрей' },
            ],
          },
        },
        api: async (url: string, opts?: { method?: string; body?: string }) => {
          if (opts?.method === 'PUT') {
            const body = JSON.parse(opts.body || '{}');
            putCalls.push({ url, body });
            return {
              task: {
                id: 1,
                title: 'Подготовить релиз',
                is_done: 0,
                assignee_id: body.assignee_id,
                assignee_name: body.assignee_id === 2 ? 'Андрей' : null,
                created_by: 1,
              },
            };
          }
          return {
            tasks: [
              { id: 1, title: 'Подготовить релиз', is_done: 0, assignee_id: null, created_by: 1 },
              { id: 2, title: 'Мои правки UI', is_done: 0, assignee_id: 1, assignee_name: 'Илья', created_by: 1 },
            ],
          };
        },
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        showToast: () => {},
        onOpenWiki: () => { wikiOpened += 1; },
      });

      const mineBtn = modalBody.querySelectorAll('.tasks-filter-btn').find((b) => b.dataset.filter === 'mine')!;
      assert.ok(mineBtn, 'Mine filter button must exist');
      mineBtn.click();
      const mineTitles = modalBody.querySelectorAll('.task-title').map((el) => el.textContent);
      assert.deepEqual(mineTitles, ['Мои правки UI']);

      const allBtn = modalBody.querySelectorAll('.tasks-filter-btn').find((b) => b.dataset.filter === 'all')!;
      allBtn.click();

      const searchInp = modalBody.querySelector('.tasks-search-input')!;
      assert.ok(searchInp, 'Task search input must exist');
      searchInp.value = 'релиз';
      searchInp.dispatch('input');
      assert.deepEqual(modalBody.querySelectorAll('.task-title').map((el) => el.textContent), ['Подготовить релиз']);
      searchInp.value = '';
      searchInp.dispatch('input');

      const kanbanBtn = modalBody.querySelectorAll('.tasks-view-btn').find((b) => b.dataset.view === 'kanban')!;
      kanbanBtn.click();
      const newCol = modalBody.querySelectorAll('.kanban-col').find((c) => c.dataset.kanbanCol === 'new')!;
      const inlineSel = newCol.querySelector('.task-inline-assignee')!;
      assert.ok(inlineSel, 'Kanban card must render inline assignee selector');
      inlineSel.value = '2';
      await inlineSel.dispatch('change');
      assert.equal(putCalls.length, 1);
      assert.equal(putCalls[0].url, '/chats/10/tasks/1');
      assert.equal(putCalls[0].body.assignee_id, 2);
      const progressCol = modalBody.querySelectorAll('.kanban-col').find((c) => c.dataset.kanbanCol === 'progress')!;
      assert.equal(
        progressCol.querySelectorAll('.kanban-card-title').some((el) => el.textContent === 'Подготовить релиз'),
        true,
        'Reassigned task must move from Новые to В работе column'
      );

      const wikiBtn = modalBody.querySelector('.tasks-wiki-btn')!;
      assert.ok(wikiBtn, 'Tasks modal must include Wiki shortcut button');
      wikiBtn.click();
      assert.equal(wikiOpened, 1);

      const { openQuickSwitcherModal } = await import('../frontend/modals/search-help.js');
      const qsBody = makeNode('div');
      openQuickSwitcherModal({
        chats: [{ chat: { id: 1, title: 'Общий', kind: 'group' } }],
        api: async () => ({ chats: [], messages: [], users: [] }),
        currentUser: { id: 1 },
        fetchAvatarUrl: async () => null,
        openModal: (_t: string, render: (b: FakeNode, onCleanup: (fn: () => void) => void) => void) => render(qsBody, () => {}),
        closeModal: () => {},
        onSelectChat: () => {},
      });
      const qsStatus = qsBody.children[0].children[1];
      assert.equal(qsStatus.classList.contains('hidden'), false);
      assert.match(qsStatus.textContent, /Стрелки/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /'krug-shell-v\d+'/);
  });

  it('stage 8: hides #swUpdateBanner permanently, formats chat list timestamps/sender, upgrades notifications hub, and bumps sw v53', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { window?: unknown }).window = {
      addEventListener: () => {},
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
      location: { reload: () => {} },
    };
    Object.defineProperty(globalThis, 'navigator', {
      value: { userAgent: 'Chrome', serviceWorker: { addEventListener: () => {}, register: async () => ({ addEventListener: () => {} }) } },
      configurable: true,
    });
    try {
      const { initPwaInstall } = await import('../frontend/pwa.js');
      const updateBanner = makeNode('div');
      updateBanner.classList.add('hidden');
      const updateButton = makeNode('button');
      const dismissButton = makeNode('button');
      const pwa = initPwaInstall({
        installButton: makeNode('button'),
        updateBanner,
        updateButton,
        dismissButton,
        openModal: () => {},
        showToast: () => {},
      });
      pwa.showUpdateBanner({ postMessage: () => {} });
      assert.equal(updateBanner.classList.contains('hidden'), true, 'showUpdateBanner must keep #swUpdateBanner hidden');

      const cssSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
      assert.match(cssSrc, /#swUpdateBanner\s*\{[^}]*display:\s*none\s*!important;/);

      const { formatChatPreviewTime } = await import('../frontend/format.js');
      const refNow = new Date(2026, 11, 25, 18, 0, 0);
      assert.match(formatChatPreviewTime(new Date(2026, 11, 25, 14, 5, 0).toISOString(), refNow), /^\d{2}:\d{2}$/);
      assert.equal(formatChatPreviewTime(new Date(2026, 11, 24, 12, 0, 0).toISOString(), refNow), 'Вчера');
      assert.equal(formatChatPreviewTime(new Date(2026, 10, 3, 12, 0, 0).toISOString(), refNow), '03.11');

      const { createChatListRenderer } = await import('../frontend/chat-list.js');
      const listEl = makeNode('div');
      const renderChats = createChatListRenderer({
        documentRef: doc,
        performanceRef: null,
        listElement: listEl,
        getChats: () => [
          {
            chat: { id: 10, title: 'Команда', kind: 'group', updated_at: new Date().toISOString() },
            unread_count: 2,
            is_pinned: false,
            muted: true,
            last_message_preview: { body: 'Релиз готов', sender_username: 'Илья', created_at: new Date().toISOString() },
          },
        ],
        getActiveFolder: () => 'all',
        getShowArchived: () => 0,
        getCurrentChatId: () => null,
        getCurrentUser: () => ({ id: 1 }),
        localStorageRef: { getItem: () => null },
        renderMetrics: { chatsMs: 0 },
        syncDocumentTitleAndUnreadTab: () => {},
        filterChatsByFolder: (items: unknown[]) => items,
        createAvatarElement: () => makeNode('div'),
        fetchAvatarUrl: async () => null,
        localizeChatKind: () => 'Группа',
        readChatDraft: () => '',
        selectChat: () => {},
        toggleChatPin: async () => {},
        setButtonIcon: () => {},
      });
      renderChats();
      const row = listEl.querySelector('.chat-item')!;
      assert.ok(row);
      assert.equal(row.classList.contains('is-muted'), true);
      assert.ok(row.querySelector('.chat-item-time'), 'Chat row must render timestamp element');
      const senderSpan = row.querySelector('.chat-item-sender');
      assert.ok(senderSpan && senderSpan.textContent === 'Илья: ', 'Chat preview must highlight sender prefix');

      const { openNotificationsModal } = await import('../frontend/modals.js');
      const notifBody = makeNode('div');
      const notifPosts: Array<{ url: string; body?: string }> = [];
      const jumped: Array<[number, number]> = [];
      let closedCount = 0;
      await openNotificationsModal({
        loadNotifications: async () => [
          { id: 51, type: 'mention', chat_id: 7, message_id: 99, text: 'Вас упомянул @andrey', is_read: 0, created_at: '2026-12-25T10:00:00Z' },
          { id: 50, type: 'reply', chat_id: 7, message_id: 80, text: 'Ответ в треде', is_read: 1, created_at: '2026-12-24T10:00:00Z' },
        ],
        api: async (url: string, opts?: { body?: string }) => {
          notifPosts.push({ url, body: opts?.body });
          return { ok: true };
        },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(notifBody),
        closeModal: () => { closedCount += 1; },
        showToast: () => {},
        onJumpToMessage: async (cid: number, mid: number) => { jumped.push([cid, mid]); },
      });
      assert.equal(notifBody.querySelectorAll('.is-unread').length, 1);
      assert.equal(notifBody.querySelectorAll('.notif-item').length, 2);
      const jumpBtn = notifBody.querySelector('.notif-jump-btn')!;
      assert.ok(jumpBtn, 'Notification with chat_id/message_id must show jump button');
      await jumpBtn.click();
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(notifPosts.some((p) => p.url === '/users/me/notifications/read' && p.body === '[51]'), true);
      assert.equal(closedCount, 1);
      assert.deepEqual(jumped, [[7, 99]]);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    }

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /'krug-shell-v\d+'/);
    assert.ok(swSrc.includes("'/modals/notif-modal.js'"));
  });

  it('stage 9: rolls back failed #wikiWorkspaceSelect switch, clears stale Wiki/workspace views on 403, and bumps sw v54', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { window?: unknown }).window = { addEventListener: () => {} };
    try {
      const { openWorkspaceWikiModal } = await import('../frontend/modals/wiki-modals.js');
      const wikiBody = makeNode('div');
      const toasts: string[] = [];
      let closed = 0;
      await openWorkspaceWikiModal({
        workspaceId: 1,
        workspaceName: 'Основное',
        state: {
          workspaces: [
            { id: 1, name: 'Основное' },
            { id: 2, name: 'Закрытое' },
          ],
          chats: [],
        },
        api: async (url: string) => {
          if (url === '/workspaces/1/wiki') {
            return { pages: [{ id: 10, title: 'Регламент', version: 1, updated_at: '2026-12-26T00:00:00Z' }] };
          }
          if (url === '/workspaces/2/wiki') {
            const err = new Error('Нет доступа к пространству') as Error & { status?: number };
            err.status = 403;
            throw err;
          }
          if (url === '/workspaces/1/wiki/10') {
            const err = new Error('Доступ к Wiki отозван') as Error & { status?: number };
            err.status = 403;
            throw err;
          }
          return {};
        },
        getAuthHeaders: () => ({}),
        formatTime: () => '12:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(wikiBody),
        closeModal: () => { closed += 1; },
        showToast: (m: string) => toasts.push(m),
        onOpenChat: () => {},
      });

      const wsSel = wikiBody.querySelectorAll('select').find((el) => el.id === 'wikiWorkspaceSelect')!;
      assert.ok(wsSel);
      wsSel.value = '2';
      await wsSel.dispatch('change');
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(wsSel.value, '1', 'Failed #wikiWorkspaceSelect switch must revert to previous workspace');
      assert.equal(wikiBody.querySelectorAll('.wiki-page-card').length, 1, 'Previous Wiki list must remain intact after failed switch');

      const pageCard = wikiBody.querySelector('.wiki-page-card')!;
      await pageCard.click();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(wikiBody.querySelectorAll('.wiki-page-card').length, 0, '403 on page open must clear stale Wiki pages');
      const alertCard = wikiBody.querySelectorAll('.card-item').find((el) => el.getAttribute('role') === 'alert');
      assert.ok(alertCard, '403 on Wiki must show role="alert" notice card');
      const closeBtn = alertCard.querySelector('button')!;
      await closeBtn.click();
      assert.equal(closed, 1);

      const { openWorkspacesModal } = await import('../frontend/modals/workspace-modals.js');
      const wsBody = makeNode('div');
      let listCalls = 0;
      await openWorkspacesModal({
        state: { workspaces: [], activeWorkspaceId: null, chats: [], currentUser: { id: 1, role: 'user' } },
        api: async (url: string) => {
          if (url === '/workspaces') {
            listCalls += 1;
            return {
              workspaces: listCalls === 1
                ? [{ id: 5, name: 'Команда', color: '#2563eb', chat_count: 1, member_count: 2 }]
                : [],
            };
          }
          if (url === '/workspaces/5') {
            const err = new Error('Вы больше не участник пространства') as Error & { status?: number };
            err.status = 403;
            throw err;
          }
          return {};
        },
        openModal: (_t: string, render: (b: FakeNode) => void) => render(wsBody),
        showToast: (m: string) => toasts.push(m),
        onSelectWorkspace: () => {},
        onWorkspacesChanged: () => {},
        onOpenWorkspaceMedia: () => {},
        onOpenWorkspaceWiki: () => {},
      });

      const manageBtn = wsBody.querySelector('.ws-card-manage-btn')!;
      assert.ok(manageBtn);
      await manageBtn.click();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(listCalls, 2, '403 on workspace detail must refresh /workspaces list');
      assert.equal(wsBody.querySelectorAll('.ws-card').length, 0, 'Revoked workspace card must be removed after list refresh');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
    }

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /'krug-shell-v55'/);
    const uiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'ui.js'), 'utf8');
    assert.ok(uiSrc.includes('export function isAccessDeniedError'));
    assert.ok(uiSrc.includes('export function buildAccessNoticeCard'));
    const wikiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'wiki-modals.js'), 'utf8');
    assert.ok(wikiSrc.includes('wikiTitle-${currentWsId}'));
  });

  it('stage 1 polish & GPT §0N: err.status contract, single role="alert" on Wiki 403, modalTitle sync, 1360px drawer, and mobile layout rules', async () => {
    const { createApiClient } = await import('../frontend/api.js');
    const { isAccessDeniedError } = await import('../frontend/ui.js');
    const prevFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () => ({
        ok: false,
        status: 403,
        json: async () => ({ detail: 'Нет доступа' }),
      })) as unknown as typeof fetch;
      const api = createApiClient();
      let caught: (Error & { status?: number; data?: unknown }) | null = null;
      try {
        await api('/workspaces/1/wiki');
      } catch (err) {
        caught = err as Error & { status?: number; data?: unknown };
      }
      assert.ok(caught);
      assert.equal(caught.status, 403);
      assert.equal(isAccessDeniedError(caught), true);
      assert.equal(isAccessDeniedError(new Error('network')), false);
    } finally {
      globalThis.fetch = prevFetch;
    }

    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    const modalTitleNode = makeNode('h3');
    modalTitleNode.id = 'modalTitle';
    modalTitleNode.textContent = '';
    const origGetById = doc.getElementById.bind(doc);
    doc.getElementById = (id: string) => (id === 'modalTitle' ? modalTitleNode : origGetById(id));
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { window?: unknown }).window = { addEventListener: () => {} };

    try {
      const { openWorkspaceWikiModal } = await import('../frontend/modals/wiki-modals.js');
      const toasts: string[] = [];
      const wikiBody = makeNode('div');
      await openWorkspaceWikiModal({
        workspaceId: 1,
        workspaceName: 'Команда',
        state: {
          currentUser: { id: 1, username: 'alice' },
          workspaces: [
            { id: 1, name: 'Команда' },
            { id: 2, name: 'Архив' },
            { id: 3, name: 'Закрытый' },
          ],
          chats: [],
        },
        api: async (url: string) => {
          if (url === '/workspaces/1/wiki') {
            return { pages: [{ id: 10, title: 'Регламент', version: 2, updated_at: '2026-12-26T00:00:00Z' }] };
          }
          if (url === '/workspaces/2/wiki') {
            return { pages: [] };
          }
          if (url === '/workspaces/3/wiki') {
            const err = new Error('Доступ запрещён') as Error & { status?: number };
            err.status = 403;
            throw err;
          }
          if (url === '/workspaces/1/wiki/10') {
            const err = new Error('Доступ к Wiki отозван') as Error & { status?: number };
            err.status = 403;
            throw err;
          }
          return {};
        },
        getAuthHeaders: () => ({}),
        formatTime: () => '12:00',
        openModal: (title: string, render: (b: FakeNode) => void) => {
          modalTitleNode.textContent = title;
          render(wikiBody);
        },
        closeModal: () => {},
        showToast: (m: string) => toasts.push(m),
        onOpenChat: () => {},
      });

      assert.equal(modalTitleNode.textContent, 'База знаний · Команда');
      const wsSel = wikiBody.querySelectorAll('select').find((el) => el.id === 'wikiWorkspaceSelect')!;
      wsSel.value = '2';
      await wsSel.dispatch('change');
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(modalTitleNode.textContent, 'База знаний · Архив', 'Wiki modalTitle must sync with active workspace');

      wsSel.value = '3';
      await wsSel.dispatch('change');
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(wsSel.value, '2');
      assert.equal(modalTitleNode.textContent, 'База знаний · Архив', 'Failed switch must revert modalTitle');

      wsSel.value = '1';
      await wsSel.dispatch('change');
      await new Promise((r) => setTimeout(r, 15));
      toasts.length = 0;

      const card = wikiBody.querySelector('.wiki-page-card')!;
      await card.click();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(toasts.length, 0, '403 renderAccessRevoked must NOT emit a duplicate toast alongside role="alert" card');
      const notice = wikiBody.querySelectorAll('.access-notice-card').find((el) => el.getAttribute('role') === 'alert');
      assert.ok(notice, '403 must render styled .access-notice-card with role="alert"');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
    }

    const railSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'chat-info-rail.js'), 'utf8');
    assert.match(railSrc, /1360/);
    const wikiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'wiki-modals.js'), 'utf8');
    assert.ok(wikiSrc.includes('{ status: res.status }'));
    assert.ok(wikiSrc.includes('onAccessRevoked && isAccessDeniedError(err)'));
    assert.ok(wikiSrc.includes('if (isAccessDeniedError(err)) { renderAccessRevoked(err); return true; }'));
    assert.ok(wikiSrc.trimEnd().split('\n').length <= 580, 'wiki-modals.js must stay within <= 580 line limit');

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('--muted: #a3b2c6;'));
    assert.ok(css.includes('.access-notice-card'));
    assert.ok(css.includes('.access-notice-btn'));
    assert.ok(css.includes('top: calc(64px + env(safe-area-inset-top, 0px));'));
    assert.match(css, /@media\s*\(min-width:\s*1360px\)/);
  });

  it('31. Stage 2 Admin modal KPI/layout, Tasks unified due badge & Kanban footer, dark danger contrast', async () => {
    const adminSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'admin-modals.js'), 'utf8');
    assert.ok(adminSrc.includes('admin-modal-view'));
    assert.ok(adminSrc.includes('admin-kpi-grid'));
    assert.ok(adminSrc.includes('admin-tools-grid'));
    assert.ok(adminSrc.includes('admin-webhook-form'));
    assert.ok(adminSrc.includes("setButtonIcon(del, 'trash'"));
    assert.ok(adminSrc.trimEnd().split('\n').length <= 580, 'admin-modals.js must stay within <= 580 line limit');

    const taskSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'task-modals.js'), 'utf8');
    assert.ok(taskSrc.includes('kanban-foot-bottom'));
    assert.ok(taskSrc.trimEnd().split('\n').length <= 580, 'task-modals.js must stay within <= 580 line limit');

    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openChatTasksModal } = await import('../frontend/modals/task-modals.js');
      const modalBody = makeNode('div');
      await openChatTasksModal({
        chatId: 10,
        state: {
          currentUser: { id: 1, role: 'admin' },
          currentChatInfo: { members: [{ user_id: 1, username: 'alice', display_name: 'Алиса' }], my_role: 'owner' },
        },
        api: async () => ({
          tasks: [{ id: 1, title: 'Просроченная', is_done: 0, assignee_id: 1, assignee_name: 'Алиса', due_date: '2020-01-05', created_by: 1 }],
        }),
        openModal: (_t: string, render: (b: FakeNode) => void) => render(modalBody),
        showToast: () => {},
      });
      const meta = modalBody.querySelector('.task-meta');
      const dueInList = meta?.querySelector('.kanban-due');
      assert.ok(dueInList, 'Task list view must render formatted .kanban-due badge');
      assert.equal(dueInList?.textContent, '05.01.2020');
      assert.ok(dueInList?.classList.contains('is-overdue'), 'Overdue task in list view must have .is-overdue');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('--danger-btn: #dc2626;'));
    assert.ok(css.includes('#modalCard:has(.admin-modal-view)'));
    assert.ok(css.includes('.kanban-foot-bottom'));
    assert.ok(css.includes('.tasks-view-switch .tasks-view-btn.active'));
    const openBraces = (css.match(/\{/g) || []).length;
    const closeBraces = (css.match(/\}/g) || []).length;
    assert.equal(openBraces, closeBraces, 'styles.css braces must stay balanced');
  });

  it('32. Stage 3 AI/Profile/Org/Bot/E2EE forms, Media links, desktop workspaceBar deduplication, mobile KPI grid', async () => {
    for (const rel of [
      'app.js',
      'modals/ai-modals.js',
      'modals/user-modals.js',
      'modals/org-modals.js',
      'modals/bot-modals.js',
      'modals/e2ee-modals.js',
      'modals/media-modals.js',
    ]) {
      const src = fs.readFileSync(path.join(FRONTEND_DIR, rel), 'utf8');
      assert.ok(src.trimEnd().split('\n').length <= 580, `${rel} must stay <= 580 lines`);
    }

    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const prevCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: { subtle: {} },
    });

    try {
      const { openAiToolsModal } = await import('../frontend/modals/ai-modals.js');
      let aiTitle = '';
      const aiBody = makeNode('div');
      await openAiToolsModal({
        api: async () => ({
          api_configured: true,
          is_admin: true,
          user_opt_in: false,
          supported_langs: [{ code: 'ru', label: 'Русский' }],
          policy: { enabled: true, summaries_enabled: true },
        }),
        openModal: (t: string, render: (b: FakeNode) => void) => {
          aiTitle = t;
          render(aiBody);
        },
        showToast: () => {},
      });
      assert.equal(aiTitle, 'AI-функции (по явному согласию)');
      assert.ok(aiBody.querySelector('.toggle-row')?.querySelector('.toggle-checkbox'), 'AI modal toggles must use .toggle-row + .toggle-checkbox');

      const { openProfileModal } = await import('../frontend/modals/user-modals.js');
      const profileBody = makeNode('div');
      await openProfileModal({
        currentUser: { id: 1, username: 'alice', role: 'admin' },
        setCurrentUser: () => {},
        api: async (url: string) => {
          if (url === '/auth/me') {
            return {
              id: 1, username: 'alice', role: 'admin', display_name: 'Алиса',
              bio: '', email: 'alice@krug.local', notify_enabled: 1,
              privacy_online_visible: 1, privacy_show_email: 0,
            };
          }
          if (url === '/auth/sessions') {
            return { sessions: [{ id: 10, ip_address: '127.0.0.1' }] };
          }
          return {};
        },
        fetchAvatarUrl: async () => '',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(profileBody),
        closeModal: () => {},
        showToast: () => {},
        enableWebPush: async () => {},
        initSession: () => {},
        hasAndroidSettings: false,
        onAndroidSettings: () => {},
        onCompactChange: () => {},
        onTextScaleChange: () => {},
        onSidebarCollapsedChange: () => {},
        onProfileUpdated: () => {},
      });
      assert.ok(profileBody.querySelector('.profile-modal-view'));
      const fieldLabels = profileBody.querySelectorAll('.modal-field-label').map((l) => l.textContent);
      assert.deepEqual(fieldLabels, ['Отображаемое имя', 'О себе', 'Email', 'Размер текста и интерфейса']);
      assert.ok(profileBody.querySelector('.profile-save-bar')?.querySelector('.profile-save-btn'), 'Profile save button must live inside .profile-save-bar');
      assert.equal(profileBody.querySelector('.modal-sub-heading')?.textContent, 'Активные сессии (1)');
      assert.deepEqual(
        profileBody.querySelectorAll('.modal-section-heading').map((h) => h.textContent),
        ['Профиль', 'Приватность и уведомления', 'Внешний вид', 'Безопасность и устройства']
      );

      const { openOrganizationsModal } = await import('../frontend/modals/org-modals.js');
      const orgBody = makeNode('div');
      await openOrganizationsModal({
        api: async () => ({ organizations: [] }),
        formatTime: () => '12:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(orgBody),
        closeModal: () => {},
        showToast: () => {},
      });
      assert.ok(orgBody.querySelector('.modal-fields-grid'));
      assert.deepEqual(
        orgBody.querySelectorAll('.modal-field-label').map((l) => l.textContent),
        ['Название организации', 'Идентификатор (slug)', 'Квота хранения (МБ)', 'Срок хранения (дн.)']
      );

      const { openBotsCatalogModal } = await import('../frontend/modals/bot-modals.js');
      const botBody = makeNode('div');
      await openBotsCatalogModal({
        api: async () => ({ bots: [] }),
        currentChatId: 1,
        isAdmin: true,
        openModal: (_t: string, render: (b: FakeNode) => void) => render(botBody),
        closeModal: () => {},
        showToast: () => {},
        onReopen: () => {},
      });
      assert.equal(botBody.querySelector('.modal-section-heading')?.textContent, 'Добавить нового бота');
      assert.equal(botBody.querySelectorAll('.modal-field-label').length, 4);

      const { openE2eeModal } = await import('../frontend/modals/e2ee-modals.js');
      const e2eeBody = makeNode('div');
      await openE2eeModal({
        currentChatId: 1,
        currentUser: { id: 1 },
        api: async () => ({ e2ee_enabled: true, safety_fingerprint: '1111 2222 3333' }),
        openModal: (_t: string, render: (b: FakeNode) => void) => render(e2eeBody),
        closeModal: () => {},
        showToast: () => {},
      });
      assert.ok(e2eeBody.querySelector('.e2ee-fingerprint-code'));
      assert.ok(
        e2eeBody.querySelectorAll('button').some((b) => b.textContent === 'Копировать отпечаток'),
        'E2EE modal must provide Copy Fingerprint button'
      );
      assert.ok(e2eeBody.querySelector('.e2ee-restore-row'));

      const { openSharedMediaModal } = await import('../frontend/modals/media-modals.js');
      const mediaBody = makeNode('div');
      await openSharedMediaModal({
        chatId: 1,
        api: async () => ({
          counts: { media: 0, files: 0, voice: 0, links: 1 },
          items: [{
            kind: 'links',
            message_id: 42,
            created_at: 1700000000,
            sender_username: 'alice',
            url: 'https://example.com/ARCHITECTURE.md',
            link_preview: { title: 'Архитектура проекта' },
          }],
        }),
        fetchFileBlob: async () => new Blob(),
        thumbUrlCache: new Map(),
        formatTime: () => '12:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(mediaBody),
        closeModal: () => {},
        showToast: () => {},
        onOpenLightbox: () => {},
        onJumpToMessage: () => {},
      });
      const linksTab = mediaBody.querySelectorAll('button').find((t) => t.textContent.startsWith('Ссылки'))!;
      linksTab.click();
      const linkAnchor = mediaBody.querySelector('.media-link-anchor');
      const linkUrl = mediaBody.querySelector('.media-link-url');
      assert.equal(linkAnchor?.textContent, 'Архитектура проекта');
      assert.equal(linkUrl?.textContent, 'https://example.com/ARCHITECTURE.md');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
      if (prevCrypto) Object.defineProperty(globalThis, 'crypto', prevCrypto);
    }

    const appSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'app.js'), 'utf8');
    assert.ok(appSrc.includes('|| (state.workspaces || [])[0]'), 'Rail files button must fall back to first workspace');

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('.admin-kpi-cell:last-child:nth-child(odd)'));
    assert.ok(css.includes('body:has(#app[style*="flex"]) #workspaceBar {\n    display: none;'));
    assert.ok(css.includes('.toggle-row'));
    assert.ok(css.includes('.profile-save-bar'));
    assert.ok(css.includes('.media-link-url'));
    const openBraces = (css.match(/\{/g) || []).length;
    const closeBraces = (css.match(/\}/g) || []).length;
    assert.equal(openBraces, closeBraces, 'styles.css braces must stay balanced');
  });

  it('Stage 4: dark theme default, tabbed help modal with About/E2EE/Offline, polished chat modals, and unclipped focus rings', async () => {
    const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
    assert.ok(html.includes('<html lang="ru" data-theme="dark">'));
    assert.ok(html.includes('<meta name="theme-color" content="#0c1220">'));
    assert.ok(html.includes('aria-label="Справка и о Круге"'));
    assert.ok(!html.includes('auth-footer'), 'auth footer links moved into #helpBtn modal');

    const authUiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'auth-ui.js'), 'utf8');
    assert.ok(authUiSrc.includes("stored === 'light' || stored === 'dark' ? stored : 'dark'"));
    assert.ok(authUiSrc.includes("meta[name=\"theme-color\"]"));

    const chatHeaderSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'chat-header.js'), 'utf8');
    assert.ok(chatHeaderSrc.includes("state.currentUser ? { openModal } : { openModal, initialTab: 'features' }"));

    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { window?: unknown }).window = { innerWidth: 390 };
    try {
      const { openHelpModal } = await import('../frontend/modals/search-help.js');

      const mobBody = makeNode('div');
      let helpTitle = '';
      openHelpModal({
        openModal: (t: string, render: (b: FakeNode) => void) => {
          helpTitle = t;
          render(mobBody);
        },
      });
      assert.ok(helpTitle.includes('Справка'));
      const mobTabs = mobBody.querySelectorAll('.help-tab-btn');
      assert.deepEqual(mobTabs.map((b) => b.textContent), ['Телефон', 'Компьютер', 'О Круге']);
      const mobPanel = mobBody.querySelector('.help-tab-panel')!;
      assert.equal(mobPanel.dataset.helpTab, 'mobile', 'Compact viewport must default to Phone tab');
      assert.ok(
        mobPanel.querySelectorAll('.help-card-title').some((el) => el.textContent.includes('Нижняя панель разделов')),
        'Mobile tab must include bottom navigation guide card'
      );

      mobTabs[1].click();
      assert.equal(mobPanel.dataset.helpTab, 'desktop');
      assert.ok(
        mobPanel.querySelectorAll('.kbd-hint').some((el) => el.textContent.includes('Alt + W / M / T')),
        'Desktop tab must preserve shortcut hint'
      );

      const featBody = makeNode('div');
      openHelpModal({
        initialTab: 'features',
        highlightSection: 'e2ee',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(featBody),
      });
      const featPanel = featBody.querySelector('.help-tab-panel')!;
      assert.equal(featPanel.dataset.helpTab, 'features');
      const highlighted = featPanel.querySelectorAll('.help-guide-card').filter((c) => c.classList.contains('is-highlighted'));
      assert.equal(highlighted.length, 1);
      assert.equal(highlighted[0].dataset.helpSection, 'e2ee');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
    }

    const chatManageSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'chat-manage.js'), 'utf8');
    assert.ok(chatManageSrc.includes("aiBtn.textContent = 'AI-функции (по явному согласию)';"));
    assert.ok(chatManageSrc.includes('toggle-row toggle-row-check'));
    assert.ok(chatManageSrc.includes('modal-inline-error'));
    assert.ok(!chatManageSrc.includes("document.createElement('b')"));

    const chatActionsSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'chat-actions.js'), 'utf8');
    assert.ok(chatActionsSrc.includes("setButtonIcon(rmBtn, 'x'"));
    assert.ok(chatActionsSrc.includes('forward-chat-btn'));
    assert.ok(chatActionsSrc.includes('toggle-row toggle-row-check'));
    assert.ok(!chatActionsSrc.includes("rmBtn.textContent = '✕'"));

    const scheduledSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'scheduled-modals.js'), 'utf8');
    assert.ok(scheduledSrc.includes('modal-section-heading'));
    assert.equal((scheduledSrc.match(/modal-field-label/g) || []).length, 2);
    assert.ok(!scheduledSrc.includes("document.createElement('b')"));

    const threadSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'thread-modals.js'), 'utf8');
    assert.ok(!threadSrc.includes("header.style.flexWrap = 'wrap'"));

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(!css.includes('.auth-footer-btn'), 'dead .auth-footer-btn styles removed');
    assert.ok(css.includes('.help-guide-card.is-highlighted'));
    assert.ok(css.includes('outline-offset: -2px;'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('krug-shell-v55'), 'sw.js cache version bumped to v55 in Stage 7');
  });

  it('Stage 5: teal/cyan status tokens, compact mobile chat header, workspace modal polish, sticky save bar, and untouched SW', () => {
    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('--accent-teal: #0f766e;'));
    assert.ok(css.includes('--accent-teal: #2dd4bf;'));
    assert.ok(css.includes('--teal-soft: rgba(45, 212, 191, 0.14);'));
    assert.ok(css.includes('.ws-section-form > b,'));
    assert.ok(css.includes('color: var(--accent-teal);'));
    assert.ok(css.includes('background: color-mix(in srgb, var(--teal-soft) 55%, var(--panel));'));
    assert.ok(css.includes('min-height: 38px;\n    min-width: 38px;'));
    assert.ok(css.includes('width: 36px;\n    height: 36px;'));
    assert.ok(css.includes('.profile-save-bar {\n    position: sticky;'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

    const designDoc = fs.readFileSync(path.join(FRONTEND_DIR, 'DESIGN_SYSTEM.md'), 'utf8');
    assert.ok(designDoc.includes('--accent-teal'));

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('krug-shell-v55'), 'sw.js cache version bumped to v55 in Stage 7');
  });

  it('Stage 6: native color-scheme tokens and extracted inline styles in AI, Bot, and Wiki modals', () => {
    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('color-scheme: light;'));
    assert.ok(css.includes('color-scheme: dark;'));
    assert.ok(css.includes('.ai-inline-row'));
    assert.ok(css.includes('.ai-output-pre'));
    assert.ok(css.includes('.webhook-delivery-row'));
    assert.ok(css.includes('.webhook-delivery-meta'));
    assert.ok(css.includes('.wiki-search-input'));
    assert.ok(css.includes('.wiki-rev-row'));
    assert.ok(css.includes('.wiki-editor-label'));
    assert.ok(css.includes('.wiki-char-counter'));
    assert.ok(css.includes('.wiki-toolbar .wiki-search-input'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

    const aiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'ai-modals.js'), 'utf8');
    assert.ok(!aiSrc.includes('.style.'), 'ai-modals.js should use CSS classes instead of inline styles');
    assert.equal((aiSrc.match(/modal-section-heading/g) || []).length, 4);
    assert.ok(aiSrc.trimEnd().split('\n').length <= 580);

    const botSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'bot-modals.js'), 'utf8');
    assert.ok(!botSrc.includes('.style.'), 'bot-modals.js should use CSS classes instead of inline styles');
    assert.ok(botSrc.includes('webhook-delivery-row'));
    assert.ok(botSrc.trimEnd().split('\n').length <= 580);

    const wikiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'wiki-modals.js'), 'utf8');
    assert.equal((wikiSrc.match(/\.style\./g) || []).length, 1, 'wiki-modals.js should only keep dynamic depth marginLeft');
    assert.ok(wikiSrc.includes('wiki-search-input'));
    assert.ok(wikiSrc.includes('wiki-editor-label'));
    assert.ok(wikiSrc.includes('wiki-char-counter'));
    assert.ok(!wikiSrc.includes("document.createElement('b')"));
    assert.ok(wikiSrc.trimEnd().split('\n').length <= 580);

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('krug-shell-v55'), 'sw.js cache version bumped to v55 in Stage 7');
  });

  it('Stage 7: sw.js v55 bump, unified Admin/E2EE/Calls headings, teal live call badge, and Quick Jump CSS extraction', () => {
    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);

    const adminSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'admin-modals.js'), 'utf8');
    assert.ok(!adminSrc.includes("document.createElement('b')"));
    assert.equal((adminSrc.match(/modal-section-heading admin-section-title/g) || []).length, 6);
    assert.ok(adminSrc.trimEnd().split('\n').length <= 580);

    const e2eeSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'e2ee-modals.js'), 'utf8');
    assert.ok(!e2eeSrc.includes("document.createElement('b')"));
    assert.ok(e2eeSrc.trimEnd().split('\n').length <= 580);

    const callsUiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'calls-ui.js'), 'utf8');
    assert.ok(!callsUiSrc.includes("document.createElement('b')"));
    assert.ok(callsUiSrc.includes('incoming-call-title'));
    assert.ok(callsUiSrc.includes('call-header-title'));
    assert.ok(callsUiSrc.includes('call-status-badge is-live'));

    const searchSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'search-help.js'), 'utf8');
    assert.ok(searchSrc.includes('quick-jump-list'));
    assert.ok(searchSrc.includes('quick-jump-main'));
    assert.ok(!searchSrc.includes("listEl.style.maxHeight"));
    assert.ok(!searchSrc.includes("left.style.minWidth"));

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('.call-status-badge.is-live'));
    assert.ok(css.includes('.quick-jump-list'));
    assert.ok(css.includes('.quick-jump-main'));
    assert.ok(css.includes('.incoming-call-title'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');
  });

  it('Stage 8: unified Org/Bot/AI card titles, last static inline styles extracted, and untouched sw.js v55', () => {
    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('.card-item-title'));
    assert.ok(css.includes('.profile-bio-value'));
    assert.ok(css.includes('.msg-edit-save-btn'));
    assert.ok(css.includes('.preview-media-audio'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

    const orgSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'org-modals.js'), 'utf8');
    assert.ok(!orgSrc.includes("document.createElement('b')"));
    assert.equal((orgSrc.match(/card-item-title/g) || []).length, 4);
    assert.ok(orgSrc.trimEnd().split('\n').length <= 580);

    const botSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'bot-modals.js'), 'utf8');
    assert.ok(!botSrc.includes("document.createElement('b')"));
    assert.ok(botSrc.includes('card-item-title'));

    const aiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'ai-modals.js'), 'utf8');
    assert.ok(!aiSrc.includes("document.createElement('b')"));
    assert.ok(aiSrc.includes('card-item-title'));

    const userSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'user-modals.js'), 'utf8');
    assert.ok(!userSrc.includes("bioVal.style.marginTop"));
    assert.ok(userSrc.includes('profile-bio-value'));

    const msgSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'message-item.js'), 'utf8');
    assert.ok(!msgSrc.includes("save.style.marginTop"));
    assert.ok(msgSrc.includes('msg-edit-save-btn'));

    const uiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'ui.js'), 'utf8');
    assert.ok(!uiSrc.includes("audio.style.width"));
    assert.ok(uiSrc.includes('preview-media-audio'));

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
  });

  it('Stage 9: sleek mobile reaction pills, chatHeader top padding, and full mobile notif label', () => {
    const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
    assert.ok(html.includes('notif-label-full'));
    assert.ok(html.includes('notif-label-short'));

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('min-height: 34px;\n    min-width: 46px;'));
    assert.ok(css.includes('padding: 0.42rem 0.55rem 0.24rem;'));
    assert.ok(css.includes('.notif-label-full'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
  });

  it('Stage 10: media-modals guards stale search races, cancels debounce on cleanup, surfaces errors, and chat-manage reports /users failure', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openWorkspaceMediaModal } = await import('../frontend/modals/media-modals.js');
      const modalBody = makeNode('div');
      const toasts: string[] = [];
      let cleanupFn: (() => void) | null = null;

      type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
      const pendingByUrl = new Map<string, Deferred>();
      const apiCalls: string[] = [];

      await openWorkspaceMediaModal({
        workspaceId: 9,
        workspaceName: 'Тест',
        api: (url: string) => {
          apiCalls.push(url);
          if (!url.includes('&q=')) {
            return Promise.resolve({
              counts: { media: 0, files: 1, voice: 0, links: 0 },
              items: [{ kind: 'files', file: { id: 1, filename: 'init.pdf', size: 10 }, chat_title: 'Общий', message_id: 1, chat_id: 2 }],
            });
          }
          return new Promise((resolve, reject) => {
            pendingByUrl.set(url, { resolve, reject });
          });
        },
        fetchFileBlob: async () => { throw new Error('unused'); },
        thumbUrlCache: new Map(),
        formatTime: () => '12:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(modalBody, (fn) => { cleanupFn = fn; }),
        closeModal: () => {},
        showToast: (msg: string) => toasts.push(msg),
        onOpenLightbox: () => {},
        onJumpToChatMessage: () => {},
      });

      const searchInput = modalBody.querySelector('input')!;
      const tabs = modalBody.querySelectorAll('button').filter((b) => b.attributes.role === 'tab');
      tabs[1].dispatch('click'); // Switch to files tab

      // Trigger slow "alpha" search
      searchInput.value = 'alpha';
      searchInput.dispatch('input');
      await new Promise((r) => setTimeout(r, 250));
      const alphaUrl = apiCalls.find((u) => u.includes('q=alpha'))!;
      assert.ok(alphaUrl, 'alpha search request should fire');

      // Trigger faster "beta" search
      searchInput.value = 'beta';
      searchInput.dispatch('input');
      await new Promise((r) => setTimeout(r, 250));
      const betaUrl = apiCalls.find((u) => u.includes('q=beta'))!;
      assert.ok(betaUrl, 'beta search request should fire');

      const collectText = (n: FakeNode): string =>
        [n.textContent || '', ...n.children.map(collectText)].join(' ');

      // Resolve "beta" FIRST, then stale "alpha" SECOND
      pendingByUrl.get(betaUrl)!.resolve({
        counts: { media: 0, files: 1, voice: 0, links: 0 },
        items: [{ kind: 'files', file: { id: 2, filename: 'FRESH.pdf', size: 10 }, chat_title: 'Общий', message_id: 2, chat_id: 2 }],
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(collectText(modalBody).includes('FRESH.pdf'), true, 'fresh search result should render');

      pendingByUrl.get(alphaUrl)!.resolve({
        counts: { media: 0, files: 1, voice: 0, links: 0 },
        items: [{ kind: 'files', file: { id: 3, filename: 'STALE.pdf', size: 10 }, chat_title: 'Общий', message_id: 3, chat_id: 2 }],
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(collectText(modalBody).includes('STALE.pdf'), false, 'stale search must not overwrite fresh results');
      assert.equal(collectText(modalBody).includes('FRESH.pdf'), true, 'fresh search result must remain');

      // Rejecting latest search surfaces toast instead of silent catch
      searchInput.value = 'boom';
      searchInput.dispatch('input');
      await new Promise((r) => setTimeout(r, 250));
      const boomUrl = apiCalls.find((u) => u.includes('q=boom'))!;
      pendingByUrl.get(boomUrl)!.reject(new Error('Доступ отозван'));
      await new Promise((r) => setTimeout(r, 15));
      assert.ok(toasts.includes('Доступ отозван'), 'latest search failure should notify user via toast');

      // Closing modal cancels pending debounce timer
      const callsBefore = apiCalls.length;
      searchInput.value = 'cancelled';
      searchInput.dispatch('input');
      assert.ok(typeof cleanupFn === 'function', 'onCleanup should be registered');
      cleanupFn!();
      await new Promise((r) => setTimeout(r, 260));
      assert.equal(apiCalls.length, callsBefore, 'closing modal must cancel pending debounced search');

      // openNewChatModal shows inline role="status" notice when /users fails
      const { openNewChatModal } = await import('../frontend/modals/chat-manage.js');
      const chatModalBody = makeNode('div');
      openNewChatModal({
        currentUser: { id: 1 },
        api: async () => { throw new Error('500'); },
        openModal: (_t: string, render: (b: FakeNode) => void) => render(chatModalBody),
        closeModal: () => {},
        onCreated: () => {},
      });
      await new Promise((r) => setTimeout(r, 20));
      const hint = chatModalBody.querySelectorAll('div').find((d) => d.attributes.role === 'status');
      assert.ok(hint, 'openNewChatModal should render inline status hint when /users fails');
      assert.match(hint!.textContent, /Не удалось загрузить список пользователей/);

      const mediaLines = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'media-modals.js'), 'utf8').trimEnd().split('\n').length;
      const chatManageLines = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'chat-manage.js'), 'utf8').trimEnd().split('\n').length;
      assert.ok(mediaLines <= 580 && chatManageLines <= 580, 'JS files must stay <= 580 lines');
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 11-12: clean mobile auth screen without clipping or footer clutter; #helpBtn opens About/E2EE/Offline', () => {
    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('mask-image: linear-gradient(to bottom, transparent 0%, #000 38%, #000 100%);'), '.auth-horizon needs top fade mask');
    assert.ok(css.includes('height: auto;\n    min-height: 100dvh;\n    overflow-y: auto;'), 'mobile auth body must scroll naturally');
    assert.ok(css.includes('max-height: none;\n    overflow: hidden;'), 'mobile #auth must not trap clipped inner scroll');
    assert.ok(css.includes('flex-shrink: 0;\n    padding: 1.45rem 1.25rem 1.3rem;'), 'mobile .auth-brand-pane must not shrink/clip');
    assert.ok(!css.includes('.auth-footer'), 'auth footer CSS removed after consolidating into #helpBtn');
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');
    const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
    assert.ok(!html.includes('auth-footer'), 'auth footer markup removed');
    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
  });

  it('Stage 13: clear username placeholder, collapsible password hint panel with honest live rules, and span-wrapped flex items', () => {
    const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
    assert.ok(html.includes('id="u" autocomplete="username" placeholder="Например, alex_k" maxlength="32"'), '#u must use clear example placeholder');
    assert.ok(!html.includes('latin_name'), 'cryptic latin_name placeholder must be removed');
    assert.ok(html.includes('id="passRulesBtn" type="button" class="auth-hint-toggle" aria-expanded="false" aria-controls="passRulesPanel"'));
    assert.ok(html.includes('id="passRulesPanel" class="auth-hint-panel hidden" role="region"'));
    assert.ok(html.includes('<li id="pwRuleNum" class="pw-rule"><span>Цифра и спецсимвол, например <code>!@#</code> (рекомендуем)</span></li>'), '#pwRuleNum text must be wrapped in <span> to prevent flex splitting around <code>');
    assert.ok(html.includes('(обязательно)') && html.includes('(рекомендуем)'), 'must clearly distinguish required vs recommended password rules');

    const authSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'auth-ui.js'), 'utf8');
    assert.ok(authSrc.includes('syncPasswordRules'));
    assert.ok(authSrc.includes("dom.$('passRulesBtn')"));
    assert.ok(authSrc.includes("dom.$('passRulesPanel')"));
    assert.ok(authSrc.includes("val.length >= 6"));
    assert.ok(authSrc.trimEnd().split('\n').length <= 580, 'auth-ui.js must stay <= 580 lines');

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('.auth-hint-panel') && css.includes('.pw-rule.is-ok::before'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
  });

  it('Stage 16: Wiki modal guards stale workspace-switch races, Task/Thread clean up timers and active refs, and i18n covers Wiki headers', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openWorkspaceWikiModal } = await import('../frontend/modals/wiki-modals.js');
      const modalBody = makeNode('div');
      let wikiCleanup: (() => void) | null = null;
      type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
      const pending = new Map<string, Deferred>();

      await openWorkspaceWikiModal({
        workspaceId: 1,
        workspaceName: 'Alpha',
        state: { workspaces: [{ id: 1, name: 'Alpha' }, { id: 2, name: 'Beta' }] },
        api: (url: string) => {
          if (url === '/workspaces/1/wiki' && !pending.has('initDone')) {
            pending.set('initDone', { resolve: () => {}, reject: () => {} });
            return Promise.resolve({ pages: [{ id: 1, title: 'Init Page', content: '', parent_id: null }] });
          }
          return new Promise((resolve, reject) => { pending.set(url, { resolve, reject }); });
        },
        getAuthHeaders: () => ({}),
        formatTime: () => '12:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(modalBody, (fn) => { wikiCleanup = fn; }),
        closeModal: () => {},
        showToast: () => {},
        onOpenChat: () => {},
      });

      const collectText = (n: FakeNode): string =>
        [n.textContent || '', ...n.children.map(collectText)].join(' ');

      const wsSel = modalBody.querySelector('select')!;
      // Switch to Beta (slow)
      wsSel.value = '2';
      wsSel.dispatch('change');
      // Quickly switch back to Alpha (fast)
      wsSel.value = '1';
      wsSel.dispatch('change');

      // Resolve Alpha FIRST, then stale Beta SECOND
      const alphaKey = Array.from(pending.keys()).find((k) => k === '/workspaces/1/wiki')!;
      const betaKey = Array.from(pending.keys()).find((k) => k === '/workspaces/2/wiki')!;
      pending.get(alphaKey)!.resolve({ pages: [{ id: 10, title: 'FRESH_ALPHA', content: '', parent_id: null }] });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(collectText(modalBody).includes('FRESH_ALPHA'), true, 'fresh Alpha wiki page should render');

      pending.get(betaKey)!.resolve({ pages: [{ id: 20, title: 'STALE_BETA', content: '', parent_id: null }] });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(collectText(modalBody).includes('STALE_BETA'), false, 'stale Beta response must not overwrite fresh Alpha pages');
      assert.equal(collectText(modalBody).includes('FRESH_ALPHA'), true, 'fresh Alpha wiki page must remain');

      assert.equal(typeof wikiCleanup, 'function', 'wiki modal must register onCleanup');
      wikiCleanup!();

      const wikiLines = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'wiki-modals.js'), 'utf8').trimEnd().split('\n').length;
      const taskSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'task-modals.js'), 'utf8');
      const threadSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', 'thread-modals.js'), 'utf8');
      assert.ok(wikiLines <= 580, `wiki-modals.js must stay <= 580 lines (${wikiLines})`);
      assert.ok(taskSrc.includes('refreshSeq') && taskSrc.includes('state.activeTasks = null'));
      assert.ok(threadSrc.includes('clearTimeout(focusTimer)') && threadSrc.includes('state.activeThread = null'));
      assert.ok(taskSrc.trimEnd().split('\n').length <= 580);
      assert.ok(threadSrc.trimEnd().split('\n').length <= 580);

      const { translatePhrase } = await import('../frontend/i18n.js');
      assert.equal(translatePhrase('База знаний · Команда', 'en'), 'Knowledge base · Команда');
      assert.equal(translatePhrase('Пространство: Продукт', 'en'), 'Workspace: Продукт');

      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 17: upload AbortController cancel, in-chat search stale-response race guard + match counter, and i18n/CSS invariants', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { uploadFileWithProgress, bindChatSearchEvents } = await import('../frontend/ui.js');

      // Pre-aborted AbortSignal rejects immediately without starting XHR
      const preAborted = new AbortController();
      preAborted.abort();
      await assert.rejects(
        () => uploadFileWithProgress('/files/upload', {}, 'tok', () => {}, { signal: preAborted.signal }),
        /Загрузка файла отменена/
      );

      // In-chat search: stale response must not overwrite fresh result, and match count updates/hides cleanly
      type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
      const pending = new Map<string, Deferred>();
      const rendered: string[] = [];
      const searchResultCount = makeNode('span');
      searchResultCount.classList.add('hidden');
      const dom = {
        searchToggleBtn: makeNode('button'),
        searchBar: makeNode('div'),
        msgSearchInput: makeNode('input'),
        msgSearchType: makeNode('select'),
        msgSearchSender: makeNode('select'),
        msgSearchDateFrom: makeNode('input'),
        msgSearchDateTo: makeNode('input'),
        msgSearchBtn: makeNode('button'),
        msgSearchClearBtn: makeNode('button'),
        searchResultCount,
        messagesEl: makeNode('div'),
      };
      dom.searchBar.style.display = 'flex';
      dom.msgSearchType.value = 'all';

      const state = {
        currentChatId: 7,
        isSearchView: false,
        currentChatInfo: { members: [] },
      };

      bindChatSearchEvents({
        state,
        dom,
        api: (url: string) => new Promise((resolve, reject) => { pending.set(url, { resolve, reject }); }),
        actions: {
          loadMessages: () => {},
          renderEmptyState: () => { rendered.push('EMPTY'); },
          appendMessage: (m: { body: string }) => { rendered.push(m.body); },
        },
        showToast: () => {},
      });

      dom.msgSearchInput.value = 'old';
      dom.msgSearchBtn.click();
      dom.msgSearchInput.value = 'new';
      dom.msgSearchBtn.click();

      const oldUrl = Array.from(pending.keys()).find((u) => u.includes('q=old'))!;
      const newUrl = Array.from(pending.keys()).find((u) => u.includes('q=new'))!;
      pending.get(newUrl)!.resolve({ messages: [{ body: 'FRESH_1' }, { body: 'FRESH_2' }] });
      await new Promise((r) => setTimeout(r, 15));
      assert.deepEqual(rendered, ['FRESH_1', 'FRESH_2']);
      assert.equal(searchResultCount.textContent, 'Найдено: 2');
      assert.equal(searchResultCount.classList.contains('hidden'), false);

      pending.get(oldUrl)!.resolve({ messages: [{ body: 'STALE' }] });
      await new Promise((r) => setTimeout(r, 15));
      assert.deepEqual(rendered, ['FRESH_1', 'FRESH_2'], 'stale search response must be ignored');
      assert.equal(searchResultCount.textContent, 'Найдено: 2');

      dom.msgSearchClearBtn.click();
      assert.equal(searchResultCount.textContent, '');
      assert.equal(searchResultCount.classList.contains('hidden'), true);

      const { translatePhrase } = await import('../frontend/i18n.js');
      assert.equal(translatePhrase('Найдено: 7', 'en'), 'Found: 7');
      assert.equal(translatePhrase('Отменить загрузку', 'en'), 'Cancel upload');

      const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
      assert.ok(html.includes('id="searchResultCount"'));
      assert.ok(html.includes('id="uploadCancelBtn"'));

      const composerSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'composer.js'), 'utf8');
      const uiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'ui.js'), 'utf8');
      const stateSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'state.js'), 'utf8');
      assert.ok(composerSrc.includes('activeUploadAbort') && composerSrc.includes('uploadHideTimer'));
      assert.ok(uiSrc.includes('cleanupAbort') && uiSrc.includes('searchSeq'));
      assert.ok(composerSrc.trimEnd().split('\n').length <= 580);
      assert.ok(uiSrc.trimEnd().split('\n').length <= 580);
      assert.ok(stateSrc.trimEnd().split('\n').length <= 580);

      const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
      assert.ok(css.includes('.search-result-count') && css.includes('.upload-cancel-btn'));
      assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 18: async race guards in org/bot/AI modals and expanded mobile 390x844 E2E spec', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
    const collectText = (n: FakeNode): string =>
      [n.textContent || '', ...n.children.map(collectText)].join(' ');
    try {
      // 1) org-modals.js: leaving detail view while /workspaces & /audit are pending must NOT leak org detail onto list
      const { openOrganizationsModal } = await import('../frontend/modals/org-modals.js');
      const orgBody = makeNode('div');
      let orgCleanup: (() => void) | null = null;
      const orgPending = new Map<string, Deferred>();
      await openOrganizationsModal({
        api: (url: string) => {
          if (url === '/orgs') {
            return Promise.resolve({
              organizations: [{ id: 1, name: 'Acme', slug: 'acme', storage_quota_mb: 100, retention_days: 30, workspace_count: 1, quota: { used_bytes: 0 } }],
            });
          }
          if (url === '/orgs/1') {
            return Promise.resolve({
              organization: { id: 1, name: 'Acme', slug: 'acme', owner_id: 1, my_role: 'owner', storage_quota_mb: 100, retention_days: 30, members: [{ user_id: 1, username: 'owner', role: 'owner' }, { user_id: 2, username: 'bob', role: 'member' }], workspaces: [], quota: { used_bytes: 0, used_percent: 0 } },
            });
          }
          return new Promise((resolve, reject) => { orgPending.set(url, { resolve, reject }); });
        },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(orgBody, (fn) => { orgCleanup = fn; }),
        closeModal: () => {},
        showToast: () => {},
      });

      orgBody.querySelectorAll('button').find((b) => b.textContent === 'Открыть')!.click();
      await new Promise((r) => setTimeout(r, 15));
      // Immediately go back to list while /workspaces is still pending
      orgBody.querySelectorAll('button').find((b) => b.textContent === '← Список')!.click();
      await new Promise((r) => setTimeout(r, 15));
      // Resolve stale /workspaces and /audit responses
      orgPending.get('/workspaces')?.resolve({ workspaces: [{ id: 9, name: 'LEAK_WS' }] });
      orgPending.get('/orgs/1/audit?limit=15')?.resolve({ entries: [{ created_at: '2026-12-28', username: 'owner', action: 'LEAK_AUDIT' }] });
      await new Promise((r) => setTimeout(r, 20));
      const orgText = collectText(orgBody);
      assert.equal(orgText.includes('LEAK_WS'), false, 'stale /workspaces must not leak onto org list');
      assert.equal(orgText.includes('Передать владение'), false, 'stale detail transfer card must not leak onto org list');
      assert.equal(typeof orgCleanup, 'function');
      orgCleanup!();

      // 2) bot-modals.js: webhook deliveries rapid filter switch ignores stale response
      const { openWebhookDeliveriesModal } = await import('../frontend/modals/bot-modals.js');
      const botBody = makeNode('div');
      let botCleanup: (() => void) | null = null;
      const botPending = new Map<string, Deferred>();
      await openWebhookDeliveriesModal({
        api: (url: string) => new Promise((resolve, reject) => { botPending.set(url, { resolve, reject }); }),
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(botBody, (fn) => { botCleanup = fn; }),
        showToast: () => {},
      });
      const okFilterBtn = botBody.querySelectorAll('button').find((b) => b.textContent === 'Успешные')!;
      okFilterBtn.click();
      botPending.get('/webhooks/deliveries?status=ok&limit=50')!.resolve({
        deliveries: [{ id: 2, webhook_id: 5, ok: true, event: 'FRESH_OK', created_at: '2026-12-28' }],
      });
      await new Promise((r) => setTimeout(r, 15));
      botPending.get('/webhooks/deliveries?status=all&limit=50')!.resolve({
        deliveries: [{ id: 1, webhook_id: 5, ok: false, event: 'STALE_ALL', created_at: '2026-12-28' }],
      });
      await new Promise((r) => setTimeout(r, 15));
      const botText = collectText(botBody);
      assert.equal(botText.includes('FRESH_OK'), true);
      assert.equal(botText.includes('STALE_ALL'), false, 'stale webhook filter response must be ignored');
      assert.equal(typeof botCleanup, 'function');
      botCleanup!();

      // 3) ai-modals.js: semantic search rapid query ignores stale response
      const { openAiToolsModal } = await import('../frontend/modals/ai-modals.js');
      const aiBody = makeNode('div');
      let aiCleanup: (() => void) | null = null;
      const aiPending: Array<{ query: string; def: Deferred }> = [];
      await openAiToolsModal({
        api: (url: string, opts?: { body?: string }) => {
          if (url === '/ai/status') {
            return Promise.resolve({
              api_configured: true,
              is_admin: false,
              user_opt_in: true,
              policy: { enabled: true, semantic_search_enabled: true },
              supported_langs: [{ code: 'ru', label: 'русский' }],
            });
          }
          const query = JSON.parse(opts?.body || '{}').query;
          return new Promise((resolve, reject) => { aiPending.push({ query, def: { resolve, reject } }); });
        },
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(aiBody, (fn) => { aiCleanup = fn; }),
        showToast: () => {},
      });
      const aiSearchInp = aiBody.querySelectorAll('input').find((el) => el.getAttribute('aria-label') === 'Запрос для семантического поиска')!;
      const aiSearchBtn = aiBody.querySelectorAll('button').find((b) => b.textContent === 'Найти')!;
      aiSearchInp.value = 'old query';
      aiSearchBtn.click();
      aiSearchInp.value = 'new query';
      // Button is disabled while first request runs; trigger via Enter to simulate concurrent state or verify guard via direct re-render
      assert.equal(aiSearchBtn.disabled, true);
      // Close modal before resolving pending search
      assert.equal(typeof aiCleanup, 'function');
      aiCleanup!();
      aiPending[0].def.resolve({ results: [{ kind: 'wiki', id: 1, title: 'AFTER_CLOSE', score: 0.9, snippet: 'nope' }] });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(collectText(aiBody).includes('AFTER_CLOSE'), false, 'semantic search resolving after close must not mutate modal');

      // File size & SW invariants + E2E spec check
      for (const f of ['org-modals.js', 'bot-modals.js', 'ai-modals.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const e2eSrc = fs.readFileSync(path.join(path.dirname(FRONTEND_DIR), 'tests', 'e2e', 'krug.e2e.spec.ts'), 'utf8');
      for (const needle of ['Mobile 390x844', '#passRulesBtn', '#langBtn', '#helpBtn', '#searchResultCount', '#uploadCancelBtn']) {
        assert.ok(e2eSrc.includes(needle), `krug.e2e.spec.ts must cover ${needle}`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 19: error/close guards in notif, scheduled, E2EE, and forward/invite/poll modals', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    (globalThis as { document?: unknown }).document = doc;
    try {
      // 1) notif-modal.js: load failure shows toast; closing before mark-all-read resolves does NOT call closeModal
      const { openNotificationsModal } = await import('../frontend/modals/notif-modal.js');
      const toasts: string[] = [];
      await openNotificationsModal({
        loadNotifications: async () => { throw new Error('notif down'); },
        api: async () => ({}),
        formatTime: () => '10:00',
        openModal: () => { throw new Error('should not open'); },
        closeModal: () => {},
        showToast: (m: string) => toasts.push(m),
        onJumpToMessage: async () => {},
      });
      assert.equal(toasts[0], 'notif down');

      let notifCloseCount = 0;
      let notifCleanup: (() => void) | null = null;
      let resolveMark!: () => void;
      const notifBody = makeNode('div');
      await openNotificationsModal({
        loadNotifications: async () => [{ id: 1, type: 'mention', text: '@you', is_read: false, created_at: '2026-12-28' }],
        api: () => new Promise<void>((resolve) => { resolveMark = resolve; }),
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(notifBody, (fn) => { notifCleanup = fn; }),
        closeModal: () => { notifCloseCount += 1; },
        showToast: () => {},
        onJumpToMessage: async () => {},
      });
      notifBody.querySelectorAll('button').find((b) => b.textContent === 'Прочитать все')!.click();
      notifCleanup!();
      resolveMark();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(notifCloseCount, 0, 'closed notif modal must not close a newly opened modal');

      // 2) scheduled-modals.js: closing before send-now resolves must NOT call closeModal
      const { openScheduledMessagesModal } = await import('../frontend/modals/scheduled-modals.js');
      let schedCloseCount = 0;
      let schedCleanup: (() => void) | null = null;
      let resolveSendNow!: (v: unknown) => void;
      const schedBody = makeNode('div');
      await openScheduledMessagesModal({
        currentChatId: 5,
        getDraftText: () => '',
        clearDraftText: () => {},
        api: (url: string) => {
          if (url.endsWith('/send-now')) return new Promise((resolve) => { resolveSendNow = resolve; });
          return Promise.resolve({ scheduled: [{ id: 9, body: 'Later', send_at: '2026-12-30T10:00:00Z' }] });
        },
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(schedBody, (fn) => { schedCleanup = fn; }),
        closeModal: () => { schedCloseCount += 1; },
        showToast: () => {},
        onSentNow: () => {},
      });
      schedBody.querySelectorAll('button').find((b) => b.textContent === 'Отправить сейчас')!.click();
      schedCleanup!();
      resolveSendNow({ id: 99, body: 'Later' });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(schedCloseCount, 0, 'closed scheduled modal must not call closeModal later');

      // 3) e2ee-modals.js: closing before enable resolves must NOT call closeModal or reopen
      const { openE2eeModal } = await import('../frontend/modals/e2ee-modals.js');
      let e2eeCloseCount = 0;
      let e2eeOpenCount = 0;
      let e2eeCleanup: (() => void) | null = null;
      let resolveEnable!: () => void;
      const e2eeBody = makeNode('div');
      await openE2eeModal({
        currentChatId: 3,
        currentUser: null,
        api: (url: string) => {
          if (url.endsWith('/enable')) return new Promise<void>((resolve) => { resolveEnable = resolve; });
          return Promise.resolve({ e2ee_enabled: false });
        },
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) => {
          e2eeOpenCount += 1;
          render(e2eeBody, (fn) => { e2eeCleanup = fn; });
        },
        closeModal: () => { e2eeCloseCount += 1; },
        showToast: () => {},
      });
      e2eeBody.querySelectorAll('button').find((b) => b.textContent === 'Включить E2EE для этого чата')!.click();
      e2eeCleanup!();
      resolveEnable();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(e2eeCloseCount, 0, 'closed E2EE modal must not close another modal');
      assert.equal(e2eeOpenCount, 1, 'closed E2EE modal must not reopen itself');

      // 4) chat-actions.js: forward modal prevents accidental double-forward to two targets
      const { openForwardMessageModal } = await import('../frontend/modals/chat-actions.js');
      const fwdBody = makeNode('div');
      let fwdCalls = 0;
      let resolveFwd!: () => void;
      openForwardMessageModal({
        message: { id: 12, body: 'Hello' },
        messageIds: null,
        chats: [
          { chat: { id: 1, title: 'Chat A', kind: 'group' } },
          { chat: { id: 2, title: 'Chat B', kind: 'group' } },
        ],
        currentChatId: 1,
        api: () => {
          fwdCalls += 1;
          return new Promise<void>((resolve) => { resolveFwd = resolve; });
        },
        fetchAvatarUrl: async () => null,
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(fwdBody, () => {}),
        closeModal: () => {},
        showToast: () => {},
        onForwarded: () => {},
      });
      const fwdBtns = fwdBody.querySelectorAll('.forward-chat-btn');
      fwdBtns[0].click();
      fwdBtns[1].click();
      assert.equal(fwdCalls, 1, 'second target click during in-flight forward must be ignored');
      resolveFwd();
      await new Promise((r) => setTimeout(r, 15));

      for (const f of ['notif-modal.js', 'scheduled-modals.js', 'e2ee-modals.js', 'chat-actions.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      if (prevCrypto) Object.defineProperty(globalThis, 'crypto', prevCrypto);
    }
  });

  it('Stage 20: close/race guards in user, quick-switcher, and workspace modals complete full modal coverage', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
    const memStore = new Map<string, string>();
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => { memStore.set(k, v); },
      removeItem: (k: string) => { memStore.delete(k); },
    };
    type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
    const collectText = (n: FakeNode): string =>
      [n.textContent || '', ...n.children.map(collectText)].join(' ');
    try {
      // 1) user-modals.js: closing user profile before /chats/direct resolves must NOT call closeModal or onOpenDirectChat
      const { openUserProfileModal, openProfileModal } = await import('../frontend/modals/user-modals.js');
      let uClose = 0;
      let uOpened = 0;
      let uCleanup: (() => void) | null = null;
      let resolveDirect!: (v: unknown) => void;
      const uBody = makeNode('div');
      await openUserProfileModal({
        userId: 7,
        currentUser: { id: 1 },
        api: (url: string) => {
          if (url === '/users/7') return Promise.resolve({ id: 7, username: 'alex', display_name: 'Alex', role: 'member' });
          return new Promise((resolve) => { resolveDirect = resolve; });
        },
        fetchAvatarUrl: async () => null,
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(uBody, (fn) => { uCleanup = fn; }),
        closeModal: () => { uClose += 1; },
        showToast: () => {},
        onOpenDirectChat: async () => { uOpened += 1; },
      });
      uBody.querySelectorAll('button').find((b) => b.textContent === 'Написать сообщение')!.click();
      uCleanup!();
      resolveDirect({ id: 55 });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(uClose, 0, 'closed user profile must not call closeModal');
      assert.equal(uOpened, 0, 'closed user profile must not navigate to direct chat');

      // Closing profile modal while /auth/2fa/setup is pending must NOT open the TOTP modal
      let pOpenCount = 0;
      let pCleanup: (() => void) | null = null;
      let resolveSetup!: (v: unknown) => void;
      const pBody = makeNode('div');
      await openProfileModal({
        currentUser: { id: 1, username: 'me', role: 'member' },
        setCurrentUser: () => {},
        api: (url: string) => {
          if (url === '/auth/me') return Promise.resolve({ id: 1, username: 'me', role: 'member', two_factor_enabled: 0 });
          if (url === '/auth/sessions') return Promise.resolve({ sessions: [] });
          return new Promise((resolve) => { resolveSetup = resolve; });
        },
        fetchAvatarUrl: async () => null,
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) => {
          pOpenCount += 1;
          render(pBody, (fn) => { pCleanup = fn; });
        },
        closeModal: () => {},
        showToast: () => {},
        enableWebPush: async () => {},
        initSession: () => {},
        hasAndroidSettings: false,
        onAndroidSettings: () => {},
      });
      pBody.querySelectorAll('button').find((b) => b.textContent === 'Настроить 2FA')!.click();
      pCleanup!();
      resolveSetup({ secret: 'JBSWY3DPEHPK3PXP' });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(pOpenCount, 1, 'closed profile modal must not reopen TOTP setup modal');

      // 2) search-help.js: quick switcher direct chat click ignores resolution after close
      const { openQuickSwitcherModal } = await import('../frontend/modals/search-help.js');
      const sBody = makeNode('div');
      let sClose = 0;
      let sOpened = 0;
      let sCleanup: (() => void) | null = null;
      let resolveSearchDirect!: (v: unknown) => void;
      openQuickSwitcherModal({
        chats: [],
        currentUser: { id: 1 },
        api: (url: string) => {
          if (url.startsWith('/search?')) {
            return Promise.resolve({ chats: [], messages: [], users: [{ id: 9, username: 'kate', display_name: 'Kate' }] });
          }
          return new Promise((resolve) => { resolveSearchDirect = resolve; });
        },
        fetchAvatarUrl: async () => null,
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(sBody, (fn) => { sCleanup = fn; }),
        closeModal: () => { sClose += 1; },
        showToast: () => {},
        onSelectChat: () => {},
        onOpenDirectChat: async () => { sOpened += 1; },
      });
      const sInp = sBody.querySelector('input')!;
      sInp.value = 'kate';
      sInp.dispatch('input');
      await new Promise((r) => setTimeout(r, 230));
      const userBtn = sBody.querySelectorAll('button').find((b) => collectText(b).includes('Kate'))!;
      userBtn.click();
      sCleanup!();
      resolveSearchDirect({ id: 77 });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(sClose, 0, 'closed quick switcher must not call closeModal');
      assert.equal(sOpened, 0, 'closed quick switcher must not open direct chat');

      // 3) workspace-modals.js: stale detail response ignored & onCleanup clears state.activeWorkspaceModal
      const { openWorkspacesModal } = await import('../frontend/modals/workspace-modals.js');
      const wBody = makeNode('div');
      const wsState: { workspaces: unknown[]; activeWorkspaceId: number | null; chats: unknown[]; currentUser: { id: number; role: string }; activeWorkspaceModal?: unknown } = {
        workspaces: [],
        activeWorkspaceId: null,
        chats: [],
        currentUser: { id: 1, role: 'member' },
      };
      let wCleanup: (() => void) | null = null;
      const wPending = new Map<string, Deferred>();
      await openWorkspacesModal({
        state: wsState,
        api: (url: string) => {
          if (url === '/workspaces') {
            return Promise.resolve({
              workspaces: [
                { id: 1, name: 'Space A', chat_count: 0, member_count: 1 },
                { id: 2, name: 'Space B', chat_count: 0, member_count: 1 },
              ],
            });
          }
          return new Promise((resolve, reject) => { wPending.set(url, { resolve, reject }); });
        },
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(wBody, (fn) => { wCleanup = fn; }),
        showToast: () => {},
        onSelectWorkspace: () => {},
        onWorkspacesChanged: () => {},
        onOpenWorkspaceMedia: () => {},
        onOpenWorkspaceWiki: () => {},
      });
      assert.ok(wsState.activeWorkspaceModal, 'activeWorkspaceModal should be registered');
      const manageBtns = wBody.querySelectorAll('.ws-card-manage-btn');
      manageBtns[0].click();
      manageBtns[1].click();
      wPending.get('/workspaces/2')!.resolve({ workspace: { id: 2, name: 'FRESH_SPACE_B', my_role: 'member', chats: [], members: [] } });
      await new Promise((r) => setTimeout(r, 15));
      wPending.get('/workspaces/1')!.resolve({ workspace: { id: 1, name: 'STALE_SPACE_A', my_role: 'member', chats: [], members: [] } });
      await new Promise((r) => setTimeout(r, 15));
      const wText = collectText(wBody);
      assert.equal(wText.includes('FRESH_SPACE_B'), true);
      assert.equal(wText.includes('STALE_SPACE_A'), false, 'stale workspace detail must not overwrite fresh workspace');
      assert.equal(typeof wCleanup, 'function');
      wCleanup!();
      assert.equal(wsState.activeWorkspaceModal, null, 'onCleanup must clear activeWorkspaceModal');

      for (const f of ['user-modals.js', 'search-help.js', 'workspace-modals.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, 'modals', f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  });

  it('Stage 21: feed.js cross-chat race guards (markRead, loadSeq, jumpToChatMessage) and polls.js double-vote lock', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      ...doc,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
    };
    type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
    try {
      const { createFeedController } = await import('../frontend/feed.js');
      const messagesEl = makeNode('div');
      const pendingLoad: Deferred[] = [];
      let resolveMarkRead!: () => void;
      let renderChatsCalls = 0;

      const state = {
        currentChatId: 1,
        currentUser: { id: 1 },
        chats: [
          { chat: { id: 1, title: 'Chat 1' }, unread_count: 3 },
          { chat: { id: 2, title: 'Chat 2' }, unread_count: 5 },
        ],
        loadedMessages: [] as Array<{ id: number; chat_id: number; body: string; sender_id: number; created_at: string }>,
        windowEnd: null as number | null,
        hasMoreOlder: false,
        oldestLoadedId: null as number | null,
        isSearchView: false,
        firstUnreadMsgId: null as number | null,
        chatLastReadAt: null as string | null,
        unreadWhileScrolled: 0,
        selectionMode: false,
        selectedMsgIds: new Set<number>(),
        renderMetrics: { messagesMs: 0 },
      };

      const feed = createFeedController({
        state,
        dom: { messagesEl },
        api: (url: string) => {
          if (url.endsWith('/messages/read')) {
            return new Promise<void>((resolve) => { resolveMarkRead = resolve; });
          }
          return new Promise((resolve, reject) => { pendingLoad.push({ resolve, reject }); });
        },
        fetchAvatarUrl: async () => null,
        buildMessageElement: (m: { id: number; body: string }) => {
          const el = makeNode('div');
          el.className = 'msg-row';
          el.textContent = m.body;
          return el;
        },
        actions: {
          renderChatList: () => { renderChatsCalls += 1; },
          loadChats: () => {},
          selectChat: async (id: number) => { state.currentChatId = id; },
        },
        openModal: () => {},
        closeModal: () => {},
        showToast: () => {},
      });

      // 1) markRead must clear unread_count for Chat 1 (where markRead started), NOT Chat 2
      const markPromise = feed.markRead([10]);
      state.currentChatId = 2;
      resolveMarkRead();
      await markPromise;
      assert.equal(state.chats[0].unread_count, 0, 'Chat 1 unread count must be cleared');
      assert.equal(state.chats[1].unread_count, 5, 'Chat 2 unread count must stay untouched');
      assert.equal(renderChatsCalls, 1);

      // 2) loadMessages: slow first response for the SAME chat must NOT overwrite fast second response
      state.currentChatId = 1;
      const p1 = feed.loadMessages(1);
      const p2 = feed.loadMessages(1);
      pendingLoad[1].resolve([{ id: 20, chat_id: 1, body: 'FRESH_MSG', sender_id: 1, created_at: '2026-12-29T10:00:00Z' }]);
      await p2;
      assert.equal(state.loadedMessages.map((m) => m.body).join(','), 'FRESH_MSG');
      pendingLoad[0].resolve([{ id: 10, chat_id: 1, body: 'STALE_MSG', sender_id: 1, created_at: '2026-12-29T09:00:00Z' }]);
      await p1;
      assert.equal(state.loadedMessages.map((m) => m.body).join(','), 'FRESH_MSG', 'stale loadMessages response must be ignored');

      // 3) jumpToChatMessage: switching away while history loads must NOT pollute new chat
      state.loadedMessages = [];
      const jumpPromise = feed.jumpToChatMessage(1, 50);
      state.currentChatId = 2;
      pendingLoad[2].resolve([{ id: 50, chat_id: 1, body: 'OLD_CHAT1', sender_id: 1, created_at: '2026-12-29T08:00:00Z' }]);
      await jumpPromise;
      assert.equal(state.loadedMessages.length, 0, 'stale jump history must not merge into Chat 2');

      // 4) polls.js: clicking Option A locks sibling Option B to prevent double-vote race
      const { createPollCardRenderer } = await import('../frontend/polls.js');
      let voteCalls = 0;
      let resolveVote!: (v: unknown) => void;
      const renderPoll = createPollCardRenderer({
        api: () => {
          voteCalls += 1;
          return new Promise((resolve) => { resolveVote = resolve; });
        },
        getCurrentChatId: () => 1,
        getCurrentUser: () => ({ id: 1 }),
        getCurrentChatInfo: () => ({ my_role: 'member' }),
        showToast: () => {},
      });
      const pollCard = renderPoll({
        poll: {
          id: 7,
          question: 'Pick one',
          allows_multiple: false,
          is_closed: false,
          my_option_ids: [],
          total_votes: 0,
          total_voters: 0,
          options: [{ id: 1, text: 'A', votes: 0 }, { id: 2, text: 'B', votes: 0 }],
        },
      });
      const optBtns = pollCard.querySelectorAll('.poll-option-btn');
      optBtns[0].click();
      assert.equal(optBtns[0].disabled, true);
      assert.equal(optBtns[1].disabled, true, 'sibling option button must disable while vote is in flight');
      optBtns[1].click();
      assert.equal(voteCalls, 1, 'second click while voting must not fire a duplicate POST /vote');
      resolveVote({ poll: { id: 7, question: 'Pick one', allows_multiple: false, is_closed: false, my_option_ids: [1], total_votes: 1, total_voters: 1, options: [{ id: 1, text: 'A', votes: 1 }, { id: 2, text: 'B', votes: 0 }] } });
      await new Promise((r) => setTimeout(r, 15));

      for (const f of ['feed.js', 'polls.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 22: chat-header, message-item, voice, and chat-info-rail async race and cleanup guards', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const prevMR = Object.getOwnPropertyDescriptor(globalThis, 'MediaRecorder');
    const prevAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
    const prevWin = (globalThis as { window?: unknown }).window;
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const prevMO = Object.getOwnPropertyDescriptor(globalThis, 'MutationObserver');
    const prevCreateUrl = URL.createObjectURL;
    type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
    const memStore = new Map<string, string>();
    (globalThis as { document?: unknown }).document = {
      ...doc,
      title: 'Круг',
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
    };
    (globalThis as { window?: unknown }).window = { innerWidth: 1280, location: { href: 'http://localhost/' }, history: { replaceState: () => {} } };
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => { memStore.set(k, String(v)); },
      removeItem: (k: string) => { memStore.delete(k); },
    };
    try {
      // 1) chat-header.js: loadChatsSeq drops stale list & selectChat catch ignores stale chatId
      const { createChatController } = await import('../frontend/chat-header.js');
      const chatPending = new Map<string, Deferred[]>();
      const pushChatApi = (url: string) =>
        new Promise((resolve, reject) => {
          const arr = chatPending.get(url) || [];
          arr.push({ resolve, reject });
          chatPending.set(url, arr);
        });
      const loadedMsgsFor: number[] = [];
      const hdrState = {
        currentUser: { id: 1, role: 'member' },
        currentChatId: 1 as number | null,
        currentChatInfo: { id: 1, kind: 'group', members: [] } as { id: number; kind: string; members: unknown[]; muted?: boolean } | null,
        chats: [] as Array<{ chat: { id: number; title: string } }>,
        showArchived: 0,
        activeFolder: 'all',
        loadedMessages: [],
        pinnedList: [],
        activePinnedIdx: 0,
        selectedMsgIds: new Set<number>(),
        selectionMode: false,
        chatLastReadAt: null as string | null,
        thumbUrlCache: new Map<string, string>(),
      };
      const chatSearchInput = makeNode('input');
      const hdrDom = {
        folderTabButtons: [],
        chatSearchInput,
        chatlistEl: makeNode('div'),
        mainEl: makeNode('main'),
        appEl: makeNode('div'),
        mobileBackBtn: makeNode('button'),
        chatHeaderTitle: makeNode('div'),
        chatHeaderMeta: makeNode('div'),
        chatHeaderAvatar: makeNode('div'),
        chatHeaderLeft: makeNode('div'),
        msgInput: makeNode('textarea'),
        pinnedBanner: makeNode('div'),
        pinnedJumpBtn: makeNode('button'),
        unpinBtn: makeNode('button'),
        notifCountEl: makeNode('span'),
        muteChatBtn: makeNode('button'),
        pinChatBtn: makeNode('button'),
        searchToggleBtn: makeNode('button'),
        searchPanel: makeNode('div'),
        searchInput: makeNode('input'),
        searchCloseBtn: makeNode('button'),
        membersBtn: makeNode('button'),
        chatSettingsBtn: makeNode('button'),
        newChatBtn: makeNode('button'),
        notifBtn: makeNode('button'),
      };
      const chatCtrl = createChatController({
        state: hdrState,
        dom: hdrDom,
        api: pushChatApi,
        media: { fetchAvatarUrl: async () => null, fetchFileBlob: async () => new Blob() },
        formatTime: () => '12:00',
        localizeChatKind: (k: string) => k,
        actions: {
          renderChatList: () => {},
          syncSelectionUi: () => {},
          closeEmojiPicker: () => {},
          hideMentionPopup: () => {},
          autoResizeComposer: () => {},
          updateComposerWriteAccess: () => {},
          loadMessages: async (id: number) => { loadedMsgsFor.push(id); },
          renderMessageWindow: () => {},
          jumpToChatMessage: async () => {},
          openLightbox: () => {},
          setSelectionMode: () => {},
          renderEmptyState: () => {},
        },
        openModal: () => {},
        closeModal: () => {},
        showToast: () => {},
      });
      chatSearchInput.value = 'a';
      const lc1 = chatCtrl.loadChats();
      chatSearchInput.value = 'b';
      const lc2 = chatCtrl.loadChats();
      chatPending.get('/chats/?archived=0&q=b')![0].resolve({ items: [{ chat: { id: 2, title: 'FRESH_CHAT' } }] });
      await lc2;
      chatPending.get('/chats/?archived=0&q=a')![0].resolve({ items: [{ chat: { id: 1, title: 'STALE_CHAT' } }] });
      await lc1;
      assert.equal(hdrState.chats.map((c) => c.chat.title).join(','), 'FRESH_CHAT', 'stale loadChats response must be dropped');

      const sc1 = chatCtrl.selectChat(10);
      hdrState.currentChatId = 20;
      hdrState.currentChatInfo = { id: 20, kind: 'group', members: [] };
      chatPending.get('/chats/10')![0].reject(new Error('network error'));
      await sc1;
      assert.equal(hdrState.currentChatInfo?.id, 20, 'rejected stale selectChat must not wipe new chatInfo');
      assert.deepEqual(loadedMsgsFor, [], 'rejected stale selectChat must not trigger loadMessages for old chat');

      // 2) message-item.js: edit modal onCleanup/closed guard & cross-chat reload guard
      const { createMessageItemBuilder } = await import('../frontend/message-item.js');
      let resolvePut!: (v: unknown) => void;
      let editCloseCalls = 0;
      let editReloadCalls = 0;
      let editCleanup: (() => void) | null = null;
      const editBody = makeNode('div');
      const msgState = {
        currentChatId: 1,
        currentUser: { id: 1, role: 'member' },
        currentChatInfo: { id: 1, my_role: 'member', members: [] },
        chats: [],
        selectionMode: false,
        selectedMsgIds: new Set<number>(),
        loadedMessages: [],
        thumbUrlCache: new Map<string, string>(),
      };
      const builder = createMessageItemBuilder({
        state: msgState,
        dom: { replyText: makeNode('span'), replyBanner: makeNode('div'), msgInput: makeNode('textarea') },
        api: (_url: string, opts?: { method?: string }) => {
          if (opts?.method === 'PUT') return new Promise((resolve) => { resolvePut = resolve; });
          return Promise.resolve({});
        },
        formatTime: () => '12:00',
        canWriteInCurrentChat: () => true,
        canPinInCurrentChat: () => false,
        media: { fetchAvatarUrl: async () => null, fetchFileBlob: async () => new Blob(), loadInlineImageThumbnail: () => {}, downloadOrPreviewFile: () => {} },
        actions: {
          loadMessages: () => { editReloadCalls += 1; },
          loadChats: () => {},
          syncSelectionUi: () => {},
          showUserProfile: () => {},
          openLightboxForMessage: () => {},
          setSelectionMode: () => {},
          applyPinnedState: () => {},
        },
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(editBody, (fn) => { editCleanup = fn; }),
        closeModal: () => { editCloseCalls += 1; },
        showToast: () => {},
      });
      const msgRow = builder.buildMessageElement({ id: 99, sender_id: 1, body: 'hi', created_at: '2026-12-29T10:00:00Z' });
      const editBtn = msgRow.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Редактировать')!;
      editBtn.click();
      editBody.querySelector('.msg-edit-save-btn')!.click();
      editCleanup!();
      msgState.currentChatId = 2;
      resolvePut({});
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(editCloseCalls, 0, 'closed edit modal must not call closeModal');
      assert.equal(editReloadCalls, 0, 'edit resolving after chat switch must not reload new chat');

      // 3) voice.js: cancel during getUserMedia stops tracks without starting MediaRecorder; detached player won't play
      let trackStopped = 0;
      let recorderConstructed = 0;
      let resolveMic!: (v: unknown) => void;
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { mediaDevices: { getUserMedia: () => new Promise((resolve) => { resolveMic = resolve; }) } },
      });
      Object.defineProperty(globalThis, 'MediaRecorder', {
        configurable: true,
        value: class FakeMR {
          static isTypeSupported() { return false; }
          constructor() { recorderConstructed += 1; }
        },
      });
      const { createVoiceRecorder, buildVoicePlayerElement } = await import('../frontend/voice.js');
      const rec = createVoiceRecorder({ onTick: () => {}, onFinish: () => {}, onCancel: () => {}, onError: () => {} });
      const startPromise = rec.start();
      rec.cancel();
      resolveMic({ getTracks: () => [{ stop: () => { trackStopped += 1; } }] });
      await startPromise;
      assert.equal(trackStopped, 1, 'mic tracks must stop if cancelled while getUserMedia is pending');
      assert.equal(recorderConstructed, 0, 'MediaRecorder must not start after cancel during getUserMedia');

      let playCalls = 0;
      let resolveBlob!: (v: Blob) => void;
      URL.createObjectURL = () => 'blob:fake-voice';
      Object.defineProperty(globalThis, 'Audio', {
        configurable: true,
        value: class FakeAudio {
          paused = true;
          ended = false;
          playbackRate = 1;
          duration = 5;
          currentTime = 0;
          preload = '';
          addEventListener() {}
          play() { playCalls += 1; return Promise.resolve(); }
          pause() { this.paused = true; }
        },
      });
      const vPlayer = buildVoicePlayerElement({
        file: { id: 501 },
        durationSec: 5,
        fetchFileBlob: () => new Promise<Blob>((resolve) => { resolveBlob = resolve; }),
        thumbUrlCache: new Map<string, string>(),
        showToast: () => {},
      }) as unknown as FakeNode & { isConnected?: boolean };
      vPlayer.isConnected = true;
      vPlayer.querySelector('.voice-play-btn')!.click();
      vPlayer.isConnected = false;
      resolveBlob(new Blob(['a']));
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(playCalls, 0, 'detached voice player must not start playing after blob loads');

      // 4) chat-info-rail.js: MutationObserver microtask batching & disconnected guard
      let observerCb: (() => void) | null = null;
      Object.defineProperty(globalThis, 'MutationObserver', {
        configurable: true,
        value: class FakeMO {
          constructor(cb: () => void) { observerCb = cb; }
          observe() {}
          disconnect() {}
        },
      });
      const railNodes = new Map<string, FakeNode & { isConnected?: boolean }>();
      const mkRailId = (tag: string, id: string) => {
        const n = makeNode(tag) as FakeNode & { isConnected?: boolean };
        n.id = id;
        n.isConnected = true;
        railNodes.set(id, n);
        return n;
      };
      const railEl = mkRailId('aside', 'chatInfoRail');
      mkRailId('main', 'main');
      const rTitle = mkRailId('div', 'chatHeaderTitle');
      rTitle.textContent = 'Init';
      mkRailId('div', 'chatHeaderMeta');
      const rInfoTitle = mkRailId('div', 'infoRailTitle');
      const railDoc = {
        ...doc,
        documentElement: makeNode('html'),
        getElementById: (id: string) => railNodes.get(id) ?? null,
        querySelectorAll: () => [],
        querySelector: () => null,
      };
      const { initChatInfoRail } = await import('../frontend/chat-info-rail.js');
      initChatInfoRail(railDoc as unknown as Document, { state: { chats: [], loadedMessages: [] } });
      assert.equal(rInfoTitle.textContent, 'Init');
      rTitle.textContent = 'Batched';
      observerCb!();
      observerCb!();
      assert.equal(rInfoTitle.textContent, 'Init', 'MutationObserver sync must be microtask-batched');
      await new Promise<void>((r) => queueMicrotask(r));
      assert.equal(rInfoTitle.textContent, 'Batched');
      railEl.isConnected = false;
      rTitle.textContent = 'AfterDetach';
      observerCb!();
      await new Promise<void>((r) => queueMicrotask(r));
      assert.equal(rInfoTitle.textContent, 'Batched', 'disconnected rail must skip queued syncRail');

      for (const f of ['chat-header.js', 'message-item.js', 'voice.js', 'chat-info-rail.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      URL.createObjectURL = prevCreateUrl;
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
      if (prevMR) Object.defineProperty(globalThis, 'MediaRecorder', prevMR);
      if (prevAudio) Object.defineProperty(globalThis, 'Audio', prevAudio);
      if (prevMO) Object.defineProperty(globalThis, 'MutationObserver', prevMO);
    }
  });

  it('Stage 23: calls.js joinSeq WebRTC lifecycle guards and composer.js cross-chat send/draft/offline/voiceUi guards', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const prevMR = Object.getOwnPropertyDescriptor(globalThis, 'MediaRecorder');
    const prevRTC = Object.getOwnPropertyDescriptor(globalThis, 'RTCPeerConnection');
    const prevWin = (globalThis as { window?: unknown }).window;
    const memStore = new Map<string, string>();
    (globalThis as { document?: unknown }).document = {
      ...doc,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
    };
    (globalThis as { window?: unknown }).window = { innerWidth: 1280, addEventListener: () => {}, removeEventListener: () => {} };
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => { memStore.set(k, String(v)); },
      removeItem: (k: string) => { memStore.delete(k); },
    };
    try {
      // 1) calls.js: leaving while acquireLocalMedia is pending stops tracks & skips call_join
      let stoppedTracks = 0;
      let resolveMedia!: (v: unknown) => void;
      const sentWs: Array<{ event: string; chat_id?: number }> = [];
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          onLine: true,
          mediaDevices: {
            getUserMedia: () => new Promise((resolve) => { resolveMedia = resolve; }),
          },
        },
      });
      let rtcConstructed = 0;
      Object.defineProperty(globalThis, 'RTCPeerConnection', {
        configurable: true,
        value: class FakeRTC {
          constructor() { rtcConstructed += 1; }
        },
      });
      let resolveCfg!: (v: unknown) => void;
      const { createCallController } = await import('../frontend/calls.js');
      const callState = {
        currentUser: { id: 1 },
        currentChatId: 10,
        chats: [{ chat: { id: 10, title: 'Call Chat' } }],
        activeCall: null as unknown,
        incomingCall: null as unknown,
      };
      const calls = createCallController({
        state: callState,
        dom: { callOverlay: makeNode('div'), incomingCallBanner: makeNode('div'), callBtn: makeNode('button') },
        api: () => new Promise((resolve) => { resolveCfg = resolve; }),
        realtime: { isWsOpen: () => true, sendWs: (m: { event: string; chat_id?: number }) => { sentWs.push(m); return true; } },
        showToast: () => {},
      });
      const joinP = calls.startOrJoinCall(10, 'audio');
      calls.leaveCall({ notifyServer: true });
      resolveMedia({
        getTracks: () => [{ stop: () => { stoppedTracks += 1; } }],
        getAudioTracks: () => [{ stop: () => { stoppedTracks += 1; } }],
        getVideoTracks: () => [],
      });
      await joinP;
      assert.equal(stoppedTracks > 0, true, 'tracks acquired after leaveCall must be stopped');
      assert.equal(sentWs.some((m) => m.event === 'call_join'), false, 'abandoned startOrJoinCall must not send call_join');

      // Leaving while /calls/config is pending in negotiateWithPeer must not construct RTCPeerConnection
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          onLine: true,
          mediaDevices: {
            getUserMedia: () => Promise.resolve({ getTracks: () => [], getAudioTracks: () => [], getVideoTracks: () => [] }),
          },
        },
      });
      await calls.startOrJoinCall(10, 'audio');
      calls.handleCallEvent({
        event: 'call_state',
        chat_id: 10,
        active: true,
        call_id: 99,
        participants: [{ user_id: 1 }, { user_id: 2 }],
      });
      calls.leaveCall({ notifyServer: false });
      resolveCfg({ ice_servers: [] });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(rtcConstructed, 0, 'RTCPeerConnection must not be constructed after leaveCall during config fetch');

      // 2) composer.js: cross-chat submit keeps draft in original chat & never appends into new chat
      const { createComposerController } = await import('../frontend/composer.js');
      const appended: unknown[] = [];
      const enqueued: Array<{ chatId: number; payload: { body: string } }> = [];
      const draftCalls: Array<{ chatId: number; text: string }> = [];
      const pendingPost: Array<{ resolve: (v: unknown) => void; reject: (e: unknown) => void }> = [];
      const compState = {
        currentUser: { id: 1 },
        currentChatId: 1,
        currentChatInfo: { id: 1, my_role: 'member', members: [] },
        replyToMsg: null,
        mentionMatches: [],
        mentionState: null,
        mentionSelectedIdx: 0,
        lastTypingSentAt: 0,
        lastTypingActivity: '',
        realtimeTransport: 'ws',
      };
      const compDom = {
        msgInput: makeNode('textarea'),
        composerForm: makeNode('form'),
        replyBanner: makeNode('div'),
        replyText: makeNode('span'),
        cancelReplyBtn: makeNode('button'),
        attachBtn: makeNode('button'),
        fileInput: makeNode('input'),
        uploadProgressWrap: makeNode('div'),
        uploadProgressBar: makeNode('div'),
        uploadProgressLabel: makeNode('span'),
        uploadCancelBtn: makeNode('button'),
        voiceBtn: makeNode('button'),
        voiceRecordBar: makeNode('div'),
        voiceRecordTimer: makeNode('span'),
      };
      const composer = createComposerController({
        state: compState,
        dom: compDom,
        api: () => new Promise((resolve, reject) => { pendingPost.push({ resolve, reject }); }),
        getToken: () => 'tok',
        offline: { enqueue: (chatId: number, payload: { body: string }) => { enqueued.push({ chatId, payload }); } },
        realtime: { sendWs: () => true },
        canWriteInCurrentChat: () => true,
        actions: {
          appendMessage: (m: unknown) => { appended.push(m); },
          loadChats: () => {},
          renderChatList: () => {},
          scheduleDraftSync: (chatId: number, text: string) => { draftCalls.push({ chatId, text }); },
          clearDraftSync: () => {},
        },
        openModal: () => {},
        closeModal: () => {},
        showToast: () => {},
      });
      composer.bindEvents();

      // Case A: success after switching to Chat 2 must NOT append to Chat 2
      compDom.msgInput.value = 'to-chat-1';
      compDom.composerForm.dispatch('submit', { preventDefault: () => {} });
      compState.currentChatId = 2;
      compDom.msgInput.value = 'draft-in-chat-2';
      pendingPost[0].resolve({ id: 101, body: 'to-chat-1' });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(appended.length, 0, 'message resolved for Chat 1 must not append into Chat 2');

      // Case B: HTTP error after switching to Chat 2 restores draft to Chat 1, leaves Chat 2 input intact
      compState.currentChatId = 1;
      compDom.msgInput.value = 'fail-chat-1';
      compDom.composerForm.dispatch('submit', { preventDefault: () => {} });
      compState.currentChatId = 2;
      compDom.msgInput.value = 'keep-chat-2';
      pendingPost[1].reject(Object.assign(new Error('HTTP 500'), { status: 500 }));
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(compDom.msgInput.value, 'keep-chat-2', 'failed send for Chat 1 must not overwrite Chat 2 input');
      assert.deepEqual(draftCalls.at(-1), { chatId: 1, text: 'fail-chat-1' }, 'failed send draft must save to original chatId');

      // Case C: network error after switching to Chat 2 enqueues offline to Chat 1
      compState.currentChatId = 1;
      compDom.msgInput.value = 'offline-chat-1';
      compDom.composerForm.dispatch('submit', { preventDefault: () => {} });
      compState.currentChatId = 2;
      pendingPost[2].reject(new Error('network down'));
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(enqueued.length, 1);
      assert.equal(enqueued[0].chatId, 1, 'offline retry must enqueue to original chatId');

      // Case D: voiceBtn cancelled during getUserMedia must NOT flip UI to recording
      let resolveVoiceMic!: (v: unknown) => void;
      Object.defineProperty(globalThis, 'MediaRecorder', {
        configurable: true,
        value: class FakeMR { static isTypeSupported() { return false; } },
      });
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          onLine: true,
          mediaDevices: { getUserMedia: () => new Promise((resolve) => { resolveVoiceMic = resolve; }) },
        },
      });
      const voiceCancelBtn = makeNode('button');
      compDom.voiceBtn.classList.remove('recording');
      const vComp = createComposerController({
        state: { ...compState, currentChatId: 1 },
        dom: { ...compDom, voiceCancelBtn },
        api: async () => ({}),
        getToken: () => 'tok',
        offline: { enqueue: () => {} },
        realtime: { sendWs: () => true },
        canWriteInCurrentChat: () => true,
        actions: { appendMessage: () => {}, loadChats: () => {}, renderChatList: () => {} },
        openModal: () => {},
        closeModal: () => {},
        showToast: () => {},
      });
      vComp.bindEvents();
      compDom.voiceBtn.click();
      voiceCancelBtn.click();
      resolveVoiceMic({ getTracks: () => [{ stop: () => {} }] });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(compDom.voiceBtn.classList.contains('recording'), false, 'cancelled voice start must not show recording UI');

      for (const f of ['calls.js', 'composer.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
      if (prevMR) Object.defineProperty(globalThis, 'MediaRecorder', prevMR);
      if (prevRTC) Object.defineProperty(globalThis, 'RTCPeerConnection', prevRTC);
    }
  });

  it('Stage 24: realtime.js stale socket/SSE guards, offline.js account-switch flush safety, draft-sync.js userId guards, and typingBar null guard', async () => {
    const prevWS = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
    const prevES = Object.getOwnPropertyDescriptor(globalThis, 'EventSource');
    const prevLoc = Object.getOwnPropertyDescriptor(globalThis, 'location');
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    try {
      // 1) realtime.js: stale WS / ES callbacks after disconnect or reconnect are ignored
      const sockets: Array<{ onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: (e: { code: number }) => void; close: () => void; readyState: number }> = [];
      const sources: Array<{ onopen?: () => void; onmessage?: (e: { data: string }) => void; onerror?: () => void; close: () => void; readyState: number }> = [];
      class FakeWS {
        static OPEN = 1;
        readyState = 0;
        onopen?: () => void;
        onmessage?: (e: { data: string }) => void;
        onclose?: (e: { code: number }) => void;
        close() { this.readyState = 3; }
        constructor() { sockets.push(this); }
      }
      class FakeES {
        static CLOSED = 2;
        readyState = 0;
        onopen?: () => void;
        onmessage?: (e: { data: string }) => void;
        onerror?: () => void;
        close() { this.readyState = 2; }
        constructor() { sources.push(this); }
      }
      Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: FakeWS });
      Object.defineProperty(globalThis, 'EventSource', { configurable: true, value: FakeES });
      Object.defineProperty(globalThis, 'location', { configurable: true, value: { protocol: 'http:', host: 'localhost:3000' } });
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });

      const { createRealtimeClient } = await import('../frontend/realtime.js');
      const modes: string[] = [];
      const events: unknown[] = [];
      let connectedCalls = 0;
      const rt = createRealtimeClient({
        getToken: () => '',
        hasActiveSession: () => true,
        onStatusChange: (m: string) => { modes.push(m); },
        onEvent: (e: unknown) => { events.push(e); },
        onConnected: () => { connectedCalls += 1; },
        onReplayGap: () => {},
      });
      rt.connect();
      const firstSocket = sockets[0];
      rt.connect(); // supersedes firstSocket with sockets[1]
      firstSocket.onopen?.();
      firstSocket.onmessage?.({ data: JSON.stringify({ event: 'new_message', seq: 1 }) });
      firstSocket.onclose?.({ code: 1006 });
      assert.equal(connectedCalls, 0, 'stale WebSocket onopen must be ignored');
      assert.equal(events.length, 0, 'stale WebSocket onmessage must be ignored');
      assert.equal(modes.includes('ws'), false, 'stale WebSocket must not set mode to ws');

      rt.connectSse();
      const firstEs = sources[0];
      rt.disconnect();
      firstEs.onopen?.();
      firstEs.onmessage?.({ data: JSON.stringify({ event: 'new_message', seq: 2 }) });
      assert.equal(connectedCalls, 0, 'stale EventSource onopen must be ignored after disconnect');
      assert.equal(events.length, 0, 'stale EventSource onmessage must be ignored after disconnect');
      assert.equal(rt.getMode(), 'off');

      // 2) offline.js: flush stops on account switch, doesn't reload chats/toast for new user, refresh clears on logout
      const { createOfflineQueueController } = await import('../frontend/offline.js');
      let curUser: { id: number } | null = { id: 1 };
      let sendCalls = 0;
      let loadChatsCalls = 0;
      let toastCalls = 0;
      let resolveSend!: () => void;
      const removedByUser: Array<{ userId: number; ids: string[] }> = [];
      const storeData = new Map<number, Array<{ id: string; chatId: number; payload: { body: string } }>>([
        [1, [{ id: 'm1', chatId: 10, payload: { body: 'a' } }, { id: 'm2', chatId: 10, payload: { body: 'b' } }]],
        [2, [{ id: 'u2m1', chatId: 20, payload: { body: 'other' } }]],
      ]);
      const offlineCtrl = createOfflineQueueController({
        api: () => {
          sendCalls += 1;
          return new Promise<void>((resolve) => { resolveSend = resolve; });
        },
        queueStore: {
          read: (uid: number) => [...(storeData.get(uid) || [])],
          enqueue: () => [],
          remove: (uid: number, ids: string[]) => {
            removedByUser.push({ userId: uid, ids });
            const next = (storeData.get(uid) || []).filter((x) => !ids.includes(x.id));
            storeData.set(uid, next);
            return next;
          },
        },
        getCurrentUser: () => curUser,
        getCurrentChatId: () => 20,
        loadMessages: async () => {},
        loadChats: async () => { loadChatsCalls += 1; },
        showToast: () => { toastCalls += 1; },
        banner: null,
        navigatorRef: { onLine: true } as Navigator,
        windowRef: null,
      });
      const flushP = offlineCtrl.flush();
      curUser = { id: 2 };
      resolveSend();
      await flushP;
      assert.equal(sendCalls, 1, 'offline flush must stop after account switch instead of sending remaining user 1 messages');
      assert.equal(loadChatsCalls, 0, 'offline flush must not reload chats for switched user');
      assert.equal(toastCalls, 0, 'offline flush must not toast switched user');
      assert.deepEqual(removedByUser, [{ userId: 1, ids: ['m1'] }]);
      curUser = null;
      assert.equal(offlineCtrl.refresh(), 0, 'refresh on logout must clear in-memory queue');

      // 3) draft-sync.js: hydrateDrafts & debounced sync drop work after account switch
      const { createDraftSyncController } = await import('../frontend/draft-sync.js');
      const mem = new Map<string, string>();
      const storage = {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => { mem.set(k, v); },
        removeItem: (k: string) => { mem.delete(k); },
      };
      let draftApiCalls = 0;
      let resolveDrafts!: (v: unknown) => void;
      const dState = { currentUser: { id: 1 } as { id: number } | null, currentChatId: 5 };
      const msgInput = { value: 'keep-u2' };
      const draftCtrl = createDraftSyncController({
        state: dState,
        dom: { msgInput },
        api: (url: string) => {
          draftApiCalls += 1;
          if (url === '/chats/drafts') return new Promise((resolve) => { resolveDrafts = resolve; });
          return Promise.resolve({});
        },
        actions: { autoResizeComposer: () => {}, renderChatList: () => {} },
        storage,
        debounceMs: 20,
      });
      const hydP = draftCtrl.hydrateDrafts();
      draftCtrl.scheduleSync(5, 'u1-draft');
      dState.currentUser = { id: 2 };
      resolveDrafts({ drafts: [{ chat_id: 5, text: 'stale-u1', updated_at: new Date().toISOString() }] });
      await hydP;
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(msgInput.value, 'keep-u2', 'stale hydrateDrafts must not overwrite switched user composer');
      assert.equal(draftApiCalls, 1, 'debounced scheduleSync must not send PUT after account switch');

      // 4) realtime-events.js: missing dom.typingBar does not throw
      const { createRealtimeEventHandler } = await import('../frontend/realtime-events.js');
      const rtHandler = createRealtimeEventHandler({
        state: { currentChatId: 1, currentUser: { id: 1 }, typingTimer: null },
        dom: { typingBar: null },
        fetchAvatarUrl: async () => null,
        actions: {},
        showToast: () => {},
      });
      assert.doesNotThrow(() => {
        rtHandler.handleRealtimeEvent({ event: 'typing', chat_id: 1, user_id: 2, username: 'bob' });
      });

      for (const f of ['realtime.js', 'realtime-events.js', 'offline.js', 'draft-sync.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      if (prevWS) Object.defineProperty(globalThis, 'WebSocket', prevWS);
      if (prevES) Object.defineProperty(globalThis, 'EventSource', prevES);
      if (prevLoc) Object.defineProperty(globalThis, 'location', prevLoc);
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    }
  });

  it('Stage 25: auth-ui sessionSeq & E2EE key wipe on clearSession, ui.js closed preview & detached confirm guards, pwa.js prompt cleanup', async () => {
    const { doc, makeNode } = createFakeDom();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const memStore = new Map<string, string>();
    (globalThis as { document?: unknown }).document = {
      ...doc,
      title: 'Круг',
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
    };
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => { memStore.set(k, String(v)); },
      removeItem: (k: string) => { memStore.delete(k); },
    };
    try {
      // 1) auth-ui.js: clearSession wipes ephemeral E2EE device keys and cancels pending initSession
      const { setActiveDeviceKeys, getActiveDeviceKeys } = await import('../frontend/e2ee.js');
      const { createAuthController } = await import('../frontend/auth-ui.js');
      setActiveDeviceKeys(1, { key: 'secret-ephemeral' });
      assert.ok(getActiveDeviceKeys(1));

      let resolveSess!: (v: unknown) => void;
      const authState = {
        currentUser: null as { id: number; role: string } | null,
        currentChatId: null,
        currentChatInfo: null,
        chats: [],
        workspaces: [],
        activeWorkspaceId: null,
        selectedMsgIds: new Set<number>(),
        pendingInviteToken: null,
      };
      const authDom = {
        $: () => null,
        wsStatusEl: makeNode('div'),
        pinnedBanner: makeNode('div'),
        uploadProgressWrap: makeNode('div'),
        chatHeaderAvatar: makeNode('div'),
        chatHeaderTitle: makeNode('div'),
        chatHeaderMeta: makeNode('div'),
        appEl: makeNode('div'),
        mainEl: makeNode('main'),
        mobileBackBtn: makeNode('button'),
        authSection: makeNode('section'),
        logoutBtn: makeNode('button'),
        adminBtn: makeNode('button'),
        chatlistEl: makeNode('div'),
        messagesEl: makeNode('div'),
        themeBtn: makeNode('button'),
      };
      const authCtrl = createAuthController({
        state: authState,
        dom: authDom,
        api: () => new Promise((resolve) => { resolveSess = resolve; }),
        offline: { refresh: () => {}, hasQueuedMessages: () => false, flush: async () => {} },
        realtime: { disconnect: () => {}, connect: () => {}, getMode: () => 'off', reconnectNow: () => {} },
        media: { clearThumbCache: () => {} },
        actions: {
          syncSelectionUi: () => {},
          closeEmojiPicker: () => {},
          syncSidebarTabs: () => {},
          updateComposerWriteAccess: () => {},
          updateScrollBottomButton: () => {},
          loadChats: async () => {},
          loadNotifications: async () => {},
          renderEmptyState: () => {},
        },
        closeModal: () => {},
        showToast: () => {},
        onSyncTheme: () => {},
        onSyncToken: () => {},
      });
      const sessP = authCtrl.initSession();
      authCtrl.clearSession();
      assert.equal(getActiveDeviceKeys(1), null, 'clearSession must wipe ephemeral E2EE device keys');
      resolveSess({ authenticated: true, user: { id: 1, role: 'member' } });
      await sessP;
      assert.equal(authState.currentUser, null, 'stale initSession must not restore user after clearSession');

      // 2) ui.js: openMediaPreviewModal ignores blob.text() after onCleanup & wireInlineConfirm ignores detached reset
      const { openMediaPreviewModal, wireInlineConfirm } = await import('../frontend/ui.js');
      let resolveText!: (t: string) => void;
      let previewCleanup: (() => void) | null = null;
      const previewBody = makeNode('div');
      openMediaPreviewModal({
        file: { filename: 'note.txt' },
        blob: { text: () => new Promise<string>((resolve) => { resolveText = resolve; }) } as unknown as Blob,
        blobUrl: 'blob:test',
        previewKind: 'text',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(previewBody, (fn) => { previewCleanup = fn; }),
        onDownload: () => {},
      });
      const preEl = previewBody.querySelector('pre')!;
      assert.equal(preEl.textContent, 'Загрузка текста…');
      previewCleanup!();
      resolveText('LATE_TEXT');
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(preEl.textContent, 'Загрузка текста…', 'closed text preview modal must not update <pre>');

      const detBtn = makeNode('button') as FakeNode & { isConnected?: boolean };
      const { reset } = wireInlineConfirm(detBtn as unknown as HTMLButtonElement, 'Удалить', 'Точно?', async () => true);
      detBtn.textContent = 'Точно?';
      detBtn.isConnected = false;
      reset();
      assert.equal(detBtn.textContent, 'Точно?', 'wireInlineConfirm reset must skip detached button');

      // 3) pwa.js: throwing deferredInstallPrompt.prompt() still clears prompt and hides button
      const winListeners = new Map<string, (e?: unknown) => void>();
      (globalThis as { window?: unknown }).window = {
        addEventListener: (ev: string, fn: (e?: unknown) => void) => { winListeners.set(ev, fn); },
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: false },
      };
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { userAgent: 'Mozilla/5.0 Linux' },
      });
      const { initPwaInstall } = await import('../frontend/pwa.js');
      const installBtn = makeNode('button');
      initPwaInstall({
        installButton: installBtn,
        updateBanner: null,
        updateButton: null,
        dismissButton: null,
        openModal: () => {},
        showToast: () => {},
      });
      winListeners.get('beforeinstallprompt')?.({
        preventDefault: () => {},
        prompt: () => { throw new Error('prompt failed'); },
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      });
      assert.equal(installBtn.classList.contains('hidden'), false);
      installBtn.click();
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(installBtn.classList.contains('hidden'), true, 'throwing prompt() must still clear deferredInstallPrompt and hide button');

      for (const f of ['auth-ui.js', 'pwa.js', 'ui.js', 'e2ee.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    }
  });

  it('Stage 26: media cacheGen & detached img, ICE restart & closed-peer signal guards, and loadWorkspaces race guard', async () => {
    const prevFetch = globalThis.fetch;
    const prevCreateUrl = URL.createObjectURL;
    const prevRevokeUrl = URL.revokeObjectURL;
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;

    let createUrlCalls = 0;
    const createdUrls: string[] = [];
    URL.createObjectURL = () => {
      createUrlCalls += 1;
      const u = `blob:mock-${createUrlCalls}`;
      createdUrls.push(u);
      return u;
    };
    URL.revokeObjectURL = () => {};

    const makeEl = (tag: string) => {
      const kids: Array<{ className: string; textContent: string }> = [];
      return {
        tagName: tag.toUpperCase(),
        src: '',
        isConnected: true,
        style: { display: '' },
        parentElement: {
          querySelector: (sel: string) => (sel === '.msg-thumb-fallback' ? kids.find((k) => k.className.includes('msg-thumb-fallback')) || null : null),
          appendChild: (el: { className: string; textContent: string }) => { kids.push(el); },
        },
        _kids: kids,
      };
    };

    try {
      (globalThis as { document?: unknown }).document = {
        createElement: (tag: string) => ({ tagName: tag.toUpperCase(), className: '', textContent: '' }),
        getElementById: () => null,
      };

      const { createMediaTransport } = await import('../frontend/state.js');
      const mediaState = {
        thumbUrlCache: new Map<number, string>(),
        avatarBlobCache: new Map<string, string>(),
        avatarPending: new Map<string, Promise<string | null>>(),
      };
      const pendingFetches: Array<{ url: string; resolve: (v: unknown) => void; reject: (e: unknown) => void }> = [];
      globalThis.fetch = ((url: string) => new Promise((resolve, reject) => {
        pendingFetches.push({ url, resolve, reject });
      })) as unknown as typeof fetch;

      const media = createMediaTransport({
        state: mediaState,
        getAuthHeaders: () => ({}),
        getFilePreviewKind: () => 'image',
        openModal: () => {},
        triggerFileSave: () => {},
        showToast: () => {},
      });

      // 1) clearThumbCache() invalidates in-flight avatar fetch
      const avatarP = media.fetchAvatarUrl('/avatars/1');
      assert.equal(pendingFetches.length, 1);
      media.clearThumbCache();
      pendingFetches[0].resolve({ ok: true, blob: async () => new Blob(['a']) });
      const avatarRes = await avatarP;
      assert.equal(avatarRes, null, 'stale avatar fetch after clearThumbCache must resolve null');
      assert.equal(mediaState.avatarBlobCache.size, 0, 'stale avatar must not populate cache');
      assert.equal(createUrlCalls, 0, 'stale avatar must not allocate object URL');

      // 2) clearThumbCache() invalidates in-flight inline image thumbnail fetch
      const liveImg = makeEl('img');
      media.loadInlineImageThumbnail({ id: 7 }, liveImg as unknown as HTMLImageElement);
      assert.equal(pendingFetches.length, 2);
      media.clearThumbCache();
      pendingFetches[1].resolve({ ok: true, blob: async () => new Blob(['b']) });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(mediaState.thumbUrlCache.size, 0, 'stale thumbnail must not populate cache');
      assert.equal(liveImg.src, '', 'stale thumbnail must not mutate img.src');
      assert.equal(createUrlCalls, 0, 'stale thumbnail must not allocate object URL');

      // 3) detached imgEl skips fallback DOM mutation on error
      const detachedImg = makeEl('img');
      detachedImg.isConnected = false;
      media.loadInlineImageThumbnail({ id: 8 }, detachedImg as unknown as HTMLImageElement);
      assert.equal(pendingFetches.length, 3);
      pendingFetches[2].reject(new Error('network error'));
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(detachedImg.style.display, '', 'detached img style must not be mutated');
      assert.equal(detachedImg._kids.length, 0, 'detached img parent must not receive fallback');

      // 4) calls-quality.js: restartPeer aborts after ensureCallConfig when peer is gone or chat changed
      const { createIceResilienceController, processCallSignalMessage } = await import('../frontend/calls-quality.js');
      let resolveCfg!: (v: unknown) => void;
      let cfgStarted!: () => void;
      const cfgStartedP = new Promise<void>((r) => { cfgStarted = r; });
      let setCfgCalls = 0;
      let offerCalls = 0;
      const sentWs: unknown[] = [];
      let activeChatId: number | null = 10;
      const pc = {
        signalingState: 'stable',
        setConfiguration: () => { setCfgCalls += 1; },
        createOffer: async () => { offerCalls += 1; return { type: 'offer', sdp: 'v=0' }; },
        setLocalDescription: async () => {},
      };
      const peers = new Map<number, typeof pc>([[2, pc]]);
      const iceCtrl = createIceResilienceController({
        peers: peers as unknown as Map<number, RTCPeerConnection>,
        getActiveChatId: () => activeChatId,
        realtime: { isWsOpen: () => true, sendWs: (m: unknown) => { sentWs.push(m); } },
        isConfigExpired: () => true,
        ensureCallConfig: () => {
          cfgStarted();
          return new Promise((resolve) => { resolveCfg = resolve; });
        },
        onExhausted: () => {},
        onReconnecting: () => {},
      });
      iceCtrl.scheduleRestart(2, true);
      await cfgStartedP;
      activeChatId = 99;
      peers.delete(2);
      resolveCfg({ iceServers: [], iceTransportPolicy: 'all' });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(setCfgCalls, 0, 'stale restartPeer must not call setConfiguration');
      assert.equal(offerCalls, 0, 'stale restartPeer must not call createOffer');
      assert.equal(sentWs.length, 0, 'stale restartPeer must not send offer over WS');

      // 5) calls-quality.js: processCallSignalMessage aborts if peer closes during setRemoteDescription
      let answerCalls = 0;
      const closingPc = {
        signalingState: 'stable',
        setRemoteDescription: async () => { closingPc.signalingState = 'closed'; },
        createAnswer: async () => { answerCalls += 1; return { type: 'answer', sdp: 'v=0' }; },
        setLocalDescription: async () => {},
      };
      await processCallSignalMessage({
        msg: { from_user_id: 3, signal_type: 'offer', payload: { type: 'offer', sdp: 'v=0' } },
        chatId: 10,
        myUserId: 1,
        pendingIce: new Map(),
        createPeerConnection: async () => closingPc as unknown as RTCPeerConnection,
        flushPendingIce: async () => {},
        realtime: { sendWs: (m: unknown) => { sentWs.push(m); } },
      });
      assert.equal(answerCalls, 0, 'closed peer must not create answer');
      assert.equal(sentWs.length, 0, 'closed peer must not send answer over WS');

      // 6) app.js source guard + file line-count invariants
      const appSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'app.js'), 'utf8');
      assert.match(appSrc, /let wsLoadSeq = 0;/);
      assert.match(appSrc, /seq !== wsLoadSeq \|\| !state\.currentUser \|\| state\.currentUser\.id !== userId/);
      for (const f of ['state.js', 'calls-quality.js', 'bots.js', 'app.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      globalThis.fetch = prevFetch;
      URL.createObjectURL = prevCreateUrl;
      URL.revokeObjectURL = prevRevokeUrl;
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
    }
  });

  it('Stage 27: Workspace Media passes state.thumbUrlCache (not undefined media.thumbUrlCache), guards detached tiles, and cleans unused --me-bg + visual polish', async () => {
    const appSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'app.js'), 'utf8');
    assert.doesNotMatch(appSrc, /media\.thumbUrlCache/, 'app.js must never pass undefined media.thumbUrlCache');
    const wsMediaMatches = appSrc.match(/thumbUrlCache:\s*state\.thumbUrlCache/g) || [];
    assert.ok(wsMediaMatches.length >= 2, 'both openWorkspaceMediaModal callers must pass state.thumbUrlCache');

    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevCreateUrl = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:ws-tile';
    try {
      const { doc, makeNode } = createFakeDom();
      (globalThis as { document?: unknown }).document = doc;
      const { openWorkspaceMediaModal } = await import('../frontend/modals/media-modals.js');

      let resolveBlob!: (v: unknown) => void;
      const body = makeNode('div');
      await openWorkspaceMediaModal({
        workspaceId: 5,
        workspaceName: 'Ops',
        api: async () => ({
          counts: { media: 1, files: 0, voice: 0, links: 0 },
          items: [{ kind: 'media', message_id: 11, chat_id: 2, chat_title: 'General', file: { id: 42, filename: 'pic.png' } }],
        }),
        fetchFileBlob: () => new Promise((resolve) => { resolveBlob = resolve; }),
        thumbUrlCache: undefined,
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(body),
        closeModal: () => {},
        showToast: () => {},
        onOpenLightbox: () => {},
        onJumpToChatMessage: () => {},
      });
      const img = body.querySelector('img') as (FakeNode & { isConnected?: boolean; src?: string }) | null;
      assert.ok(img, 'media tile <img> must render even when thumbUrlCache is undefined');
      img!.isConnected = false;
      resolveBlob(new Blob(['img']));
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(img!.src || '', '', 'detached media tile <img> must not mutate src after modal close');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      URL.createObjectURL = prevCreateUrl;
    }

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.doesNotMatch(css, /--me-bg\s*:/, 'unused --me-bg CSS variable must be removed');
    assert.match(css, /\.msg\.me ::selection\s*\{/, 'outgoing bubble selection contrast rule must exist');
    assert.match(css, /\.chat-item\.active::before\s*\{/, 'active chat left accent indicator must exist');
    assert.match(css, /\.shared-media-tile:hover img\s*\{/, 'shared media tile hover feedback must exist');

    for (const f of ['app.js', 'modals/media-modals.js']) {
      const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
      assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
    }
    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
  });

  it('Stage 28: CI E2E fixes — registration preserves dark theme over backend light default and Test 1 pins ?lang=ru', async () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const memStore = new Map<string, string>();
    const themeMeta = { content: '#0c1220', setAttribute(k: string, v: string) { if (k === 'content') this.content = v; } };
    let currentTheme = 'dark';
    const docEl = {
      getAttribute: (k: string) => (k === 'data-theme' ? currentTheme : null),
      setAttribute: (k: string, v: string) => { if (k === 'data-theme') currentTheme = v; },
    };
    const { doc, makeNode } = createFakeDom();
    const uInput = Object.assign(makeNode('input'), { value: 'new_user' });
    const pInput = Object.assign(makeNode('input'), { value: 'StrongPass123!' });
    const totpInput = Object.assign(makeNode('input'), { value: '' });
    const loginBtn = makeNode('button');
    const regBtn = makeNode('button');
    const googleLoginBtn = makeNode('button');
    const logoutBtn = makeNode('button');
    const themeBtn = makeNode('button');
    const totpWrap = makeNode('div');
    const authErr = makeNode('div');
    const apiCalls: Array<{ path: string; method?: string; body?: string }> = [];

    (globalThis as { document?: unknown }).document = Object.assign(doc, {
      documentElement: docEl,
      querySelector: (sel: string) => (sel === 'meta[name="theme-color"]' ? themeMeta : null),
      querySelectorAll: () => [],
      getElementById: () => null,
    });
    (globalThis as { window?: unknown }).window = { location: { search: '' }, addEventListener: () => {} };
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => { memStore.set(k, String(v)); },
      removeItem: (k: string) => { memStore.delete(k); },
    };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });

    try {
      const { createAuthController } = await import('../frontend/auth-ui.js');
      const authState = {
        currentUser: null as { id: number; role: string; theme?: string } | null,
        currentChatId: null,
        currentChatInfo: null,
        chats: [],
        workspaces: [],
        activeWorkspaceId: null,
        selectedMsgIds: new Set<number>(),
        pendingInviteToken: null,
      };
      const authDom = {
        $: () => null,
        uInput,
        pInput,
        totpInput,
        totpWrap,
        authErr,
        loginBtn,
        regBtn,
        googleLoginBtn,
        logoutBtn,
        themeBtn,
        wsStatusEl: makeNode('div'),
        pinnedBanner: makeNode('div'),
        uploadProgressWrap: makeNode('div'),
        chatHeaderAvatar: makeNode('div'),
        chatHeaderTitle: makeNode('div'),
        chatHeaderMeta: makeNode('div'),
        appEl: makeNode('div'),
        mainEl: makeNode('main'),
        mobileBackBtn: makeNode('button'),
        authSection: makeNode('section'),
        adminBtn: makeNode('button'),
        chatlistEl: makeNode('div'),
        messagesEl: makeNode('div'),
      };
      const authCtrl = createAuthController({
        state: authState,
        dom: authDom,
        api: async (p: string, opts?: { method?: string; body?: string }) => {
          apiCalls.push({ path: p, method: opts?.method, body: opts?.body });
          if (p === '/auth/register') return { ok: true };
          if (p === '/auth/login') return { token: 'tok_new' };
          if (p === '/users/me/theme') return { ok: true };
          if (p === '/auth/session') return { authenticated: true, user: { id: 9, role: 'member', theme: 'light' } };
          return {};
        },
        offline: { refresh: () => {}, hasQueuedMessages: () => false, flush: async () => {} },
        realtime: { disconnect: () => {}, connect: () => {}, getMode: () => 'off', reconnectNow: () => {} },
        media: { clearThumbCache: () => {} },
        actions: {
          syncSelectionUi: () => {},
          closeEmojiPicker: () => {},
          syncSidebarTabs: () => {},
          updateComposerWriteAccess: () => {},
          updateScrollBottomButton: () => {},
          loadChats: async () => {},
          loadNotifications: async () => {},
          renderEmptyState: () => {},
        },
        closeModal: () => {},
        showToast: () => {},
        onSyncTheme: () => {},
        onSyncToken: () => {},
      });
      authCtrl.bindEvents();
      regBtn.click();
      await new Promise((r) => setTimeout(r, 25));

      assert.equal(currentTheme, 'dark', 'signup must keep pre-auth dark theme despite backend light default');
      assert.equal(authState.currentUser?.theme, 'dark', 'currentUser.theme must stay synced to dark');
      assert.equal(memStore.get('krug_theme'), 'dark');
      const themePut = apiCalls.find((c) => c.path === '/users/me/theme' && c.method === 'PUT');
      assert.ok(themePut, 'signup must persist pre-auth theme via PUT /users/me/theme');
      assert.deepEqual(JSON.parse(themePut!.body || '{}'), { theme: 'dark' });

      const e2eSrc = fs.readFileSync(path.resolve(FRONTEND_DIR, '..', 'tests', 'e2e', 'krug.e2e.spec.ts'), 'utf8');
      const firstGoto = e2eSrc.match(/await page\.goto\('([^']+)'\)/);
      assert.equal(firstGoto?.[1], '/?lang=ru', 'E2E Test 1 must pin ?lang=ru for en-US/UTC CI runners');

      const authLines = fs.readFileSync(path.join(FRONTEND_DIR, 'auth-ui.js'), 'utf8').trimEnd().split('\n').length;
      assert.ok(authLines <= 580, `auth-ui.js must stay <= 580 lines (${authLines})`);
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    }
  });

  it('Stage 29: org-modals mutation handlers ignore stale resolutions after navigating back to list (per GPT review)', async () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    const { doc, makeNode } = createFakeDom();
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openOrganizationsModal } = await import('../frontend/modals/org-modals.js');
      const toasts: string[] = [];
      let resolveRetention!: (v: unknown) => void;
      let retentionStarted!: () => void;
      const retentionStartedP = new Promise<void>((r) => { retentionStarted = r; });

      const body = makeNode('div');
      await openOrganizationsModal({
        api: async (p: string, opts?: { method?: string }) => {
          if (p === '/orgs' && !opts?.method) {
            return {
              organizations: [{ id: 1, name: 'Acme', slug: 'acme', my_role: 'owner', owner_id: 1, storage_quota_mb: 100, retention_days: 30, quota: { used_bytes: 0, used_percent: 0 } }],
            };
          }
          if (p === '/orgs/1') {
            return {
              organization: { id: 1, name: 'Acme', slug: 'acme', my_role: 'owner', owner_id: 1, storage_quota_mb: 100, retention_days: 30, quota: { used_bytes: 0, used_percent: 0 } },
              members: [{ user_id: 1, username: 'owner', role: 'owner' }],
              workspaces: [],
            };
          }
          if (p === '/workspaces') return { workspaces: [] };
          if (p.startsWith('/orgs/1/audit')) return { entries: [] };
          if (p === '/orgs/1/retention/apply') {
            retentionStarted();
            return new Promise((resolve) => { resolveRetention = resolve; });
          }
          return {};
        },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode) => void) => render(body),
        closeModal: () => {},
        showToast: (msg: string) => { toasts.push(msg); },
      });

      const openBtn = body.querySelectorAll('button').find((b) => (b.textContent || '').includes('Открыть'));
      assert.ok(openBtn, 'Open org button must exist');
      openBtn!.click();
      await new Promise((r) => setTimeout(r, 25));

      const retBtn = body.querySelectorAll('button').find((b) => (b.textContent || '').includes('Применить политику'));
      assert.ok(retBtn, 'Retention apply button must exist');
      retBtn!.click();
      await retentionStartedP;

      // Navigate back to list BEFORE retention/apply completes
      const backBtn = body.querySelectorAll('button').find((b) => (b.textContent || '').includes('← Список'));
      assert.ok(backBtn, 'Back to list button must exist');
      backBtn!.click();
      await new Promise((r) => setTimeout(r, 25));

      resolveRetention({ removed_messages: 4 });
      await new Promise((r) => setTimeout(r, 25));

      assert.equal(toasts.length, 0, 'stale retention completion after returning to list must not emit toast');
      assert.ok(
        body.querySelectorAll('button').some((b) => (b.textContent || '').includes('Открыть')),
        'stale retention completion must not reopen detail over org list'
      );

      const orgSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals/org-modals.js'), 'utf8');
      const guardCount = (orgSrc.match(/if \(closed \|\| seq !== detailSeq\) return/g) || []).length;
      assert.ok(guardCount >= 14, `expected >= 14 closed/detailSeq guards in org-modals.js, got ${guardCount}`);

      for (const f of ['modals/org-modals.js', 'i18n.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 30: admin, bot, webhook-delivery, and workspace modals ignore stale mutation completions after close or navigation', async () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    const { doc, makeNode } = createFakeDom();
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openAdminModal } = await import('../frontend/modals/admin-modals.js');
      const { openBotsCatalogModal, openWebhookDeliveriesModal } = await import('../frontend/modals/bot-modals.js');

      // 1) Admin modal: closing while block POST is pending must not toast, closeModal, or reopenAdmin
      const adminBody = makeNode('div');
      let adminCleanup: (() => void) | null = null;
      let adminClosed = 0;
      let adminReopened = 0;
      const adminToasts: string[] = [];
      let resolveBlock!: (v: unknown) => void;
      let blockStarted!: () => void;
      const blockStartedP = new Promise<void>((r) => { blockStarted = r; });
      await openAdminModal({
        currentUser: { id: 1, username: 'admin', role: 'admin' },
        renderMetrics: { messagesMs: 1.2 },
        api: async (p: string, opts?: { method?: string }) => {
          if (p === '/admin/stats') return { users_total: 2, users_online: 1, chats_total: 1, messages_total: 5, files_total: 0 };
          if (p === '/admin/users') return { items: [{ id: 2, username: 'bob', role: 'member', is_active: true }] };
          if (p === '/metrics') return { cache: { hit_rate_percent: 100, hits: 1, misses: 0 }, metrics: { counters: { requests_total: 1 }, memory_mb: { heap_used: 20 } } };
          if (p.startsWith('/admin/audit')) return { entries: [] };
          if (p === '/webhooks') return { webhooks: [] };
          if (p.startsWith('/admin/logs')) return { lines: [] };
          if (p.startsWith('/admin/sessions')) return { sessions: [] };
          if (p === '/admin/rbac') return { roles: [] };
          if (p === '/admin/users/2/block?block=1' && opts?.method === 'POST') {
            blockStarted();
            return new Promise((resolve) => { resolveBlock = resolve; });
          }
          return {};
        },
        getAuthHeaders: () => ({}),
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(adminBody, (fn) => { adminCleanup = fn; }),
        closeModal: () => { adminClosed += 1; },
        showToast: (m: string) => { adminToasts.push(m); },
        reopenAdmin: () => { adminReopened += 1; },
      });
      const blkBtn = adminBody.querySelectorAll('button').find((b) => b.textContent === 'Блок');
      assert.ok(blkBtn, 'Admin block button must exist');
      blkBtn!.click();
      blkBtn!.click();
      await blockStartedP;
      assert.ok(adminCleanup, 'Admin modal must register onCleanup');
      adminCleanup!();
      resolveBlock({ ok: true });
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(adminToasts.length, 0, 'closed admin modal must not toast after stale block POST');
      assert.equal(adminClosed, 0, 'closed admin modal must not call closeModal after stale block POST');
      assert.equal(adminReopened, 0, 'closed admin modal must not call reopenAdmin after stale block POST');

      // 2) Bots catalog: closing while POST /bots is pending must not closeModal or open token modal
      const botBody = makeNode('div');
      let botCleanup: (() => void) | null = null;
      let botClosed = 0;
      const openedTitles: string[] = [];
      let resolveCreateBot!: (v: unknown) => void;
      let createBotStarted!: () => void;
      const createBotStartedP = new Promise<void>((r) => { createBotStarted = r; });
      await openBotsCatalogModal({
        api: async (p: string, opts?: { method?: string }) => {
          if (p.startsWith('/bots') && !opts?.method) return { bots: [] };
          if (p === '/bots' && opts?.method === 'POST') {
            createBotStarted();
            return new Promise((resolve) => { resolveCreateBot = resolve; });
          }
          return {};
        },
        currentChatId: null,
        isAdmin: true,
        openModal: (title: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) => {
          openedTitles.push(title);
          render(botBody, (fn) => { botCleanup = fn; });
        },
        closeModal: () => { botClosed += 1; },
        showToast: () => {},
        onReopen: () => {},
      });
      const slugInput = botBody.querySelectorAll('input').find((i) => i.id === 'botSlugInput')!;
      const nameInput = botBody.querySelectorAll('input').find((i) => i.id === 'botNameInput')!;
      slugInput.value = 'test_bot';
      nameInput.value = 'Test Bot';
      const createBotBtn = botBody.querySelectorAll('button').find((b) => (b.textContent || '').includes('Создать бота'))!;
      createBotBtn.click();
      await createBotStartedP;
      assert.ok(botCleanup, 'Bots catalog modal must register onCleanup');
      botCleanup!();
      resolveCreateBot({ api_token: 'secret_tok' });
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(botClosed, 0, 'closed bots modal must not call closeModal after stale POST /bots');
      assert.deepEqual(openedTitles, ['Каталог ботов и slash-команды'], 'closed bots modal must not open token modal');

      // 3) Webhook deliveries: closing while retry POST is pending must not toast
      const whBody = makeNode('div');
      let whCleanup: (() => void) | null = null;
      const whToasts: string[] = [];
      let resolveRetry!: (v: unknown) => void;
      let retryStarted!: () => void;
      const retryStartedP = new Promise<void>((r) => { retryStarted = r; });
      await openWebhookDeliveriesModal({
        api: async (p: string, opts?: { method?: string }) => {
          if (p.startsWith('/webhooks/deliveries')) {
            return { deliveries: [{ id: 11, webhook_id: 3, event: 'new_message', ok: false, status_code: 500, can_retry: true, created_at: '2026-12-29T00:00:00Z' }] };
          }
          if (p === '/webhooks/3/deliveries/11/retry' && opts?.method === 'POST') {
            retryStarted();
            return new Promise((resolve) => { resolveRetry = resolve; });
          }
          return {};
        },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(whBody, (fn) => { whCleanup = fn; }),
        showToast: (m: string) => { whToasts.push(m); },
      });
      await new Promise((r) => setTimeout(r, 25));
      const retryBtn = whBody.querySelectorAll('button').find((b) => b.textContent === 'Повторить')!;
      retryBtn.click();
      await retryStartedP;
      assert.ok(whCleanup, 'Webhook deliveries modal must register onCleanup');
      whCleanup!();
      resolveRetry({ delivery: { ok: true } });
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(whToasts.length, 0, 'closed webhook deliveries modal must not toast after stale retry');

      const wsSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'modals/workspace-modals.js'), 'utf8');
      const wsGuards = (wsSrc.match(/if \(closed \|\| seq !== detailSeq\) return/g) || []).length;
      assert.ok(wsGuards >= 18, `expected >= 18 closed/detailSeq guards in workspace-modals.js, got ${wsGuards}`);

      for (const f of ['modals/admin-modals.js', 'modals/bot-modals.js', 'modals/workspace-modals.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 31: static shell assets bypass globalRateLimiter (fixes CI E2E 429 on Test 3) and clearSession keeps #passRulesPanel open on initial unauth check', async () => {
    const serverSrc = fs.readFileSync(path.resolve(FRONTEND_DIR, '..', 'server.ts'), 'utf8');
    assert.ok(serverSrc.includes('FRONTEND_STATIC_PATHS'), 'server.ts must build static shell allowlist');
    assert.ok(
      serverSrc.includes("(req.method === 'GET' || req.method === 'HEAD') && FRONTEND_STATIC_PATHS.has(req.path)"),
      'only GET/HEAD for verified static shell files may bypass globalRateLimiter'
    );

    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const { doc, makeNode } = createFakeDom();
    const passRulesBtn = makeNode('button');
    passRulesBtn.id = 'passRulesBtn';
    passRulesBtn.setAttribute('aria-expanded', 'true');
    const passRulesPanel = makeNode('div');
    passRulesPanel.id = 'passRulesPanel';
    const origGet = doc.getElementById.bind(doc);
    doc.getElementById = (id: string) => {
      if (id === 'passRulesBtn') return passRulesBtn;
      if (id === 'passRulesPanel') return passRulesPanel;
      return origGet(id);
    };
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    try {
      const { createAuthController } = await import('../frontend/auth-ui.js');
      const authState = { currentUser: null as null | { id: number }, selectedMsgIds: new Set<number>() };
      const authCtrl = createAuthController({
        state: authState,
        dom: {
          $: (id: string) => doc.getElementById(id),
          themeBtn: makeNode('button'),
          wsStatusEl: makeNode('div'),
          pinnedBanner: makeNode('div'),
          uploadProgressWrap: makeNode('div'),
          chatHeaderAvatar: makeNode('div'),
          chatHeaderTitle: makeNode('div'),
          chatHeaderMeta: makeNode('div'),
          appEl: makeNode('div'),
          mainEl: makeNode('main'),
          mobileBackBtn: makeNode('button'),
          authSection: makeNode('section'),
          logoutBtn: makeNode('button'),
          adminBtn: makeNode('button'),
          chatlistEl: makeNode('div'),
          messagesEl: makeNode('div'),
        },
        api: async () => ({ authenticated: false }),
        offline: { refresh: () => {}, hasQueuedMessages: () => false, flush: async () => {} },
        realtime: { disconnect: () => {}, connect: () => {}, getMode: () => 'off', reconnectNow: () => {} },
        media: { clearThumbCache: () => {} },
        actions: {
          syncSelectionUi: () => {},
          closeEmojiPicker: () => {},
          syncSidebarTabs: () => {},
          updateComposerWriteAccess: () => {},
          updateScrollBottomButton: () => {},
        },
        closeModal: () => {},
        showToast: () => {},
        onSyncTheme: () => {},
        onSyncToken: () => {},
      });

      // Unauthenticated initial /auth/session must NOT collapse #passRulesPanel
      await authCtrl.initSession();
      assert.equal(passRulesPanel.classList.contains('hidden'), false, 'initial unauth clearSession must keep #passRulesPanel open');
      assert.equal(passRulesBtn.getAttribute('aria-expanded'), 'true');

      // Explicit logout from an active session MUST reset #passRulesPanel
      authState.currentUser = { id: 1 };
      authCtrl.clearSession();
      assert.equal(passRulesPanel.classList.contains('hidden'), true, 'logout clearSession must hide #passRulesPanel');
      assert.equal(passRulesBtn.getAttribute('aria-expanded'), 'false');

      const authLines = fs.readFileSync(path.join(FRONTEND_DIR, 'auth-ui.js'), 'utf8').trimEnd().split('\n').length;
      assert.ok(authLines <= 580, `auth-ui.js must stay <= 580 lines (${authLines})`);
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    }
  });

  it('Stage 32: chat-manage (new chat, members, settings) and pinned messages modals ignore stale mutations after close', async () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    const { doc, makeNode } = createFakeDom();
    (globalThis as { document?: unknown }).document = doc;
    try {
      const { openNewChatModal, openChatSettingsModal } = await import('../frontend/modals/chat-manage.js');
      const { openPinnedMessagesModal } = await import('../frontend/modals/media-modals.js');

      // 1) openNewChatModal: close while POST /chats/ is pending -> no closeModal, no onCreated
      const ncBody = makeNode('div');
      let ncCleanup: (() => void) | null = null;
      let ncClosed = 0;
      let ncCreated = 0;
      let resolveCreate!: (v: unknown) => void;
      let createStarted!: () => void;
      const createStartedP = new Promise<void>((r) => { createStarted = r; });
      openNewChatModal({
        currentUser: { id: 1 },
        api: async (p: string, opts?: { method?: string }) => {
          if (p === '/users') return { users: [] };
          if (p === '/chats/' && opts?.method === 'POST') {
            createStarted();
            return new Promise((resolve) => { resolveCreate = resolve; });
          }
          return {};
        },
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(ncBody, (fn) => { ncCleanup = fn; }),
        closeModal: () => { ncClosed += 1; },
        onCreated: async () => { ncCreated += 1; },
      });
      await new Promise((r) => setTimeout(r, 20));
      const titleInp = ncBody.querySelectorAll('input')[0];
      titleInp.value = 'Race Chat';
      const createBtn = ncBody.querySelectorAll('button').find((b) => b.textContent === 'Создать')!;
      createBtn.click();
      await createStartedP;
      assert.ok(ncCleanup, 'openNewChatModal must register onCleanup');
      ncCleanup!();
      resolveCreate({ id: 42 });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(ncClosed, 0, 'closed new-chat modal must not call closeModal');
      assert.equal(ncCreated, 0, 'closed new-chat modal must not call onCreated');

      // 2) openChatSettingsModal: close while PUT /chats/:id is pending -> no closeModal, no onSaved
      const csBody = makeNode('div');
      let csCleanup: (() => void) | null = null;
      let csClosed = 0;
      let csSaved = 0;
      let resolveSave!: (v: unknown) => void;
      let saveStarted!: () => void;
      const saveStartedP = new Promise<void>((r) => { saveStarted = r; });
      openChatSettingsModal({
        currentChatId: 7,
        currentChatInfo: { kind: 'group', title: 'Old', topic: '', my_role: 'owner' },
        currentUser: { id: 1, role: 'member' },
        api: async (p: string, opts?: { method?: string }) => {
          if (p === '/chats/7' && opts?.method === 'PUT') {
            saveStarted();
            return new Promise((resolve) => { resolveSave = resolve; });
          }
          return {};
        },
        fetchAvatarUrl: async () => '',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(csBody, (fn) => { csCleanup = fn; }),
        closeModal: () => { csClosed += 1; },
        showToast: () => {},
        onSaved: () => { csSaved += 1; },
        onArchived: () => {},
        onTogglePinChat: async () => {},
      });
      const saveBtn = csBody.querySelectorAll('button').find((b) => b.textContent === 'Сохранить')!;
      saveBtn.click();
      await saveStartedP;
      assert.ok(csCleanup, 'openChatSettingsModal must register onCleanup');
      csCleanup!();
      resolveSave({ ok: true });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(csClosed, 0, 'closed settings modal must not call closeModal');
      assert.equal(csSaved, 0, 'closed settings modal must not call onSaved');

      // 3) openPinnedMessagesModal: close while unpin POST is pending -> no toast, no closeModal
      const pmBody = makeNode('div');
      let pmCleanup: (() => void) | null = null;
      let pmClosed = 0;
      const pmToasts: string[] = [];
      let resolveUnpin!: (v: unknown) => void;
      let unpinStarted!: () => void;
      const unpinStartedP = new Promise<void>((r) => { unpinStarted = r; });
      openPinnedMessagesModal({
        chatId: 7,
        pinnedMessages: [{ id: 9, body: 'Pinned', sender_username: 'alice', created_at: '2026-12-30T00:00:00Z' }],
        canUnpin: true,
        api: async (p: string, opts?: { method?: string }) => {
          if (p === '/chats/7/pin' && opts?.method === 'POST') {
            unpinStarted();
            return new Promise((resolve) => { resolveUnpin = resolve; });
          }
          return {};
        },
        formatTime: () => '10:00',
        openModal: (_t: string, render: (b: FakeNode, onCleanup?: (fn: () => void) => void) => void) =>
          render(pmBody, (fn) => { pmCleanup = fn; }),
        closeModal: () => { pmClosed += 1; },
        showToast: (m: string) => { pmToasts.push(m); },
        onJump: () => {},
        onPinnedUpdated: () => {},
      });
      const unpinBtn = pmBody.querySelectorAll('button').find((b) => b.textContent === 'Открепить')!;
      unpinBtn.click();
      await unpinStartedP;
      assert.ok(pmCleanup, 'openPinnedMessagesModal must register onCleanup');
      pmCleanup!();
      resolveUnpin({ pinned_messages: [] });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(pmClosed, 0, 'closed pinned modal must not call closeModal');
      assert.equal(pmToasts.length, 0, 'closed pinned modal must not emit toast');

      for (const f of ['modals/chat-manage.js', 'modals/media-modals.js']) {
        const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
        assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
      }
      const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
      assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('Stage 33: help tabs stay full-width 3-col grid, tabbed modals focus active tab, and loadChats skips unauth calls', async () => {
    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.match(css, /\.tasks-view-switch\.help-tabs\s*\{[^}]*display:\s*grid;[^}]*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s);
    assert.match(css, /\.help-tabs\s+\.help-tab-btn\s*\{[^}]*width:\s*100%;/s);

    const { createModalController } = await import('../frontend/ui.js');
    const mkBtn = (label: string, selected: boolean) => {
      let focused = 0;
      return {
        tagName: 'BUTTON',
        disabled: false,
        textContent: label,
        isConnected: true,
        offsetParent: {},
        attrs: { role: 'tab', 'aria-selected': String(selected) } as Record<string, string>,
        getAttribute(name: string) { return this.attrs[name] ?? null; },
        hasAttribute(name: string) { return name in this.attrs; },
        matches(sel: string) {
          if (sel === '[role="tab"][aria-selected="true"]') return selected;
          return /button/i.test(sel);
        },
        focus() { focused += 1; },
        get focusedCount() { return focused; },
      };
    };
    const t0 = mkBtn('Mobile', false);
    const t1 = mkBtn('Desktop', false);
    const t2 = mkBtn('About Krug', true);
    const modalBackdrop = {
      style: { display: 'none' },
      setAttribute() {},
      removeAttribute() {},
      querySelectorAll: () => [t0, t1, t2],
    };
    const modalBody = {
      innerHTML: '',
      appendChild() {},
      querySelectorAll: () => [t0, t1, t2],
      querySelector: (sel: string) => (sel === '[role="tab"][aria-selected="true"]' ? t2 : null),
    };
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      activeElement: null,
      addEventListener() {},
      removeEventListener() {},
    };
    try {
      const ctrl = createModalController(modalBackdrop as unknown as HTMLElement, { textContent: '' } as HTMLElement, modalBody as unknown as HTMLElement);
      ctrl.openModal('Help', () => {});
      assert.equal(t0.focusedCount, 0, 'inactive first tab must not steal initial focus');
      assert.equal(t2.focusedCount, 1, 'active selected tab must receive initial focus');
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }

    const { createChatController } = await import('../frontend/chat-header.js');
    let apiCalls = 0;
    const chatCtrl = createChatController({
      state: { currentUser: null, showArchived: 0, chats: [] },
      dom: { chatSearchInput: { value: '' }, chatlistEl: { innerHTML: '' } },
      api: async () => { apiCalls += 1; return { items: [] }; },
      media: {},
      formatTime: () => '',
      localizeChatKind: (k: string) => k,
      actions: { renderChatList: () => {} },
      openModal: () => {},
      closeModal: () => {},
      showToast: () => {},
    });
    await chatCtrl.loadChats();
    assert.equal(apiCalls, 0, 'loadChats must not issue /chats/ requests when signed out');

    for (const f of ['ui.js', 'chat-header.js']) {
      const lines = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8').trimEnd().split('\n').length;
      assert.ok(lines <= 580, `${f} must stay <= 580 lines (${lines})`);
    }
    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
  });

  it('Stage 39: selectChat clears stale currentChatInfo, guards settings/members modals, and wraps member counts in .chat-member-hint', async () => {
    const hdrSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'chat-header.js'), 'utf8');
    assert.ok(hdrSrc.includes('state.currentChatId = chatId;\n    state.currentChatInfo = null;'), 'selectChat must clear stale currentChatInfo immediately');
    assert.ok(hdrSrc.includes('Number(state.currentChatInfo.id) !== Number(state.currentChatId)'), 'settings/members buttons must ignore mismatched currentChatInfo');

    const { createChatController } = await import('../frontend/chat-header.js');
    const st: { currentUser: unknown; currentChatId: number | null; currentChatInfo: { id: number; title: string } | null; chats: unknown[]; selectedMsgIds: Set<number> } = {
      currentUser: { id: 1 },
      currentChatId: 10,
      currentChatInfo: { id: 10, title: 'Old chat' },
      chats: [],
      selectedMsgIds: new Set(),
    };
    let resolveChat!: (v: unknown) => void;
    const chatCtrl = createChatController({
      state: st,
      dom: {
        mainEl: { classList: { remove() {}, add() {} } },
        appEl: { classList: { add() {} } },
        mobileBackBtn: { classList: { add() {} } },
        chatHeaderTitle: { textContent: '' },
        chatHeaderMeta: { textContent: '' },
        chatHeaderAvatar: { classList: { remove() {}, add() {} }, textContent: '', style: {}, innerHTML: '' },
        msgInput: { value: '' },
        pinnedBanner: { style: {}, classList: { add() {}, remove() {}, toggle() {} } },
        pinnedJumpBtn: { textContent: '', dataset: {} },
        unpinBtn: { classList: { add() {}, remove() {}, toggle() {} } },
      },
      api: () => new Promise((r) => { resolveChat = r; }),
      media: { fetchAvatarUrl: async () => null },
      formatTime: () => '',
      localizeChatKind: (k: string) => k,
      actions: {
        syncSelectionUi() {},
        closeEmojiPicker() {},
        hideMentionPopup() {},
        autoResizeComposer() {},
        renderChatList() {},
        updateComposerWriteAccess() {},
        loadMessages: async () => {},
      },
      openModal: () => {},
      closeModal: () => {},
      showToast: () => {},
    });
    const pending = chatCtrl.selectChat(20);
    assert.equal(st.currentChatId, 20);
    assert.equal(st.currentChatInfo, null, 'previous chatInfo must be cleared while new chat loads');
    resolveChat({ id: 20, kind: 'group', title: 'New chat', members: [] });
    await pending;

    const listSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'chat-list.js'), 'utf8');
    assert.ok(listSrc.includes("metaSpan.className = 'chat-member-hint';"), 'fallback member count must use .chat-member-hint');
    const i18nSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'i18n.js'), 'utf8');
    assert.ok(i18nSrc.includes("!el.classList?.contains('chat-member-hint')"), 'i18n must allow .chat-member-hint inside .chat-item-sub');
  });

  it('stage 43: --accent-btn tokens meet WCAG AA (>= 4.5:1) against white text in light and dark themes', () => {
    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    const relLum = (hex: string) => {
      const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
      assert.ok(m, `Expected 6-digit hex color, got ${hex}`);
      const ch = [m[1], m[2], m[3]].map((x) => {
        const v = parseInt(x, 16) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const contrastWhite = (hex: string) => (1.0 + 0.05) / (relLum(hex) + 0.05);

    const lightBlock = css.match(/:root\s*\{([^}]+)\}/)?.[1] || '';
    const darkBlock = css.match(/\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1] || '';
    for (const [theme, block] of [['light', lightBlock], ['dark', darkBlock]] as const) {
      const btnHex = block.match(/--accent-btn:\s*(#[0-9a-f]{6})/i)?.[1];
      const hoverHex = block.match(/--accent-btn-hover:\s*(#[0-9a-f]{6})/i)?.[1];
      assert.ok(btnHex, `${theme} theme must define --accent-btn`);
      assert.ok(hoverHex, `${theme} theme must define --accent-btn-hover`);
      assert.ok(contrastWhite(btnHex) >= 4.5, `${theme} --accent-btn (${btnHex}) contrast ${contrastWhite(btnHex).toFixed(2)} < 4.5`);
      assert.ok(contrastWhite(hoverHex) >= 4.5, `${theme} --accent-btn-hover (${hoverHex}) contrast ${contrastWhite(hoverHex).toFixed(2)} < 4.5`);
    }
    assert.ok(!/button\s*\{[^}]*background:\s*var\(--accent\);/s.test(css), 'base button must use --accent-btn');
    assert.ok(!/\.unread-pill\s*\{[^}]*background:\s*var\(--accent\);/s.test(css), '.unread-pill must use --accent-btn');
    assert.ok(css.includes('background: var(--accent-btn);'), 'styles.css must apply --accent-btn');

    const contrastPair = (fg: string, bg: string) => {
      const l1 = relLum(fg);
      const l2 = relLum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const parseVars = (block: string) =>
      Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
    for (const [theme, block] of [['light', lightBlock], ['dark', darkBlock]] as const) {
      const vars = parseVars(block);
      for (const bgKey of ['--bg', '--panel', '--surface-2']) {
        for (const fgKey of ['--text', '--muted', '--accent', '--accent-teal', '--danger', '--ok', '--warn']) {
          const r = contrastPair(vars[fgKey], vars[bgKey]);
          assert.ok(r >= 4.5, `${theme} ${fgKey} (${vars[fgKey]}) on ${bgKey} (${vars[bgKey]}) contrast ${r.toFixed(2)} < 4.5`);
        }
      }
    }
  });

});





