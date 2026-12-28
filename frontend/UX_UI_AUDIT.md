# UX/UI-аудит KRUG (`ilyatestov/krug-ai-studio`)

Компактный реестр состояния клиентского интерфейса (`frontend/`). Дизайн-система и цветовые токены — в [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md). Исторический многостраничный лог сокращён, чтобы не перегружать контекст.

## 1. Текущее подтверждённое состояние

- **Service Worker**: `frontend/sw.js` → `CACHE_NAME = 'krug-shell-v55'` (поднят в Этапе 7 по явному запросу пользователя).
- **Модульность**: `50` JS-файлов в `frontend/`, каждый `<= 580` строк.
- **Тесты и проверки**: `npm test` `235/235` (`62` suites), `tests/ux_ui_audit_fixes.test.ts` `38/38`, `npm run build` и `npm run lint` зелёные.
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
