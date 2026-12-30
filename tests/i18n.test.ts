import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url));
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

describe('Frontend RU/EN i18n (Stage 14)', () => {
  it('detectInitialLanguage prioritizes URL param, saved choice, browser locale, then timezone', async () => {
    const { detectInitialLanguage, normalizeLang } = await import('../frontend/i18n.js');

    assert.equal(normalizeLang('en-US'), 'en');
    assert.equal(normalizeLang('ru_RU'), 'ru');
    assert.equal(normalizeLang('de-DE'), null);

    // URL param overrides saved & browser
    assert.equal(
      detectInitialLanguage({ urlSearch: '?lang=en', saved: 'ru', browserLanguages: ['ru-RU'] }),
      'en'
    );
    // Saved overrides browser
    assert.equal(
      detectInitialLanguage({ urlSearch: '', saved: 'ru', browserLanguages: ['en-US'] }),
      'ru'
    );
    // Browser Russian/CIS locales -> ru
    assert.equal(detectInitialLanguage({ browserLanguages: ['ru-RU', 'en-US'] }), 'ru');
    assert.equal(detectInitialLanguage({ browserLanguages: ['uk-UA'] }), 'ru');
    assert.equal(detectInitialLanguage({ browserLanguages: ['kk-KZ'] }), 'ru');
    // Browser English/non-CIS locales -> en
    assert.equal(detectInitialLanguage({ browserLanguages: ['en-US', 'fr'] }), 'en');
    assert.equal(detectInitialLanguage({ browserLanguages: ['de-DE'] }), 'en');
    // Fallback timezone
    assert.equal(detectInitialLanguage({ timeZone: 'Europe/Moscow' }), 'ru');
    assert.equal(detectInitialLanguage({}), 'ru');
  });

  it('translatePhrase handles exact dictionary phrases and dynamic runtime patterns cleanly', async () => {
    const { translatePhrase } = await import('../frontend/i18n.js');

    assert.equal(translatePhrase('Добро пожаловать в Круг', 'en'), 'Welcome to Krug');
    assert.equal(translatePhrase('  Войти  ', 'en'), '  Sign in  ');
    assert.equal(translatePhrase('Добро пожаловать в Круг', 'ru'), 'Добро пожаловать в Круг');

    // Dynamic counters & labels
    assert.equal(translatePhrase('(4) Круг — чат', 'en'), '(4) Krug — chat');
    assert.equal(translatePhrase('Новые (3)', 'en'), 'Unread (3)');
    assert.equal(translatePhrase('Участники (12)', 'en'), 'Members (12)');
    assert.equal(translatePhrase('Выбрано: 5', 'en'), 'Selected: 5');
    assert.equal(translatePhrase('2 из 7', 'en'), '2 of 7');
    assert.equal(translatePhrase('Непрочитанных сообщений: 9', 'en'), 'Unread messages: 9');
    assert.equal(translatePhrase('Чат #42', 'en'), 'Chat #42');
    assert.equal(translatePhrase('Черновик: привет мир', 'en'), 'Draft: привет мир');
    assert.equal(translatePhrase('Канал · подписчиков: 8', 'en'), 'Channel · subscribers: 8');
    assert.equal(
      translatePhrase('Группа · участников: 4 · онлайн: 2', 'en'),
      'Group · members: 4 · online: 2'
    );
    assert.equal(translatePhrase('Личный · в сети', 'en'), 'Direct · online');
    assert.equal(translatePhrase('Закрепить чат «Общий»', 'en'), 'Pin chat "Общий"');
    assert.equal(translatePhrase('Войти через GitHub', 'en'), 'Continue with GitHub');
    assert.equal(translatePhrase('Люди (6)', 'en'), 'People (6)');
  });

  it('wires #langBtn, balanced CSS, SW precache assets, and keeps JS files <= 580 lines', () => {
    const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
    assert.ok(html.includes('id="langBtn"'), 'index.html must include #langBtn switcher');
    assert.ok(html.includes('class="ghost sm lang-btn"'));

    const css = fs.readFileSync(path.join(FRONTEND_DIR, 'styles.css'), 'utf8');
    assert.ok(css.includes('button.lang-btn'));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, 'styles.css braces must stay balanced');

    const swSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /const CACHE_NAME = 'krug-shell-v55';/);
    for (const rel of ['/i18n.js', '/i18n-dict.js', '/i18n-dict-modals.js']) {
      assert.ok(swSrc.includes(`'${rel}'`), `sw.js SHELL_ASSETS missing ${rel}`);
      const lines = fs.readFileSync(path.join(FRONTEND_DIR, rel.slice(1)), 'utf8').trimEnd().split('\n').length;
      assert.ok(lines <= 580, `${rel} exceeds 580 lines (${lines})`);
    }

    const authSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'auth-ui.js'), 'utf8');
    assert.ok(authSrc.includes('initI18n();'));
    assert.ok(authSrc.trimEnd().split('\n').length <= 580);
  });

  it('applies RU -> EN -> RU reversibly while preserving user message text', async () => {
    const { applyLanguage } = await import('../frontend/i18n.js');

    const attrs = (initial: Record<string, string>) => {
      const m = new Map(Object.entries(initial));
      return {
        getAttribute: (k: string) => m.get(k) ?? null,
        setAttribute: (k: string, v: string) => m.set(k, v),
      };
    };

    const htmlEl = attrs({ lang: 'ru' });
    const btnEl = { ...attrs({ 'aria-label': 'Язык: Русский' }), textContent: 'RU' };
    const inputAttrs = attrs({ placeholder: 'Например, alex_k' });
    const headingText = { nodeType: 3, nodeValue: 'Добро пожаловать в Круг', parentElement: { tagName: 'H2', classList: { contains: () => false }, closest: () => null, getAttribute: () => null } };
    const msgText = { nodeType: 3, nodeValue: 'Привет команда', parentElement: { tagName: 'DIV', classList: { contains: () => false }, closest: (sel: string) => sel.includes('.msg-body') ? {} : null, getAttribute: () => null } };
    const inputNode = { nodeType: 1, tagName: 'INPUT', ...inputAttrs };
    const nodes = [headingText, msgText, inputNode];

    const fakeDoc = {
      documentElement: htmlEl,
      title: 'Круг — чат',
      body: { nodeType: 1, tagName: 'BODY', childNodes: [], getAttribute: () => null },
      getElementById: (id: string) => (id === 'langBtn' ? btnEl : null),
      createTreeWalker: () => {
        let i = 0;
        return { nextNode: () => nodes[i++] ?? null };
      },
    };

    applyLanguage('en', fakeDoc as unknown as Document);
    assert.equal(htmlEl.getAttribute('lang'), 'en');
    assert.equal(fakeDoc.title, 'Krug — chat');
    assert.equal(btnEl.textContent, 'EN');
    assert.equal(headingText.nodeValue, 'Welcome to Krug');
    assert.equal(inputAttrs.getAttribute('placeholder'), 'e.g., alex_k');
    assert.equal(msgText.nodeValue, 'Привет команда', 'user message body must never be translated');

    applyLanguage('ru', fakeDoc as unknown as Document);
    assert.equal(htmlEl.getAttribute('lang'), 'ru');
    assert.equal(fakeDoc.title, 'Круг — чат');
    assert.equal(btnEl.textContent, 'RU');
    assert.equal(headingText.nodeValue, 'Добро пожаловать в Круг');
    assert.equal(inputAttrs.getAttribute('placeholder'), 'Например, alex_k');
  });

  it('covers Stage 15 core/modal feature areas, dynamic patterns, and zero duplicate dictionary keys', async () => {
    const { translatePhrase } = await import('../frontend/i18n.js');
    const { CORE_RU_TO_EN } = await import('../frontend/i18n-dict.js');
    const { MODALS_RU_TO_EN } = await import('../frontend/i18n-dict-modals.js');

    // No duplicate keys within or across dictionary files
    for (const rel of ['i18n-dict.js', 'i18n-dict-modals.js']) {
      const src = fs.readFileSync(path.join(FRONTEND_DIR, rel), 'utf8');
      const seen = new Set<string>();
      for (const m of src.matchAll(/^\s+'([^']+)':/gm)) {
        assert.ok(!seen.has(m[1]), `Duplicate key "${m[1]}" in ${rel}`);
        seen.add(m[1]);
      }
    }
    const overlap = Object.keys(CORE_RU_TO_EN).filter((k) =>
      Object.prototype.hasOwnProperty.call(MODALS_RU_TO_EN, k)
    );
    assert.deepEqual(overlap, [], 'CORE_RU_TO_EN and MODALS_RU_TO_EN should not have duplicate keys');

    // Key phrases across messages, voice, polls, profile, E2EE, org, bots, AI, admin
    assert.equal(translatePhrase('Обсудить в треде', 'en'), 'Reply in thread');
    assert.equal(translatePhrase('Воспроизвести голосовое', 'en'), 'Play voice message');
    assert.equal(translatePhrase('Опрос · Несколько вариантов', 'en'), 'Poll · Multiple choice');
    assert.equal(translatePhrase('Приватность и уведомления', 'en'), 'Privacy & notifications');
    assert.equal(translatePhrase('Биометрическая блокировка: вкл', 'en'), 'Biometric lock: on');
    assert.equal(translatePhrase('Сохраните резервную фразу', 'en'), 'Save your recovery phrase');
    assert.equal(translatePhrase('Удалить организацию', 'en'), 'Delete organization');
    assert.equal(translatePhrase('Доставка повторена успешно', 'en'), 'Delivery retried successfully');
    assert.equal(translatePhrase('Семантический поиск (доступные чаты и Wiki)', 'en'), 'Semantic search (chats & Wiki)');
    assert.equal(translatePhrase('Матрица ролей (RBAC)', 'en'), 'Role matrix (RBAC)');

    // New dynamic patterns
    assert.equal(translatePhrase('Скорость воспроизведения: 1.5x', 'en'), 'Playback speed: 1.5x');
    assert.equal(translatePhrase('Файл: report.pdf', 'en'), 'File: report.pdf');
    assert.equal(translatePhrase('Поставить 👍', 'en'), 'React 👍');
    assert.equal(translatePhrase('1 участник', 'en'), '1 member');
    assert.equal(translatePhrase('5 участников', 'en'), '5 members');
    assert.equal(translatePhrase('2 чата', 'en'), '2 chats');
  });

  it('refreshes stored originals when runtime updates already-translated text and attributes in EN mode', async () => {
    const { applyLanguage } = await import('../frontend/i18n.js');

    const attrs = (initial: Record<string, string>) => {
      const m = new Map(Object.entries(initial));
      return {
        getAttribute: (k: string) => m.get(k) ?? null,
        setAttribute: (k: string, v: string) => m.set(k, v),
      };
    };

    const htmlEl = attrs({ lang: 'ru' });
    const countText = {
      nodeType: 3,
      nodeValue: 'Выбрано: 1',
      parentElement: { tagName: 'SPAN', classList: { contains: () => false }, closest: () => null, getAttribute: () => null },
    };
    const inputAttrs = attrs({ placeholder: 'Например, alex_k', title: 'Закрепить чат «А»' });
    const inputNode = { nodeType: 1, tagName: 'INPUT', ...inputAttrs };
    const nodes = [countText, inputNode];

    const fakeDoc = {
      documentElement: htmlEl,
      title: 'Круг — чат',
      body: { nodeType: 1, tagName: 'BODY', childNodes: [], getAttribute: () => null },
      getElementById: () => null,
      createTreeWalker: () => {
        let i = 0;
        return { nextNode: () => nodes[i++] ?? null };
      },
    };

    applyLanguage('en', fakeDoc as unknown as Document);
    assert.equal(countText.nodeValue, 'Selected: 1');
    assert.equal(inputAttrs.getAttribute('placeholder'), 'e.g., alex_k');
    assert.equal(inputAttrs.getAttribute('title'), 'Pin chat "А"');

    // Simulate runtime updating already-translated text and attributes to fresh Russian copy
    countText.nodeValue = 'Выбрано: 5';
    inputAttrs.setAttribute('placeholder', 'Поиск');
    inputAttrs.setAttribute('title', 'Закрепить чат «Б»');
    applyLanguage('en', fakeDoc as unknown as Document);
    assert.equal(countText.nodeValue, 'Selected: 5', 'dynamic text update must not revert to stale original');
    assert.equal(inputAttrs.getAttribute('placeholder'), 'Search', 'dynamic placeholder update must not revert to stale original');
    assert.equal(inputAttrs.getAttribute('title'), 'Pin chat "Б"', 'dynamic mixed RU/EN title update must refresh original');

    // Switching back to RU restores the FRESH runtime Russian strings
    applyLanguage('ru', fakeDoc as unknown as Document);
    assert.equal(countText.nodeValue, 'Выбрано: 5');
    assert.equal(inputAttrs.getAttribute('placeholder'), 'Поиск');
    assert.equal(inputAttrs.getAttribute('title'), 'Закрепить чат «Б»');
  });
});
