# Комплексный UX/UI-аудит KRUG (`ilyatestov/krug-ai-studio`)

## 1. Область проверки и методика

Проверка проведена на работающем приложении (`http://localhost:3000/ui`, Playwright CLI на `1440×900` и `390×844`, светлая и тёмная темы, accessibility snapshots и DOM/layout-метрики), а также полным статическим анализом всех клиентских модулей (`frontend/index.html`, `frontend/styles.css`, `frontend/*.js`, `frontend/modals/*.js`).

Ограничения этапа соблюдены: `src/**` (backend), миграции, ACL и API-контракты не изменялись; все модули `frontend/**/*.js` укладываются в лимит ESLint `<= 580` строк.

---

## 2. Найденные проблемы по приоритетам

### P0 — Критические для мобильного UX и доступности (исправлено)

1. **Утечка скрытых подписей композера в Accessibility Tree на экране авторизации (`frontend/styles.css`, `frontend/icons.js`, `frontend/state.js`, `frontend/composer.js`)**
   - На мобильных кнопка-псевдоэлементы `#attachBtn::after`, `#emojiBtn::after`, `#pollBtn::after`, `#voiceBtn::after` попадали в accessibility-дерево даже когда `#app` скрыт при старте (`Файл Эмодзи Опрос Голос`).
   - Исправление: псевдоэлементы `::after` удалены; подписи рендерятся через `<span class="composer-btn-label" aria-hidden="true">`, а `#auth` и `#app` явно переключают `aria-hidden="true"/"false"`.
2. **Обрезка панели действий шапки чата на `390px` (`frontend/styles.css`)**
   - `#chatHeaderActions` был зажат до `max-width: 56%` с горизонтальной прокруткой (`scrollWidth - clientWidth = 114px`) и маской затухания — поиск, участники и настройки чата уходили за правый край экрана.
   - Исправление: на `<= 720px` `#chatHeader` переносится в две строки: `.chat-header-left` занимает первую строку, `#chatHeaderActions` — полную ширину (`7` кнопок `44×44px`, `headerActionsScroll === 0` без скрытия иконок).
3. **Горизонтальное обрезание вкладок папок `#sidebarTabs` на `390px` и неполный ARIA-контракт (`frontend/styles.css`, `frontend/index.html`)**
   - Вкладка `"Архив"` выходила за правую границу (`tabsOverflow = 40px`), а кнопки в `role="tablist"` не имели `role="tab"` и `aria-selected`.
   - Исправление: мобильная сетка `grid-template-columns: repeat(3, minmax(0, 1fr))` (все 6 вкладок видны целиком, `tabsOverflow === 0`) + `role="tab"` и синхронный `aria-selected`.
4. **Недоступно узкие touch-цели кнопок форматирования (`frontend/styles.css`)**
   - Правило `.format-btns button { min-width: 28px }` внизу мобильного медиа-запроса перебивало раннее `min-width: 44px`, давая цели `28×44`–`36×44px`.
   - Исправление: `min-width: 40px; min-height: 44px; padding: 0.2rem 0.35rem;` (проверено в live DOM: `40×44`–`52×44px`).

### P1 — Высокие UX-дефекты состояний, навигации и модальных окон (исправлено)

5. **Пустой экран при переключении чатов и отсутствие защиты от гонки запросов (`frontend/message-window.js`, `frontend/feed.js`, `frontend/chat-header.js`, `frontend/app.js`, `frontend/styles.css`)**
   - При переключении чата область сообщений оставалась пустой до ответа сети; быстрое переключение чата могло отрисовать шапку старого чата после нового; ошибки `loadChats()` проглатывались молча (`catch {}`).
   - Исправление: добавлены `renderLoadingState()` (спиннер + `role="status"` `"Загрузка сообщений…"`), оптимистичный заголовок из кеша, `aria-busy` на `#messages`, проверка актуальности `state.currentChatId !== chatId`, класс `#main.no-chat` (скрывает недоступные кнопки шапки и композер до выбора чата) и карточка ошибки с кнопкой «Повторить» в `loadChats()`.
6. **Сломанная горячая клавиша `Alt+M` (`frontend/modals/search-help.js`)**
   - Обработчик проверял `dom.mediaBtn` вместо `dom.sharedMediaBtn`, из-за чего `Alt+M` не работал. Исправлено на `dom.sharedMediaBtn`.
7. **Чёрный экран при ошибке загрузки изображения в Lightbox и битые миниатюры (`frontend/lightbox.js`, `frontend/state.js`, `frontend/modals/media-modals.js`, `frontend/styles.css`)**
   - При ошибке загрузки слайда Lightbox оставлял пустой тёмный фон, а превью вложений/«Материалы чата» исчезали молча.
   - Исправление: добавлен `.lightbox-error` по центру сцены (очищается при смене слайда/закрытии), `.msg-thumb-fallback` (`"Превью недоступно"`) и fallback в `openSharedMediaModal` (`"Нет фото"`), плюс `role="tab"` и `aria-selected` на вкладках «Материалы чата».
8. **Устаревшее имя/аватар после сохранения профиля и тихие действия в модалках (`frontend/modals/user-modals.js`, `frontend/modals/chat-manage.js`, `frontend/ui.js`)**
   - Сохранение профиля не вызывало `onProfileUpdated()`; быстрый двойной клик по «+ Чат» мог запустить два параллельных `openNewChatModal`; добавление/удаление участников чата проходило без подтверждающего toast; `showToast()` накладывал уведомления друг на друга, а `modalBackdrop` не обновлял `aria-hidden`.
   - Исправление: вызван `onProfileUpdated()`, добавлен guard `isOpeningNewChatModal`, добавлены toast при добавлении/удалении участников, `showToast()` удаляет предыдущий `.toast` и ставит `role="status" aria-live="polite"`, `openModal`/`closeModal` переключают `aria-hidden`.

---

## 3. Верификация после исправлений

- **Unit & регрессионные тесты**: добавлен `tests/ux_ui_audit_fixes.test.ts` (8 проверок реальных JS-модулей с DOM-моками и проверкой инвариантов HTML/CSS).
- **Живой браузер (`playwright-cli`)**:
  - `1440×900` (Auth + Dark workspace + `Alt+M`): 0 ошибок консоли/страницы, нет утечки текста композера на входе, `Alt+M` открывает «Материалы чата» с 4 доступными вкладками (`role="tab"`).
  - `390×844` (список чатов + переписка): `docOverflow = 0`, `tabsOverflow = 0` (`archivedRight = 373`), `headerActionsScroll = 0` (все 7 кнопок шапки видны целиком), `fmtBtns` от `40×44` до `52×44`, `0` ошибок консоли.

---

## 4. Оставшиеся задачи и предложения, требующие backend (`src/**`)

На текущем этапе **не затрагивались** backend-роуты и модель данных. В дальнейших итерациях стоит рассмотреть вместе с `ilyatestov/krug`:

1. **Серверный поиск сообщений внутри чата и пагинация/курсор для длинных результатов (`GET /chats/:id/messages/search`)**: сейчас результаты рендерятся единым списком без подсчёта общего количества и дозагрузки следующих страниц.
2. **Отображение прогресса и отмены загрузки на уровне каждого файла в очереди/композере (`AbortController` + endpoint отзыва/очистки незавершённых вложений)** — сейчас отмена через XHR возможна только для текущей одиночной отправки.
3. **Серверный признак `muted_until` и предпросмотр непрочитанных при наведении/в списке чатов с разделением личных @упоминаний (`unread_mentions_count`)** — позволит показать отдельный индикатор `@` в списке чатов на десктопе и мобильном.
4. **Отдельный E2E-прогон Playwright с моком/тестовыми загрузками медиа** в `tests/e2e/` для автоматического прогона мобильного `390×844` layout в CI.

---

## 5. Этап 2 — доаудит планшета, узких экранов, модальных окон и PWA (`2026-12-25 UTC`)

- **Базовый commit `ilyatestov/krug-ai-studio` (`main`)**: `62a84655c751bcde857d35a31572972744a27538`
- **Сверка с `ilyatestov/krug` (`main`)**: `c7bdf6fcabbced0102c35d0f5642ded204b12273` (`GPT_HANDOFF.md`)
- **Область**: строго клиентские файлы (`frontend/**`, `tests/ux_ui_audit_fixes.test.ts`, `frontend/UX_UI_AUDIT.md`, `AI_STUDIO_HANDOFF.md`). Backend (`src/**`), PostgreSQL и API-контракты не изменялись.

### Исправленные дефекты этапа 2

1. **P1 — Узкий экран `360×740`: обрезка кнопки `#scheduleBtn` в `#formatToolbar` (`frontend/styles.css`)**
   - На `360px` горизонтальный скролл панели форматирования срезал иконку часов `#scheduleBtn` у правого края.
   - Исправление: в `@media (max-width: 400px)` `#formatToolbar` переносится в две строки (`flex-wrap: wrap; overflow-x: visible;`), `.format-btns` занимает первую строку, `.format-toolbar-right` — вторую с выравниванием по правому краю и верхним разделителем.
2. **P1 — Планшет `768×1024`: обрезка счётчика участников в `#chatHeader` (`frontend/styles.css`)**
   - При ширине рабочей области `500px` строка `"Группа · участников: 64 · онлайн: 1"` обрезалась до появления числа.
   - Исправление: добавлено `@media (max-width: 900px) and (min-width: 721px)` с переносом `#chatHeader` в две строки (`.chat-header-left` и `#chatHeaderActions` по `100%`).
3. **P1 — Зависший лоадер и отсутствие `aria-pressed`/копирования в `frontend/modals/bot-modals.js`**
   - В `openWebhookDeliveriesModal` при ошибке сети оставался текст `"Загрузка журнала доставок…"` — заменено на карточку ошибки с кнопкой `"Повторить"`.
   - Фильтры доставок получили `role="group"`, `aria-label="Фильтр доставок"` и `aria-pressed`.
   - В модалке одноразового токена бота добавлена кнопка `"Копировать токен"` с fallback через `tokInput.select()`.
4. **P1 — PWA Service Worker: усиление `notificationclick` и обновление кэша (`frontend/sw.js`)**
   - `CACHE_NAME` поднят с `krug-shell-v40` до `krug-shell-v41`.
   - Добавлена функция `sanitizeNotificationUrl(rawUrl)`: блокирует внешние origin, `//` и `\\`, пропускает только относительные/same-origin пути.
   - При клике по уведомлению существующее окно теперь переходит на `targetUrl` (если `targetUrl !== '/'`) через `client.navigate(targetUrl)` с fallback на `client.focus()`.
5. **P2 — Разрыв URL посередине слова (`frontend/styles.css`)**
   - `.md-link`: заменено `word-break: break-all` на `overflow-wrap: anywhere; word-break: normal;`.
6. **P2 — Доступность, фокус и обратная связь в модалках**
   - `frontend/modals/task-modals.js`: `role="group"`, `aria-label="Фильтр задач"`, `aria-pressed` на фильтрах; при добавлении новой задачи из фильтра `"Готово"` фильтр автоматически переключается на `"Все"`, чтобы новая открытая задача сразу была видна.
   - `frontend/modals/e2ee-modals.js`: выделение фразы по `focus` и кнопка `"Копировать фразу"` с fallback через `phraseInp.select()`.
   - `frontend/modals/scheduled-modals.js`: фокус на пустое/прошлое поле при невалидной отправке и защита `if (stack.isConnected)` перед переоткрытием после `POST`.
   - `frontend/modals/admin-modals.js`: подтверждающие `showToast(...)` при блокировке/разблокировке пользователя и создании вебхука, `del.title = 'Удалить вебхук'`.
   - `frontend/modals/chat-actions.js`: `role="alert"` для блока ошибок опроса, фокус на первый пустой вариант ответа, скрытие битого `<img>` в `openAttachmentCaptionModal`.
   - `frontend/modals/media-modals.js`: `showTileFallback` (`"Нет фото"`) в `openWorkspaceMediaModal` при ошибке загрузки миниатюры.

### Результаты проверки этапа 2

- **Регрессионные тесты (`tests/ux_ui_audit_fixes.test.ts`)**: расширено с 8 до **15** проверок (реальное исполнение `sw.js` в `vm`, DOM-проверки `task-modals`, `bot-modals`, `scheduled-modals`, `chat-actions`, `media-modals`, CSS-правил и E2EE-модалки) — **15/15 pass**.
- **Полный набор тестов (`npm test`)**: **212/212 pass** (62 suites, 0 fail).
- **Живой браузер (`playwright-cli`, `http://localhost:3000/ui`, 0 console/page errors)**:
  - `768×1024` (светлая тема): `docOverflow = 0`, `headerWrap = "wrap"`, `metaText = "Группа · участников: 64 · онлайн: 1"`, `metaClipped = false`, `actionsOverflow = 0`, `.md-link` (`overflowWrap: "anywhere"`, `wordBreak: "normal"`).
  - `360×740`: `docOverflow = 0`, `fmtScroll = 0`, `fmtWrap = "wrap"`, `#scheduleBtn` полностью виден (`left: 309`, `right: 353`), `headerActionsOverflow = 0`.
  - Временная папка `.playwright-cli/` удалена после проверки; скриншоты в репозиторий не коммитятся.
- **Примечание**: `.msg-actions` на мобильных намеренно сохраняет `flex-wrap: nowrap; overflow-x: auto;` для компактной высоты пузырей сообщений при прокрутке пальцем.

---

## 6. Этап 3 — завершающий проход по оставшимся модалкам, списку чатов, голосу и поиску (`2026-12-25 UTC`)

- **Базовый commit `ilyatestov/krug-ai-studio` (`main`)**: `62a84655c751bcde857d35a31572972744a27538`
- **Сверка с `ilyatestov/krug` (`main`)**: `c7bdf6fcabbced0102c35d0f5642ded204b12273` (`GPT_HANDOFF.md`, новых коммитов от GPT на момент запуска не было)
- **Область**: только клиент (`frontend/**`, `tests/ux_ui_audit_fixes.test.ts`, `frontend/UX_UI_AUDIT.md`, `AI_STUDIO_HANDOFF.md`). Backend (`src/**`), PostgreSQL и API-контракты не изменялись.

### Исправленные дефекты этапа 3

1. **P1 — `frontend/modals/ai-modals.js`: невалидный `POST` для «Сводка треда» и live-регионы**
   - Нажатие «Сводка треда» с пустым `parentInp` отправляло `{ mode: 'thread', parent_id: 0 }` вместо валидации. Добавлены проверка целого `parentId > 0`, toast и фокус на `parentInp` (единообразно с расшифровкой и переводом).
   - Для `sumOut`, `searchOut` и `msgOut` добавлены `role="status"` и `aria-live="polite"`.
2. **P1 — `frontend/modals/wiki-modals.js`: пустой экран при ошибке истории и необработанная ошибка возврата**
   - В `renderHistory()` при ошибке сети показывался пустой контейнер (только toast) — заменено на карточку ошибки с кнопкой «Повторить».
   - В `backBtn` (`renderView`) добавлены защита `disabled` и `try/catch` с уведомлением `showToast`.
3. **P1 — `frontend/modals/org-modals.js`: необработанная ошибка возврата к списку организаций**
   - В `backBtn` (`renderDetail`) добавлены защита `disabled` и `try/catch` с уведомлением `showToast`.
4. **P2 — `frontend/modals/search-help.js`: тихое скрытие ошибки серверного поиска**
   - В быстром переходе (`Ctrl+K`) при сбое `/search` строка статуса молча скрывалась; теперь она сохраняет текст `"Не удалось выполнить поиск на сервере — показаны локальные чаты"` и размечена `role="status" aria-live="polite"`.
5. **P2 — Доступность списка чатов, плеера голосовых и палитры пространств**
   - `frontend/chat-list.js`: активный чат помечается `aria-current="true"`, бейдж непрочитанных получает `aria-label="Непрочитанных сообщений: N"`.
   - `frontend/voice.js`: ползунок перемотки `seekInput` обновляет `aria-valuetext` (`"0:13 / 1:05"`).
   - `frontend/modals/workspace-modals.js`: кнопки выбора цвета `.ws-color-pick` выставляют и синхронизируют `aria-pressed`.
6. **PWA cache bump (`frontend/sw.js`)**
   - `CACHE_NAME` поднят с `krug-shell-v41` до `krug-shell-v42`.

### Проверено без необходимости правок

- `frontend/index.html`: `#offlineBanner`, `#incomingCallBanner` (`role="alertdialog" aria-live="assertive"`), `#callOverlay` (`role="dialog"`) уже имеют корректные ARIA-роли.
- `frontend/calls-ui.js`: кнопки микрофона/камеры/экрана уже синхронизируют `aria-pressed`.
- `frontend/modals/user-modals.js`: вызов `enableWebPush()` уже обёрнут в `.catch(...)` и `.finally(...)`.

### Результаты проверки этапа 3

- **Регрессионные тесты (`tests/ux_ui_audit_fixes.test.ts`)**: расширено с 15 до **21** проверки — **21/21 pass**.
- **Полный набор тестов (`npm test`)**: **218/218 pass** (62 suites, 0 fail).
- **Живой браузер (`playwright-cli`, `http://localhost:3000/ui`, `1280×800`, 0 console/page errors)**:
  - `activeAriaCurrent: 1` (`.chat-item-main[aria-current="true"]`).
  - Быстрый переход (`#quickSwitchBtn`): `input[aria-label="Глобальный поиск"]` рядом с `role="status" aria-live="polite"`.
  - Модалка рабочих пространств (`#workspaceManageBtn`): `.ws-color-pick` отдают `["true", "false", "false", "false", "false", "false"]`.
  - `.playwright-cli/` удалена после проверки.

---

## 7. Этап 5 — визуальная полировка по референсам KRUG и `DESIGN_SYSTEM.md` (`2026-12-25 UTC`)

- **Контекст**: учтены два приложенных визуальных референса и задача `AI_STUDIO_HANDOFF.md` §0B (`874001a6`). Фирменный синий акцент KRUG (`#2563eb` / `#3b82f6`) сохранён.
- **Изменения**:
  - `frontend/DESIGN_SYSTEM.md` — оформлена дизайн-система: светлая/тёмная палитра, типографика, радиусы, адаптивные точки (`360`/`390`/`430`/`720`/`768–900`/`1280`/`1440px`), карта экранов и стандарты доступности.
  - `frontend/styles.css` — уточнена тёмная сланцево-синяя палитра (`#0c1220`, `#11192b`, `#172238`), круглые аватары (`999px`) с мягкими градиентами, активная синяя вкладка папок `#sidebarTabs`, мягкий радиальный фон ленты, пузыри `16px` с градиентом для исходящих, структурированные карточки файлов, полированный экран входа `#auth` и toast в левом нижнем углу на desktop (над нижней панелью на мобильном) с семантическими классами `.toast-ok` / `.toast-err`.
  - `frontend/message-item.js` — структурированная карточка файла внутри `.msg-file-btn` (иконка файла, имя, размер `.tabular-nums`, стрелка скачивания) с сохранением `downloadOrPreviewFile` и `aria-label`.
  - `frontend/ui.js` — `showToast` добавляет классы `.toast-ok` / `.toast-err` по смыслу сообщения, сохраняя точный `textContent` и `role="status"`.
  - `frontend/sw.js` — `CACHE_NAME` поднят с `krug-shell-v43` до `krug-shell-v44`.
  - `tests/ux_ui_audit_fixes.test.ts` — добавлен регрессионный тест этапа 5 (всего **24** проверки).
- **Примечание**: иконка `/icon-192.png` не перезаписывалась, чтобы сохранить консистентность с PWA/Android. Правая контекстная панель на desktop остаётся в модалках («Участники», «Материалы чата», «Настройки»), чтобы не сжимать ленту сообщений и не ломать существующие контракты.

---

## 8. Этап 6 — адаптивный drawer чата, обновление Wiki и «Файлов», группировка настроек (`2026-12-25 UTC`)

- **Базовый commit `ilyatestov/krug-ai-studio` (`main`)**: `ee7b6727e0f13e3265936a296b70645f961d729a` (зелёные проверки CI 5/5).
- **Сверка с `ilyatestov/krug` (`main`)**: `74f8d3d0` (`GPT_HANDOFF.md` — server-only Issue #107, `src/**` не затрагивались).
- **Что улучшено**:
  1. **Адаптивный slide-over drawer «Информация о чате» (`< 1220px`) и координация слоёв (`frontend/index.html`, `frontend/chat-info-rail.js`, `frontend/styles.css`)**:
     - Добавлен `#infoRailBackdrop` и адаптивное поведение `#chatInfoRail.is-drawer-open` на ширине `< 1220px`: панель открывается по `#infoRailOpenBtn`, закрывается по кнопке закрытия, клику по backdrop, `Escape`, расширению окна `>= 1220px` и **автоматически** при открытии `#modalBackdrop` (исключено перекрытие модалки и drawer на узких экранах).
     - Синхронизировано активное состояние `#appRail` (`setActiveRailButton` обновляет `.active` и `aria-current="page"`, а после закрытия модалки возвращает подсветку на `#railChatsBtn`).
  2. **Единые «Файлы» и переработанная «База знаний» (Wiki) (`frontend/modals/file-cards.js`, `frontend/modals/media-modals.js`, `frontend/modals/wiki-modals.js`, `frontend/app.js`, `frontend/styles.css`)**:
     - В общих материалах чата и рабочего пространства выделен скроллируемый контент `.shared-media-scroll`, добавлен переключатель пространства `#mediaWorkspaceSelect` и карточки файлов `.media-file-card` с цветовой маркировкой типов (`getFileTone`) и прямым скачиванием (`triggerFileDownload`, включая `KrugAndroid.saveBase64File`).
     - На узких экранах (`<= 480px`) вкладки `.shared-media-tabs` перестроены в сетку `2×2` (исправлена обрезка вкладки «Ссылки» у правого края на `390px`).
     - В «Базе знаний» добавлен переключатель рабочего пространства `#wikiWorkspaceSelect`, карточки разделов `.wiki-page-card` с иконками, навигация `.wiki-breadcrumb`, метаданные `.wiki-doc-meta` и безопасный рендеринг Markdown в `.wiki-content-view` (`renderSafeMarkdownHtml`, экранирует HTML/небезопасные ссылки). Модалки `.wiki-modal-view` и `.shared-media-view` расширены до `760px` на desktop.
  3. **Единые цветовые тона файлов и сгруппированные настройки (`frontend/format-markdown.js`, `frontend/format.js`, `frontend/message-item.js`, `frontend/modals/user-modals.js`, `frontend/styles.css`)**:
     - `getFileTone(filename)` (`tone-sheet` / `tone-img` / `tone-archive` / `tone-media` / `tone-doc`) применён единообразно в ленте сообщений, правой панели чата и модалке файлов.
     - В настройках профиля добавлены смысловые заголовки секций `.modal-section-heading`: «Профиль», «Приватность и уведомления», «Внешний вид», «Безопасность и устройства».
     - Убран `backdrop-filter: blur(2px)` с `#modalBackdrop`, задан фон `html, body { background: var(--bg); }`, а на `<= 420px` разрешён перенос `#chatHeaderActions`.
  4. **PWA Service Worker (`frontend/sw.js`)**:
     - В `SHELL_ASSETS` добавлен `'/modals/file-cards.js'`, `CACHE_NAME` поднят до `krug-shell-v51`.
- **Верификация**:
  - Все 49 клиентских JS-модулей укладываются в лимит `<= 580` строк (макс. `577`).
  - `tests/ux_ui_audit_fixes.test.ts`: **26/26 pass** (добавлен регрессионный тест #26); полный `npm test`: **223/223 pass** (62 suites, 0 fail).
  - Живой браузер (`playwright-cli`, `http://localhost:3000/ui`, `0` console/page errors): подтверждены `1440×900` (активный `#appRail`, создание и Markdown-рендер Wiki, переключатель пространств, 4 секции настроек), `900×760` (планшетный drawer `#chatInfoRail.is-drawer-open`), `390×844` и `360×740` (drawer + авто-закрытие при открытии модалки, сетка `2×2` `.shared-media-tabs` без обрезки, `scrollWidth === clientWidth`). Временная папка `.playwright-cli/` удалена.

---

## 9. Этап 7 — переключатель пространств в `#appRail` и интерактивные задачи/Канбан (`2026-12-25 UTC`)

- **Сверка с `ilyatestov/krug` (`main`)**: `64a3f4fd` (`GPT_HANDOFF.md` §0E/§0F — аудит Issue #107 по транзакционному удалению файлов; только backend, AI Studio не затрагивает `src/**`).
- **Что улучшено**:
  1. **Переключатель рабочего пространства в левом рельсе `#appRail` (`frontend/index.html`, `frontend/chat-info-rail.js`, `frontend/styles.css`)**:
     - Под логотипом KRUG добавлена кнопка `#railWorkspaceBtn` с цветным индикатором `#railWorkspaceDot` и названием активного пространства `#railWorkspaceName` («Все пространства» либо имя и цвет выбранного пространства).
     - Значение синхронизируется автоматически через `syncWorkspaceButton()` при изменении `state.activeWorkspaceId`, `state.workspaces` и `#workspaceSelect`.
  2. **Интерактивные задачи и Канбан (`frontend/modals/task-modals.js`, `frontend/app.js`, `frontend/styles.css`)**:
     - Добавлен живой поиск `#taskSearchInput` (`Поиск задач…`) и фильтр `Мои` (`data-filter="mine"` — только открытые задачи текущего пользователя, после `[Все, Открытые, Готово]`).
     - На карточках Канбана и строках списка добавлен встроенный селектор исполнителя `.task-inline-assignee` (`PUT /chats/:id/tasks/:taskId`), позволяющий в один клик переназначить задачу и переместить её между колонками **«Новые»** и **«В работе»**.
     - Добавлена кнопка быстрого перехода `#tasksOpenWikiBtn` (`Wiki ›`) для открытия «Базы знаний» активного пространства; в `frontend/app.js` `openActiveWorkspaceWiki()` при таком переходе переводит активную подсветку левого рельса с `#railTasksBtn` на `#railWikiBtn`.
  3. **Подсказка навигации в глобальном поиске и обновление SW (`frontend/modals/search-help.js`, `frontend/sw.js`)**:
     - При открытии `Ctrl+K` с пустым полем ввода отображается подсказка по клавиатурной навигации (`↑↓` / `Enter`).
     - `CACHE_NAME` в `frontend/sw.js` поднят с `krug-shell-v51` до `krug-shell-v52`.
- **Верификация**:
  - Все 49 клиентских JS-модулей укладываются в лимит `<= 580` строк (`frontend/app.js` — `576` строк).
  - `tests/ux_ui_audit_fixes.test.ts`: **27/27 pass** (добавлен регрессионный тест #27); полный `npm test`: **224/224 pass** (62 suites, 0 fail).
  - Живой браузер (`playwright-cli`, `http://localhost:3000/ui`, `0` console/page errors): подтверждены `1440×900` (синхронизация `#railWorkspaceBtn` при создании/выборе пространства, переназначение задачи в Канбане с `PUT 200` и переносом в «В работе», фильтр «Мои», поиск по задачам, переход `#tasksOpenWikiBtn` со сменой активной вкладки `#appRail` на `#railWikiBtn`) и `390×844` (Канбан-модалка без горизонтального переполнения, `docOverflow === 0`). `.playwright-cli/` удалена.

---

## 10. Этап 8 — скрытие `#swUpdateBanner`, время и отправитель в списке чатов, центр уведомлений (`2026-12-26 UTC`)

- **Что улучшено**:
  1. **Убран всплывающий баннер обновления приложения в правом нижнем углу (`frontend/pwa.js`, `frontend/styles.css`)**:
     - `showUpdateBanner(worker)` продолжает сохранять ссылку `waitingWorker`, но оставляет `#swUpdateBanner` скрытым (`hidden` + `display: none !important`), не мешая работе в углу окна и сохраняя совместимость со статическими тестами `tests/p2_1_ux_a11y_pwa.test.ts`.
  2. **Информативный список чатов (`frontend/format-chats.js`, `frontend/format.js`, `frontend/chat-list.js`, `frontend/styles.css`)**:
     - Добавлен и экспортирован `formatChatPreviewTime(iso, now)` (время за сегодня, день недели за неделю, дата для старых).
     - В строках списка чатов выводятся `.chat-item-time.tabular-nums`, выделенный префикс отправителя `.chat-item-sender` и класс `.is-muted` (приглушённый бейдж непрочитанных).
     - Убрана толстая левая полоса у `.chat-item.active`, `.chat-pin-btn:not(.pinned)` скрывается до hover на устройствах с указателем (`@media (hover: hover)`), скрыт дублирующий `.chat-item-kind` при наличии времени, ширина `#sidebar` на широких экранах — `clamp(260px, 20.5vw, 292px)`.
  3. **Центр уведомлений (`frontend/modals/notif-modal.js`, `frontend/modals/user-modals.js`, `frontend/modals.js`, `frontend/chat-header.js`, `frontend/styles.css`)**:
     - Вынесен отдельный модуль `frontend/modals/notif-modal.js` (`98` строк): сводка `Новых: X · всего: Y`, кнопка «Прочитать все», подсветка `.notif-item.is-unread`, тип события с временем и кнопка «Перейти к сообщению» (отмечает уведомление прочитанным через `POST /users/me/notifications/read` с `[n.id]` и переходит через `onJumpToMessage`).
     - Ширина `#modalCard` для `.ws-modal-view`, `.thread-view`, `.notif-modal-view` увеличена до `min(640px, 100%)`.
  4. **PWA и тесты (`frontend/sw.js`, `tests/ux_ui_audit_fixes.test.ts`)**:
     - В `SHELL_ASSETS` добавлен `'/modals/notif-modal.js'`, `CACHE_NAME` поднят с `krug-shell-v52` до `krug-shell-v53`.
     - Добавлен регрессионный тест #28; полный `npm test`: **225/225 pass** (62 suites, 0 fail).
- **Верификация**: `compile_applet`, `lint_applet` (50 JS-модулей `<= 580` строк), `npm test` (225/225 pass) и `playwright-cli` (`swDisplay: "none"`, время/отправитель в списке, модалки уведомлений и пространств, `390×844`, `0` ошибок консоли; `.playwright-cli/` удалена).

---

## 11. Этап 9 — устойчивость Wiki и пространств при отзыве доступа (`403`/`404`) (`2026-12-26 UTC`)

- **Контекст координации**: сверено с `ilyatestov/krug/main` `GPT_HANDOFF.md` (`ca8e622e`, §§0I–0L: Draft PR #109 `GET /workspaces/:workspace_id` live ACL и Issue #110 Wiki live ACL). Backend не затрагивался; улучшения выполнены строго в клиентской части для корректной реакции UI на `403`/`404`.
- **Что улучшено**:
  1. **Общие хелперы `frontend/ui.js`**: добавлены `isAccessDeniedError(err)` (`403` / `404`) и `buildAccessNoticeCard(message, { actionLabel, onAction })` (`role="alert"`).
  2. **База знаний (`frontend/modals/wiki-modals.js`)**:
     - Исправлен баг переключения `#wikiWorkspaceSelect`: `currentWsId` и `currentWsName` откатываются к предыдущему пространству (вместе с `wsSel.value`), если загрузка Wiki нового пространства завершилась ошибкой.
     - ID полей формы редактора используют актуальный `currentWsId` вместо исходного `workspaceId`.
     - При `403`/`404` во время поиска, открытия страницы, возврата к списку, сохранения, удаления или истории с экрана убираются устаревшие страницы и отображается карточка отзыва доступа (`role="alert"`) с кнопкой «Закрыть». Уточнено сообщение ошибки `403` при экспорте.
  3. **Рабочие пространства (`frontend/modals/workspace-modals.js`)**:
     - При `403`/`404` в `GET /workspaces/:id` список пространств обновляется (`loadList()` + `renderListView()`), удаляя устаревшую карточку.
     - При `403`/`404` во время фонового `refresh()` активной карточки сбрасывается `selectedDetail`, показывается уведомление `'Доступ к пространству изменён'` и возвращается список.
  4. **PWA и тесты (`frontend/sw.js`, `tests/ux_ui_audit_fixes.test.ts`)**:
     - `CACHE_NAME` поднят с `krug-shell-v53` до `krug-shell-v54`.
     - Добавлен регрессионный тест #29.

---

## 12. Этап 0 — аудит реальных экранов перед визуальной доводкой (`2026-12-26 UTC`, без правок кода)

- **База**: `ilyatestov/krug/main` = `fc6ef8f6` (`GPT_HANDOFF.md` §0M); `ilyatestov/krug-ai-studio/main` = `d0e7d6d9` (`AI_STUDIO_HANDOFF.md` §0I, код на `32f664cd`). Все 12 проверенных файлов `frontend/**` отличаются от `krug/main` (`chat-info-rail.js` и `modals/notif-modal.js` есть только в зеркале).
- **Скриншоты (сохранены вне репозитория, `.aistudio/artifacts/computer_use/`)**: `audit_01_1440_light.png`, `audit_02_1440_dark.png`, `audit_03_1280_light.png`, `audit_04_768_light.png`, `audit_05_390_list.png`, `audit_06_390_chat.png`, `audit_07_ws_list.png`, `audit_08_ws_detail.png`, `audit_09_wiki_normal.png`, `audit_10_wiki_empty.png`, `audit_11_wiki_403.png`, `audit_12_ws_403.png`.

| # | Экран | Конкретная проблема (путь / селектор / факт) | Серьёзность | Скриншот до | Предлагаемое решение |
| --- | --- | --- | --- | --- | --- |
| 1 | Desktop `1280×800`, `1440×900` (оболочка) | 4 колонки одновременно сжимают диалог до `554px` (`43%`) и список чатов до `262px` на `1280×800`: обрезаются все русские названия чатов и метаданные шапки. Дублируются `Выйти`, `Уведомления`, `Профиль`, `Все пространства` (`#railWorkspaceBtn` обрезается до `Все пространст…` + `#workspaceSelect`), `Тёмная тема`, `Закрепить чат`; кнопка левого рельса оторвана от `#chatInfoRail`. | High | `audit_01_1440_light.png`, `audit_02_1440_dark.png`, `audit_03_1280_light.png` | На `< 1360px` сворачивать `#chatInfoRail` в drawer (расширяет переписку до `~822px`), убрать визуальные дубли в `.topbar`/`#sidebarNav`/`#workspaceSelect` (сохранив `#profileBtn` для E2E), выровнять `.chat-item-time` по единой правой линии без резерва под скрытую `.chat-pin-btn`. |
| 2 | Mobile `390×844` (чат и список) | `#chatHeader` занимает `146px` (8 иконок в 2 строки, одинокая кнопка `#infoRailOpenBtn` на 2-й строке). Нижняя панель с форматированием и пустой полустрокой иконок забирает ещё `~205px`. На переписку `#messages` остаётся `440px` из `844px` (`52%`). На списке чатов `#sidebarNav` дублирует верх/низ. | High | `audit_05_390_list.png`, `audit_06_390_chat.png` | На `<= 720px` схлопнуть `#chatHeader` в одну строку `56–60px` (аватар, название, звонок/инфо/`…`), убрать пустую строку над полем ввода (вернуть ленте `+150–180px`), упростить нижний блок списка чатов. |
| 3 | Список чатов + модалки `Рабочие пространства` и `Wiki` | В списке время `13:05` у активного чата смещено влево из-за видимой `.chat-pin-btn`. В `.ws-detail-top` кнопки растянуты `space-between` с пустотами; длинное имя в `.ws-sub-row` сваливает `Убрать` вниз. При смене `#wikiWorkspaceSelect` заголовок модалки остаётся старым (`Запуск продукта KRUG · Q1` при открытом `Пустой архивный отдел`). | Medium | `audit_01_1440_light.png`, `audit_08_ws_detail.png`, `audit_09_wiki_normal.png`, `audit_10_wiki_empty.png` | Убрать резерв ширины под скрытый pin, сгруппировать `.ws-detail-top` компактно слева (`Показать чаты` справа), зафиксировать `flex-nowrap` + `min-width: 0` в `.ws-sub-row`, обновлять `<h3>` заголовок модалки Wiki при смене пространства. |
| 4 | Все экраны (типографика и touch-цели) | `51` кнопка `< 44px` (`17` `< 32px`) на desktop; на `390×844` кнопка `#savedChatBtn` — `366×28px`. Разнобой шрифтов: время `11.36px` (слабый контраст в тёмной теме), вкладки `12.16px`, заголовок чата `14.72px`, сообщения `14.88px`, `body 16px`. | Medium | `audit_01_1440_light.png`, `audit_02_1440_dark.png`, `audit_05_390_list.png` | Выровнять шкалу (`12 / 13 / 14.5 / 15px`), усилить контраст времени в тёмной теме, поднять высоту кнопок тулбаров до `32–36px` на desktop и `>= 44px` на mobile (`<= 720px`, включая `#savedChatBtn`). |
| 5 | Wiki и пространства (`403` / `toast`) | При `403` одновременно показаны inline-карточка `role="alert"` и дублирующий `toast`, который перекрывает кнопку `+ Чат` в левом нижнем углу `#sidebarNav`. Карточка ошибки не имеет визуального акцента/иконки, кнопка `Закрыть` растянута на всю ширину. | Medium | `audit_11_wiki_403.png`, `audit_12_ws_403.png` | Не дублировать `toast`, когда открыта inline-карточка `role="alert"`, оформить `buildAccessNoticeCard` спокойным акцентом и компактной кнопкой, сместить desktop `toast` выше `#sidebarNav`. |

- **План на этап 1 (только 3 главных направления, до согласования код не меняется)**:
  1. Оболочка desktop (`1280×800` / `1440×900`): автосворачивание `#chatInfoRail` в drawer на `< 1360px`, чистка дублирующихся контролов (`Выйти`, `Тёмная тема`, `Уведомл.`, `Все пространства`) с сохранением `#profileBtn`, выравнивание правой линии `.chat-item-time`.
  2. Мобильная версия (`390×844`): компактная однострочная шапка чата (`~56–60px`), убрать лишнюю строку над полем ввода (плюс `>= 44px` на `#savedChatBtn`).
  3. Единый ритм и синхронизация: шкала шрифтов/контраст времени, фикс `.ws-detail-top`/`.ws-sub-row`, обновление заголовка модалки Wiki при смене пространства, перенос `toast` без перекрытия `#sidebarNav` и без дубля с `role="alert"`.

---

## 13. Этап 1 — визуальная доводка по 3 согласованным направлениям (`2026-12-26 UTC`, `READY_FOR_REVIEW`)

- **База**: `ilyatestov/krug-ai-studio/main` = `d0e7d6d9` (код на `32f664cd`); `ilyatestov/krug/main` = `fc6ef8f6` (`GPT_HANDOFF.md` §0M).
- **Изменённые файлы кода**: `frontend/chat-info-rail.js` (`440` строк), `frontend/ui.js` (`392` строки), `frontend/modals/wiki-modals.js` (`574` строки), `frontend/styles.css`. Не затрагивались: `src/**`, SQL, миграции, ACL, API-контракты, `frontend/sw.js` (остаётся `krug-shell-v54`), `android/**`, `tests/**`.
- **Скриншоты после правок (вне репозитория, `.aistudio/artifacts/computer_use/`)**: `after_01_1440_light.png`, `after_02_1440_dark.png`, `after_03_1280_light.png`, `after_04_768_light.png`, `after_05_390_list.png`, `after_06_390_chat.png`, `after_08_ws_detail.png`, `after_09_wiki_normal.png`, `after_10_wiki_empty.png`, `after_11_wiki_403.png`.

### Измерения до → после

| Метрика | До (`audit_*`) | После (`after_*`) | Изменение |
| --- | --- | --- | --- |
| `1280×800`: ширина области чата | `554px` (`43%`) | `802px` (`63%`) | `+248px` (`#chatInfoRail` в drawer `< 1360px`) |
| `1280×800`: `#sidebar` / `#railWorkspaceBtn` | `262px` / «Все пространст…» | `282px` / «Все пространства» (`rwClip: false`) | без обрезки |
| `1440×900` & `1280×800`: дубли `.topbar #logoutBtn` / `#sidebarNav #notifBtn` | видны | `0×0` (скрыты), `#profileBtn` видим (`140×38` / `125×38`) | E2E совместимо |
| `1440×900`: правый край `.chat-item-time` | разброс на закреплённой строке | `[486, 486, 486]` (`1280`: `[456, 456, 456]`, `390`: `[369, 369, 369]`) | ровная ось |
| `1440×900` dark: `--muted` | `#94a3b8` | `#a3b2c6` | выше контраст |
| Desktop `toast` | нижний левый угол (перекрывал `+ Чат`) | `top: 64px, left: 691px` (сверху по центру) | без перекрытия |
| `390×844`: `#chatHeader` / строки кнопок | `146px` / 2–3 строки | `96px` / `1` строка | `-50px` |
| `390×844`: `#formatToolbar` | 2 строки (полупустая верхняя/нижняя) | `49px` (1 компактная строка, `flex-wrap: wrap` сохранён) | экономия места |
| `390×844`: `#messagesWrap` (высота ленты) | `440px` (`52%`) | `537px` (`64%`) | `+97px` |
| `390×844`: `#savedChatBtn` / `#sidebarTabs button` | `28px` / `< 44px` | `44px` / `44px` | touch-цели соблюдены |
| Desktop `under32` кнопок (`1440` / `1280`) | `17` | `13` / `10` | меньше мелких кнопок |
| Wiki `<h3>` при смене пространства | старое название | `База знаний · Пустой архивный отдел` | синхронизировано |
| Wiki `403` | дубль `toast` + полная ширина кнопки | `toasts: 0`, `.access-notice-card` (`720px`), кнопка `71px` | без дубля и перегруза |
| `.ws-detail-top` / `.ws-sub-row` | `space-between` / перенос `Убрать` | компактно слева (`Показать чаты` справа) / 1 строка (`42–53px`) | ровная сетка |

### Известные ограничения и заметки

- В ходе визуальной проверки после первой сборки выявлены и сразу устранены 2 дефекта на `390×844`: наложение мобильной `.chat-pin-btn` на время `13:34` и лишний перенос `#formatToolbar` на 2 строки (`after_05_390_list.png` и `after_06_390_chat.png` пересняты после фикса).
- `frontend/sw.js` намеренно не обновлялся (ограничение этапа 1); при деплое/публикации потребуется отдельное согласование на bump версии кэша.
- На desktop остаются `51` кнопка `< 44px` (`13` `< 32px` на `1440px`) — компактные иконки тулбаров и пина для плотного desktop-режима.
- Android/APK не тестировались; скриншоты сняты в Chromium на мок-ответах API из-за локального rate-limit `429` на массовом сидировании.
- Проверки выполнены в workspace (`226/226` тестов, `compile_applet`, `lint_applet`) и требуют независимого ревью GPT после GitHub Sync Push.

---

## 14. Этап 2 — доводка Admin, Tasks/Kanban, контраста тёмной темы и desktop hit-areas (`2026-12-26 UTC`, `READY_FOR_REVIEW`)

- **Контекст**: сверено с `ilyatestov/krug/main` `GPT_HANDOFF.md` = `ab30521c` (`§0P` и `§0Q`: `480b446e` принят в принципе к точечному переносу; PR #111 merged as `cb887d3e`; Draft PR #112 по Issue #110 Wiki ACL в работе).
- **Изменённые файлы кода**: `frontend/modals/admin-modals.js` (`441` строка), `frontend/modals/task-modals.js` (`525` строк), `frontend/styles.css`, `tests/ux_ui_audit_fixes.test.ts` (тест #31). Не затрагивались: `src/**`, SQL, миграции, ACL, API-контракты, `frontend/sw.js` (`krug-shell-v54`), `android/**`, `ilyatestov/krug`.
- **Что улучшено по реальным скриншотам**:
  1. **Панель администратора (`admin-modals.js`, `styles.css`)**:
     - Модалка расширена через `#modalCard:has(.admin-modal-view)` (`min(760px, 100%)`), добавлена 5-колоночная KPI-сетка (`.admin-kpi-grid`: Пользователи, Онлайн, Чаты, Сообщения, Файлы; 2 колонки на `<= 720px`) и читаемая строка кэша/RAM/рендера (`.admin-metrics-row`).
     - Строки `.admin-user-row` и `.admin-session-row` выровнены в одну строку на desktop (`flex-nowrap`, ellipsis, компактный `.admin-role-select` `132px`; на mobile — аккуратный вертикальный блок).
     - Убраны inline-стили у вебхуков и логов (`.admin-tools-grid`, `.admin-webhook-row`, `.admin-webhook-form` на 4 колонки, `.admin-log-line` monospace); кнопка удаления вебхука переведена с `✕` на иконку `trash` (`setButtonIcon`).
  2. **Задачи и Канбан (`task-modals.js`, `styles.css`)**:
     - В представлении «Список» подключён общий `formatDueBadge(due_date, is_done, todayIso)`: формат `DD.MM.YYYY` и подсветка просрочки `.is-overdue` теперь едины со списком и Канбаном.
     - Подвал карточки Канбана разделён на `.kanban-card-foot` (селект/бейдж исполнителя на всю ширину) и `.kanban-foot-bottom` (`дата` слева, `корзина` всегда справа) — иконка удаления больше не переносится влево на новую строку.
     - Переключатель `Список | Канбан` (`.tasks-view-switch`) оформлен единым сегментированным контролом; модалка задач использует ширину `min(860px, 100%)` в обоих режимах (без скачков ширины и лишнего переноса тулбара).
  3. **Контраст и desktop hit-areas (`styles.css`)**:
     - В `:root` и `[data-theme="dark"]` добавлен `--danger-btn: #dc2626` (hover `#b91c1c`) для `button.danger` — устранён низкий контраст белого текста на пастельном `#f87171` в тёмной теме.
     - Подняты минимальные размеры: `.password-toggle` (`34×34px`, `44×44px` на `<= 720px`), `#adminBtn`, `#savedChatBtn` (desktop `32px`, mobile `44px`), `.format-btns button` (`32×32px`), `#railWorkspaceBtn` (`34px`), `#chatInfoRail button.info-rail-close` (`32×32px`). Правило `@media (max-width: 400px) { #formatToolbar { flex-wrap: wrap; overflow-x: visible; } }` сохранено.
     - По скриншотам экрана входа (`1440×900` light/dark, `390×844` dark) серьёзных дефектов не выявлено — переработка Auth не требовалась.
- **Верификация**:
  - `npm test`: **`228/228` pass** (`62` suites, `0` fail; `tests/ux_ui_audit_fixes.test.ts` **`31/31` pass**).
  - `compile_applet`: `Build succeeded - the applet is compiled`.
  - `lint_applet`: `tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs` — pass (`50` JS-файлов).
  - Headless Chromium (`playwright-cli`, скриншоты «до/после» в `.playwright-cli/`, мок-API из-за локального `429`): Auth (`1440×900` light/dark, `390×844` dark), Tasks List & Kanban (`1440×900`), Admin (`1440×900` light/dark верх+низ, `390×844` dark).
- **Остаётся вне этого этапа**:
  - На mobile `390×844` 5-я KPI-ячейка (`Файлы`) занимает левую половину 3-й строки (без переполнения, чисто косметический момент).
  - `frontend/sw.js` намеренно не обновлялся (`krug-shell-v54`).
  - Android/APK не тестировались.

---

## 15. Этап 0 для этапа 3 — аудит оставшихся экранов и модальных окон (`2026-12-26 UTC`, без правок кода)

- **База**: `ilyatestov/krug-ai-studio/main` = `f89663272cbd9b9db9ce82be35a5ce3608542200` (Этап 2); сверено с `ilyatestov/krug/main` `GPT_HANDOFF.md` = `96ac3623` (§0R: PR #112 merged `0802c880`, Issue #110 закрыт, открыт Issue #113 по ACL чтения файлов — исключительно backend).
- **Область проверки**: запущенное приложение (`http://localhost:3000/ui/`, `playwright-cli`, `1440×900` light/dark и `390×844` light/dark, DOM-замеры, `0` правок кода): **Профиль и настройки**, **Карточка профиля пользователя**, **Поиск (`Ctrl+K`)**, **Файлы / Материалы чата**, **Боты**, **Организации**, **AI-функции**, **E2EE**, **Мобильная админка**.
- **Выглядят корректно без срочных правок**: `Поиск и быстрый переход (Ctrl+K)` на `1440×900` и `390×844`, `Профиль пользователя` (`1440×900`), базовая сетка вкладок/карточек и пустые состояния `Материалов чата`.

### Топ-5 подтверждённых проблем (с доказательствами)

| # | Экран / Модуль | Конкретная проблема (факт / селектор / замеры) | Серьёзность | Предлагаемое решение |
| --- | --- | --- | --- | --- |
| 1 | `AI-функции` (`frontend/modals/ai-modals.js`, `1440×900` light, `390×844` dark) | Чекбоксы в `mkToggle` (`ai-modals.js:45`) и `#aiUserConsentToggle` (`ai-modals.js:82`) не имеют `width: auto` / `flex-shrink: 0`. Глобальное правило `input { width: 100% }` растягивает `<input type="checkbox">` внутри `.row` на равную ширину строки, сжимая все 6 подписей в узкие 2–3-словные колонки (`Разрешить AI-\nфункции на\nсервере`), а чекбоксы `13×13px` оказываются посередине карточки. Заголовок `"AI-функции (strictly opt-in)"` (`ai-modals.js:16`) смешивает английский термин с русским UI. | High | Оформить строки переключателей единым CSS-классом (`width: auto; flex-shrink: 0`, полная ширина текста и увеличенная область нажатия `<label>`), перевести заголовок на русский (`"AI-функции (по явному согласию)"`). |
| 2 | `Профиль и настройки` (`frontend/modals/user-modals.js`, `1440×900` light, `390×844` light) | Поля `nameInp`, `bioInp`, `emailInp` (`user-modals.js:204-206`) полагаются только на `placeholder` без видимых `<label>` — после заполнения назначение поля неочевидно. Кнопка `Сохранить профиль и настройки` (`user-modals.js:428`, высота `33px`) расположена в середине прокрутки (`cardW: 560px`, `cardH: 792px`, `cardMaxHRatio: 0.88`), из-за чего `Безопасность и устройства` (`2FA`, `Web Push`, сессии) уходят ниже экрана. Все 5 чекбоксов — `13×13px`; кнопки `.sm` (`Загрузить аватарку` `28px`, `Включить Web Push`, `Тест Push`, `Завершить`) ниже `36px`/`44px`. | High | Добавить видимые `<label>` для полей профиля, упорядочить положение/фиксацию сохранения и отступы `.modal-section-heading`, увеличить визуальный размер чекбоксов (`18–20px` + `min-height: 36–44px` на строку `<label>`) и поднять кнопки `.sm` в модалках. |
| 3 | Вторичные модалки (`org-modals.js`, `bot-modals.js`, `e2ee-modals.js`, `media-modals.js`) | В `Организациях` (`org-modals.js:93-107`) поля квоты/хранения (`1024`, `365`) стоят рядом без видимых подписей и единиц (`МБ` / `дн.`), а секции детализации обходятся без `.modal-section-heading` и используют inline-стили. В `Каталоге ботов` (`bot-modals.js:222-233`) 4 поля создания (`slug`, `Название бота`, `webhook`, `Команды`) без `<label>`, кнопки `Выкл`/`Вкл` `28px`. В `E2EE` (`e2ee-modals.js:187-235`, `390px`) input резервной фразы обрезает placeholder рядом с `Восстановить`, у отпечатка ключа нет кнопки копирования. В `Материалах чата` (`media-modals.js:154-161`, `390px`) сырые URL в скобках ломаются посередине слова (`.../docs/A\nRCHITECTURE.md`), вкладки `.shared-media-tabs button` (`28px`) и `.sm` (`31px`) занижены. | Medium | Добавить `<label>` и единицы (`МБ` / `дн.`) в `org-modals.js` и `bot-modals.js`, вынести inline-стили и заголовки секций в общие классы `styles.css`; добавить копирование отпечатка и перенос формы восстановления на `390px` в `e2ee-modals.js`; включить `overflow-wrap: anywhere` / аккуратное отображение URL и поднять вкладки/кнопки в `media-modals.js`. |
| 4 | `Панель администратора` mobile (`frontend/styles.css`, `390×844` dark) | В 2-колоночной мобильной сетке `.admin-kpi-grid` 5-я KPI-ячейка (`Файлы`) занимает только левую половину 3-й строки — справа остаётся пустое пространство 50% ширины прямо над строкой метрик. | Low / Medium | На `<= 720px` растягивать последнюю нечётную ячейку (`.admin-kpi-card:last-child:nth-child(odd) { grid-column: 1 / -1; }`). |
| 5 | Оболочка desktop и `#railFilesBtn` (`frontend/index.html`, `frontend/styles.css`, `frontend/app.js`, `1440×900`) | На широком desktop, где в `#appRail` виден `#railWorkspaceBtn` («Все пространства»), соседний `#sidebarTools` продолжает показывать дублирующий `#workspaceBar` (`#workspaceSelect` + `#workspaceManageBtn`) под `#savedChatBtn`. Кнопка `#railFilesBtn` (`app.js:557-572`) при «Все пространства» открывает материалы чата вместо первого пространства (в отличие от «Задачи» и «База знаний»). | Medium | По согласованию: скрыть визуальный дубль `#workspaceBar` только на desktop (при видимом `#appRail`), сохранив `#workspaceSelect` в DOM для mobile `<= 720px` и E2E; унифицировать/согласовать поведение `#railFilesBtn`. |

### План на этап 3 (только 3 направления, код не меняется до согласования)

1. **Направление 1 — Формы, чекбоксы и вертикальный ритм «Профиль и настройки» / «AI-функции»**: починить сетку чекбоксов и перевести заголовок в `ai-modals.js`; добавить явные `<label>`, выровнять секции/кнопку сохранения и увеличить hit-area чекбоксов и `.sm` кнопок в `user-modals.js` и `styles.css`.
2. **Направление 2 — Полировка вторичных модалок (`org-modals.js`, `bot-modals.js`, `e2ee-modals.js`, `media-modals.js`) и 5-я KPI-карточка админки**: подписать числовые поля с единицами (`МБ`/`дн.`) и убрать inline-стили в `org-modals.js`; добавить `<label>` в `bot-modals.js`; добавить копирование отпечатка и перенос блока восстановления на `390px` в `e2ee-modals.js`; починить перенос длинных URL и размеры вкладок/кнопок в `media-modals.js`; растянуть 5-ю KPI-карточку на всю ширину на `<= 720px`.
3. **Направление 3 — Завершение дедупликации `#workspaceBar` на desktop и согласование `#railFilesBtn`**: скрыть визуальный дубль `#workspaceBar` при активном `#appRail` на desktop (не удаляя `#workspaceSelect` из DOM для mobile/E2E) и согласовать логику `#railFilesBtn` при «Все пространства».

---

## 16. Этап 3 визуальной доводки — формы, вторичные модалки, desktop `#workspaceBar` и mobile KPI (`2026-12-26 UTC`, `READY_FOR_REVIEW`)

### Выполненные изменения (по трём согласованным направлениям §15)

1. **Формы, чекбоксы и вертикальный ритм (`frontend/modals/ai-modals.js`, `frontend/modals/user-modals.js`, `frontend/styles.css`)**
   - `frontend/modals/ai-modals.js` (`346` строк): заголовок переведён на `'AI-функции (по явному согласию)'`; `mkToggle` и `#aiUserConsentToggle` переведены на единые строки `.toggle-row` + `.toggle-label-text` + `.toggle-checkbox` (текст в полную ширину без сжатия в узкую колонку).
   - `frontend/modals/user-modals.js` (`559` строк): добавлен `.profile-modal-view`, явные `<label class="modal-field-label">` для `#profileDisplayNameInput`, `#profileBioInput`, `#profileEmailInput` и `#profileTextScaleSelect`; чекбоксы переведены на `.toggle-row.toggle-row-check` + `.toggle-checkbox`; кнопка сохранения оформлена в `.profile-save-bar` / `.profile-save-btn` (100% ширина, `min-height: 42px`); сохранены 4 `.modal-section-heading`, а `'Активные сессии'` оформлена через `.modal-sub-heading`.
   - `frontend/styles.css`: добавлены общие классы `.modal-field`, `.modal-field-label`, `.modal-fields-grid`, `.row-between`, `.modal-actions-wrap`, `#modalCard button.sm` (`min-height: 34px` на desktop, `44px` на `<= 720px`), `.toggle-row` (`36px` desktop / `44px` mobile), `.toggle-checkbox` (`18px` desktop / `20px` mobile).

2. **Вторичные модалки и 5-я KPI-ячейка мобильной админки (`org-modals.js`, `bot-modals.js`, `e2ee-modals.js`, `media-modals.js`, `styles.css`)**
   - `frontend/modals/org-modals.js` (`527` строк): явные `<label>` + единицы (`Квота хранения (МБ)`, `Срок хранения (дн.)`) в адаптивной сетке `.modal-fields-grid` (`2` колонки → `1` колонка на `<= 480px`), `.modal-section-heading` в списке и карточке организации, inline-стили вынесены в `.row-between` / `.org-*`.
   - `frontend/modals/bot-modals.js` (`325` строк): секция создания бота использует `.modal-section-heading` и 4 поля с явными `<label>` (`#botSlugInput`, `#botNameInput`, `#botWebhookInput`, `#botCommandsInput`), карточки переведены на `.row-between` / `.modal-actions-wrap` / `.bot-card-*`.
   - `frontend/modals/e2ee-modals.js` (`260` строк): в блок отпечатка безопасности добавлена кнопка `'Копировать отпечаток'` (`navigator.clipboard.writeText`), а `.e2ee-fingerprint-code` оформлен отдельным monospace-блоком; блок восстановления получил явный `<label>` (`'Восстановление из резервной фразы'`), укороченный placeholder `'Резервная фраза (12 слов)…'` и перенос кнопки ниже поля на `<= 720px` (`.e2ee-restore-row`).
   - `frontend/modals/media-modals.js` (`539` строк): вынесен `appendLinkContent()`, отделяющий кликабельный заголовок ссылки (`.media-link-anchor`) от строки URL (`.media-link-url` с `overflow-wrap: anywhere; word-break: normal`); вкладки `.shared-media-tabs button` подняты до `min-height: 36px` на desktop.
   - `frontend/styles.css` (`@media (max-width: 720px)`): добавлено `.admin-kpi-cell:last-child:nth-child(odd) { grid-column: 1 / -1; }` — 5-я KPI-ячейка (`Файлы`) занимает всю ширину 3-й строки без пустого зазора.

3. **Оболочка desktop и `#railFilesBtn` (`frontend/styles.css`, `frontend/app.js`)**
   - `frontend/styles.css` (`@media (min-width: 1040px)`): `body:has(#app[style*="flex"]) #workspaceBar { display: none; }` скрывает дублирующий переключатель пространств рядом с `#appRail`, сохраняя `#workspaceSelect` в DOM для mobile `<= 720px` и E2E.
   - `frontend/app.js` (`577` строк): `#railFilesBtn` (`onOpenFiles`) при «Все пространства» открывает материалы первого доступного рабочего пространства (`|| (state.workspaces || [])[0]`), согласованно с `#railTasksBtn` и `#railWikiBtn`.

### Результаты проверок этапа 3

- `npm test`: **229/229 pass** (62 suites, 0 fail; включая новый тест **#32** в `tests/ux_ui_audit_fixes.test.ts`).
- `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`) и `npm run build`: **pass** (все 50 JS-файлов `<= 580` строк).
- `playwright-cli` (`http://localhost:3000/ui/`, мок-API/WS, 0 console errors, 0 page errors):
  - `1440×900` (light/dark): `#workspaceBar` скрыт (`display: none`, `overflowX: false`), `#railFilesBtn` открывает `'Материалы: Команда KRUG'` (чистые ссылки без разрыва слова), `'AI-функции (по явному согласию)'` с ровной сеткой чекбоксов, `'Профиль и настройки'`, `'Организации'` (2-колоночная числовая сетка с единицами), `'Каталог ботов'` (подписанные поля).
  - `390×844` (light/dark): E2EE без overflow, все кнопки `44px`, копирование отпечатка и необрезанное поле фразы; мобильная админка — 5-я KPI-ячейка `'Файлы'` шириной `356px` на всю ширину 3-й строки (`174/174` остальные 4).
  - Временная папка `.playwright-cli/` удалена.

---

## 17. Этап 0 для этапа 4 — аудит экрана входа, темы по умолчанию, справки `#helpBtn`, планшета и модалок переписки (`2026-12-26 UTC`, без правок кода)

- **База**: `ilyatestov/krug-ai-studio/main` = `9497ecb8a0c6c82cf3657dcaead6e34131201183` (Этап 3); сверено с `ilyatestov/krug/main` `GPT_HANDOFF.md` = `ae3871bb2cb5d9478d166b924ae55344e294b3ad` (§0R: Issue #113 по ACL чтения файлов — исключительно backend, замечаний по `9497ecb8` со стороны GPT ещё не поступало).
- **Область проверки**: запущенное приложение (`http://localhost:3000/ui/`, headless Chromium `playwright-cli`, `1440×900`, `768×1024`, `390×844`, `0` правок кода): экран входа (`.auth-footer`, стартовая тема, `#themeBtn`), модалка справки (`#helpBtn`), планшетный вид `768×1024` и оставшиеся модалки переписки (`chat-manage.js`, `chat-actions.js`, `scheduled-modals.js`, `thread-modals.js`).

### Топ-5 подтверждённых проблем (с доказательствами)

| # | Экран / Модуль | Конкретная проблема (факт / селектор / замеры) | Серьёзность | Предлагаемое решение |
| --- | --- | --- | --- | --- |
| 1 | Стартовая тема, подвал входа и фокус в шапке (`index.html:137-145`, `auth-ui.js:42`, `chat-info-rail.js:248`, `styles.css`, `1440×900` и `390×844`) | Без сохранённого `localStorage.krug_theme` открывается светлая тема (`htmlTheme: null`, `savedTheme: null`). Нижняя полоса `.auth-footer` (`Круг · Корпоративный чат · E2EE-шифрование · Работает офлайн`) состоит из 4 статичных `<span>` (`interactiveInFooter: 0`) и на `390×844` рвётся висячей 2-й строкой. В `.topbar` (`390px`) и `#chatHeaderActions` фокус-рамка `:focus-visible` у `#helpBtn` и `#chatSettingsBtn` обрезается сверху/снизу (`( ? )`, `( ⚙ )`) из-за `overflow-x: auto` (неявный `overflow-y: hidden`). *Совместимость*: `tests/e2e/krug.e2e.spec.ts:20-21` сейчас кликает `#themeBtn` и ждёт `data-theme="dark"`. | High | Сделать `data-theme="dark"` темой по умолчанию (на `<html>` до отрисовки и в `auth-ui.js:42`, синхронизируя `#infoRailThemeRow` и `theme-color`), превратить элементы `.auth-footer` в кликабельные кнопки с полезными переходами/пояснениями (без висячего переноса и визуального шума), исправить `:focus-visible` внутри прокручиваемых шапок (`padding-block` / `outline-offset`), обновить `krug.e2e.spec.ts:20` с пометкой в `AI_STUDIO_HANDOFF.md`. |
| 2 | Модалка справки `#helpBtn` (`modals/search-help.js:281-326`, `1440×900` и `390×844`) | `openHelpModal` выводит плотную стену из 14 однотипных карточек `.shortcut-row` только для клавиатуры ПК (`Ctrl/Cmd + K`, `Alt + 1..9`, `Alt + W / M / T`, `Drag & Drop`), выталкивая раздел «Возможности мессенджера» ниже прокрутки даже на `1440×900`. На `390×844` длинные комбинации переносятся на 2 строки, а мобильные сценарии (нижняя панель `Чаты / Задачи / База знаний / Профиль`, свайпы/навигация, голосовые, офлайн-очередь, установка PWA) отсутствуют полностью (`hasMobileSection: false`). | High | Переработать `#helpBtn` с единым сегментированным переключателем (`Телефон и жесты` / `Клавиатура ПК` / `Возможности и E2EE`), автовкладкой по ширине экрана (`<= 720px` открывает мобильный гайд; на ПК — хоткеи с сохранением `Alt + W / M / T` для E2E), и чистыми сгруппированными карточками без однотипной простыни. |
| 3 | Оставшиеся модалки переписки (`chat-manage.js`, `chat-actions.js`, `scheduled-modals.js`, `thread-modals.js`, `1440×900` и `390×844`) | В `chat-manage.js:531` осталась англоязычная кнопка `"AI-функции (opt-in)"` (в отличие от Stage 3 `ai-modals.js`); заголовок `"Пригласительная ссылка"` (`:421`) — голый `<b>` вместо `.modal-section-heading`; в `openNewChatModal` и `openMembersModal` — inline-стили и ручные чекбоксы (`width: auto`). В `chat-actions.js` (`openCreatePollModal`) чекбокс «Разрешить выбор нескольких вариантов» `13×13px` (без `.toggle-row`/`.toggle-checkbox`), кнопка удаления вариантов использует `✕` и inline-стиль; в `openForwardMessageModal` — inline-выравнивание. В `scheduled-modals.js` (`0` `<label>`, `2` голых `<b>`): текст и дата/время без `<label>`, заголовки без `.modal-section-heading`, быстрые пресеты с inline-стилями. В `thread-modals.js` остался inline `header.style.flexWrap = 'wrap'`. | Medium | Унифицировать эти 4 модальных модуля под единую библиотеку классов Этапа 3 (`.modal-section-heading`, `.modal-field`, `.modal-field-label`, `.toggle-row.toggle-row-check`, `.toggle-checkbox`, `.modal-actions-wrap`, иконка `x` вместо `✕`), заменить `"AI-функции (opt-in)"` на `"AI-функции (по явному согласию)"` и вынести inline-стили в `styles.css`. |
| 4 | Планшет `768×1024` и фокус тулбара (`styles.css`, `768×1024`) | На `768×1024` (`#sidebar` `276px`, `#main` `492px`, `overflowX: false`) `#chatHeader` стабильно держит `100px` в 2 строки с кнопками `>= 36px`, но сфокусированные кнопки в прокручиваемой полосе `#chatHeaderActions` подрезаются по вертикали. | Low / Medium | Исправить вертикальный запас для `:focus-visible` в `.topbar` и `#chatHeaderActions` (единый фикс для desktop/tablet/mobile без увеличения высоты шапки). |
| 5 | Service Worker и кэш оболочки (`frontend/sw.js`) | `CACHE_NAME` остаётся на `krug-shell-v54` через этапы 1–3; после внедрения новой стартовой темы, интерактивного auth-футера, переработанной справки и доводки модалок старый кэш PWA не подхватит изменения автоматически при первом визите. | Medium | Выполнить **финальный bump `krug-shell-v54` → `krug-shell-v55`** в `frontend/sw.js` **только по согласованию с пользователем** в конце Этапа 4 после визуальной проверки. |

### План на этап 4 (только 3 направления, код не меняется до согласования)

1. **Направление 1 — Тёмная тема по умолчанию, интерактивный `.auth-footer` и переработанная справка `#helpBtn` для Desktop/Mobile**:
   - Установить `data-theme="dark"` темой по умолчанию (`frontend/index.html`, `frontend/auth-ui.js`, синхронизация `#infoRailThemeRow` и `theme-color`; согласовать тест переключения `#themeBtn` в `tests/e2e/krug.e2e.spec.ts`).
   - Превратить пункты `.auth-footer` в аккуратные кликабельные кнопки (переход к обзору «О Круге», «E2EE и безопасность», «Офлайн и PWA», смена темы).
   - Пересобрать `openHelpModal` (`frontend/modals/search-help.js`) под два полноценных режима/вкладки для **Мобильных устройств** и **Компьютера (ПК)** + обзор возможностей, сохранив контракты E2E (`#helpBtn`, `#modalTitle` содержит «Справка», `Alt + W / M / T`).
2. **Направление 2 — Полировка оставшихся модалок переписки и focus-visible в тулбарах**:
   - Довести `chat-manage.js`, `chat-actions.js`, `scheduled-modals.js`, `thread-modals.js` до единой дизайн-системы (`.modal-section-heading`, `.modal-field-label`, `.toggle-row` / `.toggle-checkbox`, `.modal-actions-wrap`, иконки вместо `✕`, перевод `"AI-функции (по явному согласию)"`).
   - Устранить вертикальную обрезку `:focus-visible` в `.topbar` и `#chatHeaderActions` (актуально для `390×844`, `768×1024` и `1440×900`).
3. **Направление 3 — Финальная проверка + согласованный bump `frontend/sw.js` (`v54` → `v55`)**:
   - Прогнать `npm test` (включая новый регрессионный тест), `npm run build`, `npm run lint`, Playwright (`1440×900`, `768×1024`, `390×844`, dark/light) и по итогам обновить `CACHE_NAME` в `frontend/sw.js` (`krug-shell-v55`) для чистого обновления PWA-оболочки (при согласии пользователя).

---

## 18. Этап 4 — Реализация и визуальная QA-проверка (`2026-12-27`, `frontend/sw.js` не изменён)

- **Выполнены направления 1–2 и расширенная проверка из брифа `§0S`** (`frontend/sw.js` сохранён на `krug-shell-v54`, чтобы не смешивать UI-релиз с service worker/offline/Android):
  1. **Тёмная тема по умолчанию**: `frontend/index.html` (`<html lang="ru" data-theme="dark">`, `<meta name="theme-color" content="#0c1220">`), `frontend/auth-ui.js` (дефолт `'dark'`, синхронизация `theme-color` `#0c1220` / `#e7edf6`), `#infoRailThemeRow` динамически показывает `'Светлая тема'` в тёмном режиме и переключается вместе с `#themeBtn`. Обновлён `tests/e2e/krug.e2e.spec.ts` (`dark` → `light` → `dark`).
  2. **Кликабельный `.auth-footer` на экране входа**: 4 статичных `<span>` заменены на кнопки `.auth-footer-btn` (`#authFooterAboutBtn`, `#authFooterE2eeBtn`, `#authFooterOfflineBtn`, `#authFooterHelpBtn`), подключённые в `frontend/chat-header.js` к `openHelpModal({ initialTab: 'features', highlightSection })` / `openHelpModal({ openModal })`. На `<= 720px` разделительные точки скрываются, подвал выстроен симметричной сеткой `2×2` (`justify-self: center`, `min-height: 36px`).
  3. **Переработанная справка `#helpBtn` (`frontend/modals/search-help.js`)**: сегментированный переключатель с вкладками `Телефон` / `Компьютер` / `О Круге` (`role="tablist"`/`tab`/`tabpanel`, навигация `ArrowLeft`/`ArrowRight`), автовыбор вкладки `mobile` при `window.innerWidth <= 720` и `desktop` на широких экранах, подсветка нужной карточки (`data-help-section`, `.is-highlighted`), сохранён заголовок `'Справка и руководство'` и подсказка `'Alt + W / M / T'`. Приглушён цвет неактивных вкладок, убран лишний нижний бордер у последней строки `.help-shortcut-list`.
  4. **Унификация 4 модалок переписки**:
     - `frontend/modals/chat-manage.js` (`545` строк): `'AI-функции (по явному согласию)'`, `.modal-section-heading` вместо `<b>`, `.toggle-row.toggle-row-check` / `.toggle-checkbox` / `.toggle-label-text`, `.modal-inline-error` (`role="alert"`), `.row-between`.
     - `frontend/modals/chat-actions.js` (`420` строк): `.forward-chat-btn` / `.forward-chat-main` / `.forward-chat-title` / `.forward-chat-hint`, SVG `setButtonIcon(rmBtn, 'x', '', 14)` вместо `✕` (кнопка `.poll-modal-opt-rm` `34px`/`44px`), `.toggle-row.toggle-row-check` и `.modal-inline-error`, `.modal-actions-wrap` / `.flex-1` (порядок дочерних узлов в `openCreatePollModal` сохранён для тестов).
     - `frontend/modals/scheduled-modals.js` (`223` строки): `.modal-section-heading` вместо `<b>`, 2 видимых `<label class="modal-field-label">`, `.modal-actions-wrap`.
     - `frontend/modals/thread-modals.js` (`230` строк): убран inline `header.style.flexWrap`, перенесён в `.thread-card-header` в `styles.css`.
  5. **Исправлена обрезка `:focus-visible`**: в `frontend/styles.css` добавлено `outline-offset: -2px;` для `.topbar .header-right button:focus-visible`, `#chatHeaderActions button:focus-visible`, `#formatToolbar button:focus-visible`.
- **Лимиты строк (`<= 580`)**: `app.js` `577`, `chat-header.js` `558`, `chat-manage.js` `545`, `search-help.js` `505`, `chat-actions.js` `420`, `thread-modals.js` `230`, `scheduled-modals.js` `223`.
- **Тесты и сборка**:
  - Добавлен регрессионный тест **#33** в `tests/ux_ui_audit_fixes.test.ts`.
  - `npm test`: **`230 / 230` pass** (`62` suites, `0` fail).
  - `npm run build` и `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`, `50` JS-файлов): успешно.
- **Визуальная QA-проверка (headless Chromium, `playwright-cli`)**:
  - Матрица переполнения (**12 проверок**): `1440×900`, `1280×800`, `1024×768`, `768×1024`, `390×844`, `360×800` × `dark` / `light` → **`overflow: false` на всех 12/12**, `0` console/page errors.
  - Проверены экраны: вход (`dark` дефолт + `light` переключение + `2×2` футер на `390×844`), переход по футеру с подсветкой карточки `e2ee`, справка `#helpBtn` (`Компьютер` на `1440×900` и `Телефон` на `390×844`), рабочее пространство `1440×900`, `Настройки чата`, `Отложенные сообщения`, `Новый опрос` (`390×844`), `Тред обсуждения` (`390×844`), необрезанное кольцо `:focus-visible` (`outline-offset: -2px`) на `#helpBtn` (`390×844`).
- **Оставлено на Этап 5** (отдельным согласованным срезом): гармонизация вторичного акцента `--accent-teal` из SVG-референсов, доработка липкого футера и выбора цвета/иконки для сложных мобильных модалок (`workspace-modals.js`), компактность мобильного `#chatHeader`, и отдельный bump `frontend/sw.js` (`v54` → `v55`).

---

## 19. Этап 5 — Реализация и визуальная QA-проверка (`2026-12-27`, `frontend/sw.js` не изменён)

- **Выполнены все CSS-улучшения Этапа 5** (чистый CSS/docs/tests-срез, **0 изменений JS**, `frontend/sw.js` оставлен на `krug-shell-v54` до отдельного согласования релиза):
  1. **Вторичный акцент teal/cyan (`--accent-teal` / `--teal-soft`)** по мотивам `docs/ui-reference/desktop-workspace.svg`:
     - В `frontend/styles.css` добавлены токены `--accent-teal: #0d9488` / `--teal-soft: rgba(13, 148, 136, 0.12)` в `:root` и `--accent-teal: #2dd4bf` / `--teal-soft: rgba(45, 212, 191, 0.14)` в `[data-theme="dark"]`.
     - Применены к `.ws-state`, `.auth-check`, `.profile-presence.online`, `.e2ee-fingerprint-code` и `.rail-online-label` / `::before` (фиксированный `#2dd4bf` на тёмной navy-рейке для контраста в обеих темах).
     - Токены зафиксированы в таблице дизайн-токенов `frontend/DESIGN_SYSTEM.md`.
  2. **Компактный мобильный `#chatHeader` (`<= 720px`)**:
     - Уменьшены отступы и минимальная высота шапки (`min-height: 46px`, `padding: 0.28rem 0.55rem 0.22rem`, `gap: 0.18rem`), аватар `28×28px`, кнопки `#chatHeaderActions button` компактные **`38×38px`** (`min-height`/`min-width`) при сохранении комфортных touch-зон (итоговая высота шапки на `390×844`: **`84.125px`**).
  3. **Полировка мобильных модалок по `docs/ui-reference/mobile-and-modals.svg`**:
     - Заголовки секций `.ws-section-form > b, .ws-section > b` приведены к uppercase muted-стилю (без увеличения объёма `workspace-modals.js`, оставшегося на `579` строках).
     - На десктопе палитра `.ws-color-pick` — **`28×28px`** с лёгким масштабированием при наведении; на `<= 720px` блок мобильной палитры перенесён в конец каскада (`styles.css:5193–5211`), благодаря чему свотчи стабильно отображаются размером **`36×36px`** (ранее перебивались десктопным правилом).
     - Добавлена липкая панель сохранения `.profile-save-bar` на `<= 720px`.
     - **Исправлен баг высоты `#wsInviteCodeInput` на мобильных**, найденный при визуальной QA: правило `flex: 1 1 150px` превращалось в `150px` высоты при переходе `.ws-join-form` в `flex-direction: column`; добавлено `.ws-join-form input, .ws-inline-form input, .ws-inline-form select { flex: 0 0 auto; width: 100%; min-height: 44px; }` → фактический размер инпута на `390×844` теперь **`356×44px`**.
- **Тесты и сборка** (повторный прогон после финальной правки каскада CSS):
  - Добавлен регрессионный тест **#34** в `tests/ux_ui_audit_fixes.test.ts` (токены teal, `.ws-section-form > b,`, `.e2ee-fingerprint-code`, `38px` кнопки шапки, `36px` свотчи, липкий `.profile-save-bar`, баланс фигурных скобок CSS, запись в `DESIGN_SYSTEM.md`, неизменный `krug-shell-v54`).
  - `npm test`: **`231 / 231` pass** (`62` suites, `0` fail, `0` skipped).
  - `npm run build` и `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`, `50` JS-файлов `<= 580` строк): успешно.
- **Визуальная QA-проверка (headless Chromium, `playwright-cli`, временный `.playwright-cli/` удалён)**:
  - Матрица переполнения (**12 проверок**): `1440×900`, `1280×800`, `1024×768`, `768×1024`, `390×844`, `360×800` × `dark` / `light` → **`overflow: false` на всех 12/12**, **`0` console/page errors**.
  - Подтверждённые замеры: `railOnlineColor: "rgb(45, 212, 191)"`, мобильный `#chatHeader` `84.125px` / кнопки `38px`.
  - Повторный снимок `s5_workspace_modal_fixed_390.png` после правки каскада: `.ws-color-pick` **`36×36px`**, `#wsInviteCodeInput` **`356×44px`**, `overflow: false`, `0` ошибок.
- **Оставлено на отдельное согласование**: релизный bump `CACHE_NAME` в `frontend/sw.js` (`krug-shell-v54` → `krug-shell-v55`) для обновления оффлайн-кэша PWA.

---

## 20. Этап 6 — Нативный `color-scheme`, вынос inline-стилей и мобильная вёрстка AI / Webhooks / Wiki (`2026-12-27`, `frontend/sw.js` не изменён)

- **Выполнены улучшения Этапа 6** (`frontend/sw.js` сохранён на `krug-shell-v54` до отдельного согласования):
  1. **Нативный `color-scheme`** (`frontend/styles.css`):
     - Добавлены `color-scheme: light;` в `:root` и `color-scheme: dark;` в `[data-theme="dark"]` — нативные скроллбары, `<select>`, `datetime-local` и иконки очистки `<input type="search">` теперь автоматически подстраиваются под активную тему.
  2. **Вынос inline-стилей и унификация заголовков модалок**:
     - `frontend/modals/ai-modals.js` (`345` строк, `-2`): убраны все `8` `.style.*` (вынесены в `.ai-inline-row`, `.ai-flex-input`, `.ai-flex-input--sm`, `.ai-output-pre`), все `4` голых `<b>` переведены на `.modal-section-heading`.
     - `frontend/modals/bot-modals.js` (`322` строки, `-4`): убраны все `5` `.style.*` из `openWebhookDeliveriesModal` (вынесены в `.webhook-delivery-row`, `.webhook-delivery-info`, `.webhook-delivery-meta`).
     - `frontend/modals/wiki-modals.js` (`570` строк, `-9` — запас до лимита `580` увеличен): вынесены все статические `.style.*` в `.wiki-search-input`, `.wiki-view-bar`, `.wiki-linked-chats`, `.wiki-rev-row`, `.wiki-rev-title`, `.wiki-rev-meta`, `.wiki-editor-label`, `.wiki-char-counter`; сохранён только динамический `card.style.marginLeft` для глубины вложенности дерева. Заголовки ревизий переведены с `<b>` на `.wiki-rev-title`.
  3. **Мобильная вёрстка AI и Wiki (`<= 720px`)** (поймано визуальной QA):
     - В `s6_ai_390.png` поле `"ID сообщения (для треда)"` и в `s6_wiki_list_390.png` поле `"Поиск по страницам Wiki…"` сжимались соседними кнопками. Добавлено правило `@media (max-width: 720px)` (`flex: 1 1 100%; width: 100%;` для инпутов и `flex: 1 1 auto;` для кнопок в `.ai-inline-row` и `.wiki-toolbar`) → поля на всю ширину (`329px` и `356px`), кнопки выстроились ровной симметричной строкой без висячих переносов.
- **Тесты и сборка**:
  - Добавлен регрессионный тест **#35** в `tests/ux_ui_audit_fixes.test.ts`.
  - `npm test`: **`232 / 232` pass** (`62` suites, `0` fail, `0` skipped).
  - `npm run build` и `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`, `50` JS-файлов `<= 580` строк): успешно.
- **Визуальная QA-проверка (headless Chromium, `playwright-cli`, временный `.playwright-cli/` удалён)**:
  - `colorScheme`: `"dark"` в тёмной теме и `"light"` в светлой.
  - Матрица переполнения (**12 проверок**): `1440×900`, `1280×800`, `1024×768`, `768×1024`, `390×844`, `360×800` × `dark` / `light` → **`overflowCount: 0`**, **`errors: []`**.
  - Повторные снимки `s6_ai_fixed_390.png` (`aiInputWidth: 329px`) и `s6_wiki_fixed_390.png` (`wikiInputWidth: 356px`) подтвердили чистые строки без обрезки placeholder и ровный ряд кнопок.
- **Оставлено на отдельное согласование**: релизный bump `CACHE_NAME` в `frontend/sw.js` (`krug-shell-v54` → `krug-shell-v55`).

---

## 21. Этап 7 — Релизный bump `sw.js` (`krug-shell-v55`) и финальная унификация Admin / E2EE / Calls / Quick Jump (`2026-12-27`)

- **Выполнено по явному подтверждению пользователя («Подними её до v55 и так же продолжи»)**:
  1. **Service Worker (`frontend/sw.js`)**:
     - `CACHE_NAME` обновлён с `krug-shell-v54` до **`krug-shell-v55`** (`248` строк) — PWA-клиенты получат все правки этапов 1–7 (тёмная тема по умолчанию, интерактивный подвал входа, переработанная справка, бирюзовый акцент, `color-scheme`, компактная шапка и обновлённые модалки).
  2. **Унификация заголовков секций и вынос оставшихся inline-стилей**:
     - `frontend/modals/admin-modals.js` (`441` строка): все `6` заголовков секций (`Пользователи`, `Активные сессии`, `RBAC`, `Вебхуки`, `Аудит`, `Серверные логи`) переведены с `<b>` на `<div class="modal-section-heading admin-section-title">`; в `styles.css` у `.admin-section-title` убраны конфликтующие переопределения шрифта/цвета.
     - `frontend/modals/e2ee-modals.js` (`261` строка): заголовок `'Отпечаток безопасности чата'` переведён с `<b>` на `.modal-section-heading` вровень с `'Резервная копия ключей'`.
     - `frontend/calls-ui.js` (`225` строк): заголовки входящего и активного звонка переведены на `.incoming-call-title` / `.call-header-title`; активный статус `'В звонке'` получил класс `.call-status-badge.is-live` с бирюзовыми токенами `--teal-soft` / `--accent-teal`.
     - `frontend/modals/search-help.js` (`501` строка): `maxHeight`, `overflowY` и `minWidth` вынесены из JS в `.quick-jump-list` и `.quick-jump-main`.
- **Тесты и сборка**:
  - В `tests/ux_ui_audit_fixes.test.ts` обновлены проверки версии SW на `krug-shell-v55` и добавлен регрессионный тест **#36**.
  - `npm test`: **`233 / 233` pass** (`62` suites, `0` fail, `0` skipped).
  - `npm run build` и `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`, `50` JS-файлов `<= 580` строк): успешно.
- **Визуальная QA-проверка (headless Chromium, `playwright-cli`, временный `.playwright-cli/` удалён)**:
  - `sw.js` отдаёт `const CACHE_NAME = 'krug-shell-v55';` (`swIsV55: true`).
  - Матрица переполнения (**12 проверок**): `1440×900`, `1280×800`, `1024×768`, `768×1024`, `390×844`, `360×800` × `dark` / `light` → **`overflowCount: 0`**, **`errors: []`**.
  - Визуально проверены `Панель администратора` (`count: 6`, `uppercase`, `12.16px`, `ov: false`), `Сквозное шифрование (E2EE)`, `Активный звонок` (бирюзовый бейдж `'В звонке'`) и `Поиск и быстрый переход` (`quickJump: { list: true, main: 2 }`).

---

## 22. Этап 8 — Завершающая унификация заголовков карточек (Org / Bot / AI) и вынос последних статических inline-стилей (`2026-12-27`, `sw.js` остаётся `krug-shell-v55`)

- **Выполнены финальные чистки дизайн-системы** (`frontend/sw.js` сохранён на `krug-shell-v55`):
  1. **Единые заголовки карточек и секций**:
     - В `frontend/styles.css` добавлен переиспользуемый класс `.card-item-title` (`0.92rem`, `700`, `var(--text)`, `overflow-wrap: anywhere`).
     - `frontend/modals/org-modals.js` (`532` строки): все `5` голых `<b>` заменены на `.card-item-title` (`4` карточки: организация, заголовок детали, участник, пространство) и `.modal-section-heading` (`'Передать владение организацией'`).
     - `frontend/modals/bot-modals.js` (`323` строки) и `frontend/modals/ai-modals.js` (`346` строк): последние `<b>` в карточках ботов и результатов семантического поиска переведены на `.card-item-title`.
  2. **Вынос последних статических `.style.*`**:
     - `frontend/modals/user-modals.js` (`559` строк): `bioVal.style.marginTop` → `.profile-bio-value`.
     - `frontend/message-item.js` (`566` строк): `save.style.marginTop` → `.msg-edit-save-btn`.
     - `frontend/ui.js` (`392` строки): `audio.style.width` → `.preview-media-audio`.
     - *(Во всём `frontend/` не осталось нецелевых `createElement('b')`, кроме стилизованных через CSS `.ws-section* > b` в `workspace-modals.js`, и статических inline-отступов/ширин.)*
- **Тесты и сборка**:
  - Добавлен регрессионный тест **#37** в `tests/ux_ui_audit_fixes.test.ts`.
  - `npm test`: **`234 / 234` pass** (`62` suites, `0` fail, `0` skipped).
  - `npm run build` и `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`, `50` JS-файлов `<= 580` строк): успешно.
- **Визуальная QA-проверка (headless Chromium, `playwright-cli`, временный `.playwright-cli/` удалён)**:
  - Матрица переполнения (**12 проверок**): `1440×900`, `1280×800`, `1024×768`, `768×1024`, `390×844`, `360×800` × `dark` / `light` → **`overflowCount: 0`**, **`errors: []`**.
  - Визуально проверены `Организации (тенант-изоляция)` (`orgCheck: { titles: 1, ov: false }`) и `Каталог ботов и slash-команды` (`botCheck: { titles: 1, ov: false }`).

---

## 23. Этап 9 — Живой аудит рабочего пространства (`1440` / `768` / `390`) и 4 мобильных улучшения (`2026-12-27`, `sw.js` остаётся `krug-shell-v55`)

- **Проведён полный живой прогон** авторизованного интерфейса в headless Chromium (`1440×900` dark/light с открытыми `#appRail`, `#sidebar`, `#main` и `#chatInfoRail` `268px`, `768×1024` dark, `390×844` dark с перепиской и экраном входа).
- **Найдено и исправлено 4 реальных визуальных дефекта** (`frontend/sw.js` сохранён на `krug-shell-v55`):
  1. **Мобильные реакции (`.reaction-chip`)**: ранее на `<= 720px` стояли `min-height: 44px; min-width: 44px;`, из-за чего `👍 2` / `✅ 1` раздувались в крупные круги. Переведены в аккуратные горизонтальные пилюли (`min-height: 34px; min-width: 46px; padding: 0.2rem 0.65rem; display: inline-flex; line-height: 1;`) → фактический размер **`34×49px`**.
  2. **Полное название `#notifBtn` на мобильных (`<= 720px`)**: в просторном 2-колоночном подвале `#sidebarNav` (`390×844`) теперь отображается **`Уведомления`** (`.notif-label-full`), тогда как в узком планшетном сайдбаре (`721–1039px`) сохраняется компактное **`Уведомл.`** (`.notif-label-short`).
  3. **Воздух сверху в мобильном `#chatHeader`**: увеличен `padding-top` (`0.28rem` → `0.42rem`, `padding: 0.42rem 0.55rem 0.24rem;`) — заголовок `'Продукт'` больше не прижимается к верхнему краю (итоговая высота шапки **`87px`**, `paddingTop: 6.72px`).
  4. **Симметричные колонки `.auth-footer` (`<= 720px`)**: `repeat(2, auto)` заменено на `repeat(2, minmax(0, 1fr))` (`max-width: 340px; width: 100%;`) → идеально ровные колонки **`152px 152px`**.
- **Тесты и сборка**:
  - Добавлен регрессионный тест **#38** в `tests/ux_ui_audit_fixes.test.ts`.
  - `npm test`: **`235 / 235` pass** (`62` suites, `0` fail, `0` skipped).
  - `npm run build` и `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`, `50` JS-файлов `<= 580` строк): успешно.
- **Визуальная QA-проверка (headless Chromium, `playwright-cli`, временный `.playwright-cli/` удалён)**:
  - Повторные снимки `s9_fixed_auth_390.png`, `s9_fixed_list_390.png`, `s9_fixed_chat_390.png` подтвердили все 4 правки.
  - Матрица переполнения (**12 проверок**): `1440×900`, `1280×800`, `1024×768`, `768×1024`, `390×844`, `360×800` × `dark` / `light` → **`overflowCount: 0`** (единственный `401` в консоли — намеренная имитация неавторизованной сессии для проверки экрана входа).





