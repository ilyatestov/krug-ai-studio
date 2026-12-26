# Дизайн-система KRUG (`frontend/DESIGN_SYSTEM.md`)

Единая визуальная система клиентской части KRUG (`frontend/`). Документ описывает существующие CSS-токены, геометрию, типографику, карту экранов, состояния и адаптивные правила.

> **Важно:** два визуальных референса, приложенных пользователем, используются как направление для иерархии, тёмной палитры, круглых аватаров, карточек вложений и toast-уведомлений. Фирменный акцент KRUG сохранён синим (`#2563eb` / `#3b82f6`) без перехода на фиолетовую палитру.

---

## 1. Цветовые токены (`frontend/styles.css`)

| Токен | Светлая тема (`:root`) | Тёмная тема (`[data-theme="dark"]`) | Назначение |
| --- | --- | --- | --- |
| `--bg` | `#eef2f8` | `#0c1220` | Основной холст окна и область сообщений |
| `--panel` | `#ffffff` | `#11192b` | Сайдбар, шапка, композер, карточки, модальные окна |
| `--surface-2` | `#f4f7fc` | `#172238` | Поля ввода, вложенные карточки, фон вкладок |
| `--surface-hover` | `#e9eff8` | `#1e2d48` | Hover-состояние строк, кнопок и карточек |
| `--border` | `#dde5f0` | `rgba(148, 163, 184, 0.15)` | Тонкие разделители (`1px`) |
| `--accent` | `#2563eb` | `#3b82f6` | Активные вкладки, ссылки, индикаторы непрочитанных, фокус |
| `--accent-hover` | `#1d4ed8` | `#60a5fa` | Hover на акцентных элементах |
| `--accent-soft` | `rgba(37, 99, 235, 0.1)` | `rgba(59, 130, 246, 0.18)` | Подсветка активного чата, выделений и цитат |
| `--me-bg` / `--me-bg-grad` | `#2563eb` / `linear-gradient(135deg, #2563eb, #1d4ed8)` | `#2563eb` / тот же градиент | Исходящие пузыри, кнопки «Войти» и отправки |
| `--text` | `#0f172a` | `#f1f5f9` | Основной текст |
| `--muted` | `#526075` | `#a3b2c6` | Вторичный текст, время, подписи (усилен контраст в тёмной теме) |
| `--ok` / `--warn` / `--danger` | `#16a34a` / `#b45309` / `#dc2626` | `#4ade80` / `#d97706` / `#f87171` | Семантические статусы (всегда с текстом/формой, не только цветом) |

---

## 2. Типографика и масштаб

- **Шрифт интерфейса:** `"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`.
- **Код и горячие клавиши:** `ui-monospace, SFMono-Regular, Menlo, monospace`.
- **Масштаб текста пользователя:** `html[data-text-scale="sm" | "md" | "lg"]` (`14.5px` / `16px` / `18px`).
- **Шкала элементов списка и переписки (этап 1):** подписи/время/типы `.chat-item-time`, `.chat-item-kind` — `12px` (`0.75rem`); вкладки и подзаголовки `#sidebarTabs button`, `.chat-item-sub` — `13px` (`0.8125rem`); заголовки чатов `.chat-item-title` — `14.5px` (`0.90625rem`); текст сообщений `.msg-body` — `15px` (`0.9375rem`).
- **Числа:** время, счётчики непрочитанных, размеры файлов и прогресс используют `.tabular-nums` (`font-variant-numeric: tabular-nums`).
- **Контраст и переносы:** заголовки в `auth` используют `text-wrap: balance`; длинные ссылки `.md-link` используют `overflow-wrap: anywhere; word-break: normal;`.

---

## 3. Радиусы, тени и сетка

- **Скругления:**
  - `--radius-sm`: `8px` (компактные кнопки, поля)
  - `--radius-md`: `12px` (вложения, карточки, toast)
  - `--radius-lg`: `18px` (модальные окна, карточки)
  - Пузыри сообщений: `16px` (`5px` со стороны отправителя)
  - Карточка входа `#auth`: `22px`
  - Аватары `.avatar` / `.avatar.sm` / `.avatar.lg`: `999px` (круглые, `40px` / `30px` / `56px`)
- **Адаптивные контрольные точки:**
  - `>= 1360px` (`1440×900`): полноценный 4-колоночный desktop-макет: левый тёмно-синий рельс `#appRail` (`196px`, компактный `.rail-ws-btn`, «Все пространства» без обрезки, активная вкладка с `aria-current="page"`), список чатов (`clamp(276px, 22vw, 312px)`), область диалога и правая панель `#chatInfoRail` («Информация о чате», `268px`).
  - `1040px–1359px` (`1280×800`): `#appRail` остаётся закреплённым, дублирующие кнопки `.topbar #logoutBtn` и `#sidebarNav #notifBtn` скрыты (`#profileBtn` сохранён видимым для E2E), а `#chatInfoRail` автоматически переходит в выдвижной slide-over drawer справа с затемнением `#infoRailBackdrop` (открывается кнопкой `#infoRailOpenBtn`, закрывается по клику на фон, кнопке закрытия, `Escape` или открытию модалки).
  - `<= 1039px` (планшет `721px–900px`): `#appRail` скрыт (используется нижняя панель `#sidebarNav`); `#chatHeader` переносится на 2 строки, чтобы метаданные участников не обрезались; `#chatInfoRail` открывается как slide-over drawer.
  - `<= 720px` (мобильный `390×844` / `430×932`): переключение список ↔ переписка, `#sidebarTabs` в сетке `3×2` (`min-height: 44px`), `#savedChatBtn` `min-height: 44px`, `#chatHeaderActions` в одну компактную горизонтально прокручиваемую строку без висящей 3-й строки для `#infoRailOpenBtn`, нижняя навигация `#mobileBottomNav`, нижний sheet для модалок (`border-radius: 20px 20px 0 0` + ручка `#modalCard::before`). Кнопка `.chat-pin-btn` закреплена в правом нижнем углу строки на всех разрешениях, чтобы не смещать и не перекрывать `.chat-item-time`.
  - `<= 480px`: `.shared-media-tabs` перестраивается в сетку `2×2` без горизонтальной обрезки вкладок.
  - `<= 400px` (`360×740` / `390×844`): `#formatToolbar` сохраняет `flex-wrap: wrap; overflow-x: visible;` для защиты от обрезки, при этом компактные размеры `.format-btns` и `.format-toolbar-right` удерживают панель в одну строку на `390×844`.

---

## 4. Карта экранов и существующих модулей

| Раздел | Файлы | Основные элементы |
| --- | --- | --- |
| Авторизация | `index.html`, `auth-ui.js` | Split-hero `#auth` с тёмно-синей бренд-панелью, полями входа/2FA, OAuth, подвалом |
| Оболочка и панель чата | `chat-info-rail.js`, `icons.js` | Левый рельс `#appRail` с кнопкой активного пространства `#railWorkspaceBtn` и синхронизацией активной вкладки (`aria-current="page"`), правый `#chatInfoRail` и адаптивный drawer `< 1220px`, `#mobileBottomNav` |
| Список чатов | `chat-list.js`, `format-chats.js`, `chat-header.js` | Поиск, 6 вкладок папок (`role="tab"`), «Избранное», выбор пространства, время последнего сообщения (`.chat-item-time.tabular-nums`), выделение отправителя (`.chat-item-sender`), состояние `.is-muted`, кнопка закрепления по hover, нижняя панель `#sidebarNav` |
| Переписка | `feed.js`, `message-window.js`, `message-item.js`, `composer.js`, `format-markdown.js` | Группировка сообщений, ответы, реакции, опросы, треды, голос (`voice.js`), карточки файлов (`.msg-file-btn`) с цветовыми тонами (`tone-doc`/`tone-sheet`/`tone-img`/`tone-archive`/`tone-media`), композер |
| Медиа, файлы и Lightbox | `lightbox.js`, `modals/media-modals.js`, `modals/file-cards.js` | Единый обзор «Материалы» (Фото / Файлы / Голосовые / Ссылки) с переключателем рабочих пространств, карточками файлов `.media-file-card` и прямым скачиванием |
| Участники и профиль | `modals/chat-manage.js`, `modals/user-modals.js` | Карточка профиля и настройки с группировкой (`.modal-section-heading`), роли, приглашения, добавление/удаление |
| Рабочие пространства, задачи и Wiki | `modals/workspace-modals.js`, `modals/task-modals.js`, `modals/wiki-modals.js`, `modals/org-modals.js` | Переключатели «Список \| Канбан» в задачах, поиск `#taskSearchInput`, фильтр «Мои», быстрое назначение исполнителя (`.task-inline-assignee`) и переход в Wiki (`#tasksOpenWikiBtn`); «База знаний» с выбором пространства, карточками разделов, хлебными крошками (`.wiki-breadcrumb`) и безопасным рендерингом Markdown |
| Поиск и справка | `modals/search-help.js` | Быстрый переход `Ctrl+K` с клавиатурной подсказкой, фильтры внутри чата, горячие клавиши |
| Звонки | `calls.js`, `calls-ui.js`, `calls-quality.js` | Баннер входящего звонка, карточка активного звонка |
| Уведомления, офлайн и PWA | `modals/notif-modal.js`, `ui.js`, `offline.js`, `draft-sync.js`, `pwa.js`, `sw.js` | Центр уведомлений (`Новых: X · всего: Y`, переход к сообщению с отметкой прочтения), toast (`toast-ok` / `toast-err`), офлайн-баннер, скрытый `#swUpdateBanner` (без всплывающего окна обновления в углу) |
| E2EE, боты, AI, админка | `modals/e2ee-modals.js`, `modals/bot-modals.js`, `modals/ai-modals.js`, `modals/admin-modals.js` | Копирование токенов/фраз, журналы доставок, RBAC |

---

## 5. Системные состояния и доступность

- **Загрузка:** `.messages-loading` со спиннером, `role="status"` и `aria-busy` на `#messages`.
- **Пустые состояния:** `.messages-empty` с иконкой, заголовком и подсказкой; пустые сообщения в списке чатов, задачах, архиве и поиске.
- **Ошибки и отзыв доступа:** карточки ошибок с кнопкой «Повторить» (`loadChats`, доставки вебхуков, история Wiki), `role="alert"` в формах и оформленной карточке отзыва доступа `.access-notice-card` (акцентная левая полоса `--danger`, мягкий фон `--danger-soft`, компактная кнопка `.access-notice-btn` `align-self: flex-start`; `isAccessDeniedError` / `buildAccessNoticeCard` в `ui.js` для `403`/`404` в Wiki и пространствах — без дублирующего `toast`), `.lightbox-error`, `.msg-thumb-fallback`.
- **Уведомления (toast):** `role="status" aria-live="polite"`, дедупликация; на desktop — сверху по центру (`top: calc(64px + env(safe-area-inset-top, 0px))`), не перекрывая `#sidebarNav`, на мобильном — над нижней панелью (`bottom: calc(82px + env(safe-area-inset-bottom, 0px))`). Тоны: акцентный, `.toast-ok` (зелёный), `.toast-err` (красный).
- **Доступность:** `focus-visible` обводка, `trapFocusInContainer` и восстановление фокуса в модалках, `aria-hidden` на неактивных слоях, `aria-current="true"` на активном чате, `aria-pressed` на фильтрах/цветах, `prefers-reduced-motion: reduce`.
