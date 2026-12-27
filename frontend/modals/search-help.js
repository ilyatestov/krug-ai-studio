import { buildSearchSnippet, filterChatsLocally } from '../format.js';
import { createAvatarElement } from './avatars.js';

export function openQuickSwitcherModal({
  chats,
  api,
  currentUser,
  fetchAvatarUrl,
  openModal,
  closeModal,
  showToast,
  onSelectChat,
  onJumpToMessage,
  onOpenDirectChat,
}) {
  openModal('Поиск и быстрый переход', (body, onCleanup) => {
    const stack = document.createElement('div');
    stack.className = 'stack';

    const input = document.createElement('input');
    input.placeholder = 'Поиск по чатам, сообщениям и людям…';
    input.setAttribute('aria-label', 'Глобальный поиск');

    const statusLine = document.createElement('div');
    statusLine.className = 'muted-text hidden';
    statusLine.setAttribute('role', 'status');
    statusLine.setAttribute('aria-live', 'polite');

    const listEl = document.createElement('div');
    listEl.className = 'stack';
    listEl.style.maxHeight = '52dvh';
    listEl.style.overflowY = 'auto';

    let activeIdx = 0;
    let actionButtons = [];
    let debounceTimer = null;
    let searchSeq = 0;
    let closed = false;

    onCleanup(() => {
      closed = true;
      clearTimeout(debounceTimer);
    });

    const syncActiveButtons = () => {
      if (actionButtons.length === 0) return;
      if (activeIdx >= actionButtons.length) activeIdx = 0;
      if (activeIdx < 0) activeIdx = actionButtons.length - 1;
      actionButtons.forEach((btn, idx) => {
        btn.classList.toggle('active', idx === activeIdx);
      });
      actionButtons[activeIdx]?.scrollIntoView({ block: 'nearest' });
    };

    const makeSectionTitle = (text) => {
      const h = document.createElement('div');
      h.className = 'search-section-title';
      h.textContent = text;
      return h;
    };

    const renderChatButtons = (items) => {
      for (const item of items) {
        const c = item.chat || item;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary search-result-btn';

        const avPath = item.direct_peer?.avatar_path || c.avatar_path || null;
        const left = document.createElement('span');
        left.className = 'row';
        left.style.minWidth = '0';
        left.append(createAvatarElement(c.title || `#${c.id}`, c.id, true, avPath, fetchAvatarUrl));
        const name = document.createElement('span');
        name.className = 'search-result-title';
        name.textContent = c.title || `Чат #${c.id}`;
        left.appendChild(name);

        const right = document.createElement('span');
        right.className = 'tabular-nums search-result-meta';
        const isSaved = Boolean(item.is_saved || c.is_saved);
        const kindLabel = isSaved
          ? 'Заметки'
          : c.kind === 'direct'
            ? 'Личный'
            : c.kind === 'channel'
              ? 'Канал'
              : c.kind === 'topic'
                ? 'Тема'
                : 'Группа';
        right.textContent = c.topic || kindLabel;

        btn.append(left, right);
        btn.addEventListener('click', () => {
          closed = true;
          closeModal();
          onSelectChat(c.id);
        });
        actionButtons.push(btn);
        listEl.appendChild(btn);
      }
    };

    const renderLocalOnly = (query) => {
      listEl.innerHTML = '';
      actionButtons = [];
      activeIdx = 0;
      const filtered = filterChatsLocally(chats, query);
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'card-item muted-text';
        empty.textContent = 'Подходящих чатов не найдено';
        listEl.appendChild(empty);
        return;
      }
      renderChatButtons(filtered);
      syncActiveButtons();
    };

    const renderGlobalResults = (data, query) => {
      if (closed) return;
      listEl.innerHTML = '';
      actionButtons = [];
      activeIdx = 0;

      const chatRows = Array.isArray(data?.chats) ? data.chats : [];
      const msgRows = Array.isArray(data?.messages) ? data.messages : [];
      const userRows = Array.isArray(data?.users) ? data.users : [];

      if (chatRows.length > 0) {
        listEl.appendChild(makeSectionTitle(`Чаты (${chatRows.length})`));
        renderChatButtons(chatRows);
      }

      if (msgRows.length > 0) {
        listEl.appendChild(makeSectionTitle(`Сообщения (${msgRows.length})`));
        for (const m of msgRows) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'secondary search-result-btn search-result-msg';

          const top = document.createElement('div');
          top.className = 'search-result-top';
          const chatLbl = document.createElement('span');
          chatLbl.className = 'search-result-title';
          chatLbl.textContent = m.chat_title || `Чат #${m.chat_id}`;
          const senderLbl = document.createElement('span');
          senderLbl.className = 'search-result-meta';
          senderLbl.textContent = m.sender_username ? `@${m.sender_username}` : '';
          top.append(chatLbl, senderLbl);

          const snippet = document.createElement('div');
          snippet.className = 'search-result-snippet';
          snippet.textContent = buildSearchSnippet(m.body, query, 130);

          btn.append(top, snippet);
          btn.addEventListener('click', () => {
            closed = true;
            closeModal();
            if (typeof onJumpToMessage === 'function') {
              void onJumpToMessage(m.chat_id, m.id);
            } else {
              onSelectChat(m.chat_id);
            }
          });
          actionButtons.push(btn);
          listEl.appendChild(btn);
        }
      }

      if (userRows.length > 0) {
        listEl.appendChild(makeSectionTitle(`Люди (${userRows.length})`));
        for (const u of userRows) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'secondary search-result-btn';

          const label = u.display_name || u.username;
          const left = document.createElement('span');
          left.className = 'row';
          left.style.minWidth = '0';
          left.append(createAvatarElement(label, u.id, true, u.avatar_path || null, fetchAvatarUrl));
          const name = document.createElement('span');
          name.className = 'search-result-title';
          name.textContent = label;
          left.appendChild(name);

          const right = document.createElement('span');
          right.className = 'search-result-meta';
          right.textContent = `@${u.username}`;

          btn.append(left, right);
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            try {
              const isSelf = currentUser && Number(currentUser.id) === Number(u.id);
              const chat = await api(isSelf ? '/chats/saved' : '/chats/direct', {
                method: 'POST',
                body: JSON.stringify(isSelf ? {} : { user_id: u.id }),
              });
              closed = true;
              closeModal();
              if (typeof onOpenDirectChat === 'function') {
                await onOpenDirectChat(chat.id);
              } else {
                onSelectChat(chat.id);
              }
            } catch (err) {
              btn.disabled = false;
              if (typeof showToast === 'function') {
                showToast(err?.message || 'Не удалось открыть чат с пользователем');
              }
            }
          });
          actionButtons.push(btn);
          listEl.appendChild(btn);
        }
      }

      if (actionButtons.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'card-item muted-text';
        empty.textContent = 'По вашему запросу ничего не найдено';
        listEl.appendChild(empty);
      } else {
        syncActiveButtons();
      }
    };

    const runSearch = () => {
      const query = input.value.trim();
      clearTimeout(debounceTimer);
      if (!query || typeof api !== 'function') {
        statusLine.textContent = 'Стрелки ↑↓ и Enter для перехода · начните ввод для поиска сообщений и людей';
        statusLine.classList.remove('hidden');
        renderLocalOnly(query);
        return;
      }
      renderLocalOnly(query);
      const seq = ++searchSeq;
      statusLine.textContent = 'Ищем по сообщениям и пользователям…';
      statusLine.classList.remove('hidden');
      debounceTimer = setTimeout(async () => {
        try {
          const data = await api(`/search?q=${encodeURIComponent(query)}&limit=12`);
          if (closed || seq !== searchSeq) return;
          statusLine.classList.add('hidden');
          renderGlobalResults(data, query);
        } catch {
          if (closed || seq !== searchSeq) return;
          statusLine.textContent = 'Не удалось выполнить поиск на сервере — показаны локальные чаты';
          statusLine.classList.remove('hidden');
        }
      }, 180);
    };

    input.addEventListener('input', runSearch);

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && actionButtons.length > 0) {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % actionButtons.length;
        syncActiveButtons();
      } else if (e.key === 'ArrowUp' && actionButtons.length > 0) {
        e.preventDefault();
        activeIdx = (activeIdx - 1 + actionButtons.length) % actionButtons.length;
        syncActiveButtons();
      } else if (e.key === 'Enter' && actionButtons[activeIdx]) {
        e.preventDefault();
        actionButtons[activeIdx].click();
      }
    });

    runSearch();
    stack.append(input, statusLine, listEl);
    body.appendChild(stack);
    input.focus();
  });
}

export function openHelpModal({ openModal, initialTab, highlightSection } = {}) {
  openModal('Справка и руководство', (body) => {
    const wrap = document.createElement('div');
    wrap.className = 'stack help-modal-view';

    const tabs = [
      { id: 'mobile', label: 'Телефон' },
      { id: 'desktop', label: 'Компьютер' },
      { id: 'features', label: 'О Круге' },
    ];
    const isCompactViewport =
      typeof window !== 'undefined' && Number(window.innerWidth || 0) > 0 && window.innerWidth <= 720;
    const validTabIds = new Set(tabs.map((t) => t.id));
    let activeTab = validTabIds.has(initialTab) ? initialTab : isCompactViewport ? 'mobile' : 'desktop';

    const tabBar = document.createElement('div');
    tabBar.className = 'help-tabs tasks-view-switch';
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'Разделы справки');

    const panel = document.createElement('div');
    panel.className = 'stack help-tab-panel';
    panel.setAttribute('role', 'tabpanel');

    const mkSection = (title) => {
      const h = document.createElement('div');
      h.className = 'modal-section-heading';
      h.textContent = title;
      return h;
    };

    const mkCard = (title, text, sectionKey) => {
      const card = document.createElement('div');
      card.className = 'card-item help-guide-card';
      if (sectionKey) card.dataset.helpSection = sectionKey;
      if (highlightSection && sectionKey === highlightSection) card.classList.add('is-highlighted');
      const strong = document.createElement('div');
      strong.className = 'help-card-title';
      strong.textContent = title;
      const desc = document.createElement('div');
      desc.className = 'help-card-desc';
      desc.textContent = text;
      card.append(strong, desc);
      return card;
    };

    const renderMobile = () => {
      panel.append(
        mkSection('Навигация на телефоне'),
        mkCard('Нижняя панель разделов', 'Быстрый переход между чатами, задачами, базой знаний (Wiki) и профилем — всё под большим пальцем.'),
        mkCard('Возврат к списку чатов', 'Внутри переписки нажмите «← Чаты» в левом верхнем углу. В шапке чата панель иконок прокручивается по горизонтали.'),
        mkSection('Сообщения и действия'),
        mkCard('Вложения, голос и опросы', 'Внизу под полем ввода доступны прикрепление файлов, эмодзи, опросы и запись голосовых сообщений. Панель форматирования расположена прямо над вводом.'),
        mkCard('Реакции, ответы и треды', 'Нажмите на сообщение, чтобы увидеть действия: ответить, переслать, открыть тред обсуждения, отредактировать или поставить реакцию.'),
        mkSection('Офлайн и приложение'),
        mkCard('Установка на главный экран (PWA)', 'В меню браузера выберите «На экран Домой» или нажмите «Установить» в верхней панели — Круг откроется как отдельное приложение.'),
        mkCard('Работа без сети', 'Написанные без интернета сообщения ставятся в очередь и отправляются автоматически, когда связь вернётся.')
      );
    };

    const renderDesktop = () => {
      const groups = [
        ['Сообщения и ввод', [
          ['Отправить сообщение', 'Enter'],
          ['Перенос строки', 'Shift + Enter'],
          ['Жирный / курсив / код', 'Ctrl / Cmd + B / I / E'],
          ['Картинка из буфера', 'Ctrl / Cmd + V'],
          ['Файл перетаскиванием', 'Drag & Drop в чат'],
        ]],
        ['Навигация и чаты', [
          ['Быстрый переход по чатам', 'Ctrl / Cmd + K'],
          ['Следующий непрочитанный', 'Ctrl / Cmd + Shift + K'],
          ['Фильтр «Непрочитанные»', 'Ctrl / Cmd + Shift + U'],
          ['Предыдущий / следующий чат', 'Alt + ↑ / ↓'],
          ['Перейти к чату №1–9', 'Alt + 1…9'],
        ]],
        ['Окна и инструменты', [
          ['Рабочие пространства / материалы / задачи', 'Alt + W / M / T'],
          ['Поиск по текущему чату', '/'],
          ['Открыть эту справку', '?'],
          ['Закрыть окно / поиск', 'Esc'],
        ]],
      ];
      for (const [heading, rows] of groups) {
        panel.appendChild(mkSection(heading));
        const list = document.createElement('div');
        list.className = 'help-shortcut-list';
        for (const [desc, keys] of rows) {
          const row = document.createElement('div');
          row.className = 'shortcut-row';
          const left = document.createElement('span');
          left.textContent = desc;
          const right = document.createElement('span');
          right.className = 'kbd-hint';
          right.textContent = keys;
          row.append(left, right);
          list.appendChild(row);
        }
        panel.appendChild(list);
      }
    };

    const renderFeatures = () => {
      panel.append(
        mkSection('О платформе'),
        mkCard(
          'Круг — командный мессенджер',
          'Личные и групповые чаты, каналы, рабочие пространства, база знаний (Wiki), задачи и Канбан, общие файлы, аудио- и видеозвонки.',
          'about'
        ),
        mkCard(
          'Сквозное шифрование (E2EE)',
          'При включённом E2EE в настройках чата сообщения шифруются на устройстве. Резервная фраза из 12 слов позволяет восстановить доступ на новом устройстве.',
          'e2ee'
        ),
        mkCard(
          'Офлайн-режим и PWA',
          'Оболочка приложения и недавние материалы кэшируются локально. При обрыве связи черновики и новые сообщения сохраняются и уходят после восстановления сети.',
          'offline'
        ),
        mkSection('Форматирование текста'),
        mkCard(
          'Markdown и команды в чате',
          'Поддерживаются **жирный**, *курсив*, `код`, блоки ```код```, списки (- пункт), предпросмотр ссылок, @упоминания, опросы, треды и отложенные сообщения.',
          'markdown'
        )
      );
    };

    const tabButtons = [];
    const renderActive = (focusTabBtn = false) => {
      panel.innerHTML = '';
      panel.dataset.helpTab = activeTab;
      tabButtons.forEach((btn, idx) => {
        const isSel = tabs[idx].id === activeTab;
        btn.classList.toggle('active', isSel);
        btn.setAttribute('aria-selected', String(isSel));
        btn.tabIndex = isSel ? 0 : -1;
        if (isSel && focusTabBtn) btn.focus();
      });
      if (activeTab === 'mobile') renderMobile();
      else if (activeTab === 'features') renderFeatures();
      else renderDesktop();
    };

    tabs.forEach((tab, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tasks-view-btn help-tab-btn';
      btn.setAttribute('role', 'tab');
      btn.textContent = tab.label;
      btn.addEventListener('click', () => {
        activeTab = tab.id;
        renderActive(false);
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const dir = e.key === 'ArrowRight' ? 1 : -1;
          activeTab = tabs[(idx + dir + tabs.length) % tabs.length].id;
          renderActive(true);
        }
      });
      tabButtons.push(btn);
      tabBar.appendChild(btn);
    });

    renderActive(false);
    wrap.append(tabBar, panel);
    body.appendChild(wrap);
  });
}

export function handleGlobalShortcut(e, ctx) {
  const {
    state, dom, lightbox, composer, feed, chatController,
    filterChatsByFolder, filterChatsByWorkspace, getAdjacentChatId,
    renderChatList, closeModal, openModal,
  } = ctx;
  const inField = document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
  if (lightbox.handleKeydown(e)) return;

  if (e.key === 'Escape') {
    if (dom.emojiPicker && !dom.emojiPicker.classList.contains('hidden')) composer.closeEmojiPicker(true);
    else if (dom.modalBackdrop.style.display === 'flex') closeModal();
    else if (dom.searchBar.style.display === 'flex') dom.searchBar.style.display = 'none';
    else if (state.selectionMode) feed.setSelectionMode(false);
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && e.shiftKey && key === 'k' && state.currentUser) {
    const nextUnread = getAdjacentChatId(filterChatsByFolder(state.chats, 'unread'), state.currentChatId, 1);
    if (nextUnread !== null) { e.preventDefault(); void chatController.selectChat(nextUnread); }
  } else if (mod && e.shiftKey && key === 'u' && state.currentUser) {
    e.preventDefault();
    state.activeFolder = state.activeFolder === 'unread' ? 'all' : 'unread';
    chatController.syncSidebarTabs();
    renderChatList();
  } else if (mod && key === 'k' && state.currentUser) {
    e.preventDefault();
    chatController.openGlobalSearch();
  } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && state.currentUser) {
    const wsChats = state.showArchived === 0 ? filterChatsByWorkspace(state.chats, state.activeWorkspaceId, state.workspaces) : state.chats;
    const visible = state.showArchived === 0 ? filterChatsByFolder(wsChats, state.activeFolder) : state.chats;
    const nextId = getAdjacentChatId(visible, state.currentChatId, e.key === 'ArrowDown' ? 1 : -1);
    if (nextId !== null && nextId !== state.currentChatId) { e.preventDefault(); void chatController.selectChat(nextId); }
  } else if (e.altKey && /^[1-9]$/.test(e.key) && state.currentUser && !inField) {
    const wsChats = state.showArchived === 0 ? filterChatsByWorkspace(state.chats, state.activeWorkspaceId, state.workspaces) : state.chats;
    const visible = state.showArchived === 0 ? filterChatsByFolder(wsChats, state.activeFolder) : state.chats;
    const picked = visible[Number(e.key) - 1];
    if (picked?.chat?.id) { e.preventDefault(); void chatController.selectChat(picked.chat.id); }
  } else if (e.altKey && !inField && state.currentUser) {
    if (key === 'w' && dom.workspaceManageBtn) { e.preventDefault(); dom.workspaceManageBtn.click(); }
    else if (key === 'm' && state.currentChatId && dom.sharedMediaBtn) { e.preventDefault(); dom.sharedMediaBtn.click(); }
    else if (key === 't' && state.currentChatId && dom.tasksBtn) { e.preventDefault(); dom.tasksBtn.click(); }
  } else if (e.key === '/' && !inField && state.currentChatId) {
    e.preventDefault();
    dom.searchBar.style.display = 'flex';
    dom.msgSearchInput.focus();
  } else if (e.key === '?' && !inField) {
    e.preventDefault();
    openHelpModal({ openModal });
  }
}
