import { CORE_RU_TO_EN, DYNAMIC_RU_TO_EN } from './i18n-dict.js';
import { MODALS_RU_TO_EN } from './i18n-dict-modals.js';

export const LANG_STORAGE_KEY = 'krug_lang';
export const SUPPORTED_LANGS = ['ru', 'en'];

const RU_TO_EN = Object.assign({}, CORE_RU_TO_EN, MODALS_RU_TO_EN);
const CIS_LANG_PREFIXES = ['ru', 'be', 'uk', 'kk', 'uz', 'ky', 'tg', 'az', 'hy', 'mo'];
const CIS_TZ_PREFIXES = [
  'Europe/Moscow', 'Europe/Samara', 'Europe/Volgograd', 'Europe/Saratov',
  'Europe/Kirov', 'Europe/Ulyanovsk', 'Europe/Astrakhan', 'Europe/Kaliningrad',
  'Europe/Minsk', 'Europe/Kyiv', 'Europe/Kiev', 'Europe/Chisinau',
  'Asia/Yekaterinburg', 'Asia/Omsk', 'Asia/Novosibirsk', 'Asia/Barnaul',
  'Asia/Tomsk', 'Asia/Novokuznetsk', 'Asia/Krasnoyarsk', 'Asia/Irkutsk',
  'Asia/Chita', 'Asia/Yakutsk', 'Asia/Khandyga', 'Asia/Vladivostok',
  'Asia/Ust-Nera', 'Asia/Magadan', 'Asia/Sakhalin', 'Asia/Srednekolymsk',
  'Asia/Kamchatka', 'Asia/Anadyr', 'Asia/Almaty', 'Asia/Astana',
  'Asia/Tashkent', 'Asia/Bishkek', 'Asia/Dushanbe', 'Asia/Ashgabat',
  'Asia/Yerevan', 'Asia/Baku', 'Asia/Tbilisi',
];

const HAS_CYRILLIC = /[А-Яа-яЁё]/;
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'];

// Stores original Russian values and last translated output so RU -> EN -> RU restores exact
// source copy while dynamic runtime updates replace stale cached originals cleanly.
const origTextMap = new WeakMap();
const lastTranslatedTextMap = new WeakMap();
const origAttrMap = new WeakMap();
const lastTranslatedAttrMap = new WeakMap();

let activeLang = 'ru';
let observer = null;
let isApplying = false;

export function normalizeLang(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (clean === 'ru' || clean.startsWith('ru-') || clean.startsWith('ru_')) return 'ru';
  if (clean === 'en' || clean.startsWith('en-') || clean.startsWith('en_')) return 'en';
  return null;
}

export function detectInitialLanguage({
  urlSearch = '',
  saved = null,
  browserLanguages = [],
  timeZone = '',
} = {}) {
  try {
    const params = new URLSearchParams(urlSearch || '');
    const fromUrl = normalizeLang(params.get('lang'));
    if (fromUrl) return fromUrl;
  } catch {}

  const fromSaved = normalizeLang(saved);
  if (fromSaved) return fromSaved;

  const langs = Array.isArray(browserLanguages) ? browserLanguages : [];
  for (const entry of langs) {
    const lower = String(entry || '').trim().toLowerCase();
    if (!lower) continue;
    if (CIS_LANG_PREFIXES.some((p) => lower === p || lower.startsWith(`${p}-`) || lower.startsWith(`${p}_`))) {
      return 'ru';
    }
    if (lower === 'en' || lower.startsWith('en-') || lower.startsWith('en_')) {
      return 'en';
    }
  }

  if (langs.length > 0) {
    const first = String(langs[0] || '').trim().toLowerCase();
    if (first && !CIS_LANG_PREFIXES.some((p) => first.startsWith(p))) {
      return 'en';
    }
  }

  if (timeZone && CIS_TZ_PREFIXES.some((tz) => timeZone === tz)) {
    return 'ru';
  }
  return 'ru';
}

export function translateDynamic(trimmed) {
  let m = trimmed.match(/^\((\d+)\)\s*Круг\s*—\s*чат$/);
  if (m) return `(${m[1]}) Krug — chat`;

  m = trimmed.match(/^Новые\s*\((\d+)\)$/);
  if (m) return `Unread (${m[1]})`;

  m = trimmed.match(/^Участники\s*\((\d+)\)$/);
  if (m) return `Members (${m[1]})`;

  m = trimmed.match(/^Выбрано:\s*(\d+)$/);
  if (m) return `Selected: ${m[1]}`;

  m = trimmed.match(/^(\d+)\s+из\s+(\d+)$/);
  if (m) return `${m[1]} of ${m[2]}`;

  m = trimmed.match(/^Непрочитанных сообщений:\s*(\d+)$/);
  if (m) return `Unread messages: ${m[1]}`;

  m = trimmed.match(/^Чат\s*#(\d+)$/);
  if (m) return `Chat #${m[1]}`;

  m = trimmed.match(/^(\d+)\s*уч\.$/);
  if (m) return `${m[1]} mbr.`;

  m = trimmed.match(/^(.+?)\s*·\s*(\d+)\s*уч\.$/);
  if (m) return `${m[1]} · ${m[2]} mbr.`;

  m = trimmed.match(/^Черновик:\s*([\s\S]*)$/);
  if (m) return `Draft: ${m[1]}`;

  m = trimmed.match(/^Закреплено\s*·\s*([\s\S]*)$/);
  if (m) return `Pinned · ${m[1]}`;

  m = trimmed.match(/^Канал\s*·\s*подписчиков:\s*(\d+)$/);
  if (m) return `Channel · subscribers: ${m[1]}`;

  m = trimmed.match(/^(Группа|Тема|Личный|Канал)\s*·\s*участников:\s*(\d+)\s*·\s*онлайн:\s*(\d+)$/);
  if (m) {
    const kind = RU_TO_EN[m[1]] || m[1];
    return `${kind} · members: ${m[2]} · online: ${m[3]}`;
  }

  m = trimmed.match(/^Личный\s*·\s*([\s\S]+)$/);
  if (m) {
    const rest = m[1].trim();
    const enRest = rest === 'в сети' ? 'online' : rest === 'Личный чат' ? 'Direct chat' : rest.replace(/^был\(а\)\s+/i, 'last seen ');
    return `Direct · ${enRest}`;
  }

  m = trimmed.match(/^(Личный|Канал|Тема|Группа|Заметки)\s*·\s*тихо$/);
  if (m) return `${RU_TO_EN[m[1]] || m[1]} · muted`;

  if ((m = trimmed.match(/^Закрепить чат «(.+)»$/))) return `Pin chat "${m[1]}"`;
  if ((m = trimmed.match(/^Открепить чат «(.+)»$/))) return `Unpin chat "${m[1]}"`;
  if ((m = trimmed.match(/^Войти через (.+)$/))) return `Continue with ${m[1]}`;
  if (/^Удалить ответ$/.test(trimmed)) return 'Delete reply';
  if ((m = trimmed.match(/^Люди\s*\((\d+)\)$/))) return `People (${m[1]})`;
  if ((m = trimmed.match(/^Скорость воспроизведения:\s*(.+)$/))) return `Playback speed: ${m[1]}`;
  if ((m = trimmed.match(/^Файл:\s*([\s\S]+)$/))) return `File: ${m[1]}`;
  if ((m = trimmed.match(/^Поставить\s+(.+)$/))) return `React ${m[1]}`;
  if ((m = trimmed.match(/^(\d+)\s+(?:участник|участника|участников)$/))) return `${m[1]} ${Number(m[1]) === 1 ? 'member' : 'members'}`;
  if ((m = trimmed.match(/^(\d+)\s+(?:чат|чата|чатов)$/))) return `${m[1]} ${Number(m[1]) === 1 ? 'chat' : 'chats'}`;
  if ((m = trimmed.match(/^Квота:\s*(.+?)\s*\/\s*(\d+)\s*МБ\s*·\s*Хранение:\s*(.+?)\s*·\s*Пространств:\s*(\d+)$/))) {
    const ret = m[3] === 'бессрочно' ? 'unlimited' : m[3].replace(/\s*дн\.$/, ' d');
    return `Quota: ${m[1]} / ${m[2]} MB · Retention: ${ret} · Workspaces: ${m[4]}`;
  }
  if ((m = trimmed.match(/^Использовано:\s*(.+?)\s+из\s+(\d+)\s*МБ\s*\(([^)]+)\)\s*·\s*Срок хранения:\s*(.+)$/))) {
    const ret = m[4] === 'бессрочно' ? 'unlimited' : m[4].replace(/\s*дн\.$/, ' d');
    return `Used: ${m[1]} of ${m[2]} MB (${m[3]}) · Retention: ${ret}`;
  }

  m = trimmed.match(/^База знаний\s*·\s*([\s\S]+)$/);
  if (m) return `Knowledge base · ${m[1]}`;

  m = trimmed.match(/^Пространство:\s*([\s\S]+)$/);
  if (m) return `Workspace: ${m[1]}`;

  m = trimmed.match(/^Найдено:\s*(\d+)$/);
  if (m) return `Found: ${m[1]}`;

  m = trimmed.match(/^Выполнено\s+(\d+)\s+из\s+(\d+)\s*\((\d+)%\)$/);
  if (m) return `Completed ${m[1]} of ${m[2]} (${m[3]}%)`;

  m = trimmed.match(/^Исп\.:\s*([\s\S]+)$/);
  if (m) return `Assignee: ${m[1]}`;

  m = trimmed.match(/^Открыть профиль\s*\(([^)]+)\)$/);
  if (m) return `Open profile (${m[1]})`;

  m = trimmed.match(/^Профиль:\s*([\s\S]+)$/);
  if (m) return `Profile: ${m[1]}`;

  m = trimmed.match(/^Вставить\s+(.+)$/);
  if (m) return `Insert ${m[1]}`;

  m = trimmed.match(/^Активные сессии\s*\((\d+)\)$/);
  if (m) return `Active sessions (${m[1]})`;

  m = trimmed.match(/^(.+?)\s*·\s*роль:\s*([^·]+?)\s*·\s*2FA:\s*(вкл|выкл)$/);
  if (m) return `${m[1]} · role: ${m[2].trim()} · 2FA: ${m[3] === 'вкл' ? 'on' : 'off'}`;

  m = trimmed.match(/^(.+?)\s*·\s*был\(а\)\s+в сети\s+([\s\S]+)$/);
  if (m) {
    const rest = m[2]
      .replace(/^только что$/i, 'just now')
      .replace(/(?<![А-Яа-яЁё])сегодня(?![А-Яа-яЁё])/gi, 'today')
      .replace(/(?<![А-Яа-яЁё])вчера(?![А-Яа-яЁё])/gi, 'yesterday')
      .replace(/(\d+)\s*сек\s+назад(?![А-Яа-яЁё])/gi, '$1 sec ago')
      .replace(/(\d+)\s*мин\s+назад(?![А-Яа-яЁё])/gi, '$1 min ago')
      .replace(/(\d+)\s*ч\s+назад(?![А-Яа-яЁё])/gi, '$1 hr ago')
      .replace(/(\d+)\s*дн?\s+назад(?![А-Яа-яЁё])/gi, '$1 d ago')
      .replace(/\s+в\s+/g, ' at ');
    return `${m[1]} · last seen ${rest}`;
  }

  m = trimmed.match(/^(.+?)\s*·\s*в сети$/);
  if (m) return `${m[1]} · online`;

  m = trimmed.match(/^(Медиа|Файлы|Голосовые|Ссылки|Опросы)\s*\((\d+)\)$/);
  if (m) return `${RU_TO_EN[m[1]] || m[1]} (${m[2]})`;

  m = trimmed.match(/^(\d+)\s+(?:чат|чата|чатов)\s*·\s*(\d+)\s+(?:участник|участника|участников)$/);
  if (m) {
    const chats = Number(m[1]) === 1 ? 'chat' : 'chats';
    const members = Number(m[2]) === 1 ? 'member' : 'members';
    return `${m[1]} ${chats} · ${m[2]} ${members}`;
  }

  m = trimmed.match(/^Цвет\s+(#[0-9a-fA-F]{3,8})$/);
  if (m) return `Color ${m[1]}`;

  m = trimmed.match(/^Код:\s*(.+)$/);
  if (m) return `Code: ${m[1]}`;

  m = trimmed.match(/^Чаты\s*\((\d+)\)$/);
  if (m) return `Chats (${m[1]})`;

  m = trimmed.match(/^(.+?)\s*\((владелец|админ|модератор|участник)\)$/);
  if (m) return `${m[1]} (${RU_TO_EN[m[2]] || m[2]})`;

  m = trimmed.match(/^Материалы:\s*([\s\S]+)$/);
  if (m) return `Files & media: ${m[1]}`;

  m = trimmed.match(/^История\s*\(v(\d+)\)$/);
  if (m) return `History (v${m[1]})`;

  m = trimmed.match(/^Версия\s+(\d+)\s*·\s*Обновил\(а\):\s*(.+?)\s*·\s*(.+)$/);
  if (m) return `Version ${m[1]} · Updated by: ${m[2]} · ${m[3]}`;

  m = trimmed.match(/^Вариант ответа\s+(\d+)$/);
  if (m) return `Option ${m[1]}`;

  m = trimmed.match(/^Очередь\s*\((\d+)\)$/);
  if (m) return `Queue (${m[1]})`;

  m = trimmed.match(/^Чат:\s*([\s\S]+)$/);
  if (m) return `Chat: ${m[1]}`;

  m = trimmed.match(/^(Группа|Тема|Личный|Канал|Тематический чат|Групповой чат)\s*·\s*участников:\s*(\d+)$/);
  if (m) return `${RU_TO_EN[m[1]] || m[1]} · members: ${m[2]}`;

  m = trimmed.match(/^Голосовое\s*\(([^)]+)\)$/);
  if (m) return `Voice (${m[1]})`;

  m = trimmed.match(/^Закрепленные сообщения\s*\((\d+)\)$/);
  if (m) return `Pinned messages (${m[1]})`;

  m = trimmed.match(/^Прочитали\s*\((\d+)\)$/);
  if (m) return `Read by (${m[1]})`;

  m = trimmed.match(/^Скачать\s+([\s\S]+)$/);
  if (m) return `Download ${m[1] === 'файл' ? 'file' : m[1]}`;

  m = trimmed.match(/^Исполнитель задачи:\s*([\s\S]+)$/);
  if (m) return `Task assignee: ${m[1]}`;

  m = trimmed.match(/^Отметить задачу:\s*([\s\S]+)$/);
  if (m) return `Toggle task: ${m[1]}`;

  m = trimmed.match(/^Телефон:\s*(.+)$/);
  if (m) return `Phone: ${m[1]}`;

  m = trimmed.match(/^(Пользователи|Вебхуки)\s*\((\d+)\)$/);
  if (m) return `${m[1] === 'Пользователи' ? 'Users' : 'Webhooks'} (${m[2]})`;

  m = trimmed.match(/^Роль пользователя\s+(.+)$/);
  if (m) return `Role for ${m[1]}`;

  m = trimmed.match(/^Удалить вебхук\s+(.+)$/);
  if (m) return `Delete webhook ${m[1]}`;

  m = trimmed.match(/^Сводка обсуждений(?:\s*·\s*([\s\S]+))?$/);
  if (m) return m[1] ? `Discussion summary · ${m[1]}` : 'Discussion summary';
  if ((m = trimmed.match(/^Удалено сообщений:\s*(\d+)$/))) return `Deleted messages: ${m[1]}`;
  if ((m = trimmed.match(/^Удалено устаревших сообщений:\s*(\d+)$/))) return `Deleted expired messages: ${m[1]}`;
  if ((m = trimmed.match(/^Удалено файлов:\s*(\d+)$/))) return `Deleted files: ${m[1]}`;
  if ((m = trimmed.match(/^Переслано в «([\s\S]+)»$/))) return `Forwarded to "${m[1]}"`;
  if ((m = trimmed.match(/^([\s\S]*?)\(изм\.\)([\s✓]*)$/))) return `${m[1]}(edited)${m[2]}`;
  if ((m = trimmed.match(/^Открыть тред:\s*(\d+)\s*(?:ответ|ответа|ответов)$/))) {
    return `Open thread: ${m[1]} ${Number(m[1]) === 1 ? 'reply' : 'replies'}`;
  }
  if ((m = trimmed.match(/^(\d+)\s+(?:ответ|ответа|ответов)(\s*·\s*[\s\S]+)?$/))) {
    return `${m[1]} ${Number(m[1]) === 1 ? 'reply' : 'replies'}${m[2] || ''}`;
  }
  if ((m = trimmed.match(/^Ответ на:\s*([\s\S]*)$/))) return `Reply to: ${m[1]}`;
  if ((m = trimmed.match(/^Реакция\s+(.+)$/))) return `React ${m[1]}`;
  if ((m = trimmed.match(/^К последним сообщениям\s*\(скрыто:\s*(\d+)\)$/))) return `Jump to latest messages (hidden: ${m[1]})`;
  if ((m = trimmed.match(/^Отправка отложенных сообщений\s*\((\d+)\)\u2026$/))) return `Sending queued messages (${m[1]})…`;
  if ((m = trimmed.match(/^Проголосовало:\s*(\d+)$/))) return `Votes: ${m[1]}`;
  if ((m = trimmed.match(/^Пользователь\s+(.+?)\s+(заблокирован|разблокирован)$/))) {
    return `User ${m[1]} ${m[2] === 'заблокирован' ? 'blocked' : 'unblocked'}`;
  }
  if ((m = trimmed.match(/^Повтор не удался:\s*([\s\S]+)$/))) {
    return `Retry failed: ${m[1] === 'ошибка' ? 'error' : m[1]}`;
  }

  m = trimmed.match(/^(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(\d{4}))?$/i);
  if (m) {
    const months = {
      'января': 'January', 'февраля': 'February', 'марта': 'March', 'апреля': 'April',
      'мая': 'May', 'июня': 'June', 'июля': 'July', 'августа': 'August',
      'сентября': 'September', 'октября': 'October', 'ноября': 'November', 'декабря': 'December',
    };
    const month = months[m[2].toLowerCase()];
    if (month) return m[3] ? `${month} ${m[1]}, ${m[3]}` : `${month} ${m[1]}`;
  }

  m = trimmed.match(/^Точно\s+(.+)\?$/);
  if (m) {
    const verb = RU_TO_EN[m[1]] || m[1];
    return `Confirm ${verb}?`;
  }

  for (const [re, rep] of DYNAMIC_RU_TO_EN) {
    if (re.test(trimmed)) return trimmed.replace(re, rep);
  }
  const sized = trimmed.replace(/\b(\d+(?:[.,]\d+)?)\s+(Б|КБ|МБ|ГБ)(?=[\s·),]|$)/g, (_, n, u) => `${n} ${{ Б: 'B', КБ: 'KB', МБ: 'MB', ГБ: 'GB' }[u]}`);
  if (sized !== trimmed) return sized;

  return null;
}

export function translatePhrase(raw, lang = 'en') {
  if (lang !== 'en' || typeof raw !== 'string' || !HAS_CYRILLIC.test(raw)) return raw;
  const lead = raw.match(/^\s*/)?.[0] || '';
  const trail = raw.match(/\s*$/)?.[0] || '';
  const trimmed = raw.slice(lead.length, raw.length - trail.length);
  if (!trimmed) return raw;

  if (Object.prototype.hasOwnProperty.call(RU_TO_EN, trimmed)) {
    return lead + RU_TO_EN[trimmed] + trail;
  }
  const dynamic = translateDynamic(trimmed);
  if (dynamic !== null) {
    return lead + dynamic + trail;
  }
  return raw;
}

function shouldSkipElement(el) {
  if (!el || typeof el.closest !== 'function') return false;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'PRE') return true;
  if (el.getAttribute?.('data-i18n-skip') === 'true') return true;
  if (el.classList?.contains('avatar') || el.classList?.contains('stack-avatar')) return true;
  if (el.closest('.msg-body, .msg-sender, .reply-quote, .chat-item-name, .chat-item-sender')) {
    return true;
  }
  if (el.closest('.chat-item-sub') && !el.classList?.contains('chat-draft-hint') && !el.classList?.contains('chat-member-hint')) {
    return true;
  }
  if (tag === 'OPTION' && el.value) {
    const t = (el.textContent || '').trim();
    const orig = el.firstChild && origTextMap.has(el.firstChild) ? (origTextMap.get(el.firstChild) || '').trim() : t;
    return !Object.prototype.hasOwnProperty.call(RU_TO_EN, orig);
  }
  if (el.id === 'chatHeaderTitle' || el.id === 'infoRailTitle') {
    const t = (el.textContent || '').trim();
    return t !== 'Выберите чат' && t !== 'Чат' && t !== 'Select a chat' && t !== 'Chat';
  }
  if (el.id === 'railWorkspaceName') {
    const t = (el.textContent || '').trim();
    return t !== 'Все пространства' && t !== 'All workspaces';
  }
  return false;
}

function translateTextNode(node, lang) {
  const parent = node.parentElement;
  if (!parent) return;
  if (lang !== 'en') {
    if (origTextMap.has(node)) {
      const original = origTextMap.get(node);
      if (node.nodeValue !== original) node.nodeValue = original;
      origTextMap.delete(node);
      lastTranslatedTextMap.delete(node);
    }
    return;
  }
  if (shouldSkipElement(parent)) return;
  const current = node.nodeValue || '';
  if (!HAS_CYRILLIC.test(current)) return;
  if (!origTextMap.has(node) || current !== lastTranslatedTextMap.get(node)) {
    origTextMap.set(node, current);
  }
  const source = origTextMap.get(node);
  const next = translatePhrase(source, 'en');
  lastTranslatedTextMap.set(node, next);
  if (next !== current) node.nodeValue = next;
}

function translateAttributes(el, lang) {
  if (!el || el.nodeType !== 1 || typeof el.getAttribute !== 'function') return;
  let stored = origAttrMap.get(el);
  let lastTrans = lastTranslatedAttrMap.get(el);
  for (const attr of TRANSLATABLE_ATTRS) {
    const val = el.getAttribute(attr);
    if (lang === 'en') {
      if (!val || !HAS_CYRILLIC.test(val)) continue;
      if (!stored) {
        stored = {};
        origAttrMap.set(el, stored);
      }
      if (!lastTrans) {
        lastTrans = {};
        lastTranslatedAttrMap.set(el, lastTrans);
      }
      if (!(attr in stored) || val !== lastTrans[attr]) stored[attr] = val;
      const next = translatePhrase(stored[attr], 'en');
      lastTrans[attr] = next;
      if (next !== val) el.setAttribute(attr, next);
    } else if (stored && attr in stored) {
      if (val !== stored[attr]) el.setAttribute(attr, stored[attr]);
      delete stored[attr];
      if (lastTrans) delete lastTrans[attr];
    }
  }
}

function walkSubtree(root, lang, docRef) {
  if (!root) return;
  if (root.nodeType === 3) {
    translateTextNode(root, lang);
    return;
  }
  if (root.nodeType !== 1 && root.nodeType !== 9) return;
  if (root.nodeType === 1) {
    translateAttributes(root, lang);
    if (root.tagName === 'SCRIPT' || root.tagName === 'STYLE') return;
  }
  const walker = docRef.createTreeWalker?.(root, 5 /* SHOW_ELEMENT | SHOW_TEXT */);
  if (walker) {
    let cur = walker.nextNode();
    while (cur) {
      if (cur.nodeType === 3) {
        translateTextNode(cur, lang);
      } else if (cur.nodeType === 1) {
        translateAttributes(cur, lang);
      }
      cur = walker.nextNode();
    }
    return;
  }
  for (const child of Array.from(root.childNodes || [])) {
    walkSubtree(child, lang, docRef);
  }
}

function syncLangButton(docRef, lang) {
  const btn = docRef.getElementById?.('langBtn');
  if (!btn) return;
  const code = lang === 'en' ? 'EN' : 'RU';
  if (btn.textContent !== code) btn.textContent = code;
  const label = lang === 'en'
    ? 'Language: English (switch to Russian)'
    : 'Язык: Русский (переключить на английский)';
  if (btn.getAttribute?.('aria-label') !== label) btn.setAttribute('aria-label', label);
  if (btn.getAttribute?.('title') !== label) btn.setAttribute('title', label);
  if (btn.getAttribute?.('data-lang') !== lang) btn.setAttribute('data-lang', lang);
}

export function getActiveLanguage() {
  return activeLang;
}

export function applyLanguage(nextLang, docRef = globalThis.document) {
  const lang = normalizeLang(nextLang) || 'ru';
  activeLang = lang;
  if (!docRef) return lang;

  isApplying = true;
  try {
    docRef.documentElement?.setAttribute?.('lang', lang);
    docRef.documentElement?.setAttribute?.('data-lang', lang);
    if (lang === 'en') {
      const enTitle = translatePhrase(docRef.title || '', 'en');
      if (enTitle !== docRef.title) docRef.title = enTitle;
    } else if (typeof docRef.title === 'string' && docRef.title.includes('Krug')) {
      docRef.title = docRef.title.replace('Krug — chat', 'Круг — чат');
    }
    if (docRef.body) walkSubtree(docRef.body, lang, docRef);
    syncLangButton(docRef, lang);
  } finally {
    observer?.takeRecords?.();
    isApplying = false;
  }
  return lang;
}

export function initI18n({
  docRef = globalThis.document,
  localStorageRef = globalThis.localStorage,
  navigatorRef = globalThis.navigator,
  locationRef = globalThis.location,
} = {}) {
  let saved = null;
  try {
    saved = localStorageRef?.getItem?.(LANG_STORAGE_KEY) || null;
  } catch {}

  let timeZone = '';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {}

  const browserLanguages = navigatorRef
    ? (Array.isArray(navigatorRef.languages) && navigatorRef.languages.length > 0
      ? navigatorRef.languages
      : (navigatorRef.language ? [navigatorRef.language] : []))
    : [];

  const initial = detectInitialLanguage({
    urlSearch: locationRef?.search || '',
    saved,
    browserLanguages,
    timeZone,
  });

  applyLanguage(initial, docRef);

  const btn = docRef?.getElementById?.('langBtn');
  if (btn && !btn.dataset?.i18nBound) {
    if (btn.dataset) btn.dataset.i18nBound = '1';
    btn.addEventListener('click', () => {
      const next = activeLang === 'en' ? 'ru' : 'en';
      try {
        localStorageRef?.setItem?.(LANG_STORAGE_KEY, next);
      } catch {}
      applyLanguage(next, docRef);
    });
  }

  if (typeof MutationObserver === 'function' && docRef?.body && !observer) {
    observer = new MutationObserver((mutations) => {
      if (isApplying || activeLang !== 'en') return;
      isApplying = true;
      try {
        for (const m of mutations) {
          if (m.type === 'characterData') {
            translateTextNode(m.target, 'en');
          } else if (m.type === 'attributes') {
            translateAttributes(m.target, 'en');
          } else if (m.addedNodes?.length) {
            for (const node of m.addedNodes) walkSubtree(node, 'en', docRef);
          }
        }
      } finally {
        observer.takeRecords?.();
        isApplying = false;
      }
    });
    observer.observe(docRef.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: TRANSLATABLE_ATTRS,
    });
    const titleEl = docRef.querySelector?.('title');
    if (titleEl) {
      observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  }

  return initial;
}
