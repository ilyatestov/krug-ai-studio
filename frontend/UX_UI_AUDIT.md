# UX/UI-аудит KRUG (`ilyatestov/krug-ai-studio`)

Компактный реестр состояния клиентского интерфейса (`frontend/`). Дизайн-система и цветовые токены — в [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md). Исторический многостраничный лог сокращён, чтобы не перегружать контекст.

## 1. Текущее подтверждённое состояние

- **Service Worker**: `frontend/sw.js` → `CACHE_NAME = 'krug-shell-v55'` (поднят в Этапе 7 по явному запросу пользователя).
- **Модульность**: `53` JS-файлов в `frontend/`, каждый `<= 580` строк.
- **Тесты и проверки**: `tests/ux_ui_audit_fixes.test.ts` `59/59`, `tests/i18n.test.ts` `7/7`, `npm run build` и `npm run lint` зелёные (полный `npm test` — `264` теста; `tests/perf.test.ts` чувствителен к нагрузке CPU).
- **Адаптивность и темы**: `1440×900`, `1280×800`, `1024×768`, `768×1024`, `390×844`, `360×800` × `dark` / `light` → `12/12` проверок переполнения: `overflowCount: 0`.
- **Чистота CSS**: нативный `color-scheme: light` / `dark`, общие токены `--accent-teal` / `--teal-soft`, единые заголовки секций/карточек (`.modal-section-heading`, `.card-item-title`), нецелевых `createElement('b')` и статических inline-отступов в `frontend/` не осталось (кроме стилизованных `.ws-section* > b` и динамических runtime-стилей).

## 2. Завершённые этапы (краткая сводка)

| Этап | Что сделано | Ключевые файлы | Тест |
| --- | --- | --- | --- |
| 1–3 | Базовый аудит desktop/tablet/mobile, состояния загрузки/ошибок, доступность, модалки, PWA, список чатов, голос, поиск | `frontend/*`, `frontend/modals/*` | #1–#33 |
| 4 | Тёмная тема по умолчанию, кликабельный `2×2` `.auth-footer`, `#helpBtn` с вкладками, полировка 4 модалок чата, `:focus-visible` (`outline-offset: -2px`) | `index.html`, `auth-ui.js`, `search-help.js`, `chat-manage.js`, `chat-actions.js`, `scheduled-modals.js`, `thread-modals.js` | #33 |
| 5 | Токены `--accent-teal` / `--teal-soft`, компактный мобильный `#chatHeader`, uppercase `.ws-section* > b`, `36×36px` `.ws-color-pick`, sticky `.profile-save-bar`, мобильный `#wsInviteCodeInput` (`356×44px`) | `styles.css`, `DESIGN_SYSTEM.md`, `workspace-modals.js`, `user-modals.js` | #34 |
| 6 | Нативный `color-scheme`, вынос inline-стилей и единые заголовки в AI/Bot/Wiki модалках, полная ширина мобильного поиска AI (`329px`) и Wiki (`356px`) | `styles.css`, `ai-modals.js`, `bot-modals.js`, `wiki-modals.js` | #35 |
| 7 | Релизный bump `sw.js` (`v54` → `v55`), единые заголовки Admin/E2EE/Calls, бирюзовый `.call-status-badge.is-live`, вынос `.quick-jump-list` / `.quick-jump-main` | `sw.js`, `styles.css`, `admin-modals.js`, `e2ee-modals.js`, `calls-ui.js`, `search-help.js` | #36 |
| 8 | Класс `.card-item-title` (Org/Bot/AI), вынос последних статических inline-стилей (`.profile-bio-value`, `.msg-edit-save-btn`, `.preview-media-audio`) | `styles.css`, `org-modals.js`, `bot-modals.js`, `ai-modals.js`, `user-modals.js`, `message-item.js`, `ui.js` | #37 |
| 9 | Живой аудит авторизованного рабочего пространства (`1440`/`768`/`390`): мобильные пилюли реакций (`34×49px`), полное «Уведомления» на `<= 720px`, верхний воздух в `#chatHeader` (`87px`), симметричный `.auth-footer` (`152px 152px`) | `index.html`, `styles.css` | #38 |
| 10 | Надёжность асинхронных модалок: `requestSeq` + `closed` + `onCleanup` + `showToast` ошибки поиска в материалах пространства и `role="status"` при сбое `/users` в «Новом чате» | `modals/media-modals.js`, `modals/chat-manage.js` | #39 |
| 11–12 | Чистый экран входа: скролл на уровне `body`, `flex-shrink: 0` для `.auth-brand-pane`, маска `.auth-horizon`, убран `.auth-footer` — все 4 раздела перенесены в `#helpBtn` (открывается сразу на «О Круге» до входа) | `styles.css`, `index.html`, `chat-header.js` | #40 |
| 13 | Понятный placeholder логина (`«Например, alex_k»`, `maxlength="32"`) и раскрывающаяся подсказка `? Требования к паролю` под `#p` (обязательно `>= 6`, рекомендации с живыми отметками `is-ok`, `<span>`-обёртка для `<code>`) | `index.html`, `auth-ui.js`, `styles.css` | #41 |
| 14 | Переключатель языка `RU`/`EN` в `.topbar` (`#langBtn`) + автоопределение по `?lang=`, `localStorage`, языку браузера и часовому поясу; обратимый перевод меню, экранов, динамических счётчиков, `<title>` и модалок без затрагивания сообщений | `i18n.js`, `i18n-dict.js`, `i18n-dict-modals.js`, `index.html`, `auth-ui.js`, `styles.css`, `sw.js` | `i18n.test.ts` |
| 15 | Полное покрытие `RU`/`EN` (860 ключей, `0` дублей) для всех оставшихся модулей: лента, сообщения, опросы, голос, PWA/realtime, профиль/2FA/Push, E2EE, организации, боты, AI, админка + динамические шаблоны | `i18n-dict.js`, `i18n-dict-modals.js`, `i18n.js` | `i18n.test.ts` |
| 16 | Надёжность модалок Wiki / Задач / Тредов: `requestSeq` + `closed` + `onCleanup` (защита от гонок переключения пространств, поиска и экспорта), `refreshSeq`, отмена `focusTimer`, очистка `activeTasks` / `activeThread` и i18n-заголовки Wiki | `modals/wiki-modals.js`, `modals/task-modals.js`, `modals/thread-modals.js`, `i18n.js` | #42 |
| 17 | Реальная отмена загрузки файлов (`AbortController` + `#uploadCancelBtn` + защита `uploadHideTimer`) и защита от гонок + счётчик `#searchResultCount` (`Найдено: N` / `Found: N`) в поиске по чату | `ui.js`, `composer.js`, `state.js`, `index.html`, `styles.css`, `i18n.js`, `i18n-dict.js` | #43 |
| 18 | Защита от гонок и `onCleanup` в модалках Организаций, Вебхуков и AI + мобильный E2E-сценарий Playwright `390×844` (подсказки входа, `RU`/`EN`, `?`, поиск, отмена загрузки, overflow `dark`/`light`) | `modals/org-modals.js`, `modals/bot-modals.js`, `modals/ai-modals.js`, `tests/e2e/krug.e2e.spec.ts` | #44 |
| 19 | Обработка ошибок и `onCleanup`/`closed` в модалках Уведомлений, Отложенных, E2EE и Пересылки/Приглашений/Опросов + блокировка двойной пересылки | `modals/notif-modal.js`, `modals/scheduled-modals.js`, `modals/e2ee-modals.js`, `modals/chat-actions.js` | #45 |
| 20 | Завершение полного покрытия `frontend/modals/`: `onCleanup`/`closed` в Профиле и 2FA, Быстром переходе и Рабочих пространствах (`detailSeq`/`refreshSeq` + очистка `activeWorkspaceModal`) | `modals/user-modals.js`, `modals/search-help.js`, `modals/workspace-modals.js` | #46 |
| 21 | Защита от межчатовых гонок в ленте (`markRead`, `loadOlderMessages`, `loadSeq`, `jumpToChatMessage`, массовое удаление) и блокировка двойного голосования в опросах | `feed.js`, `polls.js` | #47 |
| 22 | Защита от асинхронных гонок в заголовке чата (`loadChatsSeq`, `selectChat`, `mute`, `unpin`, модальные колбэки), карточках сообщений (`chatId` + `onCleanup`/`closed` в редактировании), голосовых (отмена во время `getUserMedia`, отсоединённый плеер) и боковой панели (дедупликация таймера задач, микрозадачный батчинг `MutationObserver`) | `chat-header.js`, `message-item.js`, `voice.js`, `chat-info-rail.js` | #48 |
| 23 | Защита жизненного цикла WebRTC-звонков (`joinSeq` в `startOrJoinCall`, `createPeerConnection`, `negotiateWithPeer`, `toggleVideo`, `toggleScreenShare`, `pollCallStats`) и межчатовой отправки/загрузки/черновиков/офлайн-очереди/индикатора записи в композиторе | `calls.js`, `composer.js` | #49 |
| 24 | Игнорирование устаревших событий `WebSocket`/`EventSource` в `realtime.js`, null-проверка `typingBar`, безопасность смены аккаунта/выхода в `offline.js` (`flush`/`refresh`) и `draft-sync.js` (`scheduleSync`/`hydrateDrafts`) | `realtime.js`, `realtime-events.js`, `offline.js`, `draft-sync.js` | #50 |
| 25 | Очистка эфемерных E2EE-ключей в `clearSession()` + `sessionSeq` в `initSession()`/`logout`, флаг `closed` в текстовом предпросмотре `ui.js`, пропуск отсоединённой кнопки в `wireInlineConfirm` и `try/finally` вокруг `prompt()` в `pwa.js` | `auth-ui.js`, `ui.js`, `pwa.js`, `e2ee.js` | #51 |
| 26 | Финальный проход (покрыты все `53` модуля): `cacheGen` + проверка `isConnected` в `state.js`, защита от устаревших/закрытых пиров в `restartPeer`/`processCallSignalMessage` (`calls-quality.js`), `wsLoadSeq` + `userId` в `loadWorkspaces()` (`app.js`, `577L`) | `state.js`, `calls-quality.js`, `app.js`, `bots.js` | #52 |
| 27 | Исправлен баг `media.thumbUrlCache` (`undefined`) → `state.thumbUrlCache` в материалах пространства, защита `renderMediaTileGrid` от отсоединённых `<img>`, удалена неиспользуемая `--me-bg`, визуальная полировка (выделение текста, левый индикатор активного чата, hover для плиток медиа/миниатюр/файлов) | `app.js`, `modals/media-modals.js`, `styles.css`, `DESIGN_SYSTEM.md` | #53 |
| 28 | Исправлены 2 причины красной `e2e`-джобы в GitHub CI: сохранение выбранной тёмной темы при регистрации (`PUT /users/me/theme` + `preferredTheme` в `initSession()`, т.к. backend создаёт аккаунты с `light`) и фиксация `/?lang=ru` в первом E2E-тесте для `en-US`/UTC раннеров | `auth-ui.js`, `tests/e2e/krug.e2e.spec.ts` | #54 |
| 29 | Закрыты замечания `GPT_HANDOFF.md` §6: `closed \|\| seq !== detailSeq` во всех 7 мутациях `org-modals.js` и обновление исходных строк в `i18n.js` через `lastTranslated*Map` при динамических правках текста и атрибутов в `EN` | `modals/org-modals.js`, `i18n.js` | #55, `i18n` |
| 30 | Защита мутаций от устаревших ответов после закрытия/навигации: `onCleanup`/`closed` во всех мутациях `admin-modals.js` (включая `mkTool`) и `bot-modals.js` (+ тост повтора вебхука), `closed \|\| seq !== detailSeq` во всех 7 мутациях `workspace-modals.js` (`557L`) | `modals/admin-modals.js`, `modals/bot-modals.js`, `modals/workspace-modals.js` | #56 |
| 31 | Исправлен `HTTP 429` в CI E2E (allowlist `FRONTEND_STATIC_PATHS` в `server.ts` для `GET`/`HEAD` статики и `sw.js`, все API остаются под лимитом) + `clearSession()` не закрывает `#passRulesPanel` при первичном неавторизованном ответе | `server.ts`, `auth-ui.js` | #57 |
| 32 | Добавлены `onCleanup`/`closed` во все мутации `chat-manage.js` (`555L`) и открепление в `media-modals.js` (`567L`), а также живая `MutationObserver`-проверка `EN` и цикл open/close/reopen модалки в E2E | `modals/chat-manage.js`, `modals/media-modals.js`, `tests/e2e/krug.e2e.spec.ts` | #58 |
| 33 | По живому аудиту в Chromium (`light`/`dark`): восстановлена 3-колоночная сетка вкладок справки (`.tasks-view-switch.help-tabs` против позднего `inline-flex`), `openModal()` фокусирует активную вкладку `[role="tab"][aria-selected="true"]`, а `loadChats()` пропускает запросы без `state.currentUser` (без `401` в консоли) | `styles.css`, `ui.js`, `chat-header.js` | #59 |
| 34 | Живой аудит авторизованного интерфейса в `EN` (desktop `1440×900` + tablet `768×1024`, light): переведены разделители дат ленты, прогресс и исполнитель в задачах, подсказки профилей, `Новые сообщения` / `Показать ранние сообщения` и статические `<option>` фильтров поиска (пользовательские `<option>` не трогаются, обратный перевод `EN → RU` сохранён) | `i18n.js`, `i18n-dict.js` | `i18n` #7 |
| 35 | Глубокий проход по 7 модалкам (Канбан, Пространства, Wiki, Уведомления, Настройки чата, Участники, Профиль, `dark`/`light`, `1440×900` / `390×844`): исправлены контекстные переводы колонки Канбана (`К выполнению` → `To do` вместо `Unread`) и кнопки входа в пространство (`Присоединиться` → `Join` вместо `Sign in`), тост при клике на `База знаний` без пространств, плюс `Активные сессии (N)`, `роль / 2FA` и `был(а) в сети` | `modals/task-modals.js`, `modals/workspace-modals.js`, `app.js`, `i18n.js`, `i18n-dict-modals.js` | `i18n` #7 |

*(Этапы 5–9 внутренней полировки AI Studio поверх зеркала `krug-ai-studio`; не путать с ранним черновиком переноса `32f664cd` в `GPT_HANDOFF.md` §0M.)*

## 3. Предложения, требующие backend (`src/**`)

1. **Серверный поиск внутри чата с пагинацией (`GET /chats/:id/messages/search`)**: сейчас результаты рендерятся единым списком без общего счётчика и дозагрузки.
2. **Пофайловый прогресс/отмена в очереди загрузок**: нужен endpoint очистки незавершённых вложений в связке с `AbortController`.
3. **Раздельный индикатор личных `@упоминаний` (`unread_mentions_count`) и `muted_until`** в списке чатов.
4. **Постоянный E2E-сценарий Playwright для мобильного `390×844` и медиа** в `tests/e2e/` (CI `ilyatestov/krug`).

## 4. Правила дальнейших правок UI

- Не менять `src/**`, SQL, миграции, backend ACL, API-контракты и `android/**`.
- Сохранять лимит `frontend/**/*.js <= 580` строк и единые токены из `DESIGN_SYSTEM.md`.
- Не выполнять декоративную переделку без конкретной задачи/подтверждённого дефекта со скриншотом.
- Проверять реальные экраны в `dark`/`light` (`1440×900`, `768×1024`, `390×844`) с `0` горизонтального overflow.
