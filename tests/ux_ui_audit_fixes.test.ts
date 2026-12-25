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
});
