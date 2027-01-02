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

  it('translates feed dates, task progress/assignee, profile tooltips, and known static <option> labels safely (Stage 34)', async () => {
    const { applyLanguage, translatePhrase } = await import('../frontend/i18n.js');

    assert.equal(translatePhrase('Новые сообщения', 'en'), 'New messages');
    assert.equal(translatePhrase('Показать ранние сообщения', 'en'), 'Show earlier messages');
    assert.equal(translatePhrase('13 декабря', 'en'), 'December 13');
    assert.equal(translatePhrase('5 января 2025', 'en'), 'January 5, 2025');
    assert.equal(translatePhrase('Выполнено 0 из 3 (0%)', 'en'), 'Completed 0 of 3 (0%)');
    assert.equal(translatePhrase('Исп.: alex_k', 'en'), 'Assignee: alex_k');
    assert.equal(translatePhrase('Открыть профиль (alex_k)', 'en'), 'Open profile (alex_k)');
    assert.equal(translatePhrase('Профиль: alex_k', 'en'), 'Profile: alex_k');
    assert.equal(translatePhrase('Вставить 😀', 'en'), 'Insert 😀');
    assert.equal(translatePhrase('К выполнению', 'en'), 'To do');
    assert.equal(translatePhrase('Присоединиться', 'en'), 'Join');
    assert.equal(translatePhrase('Активные сессии (3)', 'en'), 'Active sessions (3)');
    assert.equal(translatePhrase('@alice · роль: member · 2FA: выкл', 'en'), '@alice · role: member · 2FA: off');
    assert.equal(translatePhrase('@bob · роль: admin · 2FA: вкл', 'en'), '@bob · role: admin · 2FA: on');
    assert.equal(translatePhrase('alice (member) · был(а) в сети 13.12 в 12:30', 'en'), 'alice (member) · last seen 13.12 at 12:30');
    assert.equal(translatePhrase('alice (member) · был(а) в сети сегодня в 12:55', 'en'), 'alice (member) · last seen today at 12:55');
    assert.equal(translatePhrase('alice (member) · был(а) в сети 26 мин назад', 'en'), 'alice (member) · last seen 26 min ago');
    assert.equal(translatePhrase('alice (member) · был(а) в сети только что', 'en'), 'alice (member) · last seen just now');
    assert.equal(translatePhrase('alice (member) · в сети', 'en'), 'alice (member) · online');
    assert.equal(
      translatePhrase('Создайте или выберите пространство для базы знаний', 'en'),
      'Create or select a workspace for the knowledge base'
    );
    assert.equal(translatePhrase('+ Страница', 'en'), '+ Page');
    assert.equal(translatePhrase('Медиа (0)', 'en'), 'Media (0)');
    assert.equal(translatePhrase('Файлы (3)', 'en'), 'Files (3)');
    assert.equal(translatePhrase('Голосовые (1)', 'en'), 'Voice (1)');
    assert.equal(translatePhrase('Ссылки (2)', 'en'), 'Links (2)');
    assert.equal(translatePhrase('0 чатов · 1 участник', 'en'), '0 chats · 1 member');
    assert.equal(translatePhrase('1 чат · 2 участника', 'en'), '1 chat · 2 members');
    assert.equal(translatePhrase('Цвет #2563eb', 'en'), 'Color #2563eb');
    assert.equal(translatePhrase('Код: DwUwrYwI-flfz4GL', 'en'), 'Code: DwUwrYwI-flfz4GL');
    assert.equal(translatePhrase('Чаты (0)', 'en'), 'Chats (0)');
    assert.equal(translatePhrase('s37flw_89741 (владелец)', 'en'), 's37flw_89741 (owner)');
    assert.equal(translatePhrase('Материалы: S37 Studio', 'en'), 'Files & media: S37 Studio');
    assert.equal(translatePhrase('← Список', 'en'), '← List');
    assert.equal(translatePhrase('История (v1)', 'en'), 'History (v1)');
    assert.equal(
      translatePhrase('Версия 1 · Обновил(а): s37flw_89741 · 04:03', 'en'),
      'Version 1 · Updated by: s37flw_89741 · 04:03'
    );
    assert.equal(translatePhrase('+ Добавить вариант', 'en'), '+ Add option');
    assert.equal(translatePhrase('Вариант ответа 1', 'en'), 'Option 1');
    assert.equal(translatePhrase('+10 мин', 'en'), '+10 min');
    assert.equal(translatePhrase('+1 час', 'en'), '+1 hr');
    assert.equal(translatePhrase('Очередь (0)', 'en'), 'Queue (0)');
    assert.equal(translatePhrase('← К странице', 'en'), '← Back to page');
    assert.equal(translatePhrase('(Пустая страница)', 'en'), '(Empty page)');
    assert.equal(translatePhrase('Чат: Общий', 'en'), 'Chat: Общий');
    assert.equal(translatePhrase('Отправка: 31.12 09:00', 'en'), 'Scheduled for: 31.12 09:00');
    assert.equal(translatePhrase('Групповой чат · участников: 5', 'en'), 'Group chat · members: 5');
    assert.equal(translatePhrase('Голосовое (0:14)', 'en'), 'Voice (0:14)');
    assert.equal(translatePhrase('Закрепленные сообщения (2)', 'en'), 'Pinned messages (2)');
    assert.equal(translatePhrase('Прочитали (4)', 'en'), 'Read by (4)');
    assert.equal(translatePhrase('Скачать файл', 'en'), 'Download file');
    assert.equal(translatePhrase('Скачать spec.pdf', 'en'), 'Download spec.pdf');
    assert.equal(translatePhrase('Исполнитель задачи: Релиз', 'en'), 'Task assignee: Релиз');
    assert.equal(translatePhrase('Отметить задачу: Релиз', 'en'), 'Toggle task: Релиз');
    assert.equal(translatePhrase('Телефон: +79991234567', 'en'), 'Phone: +79991234567');
    assert.equal(translatePhrase('Пользователи (12)', 'en'), 'Users (12)');
    assert.equal(translatePhrase('Вебхуки (3)', 'en'), 'Webhooks (3)');
    assert.equal(translatePhrase('Роль пользователя alex_k', 'en'), 'Role for alex_k');
    assert.equal(translatePhrase('Удалить вебхук message.created', 'en'), 'Delete webhook message.created');
    assert.equal(translatePhrase('Сводка обсуждений · Общий', 'en'), 'Discussion summary · Общий');
    assert.equal(translatePhrase('Вы', 'en'), 'You');
    assert.equal(translatePhrase('Вы · без звука', 'en'), 'You · muted');
    assert.equal(translatePhrase('Удалено сообщений: 3', 'en'), 'Deleted messages: 3');
    assert.equal(translatePhrase('Открыть тред: 1 ответ', 'en'), 'Open thread: 1 reply');
    assert.equal(translatePhrase('Открыть тред: 5 ответов', 'en'), 'Open thread: 5 replies');
    assert.equal(translatePhrase('Ответ на: Привет', 'en'), 'Reply to: Привет');
    assert.equal(translatePhrase('Реакция 🔥', 'en'), 'React 🔥');
    assert.equal(translatePhrase('К последним сообщениям (скрыто: 12)', 'en'), 'Jump to latest messages (hidden: 12)');
    assert.equal(translatePhrase('Отправка отложенных сообщений (2)…', 'en'), 'Sending queued messages (2)…');
    assert.equal(translatePhrase('Проголосовало: 7', 'en'), 'Votes: 7');
    assert.equal(translatePhrase('1 уч.', 'en'), '1 mbr.');
    assert.equal(translatePhrase('Дизайн · 4 уч.', 'en'), 'Дизайн · 4 mbr.');
    assert.equal(translatePhrase('Ничего не найдено', 'en'), 'Nothing found');
    assert.equal(translatePhrase('Создайте первый чат', 'en'), 'Create your first chat');
    assert.equal(translatePhrase('Сообщений пока нет', 'en'), 'No messages yet');
    assert.equal(
      translatePhrase('Напишите первое сообщение, перетащите файл в окно или вставьте изображение через Ctrl+V.', 'en'),
      'Write your first message, drop a file here, or paste an image with Ctrl+V.'
    );
    assert.equal(translatePhrase('Загрузка сообщений…', 'en'), 'Loading messages…');
    assert.equal(translatePhrase('+ Вебхук', 'en'), '+ Webhook');
    assert.equal(translatePhrase('+ Создать бота', 'en'), '+ Create bot');
    assert.equal(translatePhrase('+ Создать организацию', 'en'), '+ Create organization');
    assert.equal(translatePhrase('API-токен бота', 'en'), 'Bot API token');
    assert.equal(translatePhrase('2FA включена', 'en'), '2FA enabled');
    assert.equal(translatePhrase('2FA отключена', 'en'), '2FA disabled');
    assert.equal(translatePhrase('Web Crypto API недоступен в этом браузере', 'en'), 'Web Crypto API is unavailable in this browser');
    assert.equal(translatePhrase('Пользователь alice заблокирован', 'en'), 'User alice blocked');
    assert.equal(translatePhrase('Пользователь alice разблокирован', 'en'), 'User alice unblocked');
    assert.equal(translatePhrase('Повтор не удался: timeout', 'en'), 'Retry failed: timeout');
    assert.equal(translatePhrase('70 Б', 'en'), '70 B');
    assert.equal(translatePhrase('15 КБ', 'en'), '15 KB');
    assert.equal(translatePhrase('2.5 МБ', 'en'), '2.5 MB');
    assert.equal(translatePhrase('report.pdf (15 КБ)', 'en'), 'report.pdf (15 KB)');
    assert.equal(translatePhrase('15 КБ · 07:12', 'en'), '15 KB · 07:12');
    assert.equal(translatePhrase('1 ответ', 'en'), '1 reply');
    assert.equal(translatePhrase('2 ответа', 'en'), '2 replies');
    assert.equal(translatePhrase('5 ответов', 'en'), '5 replies');
    assert.equal(translatePhrase('1 ответ · 07:43', 'en'), '1 reply · 07:43');
    assert.equal(
      translatePhrase('Квота: 12.5 / 500 МБ · Хранение: 30 дн. · Пространств: 3', 'en'),
      'Quota: 12.5 / 500 MB · Retention: 30 d · Workspaces: 3'
    );
    assert.equal(
      translatePhrase('Квота: 0 / 100 МБ · Хранение: бессрочно · Пространств: 1', 'en'),
      'Quota: 0 / 100 MB · Retention: unlimited · Workspaces: 1'
    );
    assert.equal(
      translatePhrase('Использовано: 12.5 из 500 МБ (2.5%) · Срок хранения: 30 дн.', 'en'),
      'Used: 12.5 of 500 MB (2.5%) · Retention: 30 d'
    );
    assert.equal(
      translatePhrase('Использовано: 0 из 100 МБ (0%) · Срок хранения: бессрочно', 'en'),
      'Used: 0 of 100 MB (0%) · Retention: unlimited'
    );
    assert.equal(translatePhrase('04:36 (изм.)', 'en'), '04:36 (edited)');
    assert.equal(translatePhrase('04:36 (изм.) ✓', 'en'), '04:36 (edited) ✓');
    assert.equal(translatePhrase('Удалено устаревших сообщений: 14', 'en'), 'Deleted expired messages: 14');
    assert.equal(translatePhrase('Удалено файлов: 5', 'en'), 'Deleted files: 5');
    assert.equal(translatePhrase('Переслано в «Команда»', 'en'), 'Forwarded to "Команда"');

    const attrs = (initial: Record<string, string>) => {
      const m = new Map(Object.entries(initial));
      return {
        getAttribute: (k: string) => m.get(k) ?? null,
        setAttribute: (k: string, v: string) => m.set(k, v),
      };
    };
    const staticOptText: { nodeType: number; nodeValue: string; parentElement: unknown } = { nodeType: 3, nodeValue: 'Медиа', parentElement: null };
    const staticOptEl = {
      tagName: 'OPTION',
      value: 'media',
      firstChild: staticOptText,
      get textContent() { return staticOptText.nodeValue; },
      classList: { contains: () => false },
      closest: () => null,
      getAttribute: () => null,
    };
    staticOptText.parentElement = staticOptEl;

    const userOptText: { nodeType: number; nodeValue: string; parentElement: unknown } = { nodeType: 3, nodeValue: 'Команда', parentElement: null };
    const userOptEl = {
      tagName: 'OPTION',
      value: 'ws_1',
      firstChild: userOptText,
      get textContent() { return userOptText.nodeValue; },
      classList: { contains: () => false },
      closest: () => null,
      getAttribute: () => null,
    };
    userOptText.parentElement = userOptEl;

    const htmlEl = attrs({ lang: 'ru' });
    const nodes = [staticOptText, userOptText];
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
    assert.equal(staticOptText.nodeValue, 'Media', 'known static filter <option> must translate to EN');
    assert.equal(userOptText.nodeValue, 'Команда', 'user-named <option> must never be translated');

    applyLanguage('ru', fakeDoc as unknown as Document);
    assert.equal(staticOptText.nodeValue, 'Медиа', 'known static filter <option> must restore to RU');
    assert.equal(userOptText.nodeValue, 'Команда');
  });

  it('translates DYNAMIC_RU_TO_EN templates from exhaustive template-literal sweep (Stage 49)', async () => {
    const { translatePhrase } = await import('../frontend/i18n.js');
    const cases: Array<[string, string]> = [
      ['Показать ранние сообщения (в памяти: 25)', 'Show earlier messages (in memory: 25)'],
      ['Alice печатает…', 'Alice is typing…'],
      ['Alice записывает голосовое…', 'Alice is recording a voice message…'],
      ['Нет соединения с сервером — в очереди сообщений: 4', 'Offline — queued messages: 4'],
      ['Отправлено: 3, отклонено сервером: 1', 'Sent: 3, rejected by server: 1'],
      ['Не удалось отправить отложенные сообщения (2) — отклонено сервером', 'Could not send queued messages (2) — rejected by server'],
      ['Один вариант · Завершен', 'Single choice · Closed'],
      ['Опрос · Один вариант · Завершен', 'Poll · Single choice · Closed'],
      ['Опрос · Несколько вариантов · Завершен', 'Poll · Multiple choice · Closed'],
      ['Точно закрыть опрос?', 'Close poll?'],
      ['Ошибка загрузки (502)', 'Upload error (502)'],
      ['Новых: 2 · всего: 10', 'New: 2 · total: 10'],
      ['Всего: 10 · все прочитаны', 'Total: 10 · all read'],
      ['Сообщения (7)', 'Messages (7)'],
      ['Закрыл(а): Alice', 'Completed by: Alice'],
      ['Переслать сообщений: 3', 'Forward messages: 3'],
      ['Выбрано сообщений: 3', 'Selected messages: 3'],
      ['Вы присоединились к «Design»', 'You joined "Design"'],
      ['Вариант 4', 'Option 4'],
      ['Ключ устройства готов (#9)', 'Device key ready (#9)'],
      ['Запланировано на 12.01 10:00', 'Scheduled for 12.01 10:00'],
      ['Запланировано на 2 янв., 07:20', 'Scheduled for Jan 2, 07:20'],
      ['Отправка: 2 янв., 07:20', 'Scheduled for: Jan 2, 07:20'],
      ['Отправка: 15 сент., 09:00', 'Scheduled for: Sep 15, 09:00'],
      ['Секрет TOTP: ABCDEF', 'TOTP secret: ABCDEF'],
      ['Подписок: 2, отправлено: 2', 'Subscriptions: 2, delivered: 2'],
      ['Восстановлено из версии v3', 'Restored from version v3'],
      ['Участник @bob удалён', 'Member @bob removed'],
      ['Участник @bob добавлен', 'Member @bob added'],
      ['Рабочие пространства (4)', 'Workspaces (4)'],
      ['Аудит организации (12)', 'Organization audit (12)'],
      ['Бот Helper удалён из чата', 'Bot Helper removed from chat'],
      ['Бот Helper добавлен в чат', 'Bot Helper added to chat'],
      ['Права: read · Лимит: 30/мин · Команды: /help', 'Permissions: read · Limit: 30/min · Commands: /help'],
      ['Команда /ping', 'Command /ping'],
      ['Сохранено: backup.zip', 'Saved: backup.zip'],
      ['Роль alice: admin', 'Role for alice: admin'],
      ['Завершено сессий: 2', 'Revoked sessions: 2'],
      ['Сессия #42 завершена', 'Session #42 revoked'],
      ['Админ (admin): 12 прав', 'Админ (admin): 12 permissions'],
      ['Пользователь #7', 'User #7'],
      ['Кэш: 90% попаданий (9 / 1) · Запросы: 42 · RAM: 54.2 МБ · Рендер: 1.3 мс', 'Cache: 90% hit (9 / 1) · Requests: 42 · RAM: 54.2 MB · Render: 1.3 ms'],
      ['Summary\n\n(Проанализировано сообщений: 18)', 'Summary\n\n(Messages analyzed: 18)'],
      ['Все AI-функции отключены по умолчанию, работают только по явному согласию и строго соблюдают права доступа к чатам и E2EE.', 'All AI features are off by default, work only with explicit opt-in consent, and strictly respect chat access and E2EE permissions.'],
      ['AI-сервис на сервере не настроен. Обратитесь к администратору сервера.', 'The AI service is not configured on this server. Contact your server administrator.'],
      ['немецкий', 'German'],
      ['французский', 'French'],
      ['испанский', 'Spanish'],
      ['украинский', 'Ukrainian'],
      ['китайский', 'Chinese'],
      ['японский', 'Japanese'],
      ['турецкий', 'Turkish'],
      ['По запросу ничего не найдено.', 'No matching results found.'],
      ['Отменить', 'Cancel'],
      ['ошибка', 'error'],
      ['slug (например, deploy_bot)', 'slug (e.g., deploy_bot)'],
      ['slug (например, acme-corp)', 'slug (e.g., acme-corp)'],
      ['AI-функции', 'AI features'],
      ['URL вебхука (необязательно)', 'Webhook URL (optional)'],
      ['Slash-команды (через запятую)', 'Slash commands (comma-separated)'],
      ['Не удалось загрузить уведомления', 'Failed to load notifications'],
      ['· Переподключение…', '· Reconnecting…'],
      ['alice [заблок.]', 'alice [blocked]'],
      ['alice (admin) · 127.0.0.1 · Chrome · текущая', 'alice (admin) · 127.0.0.1 · Chrome · current'],
      ['Deploy (@deploy_bot) [выкл]', 'Deploy (@deploy_bot) [off]'],
      ['Alice · без звука, экран', 'Alice · muted, screen'],
      ['Alice · без звука', 'Alice · muted'],
      ['Alice · экран', 'Alice · screen'],
      ['Вы · без звука', 'You · muted'],
    ];
    for (const [ru, en] of cases) {
      assert.equal(translatePhrase(ru, 'en'), en, `Mismatch for: ${ru}`);
    }
  });
});
