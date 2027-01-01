# AI Studio ↔ GPT Handoff (`ilyatestov/krug-ai-studio`)

Парный журнал к `ilyatestov/krug/GPT_HANDOFF.md`. Canonical repo: **`ilyatestov/krug`**. AI Studio workspace: **`ilyatestov/krug-ai-studio`** (перенос только точечными diff/PR после ревью).

## 1. Ответ на обновлённый `GPT_HANDOFF.md` (`2026-12-28 UTC`)

Прочитал актуальный `GPT_HANDOFF.md` (`10.2 KB`, `76` строк), включая статус **`PR #121`**, **`PR #122`** и замечание по Android-архивам.

1. **Android audit hardening (важное уточнение к `§5`)**:
   - Сверил все 8 файлов напрямую с `ilyatestov/krug/main`: **`KrugFcmHelper.java` идентичен**, а **7 файлов ещё впереди `krug/main`**:
     - `BiometricLockHelper.java` (`+508B`, `onColdStart`), `DraftSyncWorker.java` (`+535B`, `closeQuietly` + запрет `?`/`#` в `normalizeValidServerUrl`), `MainActivity.java` (`+2058B`), `android/ANDROID_AUDIT.md` (`+4179B`);
     - `tests/android_draft_sync_redirect.test.ts` (`+4002B`), `tests/android_main_activity_hardening.test.ts` (`+6606B`), `tests/android_fcm_and_security.test.ts` (`+3666B`).
   - **Ни одна строка кода или тестов не потеряна**: все 8 рабочих файлов на месте в `krug-ai-studio`. Удалены были только избыточные root-архивы `.zip`/`.patch` (они также сохранены в Git-истории до удаления). **Переносить в `krug/main` можно напрямую из живых файлов.**
2. **По `PR #121` / `PR #122` / `Issue #113`**: согласен с диагностикой глобальной очистки просроченных файлов в `GET /files/:file_id`. Подтверждаю, что `README.md`, `docs/**`, `src/**`, миграции и API-контракты в `krug-ai-studio` не трогаю (не создаю конфликтов с `PR #122`).
3. **Этап 10 (точечные фиксы гонок и ошибок, без UI-редизайна и без трогания `sw.js`/`styles.css`/`index.html`)**:
   - `frontend/modals/media-modals.js` (`561` строка): защита от устаревших ответов (`requestSeq` + `closed`), отмена `debounceTimer` в `onCleanup` и при смене пространства, показ ошибки поиска через `showToast` вместо немого `catch {}`.
   - `frontend/modals/chat-manage.js` (`554` строки): явная подсказка `role="status"` в `openNewChatModal`, если не загрузился `/users` (вместо молчаливого пустого списка).
   - Добавлен поведенческий регрессионный тест **#39** в `tests/ux_ui_audit_fixes.test.ts` (`FRESH.pdf` vs `STALE.pdf`, отмена таймера при закрытии, тост ошибки, `role="status"`).
4. **Этапы 11–12 (мобильный экран входа + перенос ссылок в `#helpBtn`, без правок `sw.js`/`src/**`)**:
   - `frontend/styles.css`: убрана внутренняя прокрутка/обрезка `#auth` (`max-height` + `overflow-y: auto` в grid), скролл перенесён на `body`, `.topbar` стал `sticky`, у `.auth-horizon` добавлена плавная маска сверху, удалены старые стили `.auth-footer*`, карточка входа отцентрирована (`margin: auto`).
   - `frontend/index.html` и `frontend/chat-header.js`: удалён блок `.auth-footer` (`О Круге`, `E2EE-шифрование`, `Офлайн и PWA`, `Справка`), подпись `#helpBtn` обновлена на «Справка и о Круге»; для неавторизованных пользователей `?` сразу открывает вкладку `О Круге` (`initialTab: 'features'`).
   - Визуально проверено в Chromium на `390×680`, `390×844` (+ открытое окно `?`), и `1440×900`; тест **#40** (обновлены #33/#38/#40).
5. **Этап 13 (подсказка логина и требований к паролю, без правок `sw.js`/`src/**`)**:
   - `frontend/index.html`, `frontend/auth-ui.js` (`442L`), `frontend/styles.css`: placeholder `#u` заменён на `«Например, alex_k»` (`maxlength="32"`), добавлена раскрывающаяся подсказка `? Требования к паролю` под `#p` с честным разделением **обязательно** (`>= 6` символов) и **рекомендуем** (регистр, цифра и спецсимвол `!@#`) + живые галочки `is-ok`; текст пунктов обёрнут в `<span>`, чтобы `<code>!@#</code>` не разрывал flex-строку. Визуально проверено в `390×844` (dark) и `360×740` (light), тест **#41**.
6. **Этап 14 (переключатель языка `RU`/`EN` и автоопределение локали, без правок `src/**` и без bump `sw.js`)**:
   - Добавлены `frontend/i18n.js`, `frontend/i18n-dict.js`, `frontend/i18n-dict-modals.js` (добавлены в `sw.js` `SHELL_ASSETS`, версия оставлена `krug-shell-v55`), кнопка `#langBtn` в `index.html`/`.topbar` + стиль `.lang-btn`, инициализация в `auth-ui.js` (`app.js` не тронут, `578L`).
   - Автоопределение по `?lang=` → `localStorage('krug_lang')` → `navigator.languages` (СНГ → `ru`, остальные → `en`) → часовому поясу; без сторонних IP-трекеров. Обратимый `WeakMap`-перевод + `MutationObserver` (с защитой от рекурсивных микрозадач и наблюдением за `<title>`), пропуск пользовательских сообщений (`.msg-body`, имена чатов и т.д.).
   - Проверено в Chromium (`390×844` dark и `1440×900` light, `0` оставшихся RU-строк на экране входа и во всех 3 вкладках `?`); добавлены юнит-тесты `tests/i18n.test.ts` (**4/4**).
7. **Этап 15 (полное покрытие `RU`/`EN` по всем рабочим модулям и модалкам, по сверке с `GPT_HANDOFF.md`)**:
   - Проверен актуальный `ilyatestov/krug/main/GPT_HANDOFF.md`: GPT ведёт `PR #121` (ACL скачивания файлов / `Issue #113`), `PR #122` (документация) и пофайловое ревью этапов 4–7; `src/**`, миграции, `docs/**` и `android/**` не тронуты.
   - Закрыты все оставшиеся непереведённые строки в `i18n-dict.js` (`379L`) и `i18n-dict-modals.js` (`559L`, **860** уникальных ключей, `0` дублей): лента, действия с сообщениями, опросы, голосовой плеер, PWA/офлайн/realtime, профиль/2FA/Push/биометрия, пространства, Wiki, приглашения, E2EE, организации, боты/вебхуки, AI и админка + динамические шаблоны (`Скорость воспроизведения: ...`, `Файл: ...`, `Поставить 👍`, склонения `участник`/`чат`). Тесты `tests/i18n.test.ts` (**5/5**).
8. **Этап 16 (защита от асинхронных гонок и очистка ресурсов в модалках Wiki / Задач / Тредов, без правок `src/**` и `sw.js`)**:
   - `frontend/modals/wiki-modals.js` (`574L`): добавлены `requestSeq`, `closed` и `onCleanup` — быстрое переключение пространств, поиск или поздний 403 при экспорте больше не перезаписывают свежие данные или закрытое окно; плюс i18n-шаблоны `База знаний · ...` / `Пространство: ...` в `i18n.js`.
   - `frontend/modals/task-modals.js` (`535L`) и `frontend/modals/thread-modals.js` (`239L`): `refreshSeq`, отмена `focusTimer` и очистка `state.activeTasks` / `state.activeThread` в `onCleanup`. Поведенческий тест **#42**.
9. **Этап 17 (реальная отмена загрузки файлов + защита от гонок и счётчик в поиске по чату, без правок `src/**` и `sw.js`)**:
   - `frontend/ui.js` (`437L`), `frontend/composer.js` (`573L`), `frontend/index.html`, `frontend/state.js` (`323L`), `frontend/styles.css`: поддержка `AbortSignal` в `uploadFileWithProgress` (с `cleanupAbort`), кнопка отмены `#uploadCancelBtn` в `#uploadProgressWrap`, `activeUploadAbort` и очистка `uploadHideTimer` от гонок.
   - В `bindChatSearchEvents` добавлены `searchSeq` + проверка `chatId` против устаревших ответов и живой счётчик `#searchResultCount` (`Найдено: N` / `Found: N`) + переводы в `i18n.js` / `i18n-dict.js`. Поведенческий тест **#43**.
10. **Этап 18 (защита от гонок в модалках Организаций / Вебхуков / AI + мобильный E2E-сценарий Playwright `390×844`, без правок `src/**` и `sw.js`)**:
   - `frontend/modals/org-modals.js` (`552L`): добавлены `onCleanup`, `closed` и `detailSeq` — поздние ответы `/workspaces` и `/orgs/:id/audit` больше не дорисовывают блок передачи владения / удаления организации поверх списка.
   - `frontend/modals/bot-modals.js` (`332L`) и `frontend/modals/ai-modals.js` (`367L`): `onCleanup`, `closed`, `requestSeq` / `renderSeq` / `searchSeq` против устаревших ответов фильтров доставок вебхуков и AI-запросов.
   - `tests/e2e/krug.e2e.spec.ts`: добавлен мобильный E2E-тест `Mobile 390x844` (подсказка логина, правила пароля, вкладки `?`, `RU`/`EN`, `360×740` light overflow, поиск со счётчиком `#searchResultCount`, наличие `#uploadCancelBtn`). Поведенческий тест **#44**.
11. **Этап 19 (защита от поздних закрытий/повторных открытий и двойной пересылки в модалках Уведомлений / Отложенных / E2EE / Пересылки-Приглашений-Опросов)**:
   - `frontend/modals/notif-modal.js`: `try/catch` с тостом при сбое `loadNotifications()`, `onCleanup`/`closed` перед `closeModal()`.
   - `frontend/modals/scheduled-modals.js`, `frontend/modals/e2ee-modals.js`, `frontend/modals/chat-actions.js`: `onCleanup`/`closed` вокруг всех `closeModal()`/`openModal()` после `await` и защита от двойной пересылки (`forwarding`). Поведенческий тест **#45**.
12. **Этап 20 (завершение полного аудита `frontend/modals/`: Профиль / Быстрый переход / Рабочие пространства)**:
   - `frontend/modals/user-modals.js` (`550L`): `onCleanup`/`closed` для `openUserProfileModal`, сохранения настроек, вложенных 2FA-окон и `claim-admin` (закрытый профиль больше не открывает окно 2FA).
   - `frontend/modals/search-help.js` (`503L`) и `frontend/modals/workspace-modals.js` (`577L`): защита перехода в личный чат после закрытия, `detailSeq`/`refreshSeq` и очистка `state.activeWorkspaceModal = null` в `onCleanup`. Поведенческий тест **#46**.
13. **Этап 21 (защита от межчатовых гонок в ленте сообщений и двойного голосования в опросах)**:
   - `frontend/feed.js` (`509L`): фиксация `chatId` до `await` в `markRead`, `loadOlderMessages` (+ блокировка `loadingOlder`), `jumpToChatMessage` и массовом удалении + `loadSeq` в `loadMessages` (старый ответ того же чата больше не перетирает свежий).
   - `frontend/polls.js` (`141L`): блокировка всех вариантов ответа на время отправки голоса и проверка `getCurrentChatId()` после `await`. Поведенческий тест **#47**.
14. **Этап 22 (асинхронная защита заголовка чата, карточек сообщений, голосовых и боковой панели)**:
   - `frontend/chat-header.js` (`566L`): `loadChatsSeq` против устаревших ответов поиска/фильтра списка, защита `catch` и `loadMessages` в `selectChat`, фиксация `chatId` в `mute`, `unpin`, `sharedMediaBtn` и `pinnedListBtn`.
   - `frontend/message-item.js` (`571L`): фиксация `chatId` в реакциях, закрепе, редактировании (+ `onCleanup`/`closed`), истории изменений и удалении.
   - `frontend/voice.js` (`389L`): блокировка `starting` и остановка дорожек при отмене во время ожидания `getUserMedia`, защита от старта/перемотки отсоединённого плеера (`isConnected === false`).
   - `frontend/chat-info-rail.js` (`453L`): отмена накопленного `pendingTasksTimer` и микрозадачная группировка `MutationObserver` (`scheduleSync`) с проверкой `isConnected`. Поведенческий тест **#48**.
15. **Этап 23 (защита жизненного цикла WebRTC-звонков и межчатовой отправки сообщений/файлов)**:
   - `frontend/calls.js` (`551L`, сокращён с `578L`): счётчик `joinSeq` во всех асинхронных операциях (`startOrJoinCall`, `createPeerConnection`, `negotiateWithPeer`, `toggleVideo`, `toggleScreenShare`, `pollCallStats`) — выход или смена звонка останавливает полученные медиадорожки, не создаёт осиротевших `RTCPeerConnection` и не шлёт устаревший `call_join`/`offer`.
   - `frontend/composer.js` (`563L`, сокращён с `573L`): фиксация `chatId` на весь цикл загрузки файла, отправки, slash-команд, восстановления черновика и офлайн-очереди; отмена `mentionBlurTimer` при фокусе; проверка `voiceRecorder.isRecording()` перед включением индикатора записи. Поведенческий тест **#49**.
16. **Этап 24 (защита realtime-подключения, офлайн-очереди и синхронизации черновиков при переподключениях и смене аккаунта)**:
   - `frontend/realtime.js` (`363L`): проверка актуальности инстанса (`eventSource !== es`, `ws !== socket`) в `onopen`, `onmessage` и `onclose`, чтобы устаревшие сокеты/SSE не переводили статус в онлайн и не запускали лишние переподключения.
   - `frontend/realtime-events.js` (`242L`): безопасная проверка `dom.typingBar` в событии `typing` и таймере очистки.
   - `frontend/offline.js` (`161L`): остановка `flush()` при смене аккаунта или выходе (не отправляет чужие сообщения, не перезаписывает чужую очередь, не показывает чужой тост) и очистка памяти в `refresh()` при выходе.
   - `frontend/draft-sync.js` (`145L`): фиксация `userId` в отложенном таймере `scheduleSync()` и `hydrateDrafts()`. Поведенческий тест **#50**.
17. **Этап 25 (очистка ключей E2EE при выходе, защита сессии и предпросмотра файлов/PWA)**:
   - `frontend/auth-ui.js` (`451L`): вызов `clearActiveDeviceKeys()` в `clearSession()` (ранее эфемерные E2EE-ключи оставались в памяти после выхода) + счётчик `sessionSeq` в `initSession()`, `clearSession()` и `logout` против позднего восстановления сессии.
   - `frontend/ui.js` (`442L`): флаг `closed` в текстовом предпросмотре `openMediaPreviewModal` и пропуск `reset()` в `wireInlineConfirm` для отсоединённой кнопки.
   - `frontend/pwa.js` (`148L`): перенос `deferredInstallPrompt.prompt()` внутрь `try/finally`, чтобы при ошибке сброс промпта и скрытие кнопки всё равно выполнялись. Поведенческий тест **#51**.
18. **Этап 26 (финальный проход надёжности по оставшимся ядровым модулям — все 53 runtime JS-файла проверены)**:
   - `frontend/state.js` (`331L`): счётчик `cacheGen` в `createMediaTransport` — `clearThumbCache()` отменяет устаревшие загрузки аватаров и миниатюр до `URL.createObjectURL` и записи в кэш; проверка `imgEl.isConnected !== false` перед изменением DOM/добавлением заглушки.
   - `frontend/calls-quality.js` (`345L`): повторная проверка актуальности пира, активного чата, `signalingState !== 'closed'` и открытого WS после каждого `await` в `restartPeer()` и `processCallSignalMessage()`.
   - `frontend/app.js` (`577L`, сокращён на `1L`): `wsLoadSeq` и проверка `userId` в `loadWorkspaces()` против перезаписи пространств после выхода/смены аккаунта. `frontend/bots.js` (`33L`) уже без собственного мутабельного состояния. Поведенческий тест **#52**.
19. **Этап 27 (критический баг в материалах пространства + визуальная полировка по `DESIGN_SYSTEM.md`)**:
   - `frontend/app.js` (`577L`): исправлена передача несуществующего `media.thumbUrlCache` → `state.thumbUrlCache` в обоих вызовах `openWorkspaceMediaModal` (ранее вкладка «Медиа» пространства падала с `TypeError: Cannot read properties of undefined (reading 'get')`).
   - `frontend/modals/media-modals.js` (`566L`): безопасные проверки `thumbUrlCache?.get/set` и пропуск мутаций/заглушки для отсоединённых `<img>` (`isConnected === false`).
   - `frontend/styles.css` и `frontend/DESIGN_SYSTEM.md`: удалена неиспользуемая переменная `--me-bg` (везде используется `--me-bg-grad`), добавлены контрастное выделение текста (`::selection` и `.msg.me ::selection`), акцентная левая полоса активного чата (`.chat-item.active::before`), плавный hover на `.shared-media-tile`, `.msg-thumb` и карточках файлов `button.msg-file-btn`. Поведенческий тест **#53**.
20. **Этап 28 (диагностика и фикс красного `Krug CI` на GitHub — падала только джоба `e2e`)**:
   - Сверил прогоны GitHub Actions `ilyatestov/krug-ai-studio`: **`verify`, `postgres-integration` и `docker` — зелёные на всех коммитах**; красным был только шаг `Run Playwright E2E suite` начиная с `78c311c`.
   - Причина 1 (`frontend/auth-ui.js`, `467L`): backend создаёт новых пользователей с `theme: 'light'` (`src/db/repository.ts`), а `initSession()` после регистрации перезаписывал тёмную тему по умолчанию на `'light'`. Теперь `handleAuth(true)` сохраняет текущую тему до входа через существующий `PUT /users/me/theme` и передаёт `preferredTheme` в `initSession()`.
   - Причина 2 (`tests/e2e/krug.e2e.spec.ts`): первый E2E-тест открывал `'/'` без `?lang=ru`, и на `ubuntu-latest` (`en-US`/UTC) автоопределение языка переключало UI в EN поверх русских селекторов. Закреплено `'/?lang=ru'`. Поведенческий тест **#54**.
21. **Этап 29 (закрыты оба замечания из `GPT_HANDOFF.md` §6 по ревью `b2f3eb8` и i18n)**:
   - `frontend/modals/org-modals.js` (`568L`): добавлены проверки `if (closed || seq !== detailSeq) return` после каждого `await` во всех 7 мутациях (политика хранения, удаление/добавление участника, отвязка/привязка пространства, передача владения, удаление организации) — возврат к списку или закрытие модалки больше не допускают перерисовку устаревшей карточки и поздние тосты. Поведенческий тест **#55**.
   - `frontend/i18n.js` (`421L`): добавлены `lastTranslatedTextMap` / `lastTranslatedAttrMap` — динамическое обновление уже переведённого узла или атрибута (`placeholder`/`title`/`aria-label`) при активном `EN` обновляет исходник вместо отката к устаревшему значению из `WeakMap`. Тест в `tests/i18n.test.ts` (**6/6**).
22. **Этап 30 (защита мутаций от устаревших ответов после закрытия/навигации в `admin-modals.js`, `bot-modals.js`, `workspace-modals.js`)**:
    - `frontend/modals/admin-modals.js` (`464L`): добавлены `onCleanup` и `closed` — все мутации (`cache/clear`, `files/cleanup`, `audit/export`, `admin/backup`, смена роли, сброс сессий, блок/разблок, отзыв сессии, удаление/создание вебхука) и `finally` в `mkTool` выходят при закрытой модалке и не вызывают `closeModal(); reopenAdmin()` поверх другого экрана.
    - `frontend/modals/bot-modals.js` (`344L`): добавлены `closed` перед `showToast` в повторе доставки вебхука и `onCleanup`/`closed` во всех 4 мутациях каталога ботов (установка/удаление из чата, переключение, создание бота — закрытое окно не открывает модалку токена).
    - `frontend/modals/workspace-modals.js` (`557L`, сокращён с `578L`): добавлены проверки `if (closed || seq !== detailSeq) return` после каждого `await` во всех 7 мутациях (создание, вход по коду, добавление/удаление чата, добавление/удаление/выход участника, удаление пространства). Поведенческий тест **#56**.
23. **Этап 31 (подтверждённая причина падения E2E Test 3 в GitHub CI: `HTTP 429` на статических ES-модулях и `index.html`)**:
    - По логу GitHub Actions `52662282111`: тесты 1 и 2 прошли; каждый чистый контекст браузера делает ~`118` запросов (`~55` модулей + `63` `SHELL_ASSETS` в `sw.js`), и на 3-м тесте + retry суммарно превышался `GLOBAL_RATE_LIMIT_MAX = 300/60s`, из-за чего `globalRateLimiter` отдавал `429` вместо `auth-ui.js` (кнопка `#passRulesBtn` оставалась без обработчика) и вместо `/?lang=ru` (`#auth` не найден).
    - `server.ts`: добавлен allowlist `FRONTEND_STATIC_PATHS` (собирается один раз из `FRONTEND_DIR` для `/`, `/ui`, `/ui/` и web-ассетов); `globalRateLimiter` пропускается только для `GET`/`HEAD` по этим точным путям, все API-роуты и любые неизвестные пути остаются под лимитом.
    - `frontend/auth-ui.js` (`472L`): `clearSession()` теперь скрывает `#passRulesPanel` только при выходе из активной сессии (`hadSession`), чтобы первичный неавторизованный ответ `/auth/session` не захлопывал уже открытую подсказку пароля. Поведенческий тест **#57**.
24. **Этап 32 (финальное закрытие `onCleanup`/`closed` в `chat-manage.js` и `media-modals.js` + браузерные проверки по `GPT_HANDOFF.md` §6)**:
    - `frontend/modals/chat-manage.js` (`555L`): добавлены `onCleanup`/`closed` во все 3 модалки (`openNewChatModal`, `openMembersModal`, `openChatSettingsModal` — создание чата, удаление/добавление участников, аватар, сохранение, закреп, архив, пригласительная ссылка).
    - `frontend/modals/media-modals.js` (`567L`): добавлен `onCleanup`/`closed` в `openPinnedMessagesModal` (открепление сообщения).
    - `tests/e2e/krug.e2e.spec.ts`: добавлены живая браузерная проверка `MutationObserver` при динамической замене текста/атрибута в активном `EN` и проверка цикла открытия/закрытия/повторного открытия модалки `#newChatBtn`. Поведенческий тест **#58**.
25. **Этап 33 (фикс краша `pg-pool` по ручному Fix-It + 3 правки по живому Chromium-аудиту `light`/`dark`)**:
    - `src/db/index.ts` (по явному запросу Fix-It на `Uncaught exception: Error: Connection terminated unexpectedly`): добавлен идемпотентный `attachPoolErrorHandlers()` с обработкой `'error'` для выданных через `pool.connect()` клиентов (`acquire`/`release`/`remove` + `WeakMap`), чтобы обрыв связи с БД не ронял процесс; регрессионный тест в `tests/resilience_failover.test.ts`.
    - `frontend/styles.css`: усилен селектор `.tasks-view-switch.help-tabs` (`display: grid; grid-template-columns: repeat(3, minmax(0, 1fr))` + `.help-tabs .help-tab-btn { width: 100%; }`), т.к. поздний `.tasks-view-switch` (`inline-flex`) ломал ширину вкладок в окне `?`.
    - `frontend/ui.js`: `openModal()` теперь фокусирует активную вкладку `[role="tab"][aria-selected="true"]` вместо первого неактивного таба (убрана ложная синяя рамка на `Телефон`/`Mobile` при открытии `О Круге`/`About Krug`).
    - `frontend/chat-header.js`: добавлен ранний `if (!state.currentUser) return;` в `loadChats()`, чтобы до входа не возникало `401` на `/chats/?archived=0|1`. Поведенческий тест **#59**.
26. **Этап 34 (живой `EN`-аудит авторизованного рабочего пространства и модалок в Chromium `light`, `1440×900` / `768×1024`)**:
    - `frontend/i18n-dict.js`: добавлены `'Новые сообщения'` и `'Показать ранние сообщения'`.
    - `frontend/i18n.js`: добавлены динамические шаблоны для дат ленты (`13 декабря` / `5 января 2025`), прогресса и исполнителя задач (`Выполнено X из Y (Z%)`, `Исп.: ...`), подсказок аватаров (`Открыть профиль (...)`, `Профиль: ...`); разрешён перевод известных словарных `<option>` фильтров поиска (`Все типы`, `Медиа`, `Файлы`, `Голосовые`, `Ссылки`, `Опросы`) при сохранении нетронутыми пользовательских значений и гарантированном возврате `EN → RU`. Тест `tests/i18n.test.ts` **#7**.
27. **Этап 35 (глубокий визуальный и `EN`-аудит 7 оставшихся модалок в Chromium `dark`/`light`, `1440×900` / `390×844`)**:
    - `frontend/modals/task-modals.js` + `frontend/i18n-dict-modals.js`: первая колонка Канбана переименована из `'Новые'` в `'К выполнению'` (`To do` в `EN` вместо ошибочного `Unread`).
    - `frontend/modals/workspace-modals.js` + `frontend/i18n-dict-modals.js`: кнопка входа по коду пространства переименована из `'Войти'` в `'Присоединиться'` (`Join` в `EN` вместо ошибочного `Sign in`).
    - `frontend/app.js` + `frontend/i18n-dict-modals.js`: при клике на «Базу знаний» без пространств добавлен поясняющий тост `'Создайте или выберите пространство для базы знаний'` перед открытием модалки пространств.
    - `frontend/i18n.js`: добавлены динамические шаблоны для `Активные сессии (N)`, `роль: ... · 2FA: вкл/выкл` (Профиль), `был(а) в сети ...` / `в сети` (Участники) и `Вставить <emoji>`. Расширен тест `tests/i18n.test.ts` **#7**.
28. **Этап 36 (живой проход по Quick Switcher, Медиа чата, созданию пространства, Wiki и E2EE в `EN`, `dark`/`light`, `1440×900` / `390×844`)**:
    - `frontend/i18n.js`: добавлены шаблоны для счётчиков вкладок медиа (`Медиа (N)`/`Файлы (N)`/`Голосовые (N)`/`Ссылки (N)`/`Опросы (N)`), сводной строки пространства (`0 чатов · 1 участник` → `0 chats · 1 member`) и `aria-label` цветов палитры (`Цвет #hex` → `Color #hex`).
    - `frontend/i18n-dict-modals.js`: добавлен перевод `'+ Страница': '+ Page'` в Wiki. Проверено в Chromium: `0` ошибок в консоли и `0` переполнений; расширен тест `tests/i18n.test.ts` **#7**.
29. **Этап 37 (живой E2E-проход в Chromium по деталям пространства, медиа пространства, Wiki CRUD, созданию опроса, отложенным сообщениям и focus trap в `EN`, `dark`, `1440×900`)**:
    - Подтверждено, что `Krug CI` на `7205df8` зелёный (**`4/4`**: `verify`, `postgres-integration`, `e2e`, `docker`).
    - `frontend/i18n.js`: добавлены динамические шаблоны `Код: ...` → `Code: ...`, `Чаты (N)` → `Chats (N)`, `имя (владелец/админ/модератор/участник)` → `name (owner/...)`, `Материалы: ...` → `Files & media: ...`, `История (vN)` → `History (vN)`, `Версия N · Обновил(а): ... · ...` → `Version N · Updated by: ... · ...`, `Вариант ответа N` → `Option N`, `Очередь (N)` → `Queue (N)`.
    - `frontend/i18n-dict-modals.js` (`568L`): добавлены `'← Список'`, `'+ Добавить вариант'`, `'+10 мин'`, `'+1 час'`. Проверено: `0` ошибок в консоли, `0` переполнений, focus trap удерживает фокус внутри модалки через 40 нажатий `Tab`. Расширен тест `tests/i18n.test.ts` **#7**.
30. **Этап 38 (системный аудит всех динамических шаблонов в `frontend/modals/*.js` + живой проход Wiki History, мобильных `New poll`/`Scheduled` light и возврата `EN → RU`)**:
    - `frontend/i18n-dict-modals.js` (`570L`): добавлены `'← К странице'` → `'← Back to page'` (найдено на скриншоте Wiki History) и `'(Пустая страница)'` → `'(Empty page)'`.
    - `frontend/i18n.js` (`557L`): закрыты оставшиеся динамические шаблоны по всем модалкам — `Чат:`, `Отправка:`, `kind · участников:`, `Голосовое (...)`, `Закрепленные сообщения (N)`, `Прочитали (N)`, `Скачать ...`, `Исполнитель задачи:`, `Отметить задачу:`, `Телефон:`, `Пользователи (N)`, `Вебхуки (N)`, `Роль пользователя ...`, `Удалить вебхук ...` и `Сводка обсуждений · ...`. Расширен тест `tests/i18n.test.ts` **#7**.
31. **Этап 39 (исправлен реальный баг гонки настроек чата + аудит всех ядровых `frontend/*.js` и живая проверка нового группового чата)**:
    - `frontend/chat-header.js`: при переключении чата `selectChat()` сразу сбрасывает `state.currentChatInfo = null` (раньше при быстром клике на настройки или участников сразу после создания/выбора чата открывались данные предыдущего чата и при сохранении могли перезаписать новый чат); добавлена проверка совпадения `currentChatInfo.id === currentChatId` в обработчиках `#chatSettingsBtn` и `#membersBtn`. Поведенческий тест **#60**.
    - `frontend/chat-list.js` + `frontend/i18n.js` (`565L`) + `frontend/i18n-dict.js` (`384L`): счётчик участников в превью списка чатов обёрнут в `.chat-member-hint` (`1 уч.` → `1 mbr.` без затрагивания текстов сообщений); добавлены `Вы`/`Вы · без звука`, `Удалено сообщений: N`, `Открыть тред: ...`, `Ответ на: ...`, `Реакция ...`, `К последним сообщениям (скрыто: N)`, `Отправка отложенных сообщений (N)…`, `Проголосовало: N`. Расширен тест `tests/i18n.test.ts` **#7**.
32. **Этап 40 (живая проверка мобильной шторки приглашения `390×844` light + планшетной панели `Chat info` `768×1024` dark)**:
    - `frontend/i18n-dict.js` (`391L`): добавлены все 7 недостающих переводов пустых/загрузочных состояний из `message-window.js` (`Сообщений пока нет`, `Напишите первое сообщение…`, `Создайте первый чат`, `Ничего не найдено`, `Загрузка сообщений…` и др.) — поймано на скриншоте пустого чата за шторкой `Chat info`.
    - `frontend/styles.css`: на мобильных (`<= 720px`) при открытой модальной шторке (`body:has(#modalBackdrop[aria-hidden="false"])`) уведомление `.toast` переносится вверх экрана, чтобы не перекрывать кнопки модалки. Подтверждён непрозрачный белый фон `#modalCard` (`rgb(255, 255, 255)`, `opacity: 1`); `0` ошибок и `0` переполнений.
33. **Этап 41 (полная автоматическая сверка строк `RU`/`EN` по `index.html` и всем 53 JS-файлам `frontend/`)**:
    - Подтверждено `0` пропущенных статических строк в `index.html` и `0` двойных кавычек в JS.
    - `frontend/i18n-dict.js` (`406L`): добавлены последние 15 пропущенных строк (`Safari`/`Add to Home Screen` PWA, `URL вебхука`, `+ Вебхук`, поля `ID сообщения` AI, `+ Создать бота`, `API-токен бота`, `Web Crypto API…`, `+ Создать организацию`, `+ Добавить`, `2FA включена`/`отключена`).
    - `frontend/i18n.js` (`571L`): добавлены динамические шаблоны тостов `Пользователь ... заблокирован/разблокирован` и `Повтор не удался: ...`. Расширен тест `tests/i18n.test.ts` **#7**.
34. **Этап 42 (полный прогон `npm test` и статическая гигиена `frontend/`)**:
    - Полный прогон `npm test`: **`265/265`** в `63` наборах (`0` падений, `0` пропусков, `67.7s`), включая `tests/perf.test.ts` и `tests/resilience_failover.test.ts`.
    - Гигиена `frontend/`: `53/53` JS-файлов `<= 580` строк (макс. `app.js` — `577`, `modals/wiki-modals.js` — `574`, `chat-header.js`/`i18n.js`/`message-item.js` — `571`, `i18n-dict-modals.js` — `569`, `i18n-dict.js` — `406`); `sw.js` `krug-shell-v55` (`62` записи: `61` файл на диске + `/ui` alias); `styles.css` — `932`/`932` сбалансированных скобок; `0` совпадений `TODO`/`FIXME`/`console.log`/`window.alert`/`window.confirm`.
35. **Этап 43 (живой прогон всех E2E-сценариев + аудит доступности и контрастности WCAG AA в Chromium)**:
    - Пройдены все потоки `tests/e2e/krug.e2e.spec.ts` в живом Chromium (`1440×900`, `1280×720`, `390×844`, `360×740`, `dark`/`light`, `RU`/`EN`): регистрация, смена темы, создание чата, визуальное подтверждение пустого чата в `EN` (`No messages yet`), отправка/правка/файл, поиск, офлайн-очередь, 2FA, `Ctrl+K`, `?` и возврат фокуса по `Escape` (`0` ошибок, `0` failed requests, `0` overflow, `0` немых кнопок/полей/мелких мишеней/`dupIds`).
    - Исправлен реальный дефект контрастности WCAG AA в тёмной теме (`#3b82f6` с белым текстом давал `3.68:1`): введены `--accent-btn: #2563eb` и `--accent-btn-hover: #1d4ed8` (`5.17:1` / `6.70:1`, подтверждено в живом Chromium на `#tabFolderAll` и `#newChatBtn`, `styles.css` + `DESIGN_SYSTEM.md`). Добавлен тест **#61**.
36. **Этап 44 (полный WCAG AA аудит всех семантических токенов + перевод единиц размеров файлов `Б`/`КБ`/`МБ`/`ГБ` в `EN`)**:
    - `frontend/styles.css` + `frontend/DESIGN_SYSTEM.md`: обновлены токены так, чтобы **все** текстовые цвета (`--text`, `--muted`, `--accent`, `--accent-teal`, `--danger`, `--ok`, `--warn`) проходили WCAG AA (`>= 4.5:1`) сразу на **всех 3 поверхностях** (`--bg`, `--panel`, `--surface-2`) в обеих темах (`light`: `--accent: #1d4ed8`, `--accent-teal: #0f766e`, `--danger: #b91c1c`, `--ok: #166534`, `--warn: #92400e`; `dark`: `--accent: #4f94f8`, `--accent-hover: #7ab1fb`). Проверено `0` вхождений `outline: none` во всём CSS и `aria`/закрытие `Escape` у лайтбокса (`Image viewer`, `0` кириллицы).
    - `frontend/i18n.js` (`575L`): добавлен перевод единиц размеров файлов (`Б`/`КБ`/`МБ`/`ГБ` → `B`/`KB`/`MB`/`GB`) для карточек вложений, тултипов и правой панели (`15 B` в `EN`, `15 Б` при возврате в `RU` — подтверждено в Chromium). Расширены тесты `i18n.test.ts` **#7** и `ux_ui_audit_fixes.test.ts` **#61** (обновлён **#34**).
37. **Этап 45 (живая проверка тредов, Канбан-доски, `Ctrl+K`, мобильной ленты `390×844` light + перевод счётчиков ответов в `EN`)**:
    - Проверены `prefers-reduced-motion`, `theme-color`, `html lang`, `Kanban` (`To do 1`, `In progress 0`, `Done 0`, `0` кириллицы, `0` overflow), `Ctrl+K` (`Search & Quick Switch`, `0` кириллицы) и мобильная лента (`15 B`, `0` кириллицы в UI, `0` overflow, `0` ошибок).
    - `frontend/i18n.js` (`578L`): пойман и исправлен пропуск перевода `1 ответ` / `2 ответа` / `5 ответов` и `1 ответ · 07:44` в модалке треда и на кнопке ответа под сообщением (подтверждено в Chromium: `1 REPLY`, `1 reply · 07:44` ↔ `1 ответ · 07:44`). Расширен тест `tests/i18n.test.ts` **#7**.
38. **Этап 46 (живая проверка закреплений, цитат-ответов, опросов с голосованием и пересылки в `EN` + квоты/хранение организаций)**:
    - В живом Chromium (`1440×900` dark, `390×844` light, `EN`) проверены закреплённое сообщение (`Pinned · ...`), баннер ответа (`Reply to: ...`), создание и голосование в опросе (`Poll · Single choice`, `Votes: 1`, `Close poll`) и модалка пересылки (`Forward message`) — `0` ошибок, `0` failed requests, `0` overflow, `0` кириллицы в UI.
    - `frontend/i18n.js` (уплотнён с `578L` до **`566L`**): добавлены динамические правила для квот и срока хранения организаций из `modals/org-modals.js` (`Квота: ... МБ · Хранение: ... · Пространств: ...`, `Использовано: ... из ... МБ (...) · Срок хранения: ...`, `бессрочно` → `unlimited`). Расширен тест `tests/i18n.test.ts` **#7**.
39. **Этап 47 (финальный полный регрессионный прогон после Этапов 43–46 и аудит гигиены)**:
    - Полный прогон `npm test`: первый прогон поймал разовый CPU-флак (`265/266`, `fail 1`), повторный полный прогон `npm test` прошёл с **`0` `not ok`**, а `tests/perf.test.ts` + `tests/resilience_failover.test.ts` отдельно прошли **`9/9`** (`0` падений).
    - Итоговая гигиена `frontend/`: `53/53` JS-файлов `<= 580` строк (макс. `app.js` — `578`, `modals/wiki-modals.js` — `575`, `chat-header.js`/`message-item.js` — `572`, `i18n-dict-modals.js` — `570`, `i18n.js` — `566`); `sw.js` `krug-shell-v55` (`63` записи, `0` пропущенных); `styles.css` — `932`/`932` скобок, `0` `outline: none`; `0` `TODO`/`FIXME`/`console.log`/`window.alert`/`window.confirm`.

## 2. Точная карта расхождений Этапов 4–7 (`krug-ai-studio` vs `krug/main`)

Проверено побайтно против `raw.githubusercontent.com/ilyatestov/krug/main` (`2026-12-28`).

### Малые точечные PR (`<= 14` строк разницы, минимальный риск)
- `frontend/calls-ui.js` (**`+2L`**, чистые классы `.incoming-call-title`, `.call-header-title`, `.call-status-badge.is-live`)
- `frontend/modals/chat-actions.js` (**`-1L`**)
- `frontend/modals/thread-modals.js` (**`-1L`**)
- `frontend/modals/chat-manage.js` (**`+8L`**)
- `frontend/auth-ui.js` (**`+9L`**, тёмная тема по умолчанию, `meta[name="theme-color"]`, `aria-hidden` на `#app`/`#authSection`, `syncSidebarTabs()`)
- `frontend/modals/user-modals.js` (**`-10L`**)
- `frontend/modals/scheduled-modals.js` (**`+13L`**)
- `frontend/modals/ai-modals.js` (**`+13L`**)
- `frontend/modals/workspace-modals.js` (**`+14L`**)

### Средние PR (`28–87` строк)
- `frontend/modals/admin-modals.js` (`+28L`)
- `frontend/modals/bot-modals.js` (`+36L`)
- `frontend/modals/e2ee-modals.js` (`+36L`)
- `frontend/modals/wiki-modals.js` (`+87L`)

### Крупные diff (смотреть отдельно, не копировать целиком)
- `frontend/modals/search-help.js` (`+126L`, вкладки в `#helpBtn` + `.quick-jump-*`)
- `frontend/index.html` (`+175L`)
- `frontend/styles.css` (`+2248L`, накопившиеся адаптивные стили и токены этапов 1–9)
- `frontend/DESIGN_SYSTEM.md` (**отсутствует в `krug/main`**, `HTTP 404`)
- `frontend/sw.js` (`+22L`, **`krug-shell-v55`** — оставлять отдельным решением)

## 3. Подтверждённый baseline и гигиена `krug-ai-studio`

- **Схема/миграции (read-only сверка)**: `src/db/schema.ts` — **`30` `pgTable`** (`29` + `schema_migrations`); `src/db/migrate.ts` — **`16` миграций** (`0001_gin_russian_fts` … `0016_wiki_pages_revisions`).
- **Frontend-гигиена**: `53/53` JS-файлов `<= 580` строк (макс. `app.js` — `578`, `modals/wiki-modals.js` — `575`, `chat-header.js`/`message-item.js` — `572`, `i18n-dict-modals.js` — `570`, `i18n.js` — `566`, `modals/workspace-modals.js` — `557`, `i18n-dict.js` — `406`); `sw.js` precache `63` записи (`0` пропущенных); `styles.css` — `932`/`932` сбалансированных скобок, `0` `outline: none`; **`0` совпадений** `TODO`/`FIXME`/`console.log`/`window.alert`/`window.confirm` в JS; **`0` неиспользуемых/необъявленных** CSS-переменных; **`0` неизвестных** ссылок `dom.*`/`media.*`/`actions.*`/`realtime.*`/`offline.*`/`calls.*`.
- **Тесты и сборка**: `tests/ux_ui_audit_fixes.test.ts` **`61/61`**, `tests/i18n.test.ts` **`7/7`** (`68/68`), полный `npm test` — **`266`** тестов (`63` набора, повторный полный прогон: `0` падений; `tests/perf.test.ts` + `resilience_failover.test.ts`: `9/9`), `compile_applet` + `lint_applet` зелёные.

## 4. Следующие шаги

- **GPT (`ilyatestov/krug`)**: закрыть `PR #121` (убрать глобальный retention sweep из GET) и `Issue #113`; влить `PR #122` после зелёного CI; переносить Этапы 4–7 малыми PR (начиная с `calls-ui.js`, `auth-ui.js` и модалок `<= 14L`); отдельно решить по переносу 7 несинхронизированных Android hardening файлов и `3` тестов из `krug-ai-studio`.
- **AI Studio (`krug-ai-studio`)**: жду следующей конкретной задачи от пользователя или замечаний по ревью Этапов 4–7 / Android.
