import { formatBytes, getFileTone } from './format.js';
import { createIcon, setButtonIcon } from './icons.js';

function getMemberInitials(member) {
  const name = (member.display_name || member.username || '?').trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function initChatInfoRail(documentRef = globalThis.document, ctx = {}) {
  const {
    state = null,
    media = null,
    getFilePreviewKind = () => 'none',
    onOpenWiki = null,
    onOpenFiles = null,
    onOpenTasks = null,
    onOpenWorkspaces = null,
    showToast = () => {},
  } = ctx;

  const rail = documentRef.getElementById('chatInfoRail');
  const mainEl = documentRef.getElementById('main');
  const headerAvatar = documentRef.getElementById('chatHeaderAvatar');
  const headerTitle = documentRef.getElementById('chatHeaderTitle');
  const headerMeta = documentRef.getElementById('chatHeaderMeta');
  if (!rail || !mainEl || !headerTitle || !headerMeta) return;

  const railAvatar = documentRef.getElementById('infoRailAvatar');
  const railTitle = documentRef.getElementById('infoRailTitle');
  const railMeta = documentRef.getElementById('infoRailMeta');
  const membersLabel = documentRef.getElementById('infoRailMembersLabel');
  const membersStack = documentRef.getElementById('infoRailMembersStack');
  const headerMembers = documentRef.getElementById('chatHeaderMembers');
  const filesList = documentRef.getElementById('infoRailFilesList');
  const closeBtn = documentRef.getElementById('infoRailCloseBtn');
  const openBtn = documentRef.getElementById('infoRailOpenBtn');
  const railBackdrop = documentRef.getElementById('infoRailBackdrop');
  const modalBackdrop = documentRef.getElementById('modalBackdrop');
  const railUnreadBadge = documentRef.getElementById('railUnreadBadge');
  const mobUnreadBadge = documentRef.getElementById('mobUnreadBadge');
  const railNotifBadge = documentRef.getElementById('railNotifBadge');
  const railOnlineLabel = documentRef.getElementById('railOnlineLabel');
  const wsStatusEl = documentRef.getElementById('wsStatus');
  const notifCountEl = documentRef.getElementById('notifCount');
  const railWsBtn = documentRef.getElementById('railWorkspaceBtn');
  const railWsDot = documentRef.getElementById('railWorkspaceDot');
  const railWsName = documentRef.getElementById('railWorkspaceName');
  const workspaceSelectEl = documentRef.getElementById('workspaceSelect');

  // Hydrate left #appRail and mobile bottom nav icons
  for (const el of documentRef.querySelectorAll('[data-rail-icon]')) {
    const name = el.getAttribute('data-rail-icon');
    if (name) {
      el.textContent = '';
      el.appendChild(createIcon(name, 18));
    }
  }
  for (const el of documentRef.querySelectorAll('[data-mob-icon]')) {
    const name = el.getAttribute('data-mob-icon');
    if (name) {
      el.textContent = '';
      el.appendChild(createIcon(name, 20));
    }
  }

  if (closeBtn) setButtonIcon(closeBtn, 'x', '', 15);
  if (openBtn) setButtonIcon(openBtn, 'panelLeft', '', 15);

  let isRailCollapsed = false;
  let isDrawerOpen = false;
  try {
    isRailCollapsed = globalThis.localStorage?.getItem('krug_info_rail_closed') === '1';
  } catch {}

  const isDrawerViewport = () =>
    typeof globalThis.innerWidth === 'number' && globalThis.innerWidth < 1360;

  function applyRailVisibility() {
    const hasChat = !mainEl.classList.contains('no-chat');
    const drawerMode = isDrawerViewport();
    if (!hasChat || !drawerMode) isDrawerOpen = false;
    rail.classList.toggle('is-empty', !hasChat);
    rail.classList.toggle('is-collapsed', !drawerMode && isRailCollapsed);
    rail.classList.toggle('is-drawer-open', hasChat && drawerMode && isDrawerOpen);
    if (railBackdrop) {
      railBackdrop.classList.toggle('open', hasChat && drawerMode && isDrawerOpen);
      railBackdrop.setAttribute('aria-hidden', hasChat && drawerMode && isDrawerOpen ? 'false' : 'true');
    }
    if (openBtn) {
      const showOpenBtn = hasChat && (drawerMode ? !isDrawerOpen : isRailCollapsed);
      openBtn.classList.toggle('hidden', !showOpenBtn);
      openBtn.setAttribute('aria-expanded', drawerMode ? (isDrawerOpen ? 'true' : 'false') : (!isRailCollapsed ? 'true' : 'false'));
    }
  }

  const closeDrawerIfNeeded = () => {
    if (!isDrawerOpen) return;
    isDrawerOpen = false;
    applyRailVisibility();
  };

  closeBtn?.addEventListener('click', () => {
    if (isDrawerViewport()) {
      isDrawerOpen = false;
    } else {
      isRailCollapsed = true;
      try {
        globalThis.localStorage?.setItem('krug_info_rail_closed', '1');
      } catch {}
    }
    applyRailVisibility();
  });

  openBtn?.addEventListener('click', () => {
    if (isDrawerViewport()) {
      isDrawerOpen = true;
    } else {
      isRailCollapsed = false;
      try {
        globalThis.localStorage?.setItem('krug_info_rail_closed', '0');
      } catch {}
    }
    applyRailVisibility();
    if (isDrawerViewport()) closeBtn?.focus?.();
  });

  railBackdrop?.addEventListener('click', closeDrawerIfNeeded);
  documentRef.addEventListener?.('keydown', (e) => {
    if (e.key === 'Escape' && isDrawerOpen) closeDrawerIfNeeded();
  });
  globalThis.addEventListener?.('resize', applyRailVisibility);

  const railNavIds = [
    'railChatsBtn',
    'railWorkspacesBtn',
    'railTasksBtn',
    'railWikiBtn',
    'railFilesBtn',
    'railNotifBtn',
    'railSettingsBtn',
  ];
  function setActiveRailButton(activeId) {
    for (const id of railNavIds) {
      const btn = documentRef.getElementById(id);
      if (!btn) continue;
      const isMatch = id === activeId;
      btn.classList.toggle('active', isMatch);
      if (isMatch) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  }

  // Left #appRail actions wired to real features
  const bindClick = (id, fn) => documentRef.getElementById(id)?.addEventListener('click', fn);
  bindClick('railChatsBtn', () => {
    setActiveRailButton('railChatsBtn');
    documentRef.getElementById('mobileBackBtn')?.click();
    documentRef.getElementById('chatlist')?.scrollTo({ top: 0, behavior: 'smooth' });
  });
  bindClick('railWorkspacesBtn', () => {
    setActiveRailButton('railWorkspacesBtn');
    if (typeof onOpenWorkspaces === 'function') onOpenWorkspaces();
    else documentRef.getElementById('workspaceManageBtn')?.click();
  });
  bindClick('railWorkspaceBtn', () => {
    setActiveRailButton('railWorkspacesBtn');
    if (typeof onOpenWorkspaces === 'function') onOpenWorkspaces();
    else documentRef.getElementById('workspaceManageBtn')?.click();
  });
  let pendingTasksTimer = null;
  const openTasksSmart = () => {
    if (state?.currentChatId) {
      setActiveRailButton('railTasksBtn');
      if (typeof onOpenTasks === 'function') onOpenTasks();
      else documentRef.getElementById('tasksBtn')?.click();
      return;
    }
    const firstChat = documentRef.querySelector('#chatlist .chat-item-main');
    if (firstChat) {
      setActiveRailButton('railTasksBtn');
      firstChat.click();
      if (pendingTasksTimer) clearTimeout(pendingTasksTimer);
      pendingTasksTimer = setTimeout(() => {
        pendingTasksTimer = null;
        if (rail.isConnected === false || !state?.currentChatId) return;
        if (typeof onOpenTasks === 'function') onOpenTasks();
        else documentRef.getElementById('tasksBtn')?.click();
      }, 280);
    } else {
      showToast('Сначала создайте или выберите чат');
    }
  };

  bindClick('railTasksBtn', openTasksSmart);
  bindClick('railWikiBtn', () => {
    setActiveRailButton('railWikiBtn');
    if (typeof onOpenWiki === 'function') onOpenWiki();
    else documentRef.getElementById('workspaceManageBtn')?.click();
  });
  bindClick('railFilesBtn', () => {
    setActiveRailButton('railFilesBtn');
    if (typeof onOpenFiles === 'function') onOpenFiles();
    else if (state?.currentChatId) documentRef.getElementById('sharedMediaBtn')?.click();
    else documentRef.getElementById('workspaceManageBtn')?.click();
  });
  bindClick('railNotifBtn', () => {
    setActiveRailButton('railNotifBtn');
    documentRef.getElementById('notifBtn')?.click();
  });
  bindClick('railSettingsBtn', () => {
    setActiveRailButton('railSettingsBtn');
    documentRef.getElementById('profileBtn')?.click();
  });
  bindClick('railLogoutBtn', () => documentRef.getElementById('logoutBtn')?.click());

  // Mobile bottom nav actions
  bindClick('mobNavChatsBtn', () => documentRef.getElementById('mobileBackBtn')?.click());
  bindClick('mobNavTasksBtn', openTasksSmart);
  bindClick('mobNavWikiBtn', () => {
    if (typeof onOpenWiki === 'function') onOpenWiki();
    else documentRef.getElementById('workspaceManageBtn')?.click();
  });
  bindClick('mobNavProfileBtn', () => documentRef.getElementById('profileBtn')?.click());

  // Right rail links & rows
  bindClick('infoRailMembersAllBtn', () => {
    closeDrawerIfNeeded();
    documentRef.getElementById('membersBtn')?.click();
  });
  bindClick('infoRailFilesAllBtn', () => {
    closeDrawerIfNeeded();
    documentRef.getElementById('sharedMediaBtn')?.click();
  });
  headerMembers?.addEventListener('click', () => documentRef.getElementById('membersBtn')?.click());
  headerMembers?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      documentRef.getElementById('membersBtn')?.click();
    }
  });

  const rowMap = [
    ['infoRailTasksRow', 'tasksBtn', 'checkSquare', 'Создать задачу', true],
    ['infoRailScheduleRow', 'scheduleBtn', 'clock', 'Отложенные сообщения', true],
    ['infoRailMuteRow', 'muteChatBtn', 'bell', 'Уведомления чата', false],
    ['infoRailPinRow', 'pinChatBtn', 'pin', 'Закрепить чат', false],
    ['infoRailSettingsRow', 'chatSettingsBtn', 'settings', 'Настройки чата', true],
    ['infoRailThemeRow', 'themeBtn', 'moon', 'Тёмная тема', false],
  ];

  for (const [rowId, targetId, iconName, label, closesDrawer] of rowMap) {
    const row = documentRef.getElementById(rowId);
    if (!row) continue;
    setButtonIcon(row, iconName, label, 15);
    const chevron = documentRef.createElement('span');
    chevron.className = 'info-rail-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '›';
    row.appendChild(chevron);
    row.addEventListener('click', () => {
      if (closesDrawer) closeDrawerIfNeeded();
      documentRef.getElementById(targetId)?.click();
    });
  }

  function renderMemberStack(targetEl, members, maxShown) {
    if (!targetEl) return;
    targetEl.innerHTML = '';
    if (!Array.isArray(members) || members.length === 0) {
      targetEl.classList.add('hidden');
      return;
    }
    targetEl.classList.remove('hidden');
    const shown = members.slice(0, maxShown);
    shown.forEach((m, idx) => {
      const dot = documentRef.createElement('span');
      const tone = Math.abs(Number(m.user_id || m.id || idx)) % 6;
      dot.className = `stack-avatar tone-${tone}`;
      dot.title = m.display_name || m.username || '';
      dot.textContent = getMemberInitials(m);
      targetEl.appendChild(dot);
    });
    const extra = members.length - shown.length;
    if (extra > 0) {
      const more = documentRef.createElement('span');
      more.className = 'stack-avatar stack-more tabular-nums';
      more.textContent = `+${extra}`;
      targetEl.appendChild(more);
    }
  }

  function renderFilesList() {
    if (!filesList) return;
    filesList.innerHTML = '';
    const msgs = Array.isArray(state?.loadedMessages) ? state.loadedMessages : [];
    const fileMsgs = [];
    for (let i = msgs.length - 1; i >= 0 && fileMsgs.length < 3; i -= 1) {
      if (msgs[i]?.file?.filename) fileMsgs.push(msgs[i]);
    }
    if (fileMsgs.length === 0) {
      const empty = documentRef.createElement('div');
      empty.className = 'info-rail-empty';
      empty.textContent = 'В открытой переписке файлов пока нет';
      filesList.appendChild(empty);
      return;
    }
    for (const msg of fileMsgs) {
      const f = msg.file;
      const btn = documentRef.createElement('button');
      btn.type = 'button';
      btn.className = 'info-rail-file';
      const iconBox = documentRef.createElement('span');
      iconBox.className = `info-rail-file-icon ${getFileTone(f.filename)}`;
      iconBox.appendChild(createIcon('fileText', 15));
      const meta = documentRef.createElement('span');
      meta.className = 'info-rail-file-meta';
      const name = documentRef.createElement('span');
      name.className = 'info-rail-file-name';
      name.textContent = f.filename;
      const size = documentRef.createElement('span');
      size.className = 'info-rail-file-size tabular-nums';
      size.textContent = formatBytes(f.size || 0);
      meta.append(name, size);
      btn.append(iconBox, meta);
      btn.addEventListener('click', () => {
        if (media?.downloadOrPreviewFile) {
          const kind = getFilePreviewKind(f.mime_type, f.filename);
          media.downloadOrPreviewFile(f, kind !== 'none');
        }
      });
      filesList.appendChild(btn);
    }
  }

  function syncThemeRow() {
    const themeRow = documentRef.getElementById('infoRailThemeRow');
    if (!themeRow) return;
    const isDark = documentRef.documentElement?.getAttribute('data-theme') === 'dark';
    setButtonIcon(themeRow, isDark ? 'sun' : 'moon', isDark ? 'Светлая тема' : 'Тёмная тема', 15);
    const chevron = documentRef.createElement('span');
    chevron.className = 'info-rail-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '›';
    themeRow.appendChild(chevron);
  }

  function syncBadges() {
    const chats = Array.isArray(state?.chats) ? state.chats : [];
    const totalUnread = chats.reduce((sum, item) => sum + Math.max(0, Number(item?.unread_count || 0)), 0);
    const fmt = totalUnread > 99 ? '99+' : String(totalUnread);
    for (const badge of [railUnreadBadge, mobUnreadBadge]) {
      if (!badge) continue;
      badge.textContent = fmt;
      badge.classList.toggle('hidden', totalUnread <= 0);
    }
    if (railNotifBadge && notifCountEl) {
      const hidden = notifCountEl.classList.contains('hidden');
      railNotifBadge.textContent = notifCountEl.textContent || '0';
      railNotifBadge.classList.toggle('hidden', hidden);
    }
    if (railOnlineLabel && wsStatusEl) {
      railOnlineLabel.textContent = wsStatusEl.textContent || 'Онлайн';
      railOnlineLabel.classList.toggle('is-off', wsStatusEl.classList.contains('off'));
    }
  }

  function syncWorkspaceButton() {
    if (!railWsBtn || !railWsName) return;
    const activeId = state?.activeWorkspaceId ? Number(state.activeWorkspaceId) : null;
    const list = Array.isArray(state?.workspaces) ? state.workspaces : [];
    const activeWs = activeId ? list.find((w) => Number(w.id) === activeId) : null;
    railWsName.textContent = activeWs?.name || 'Все пространства';
    railWsBtn.classList.toggle('is-filtered', Boolean(activeWs));
    if (railWsDot) {
      railWsDot.style.backgroundColor = activeWs?.color || '#3b82f6';
    }
  }

  function syncRail() {
    applyRailVisibility();
    syncWorkspaceButton();
    const hasChat = !mainEl.classList.contains('no-chat');
    if (railTitle) railTitle.textContent = hasChat ? (headerTitle.textContent || 'Чат') : 'Выберите чат';
    if (railMeta) railMeta.textContent = hasChat ? (headerMeta.textContent || '') : '';
    if (railAvatar && headerAvatar) {
      railAvatar.className = headerAvatar.className.replace(/\bhidden\b/g, '').trim() + ' lg';
      railAvatar.innerHTML = '';
      for (const child of Array.from(headerAvatar.childNodes)) {
        railAvatar.appendChild(child.cloneNode(true));
      }
      if (!railAvatar.childNodes.length && headerTitle.textContent) {
        railAvatar.textContent = headerTitle.textContent.trim().slice(0, 2).toUpperCase();
      }
    }
    const members = hasChat && Array.isArray(state?.currentChatInfo?.members)
      ? state.currentChatInfo.members
      : [];
    if (membersLabel) {
      membersLabel.textContent = members.length > 0 ? `Участники (${members.length})` : 'Участники';
    }
    renderMemberStack(membersStack, members, 5);
    renderMemberStack(headerMembers, members, 3);
    renderFilesList();
    syncThemeRow();
    syncBadges();
  }

  syncRail();

  if (typeof MutationObserver === 'function') {
    let syncQueued = false;
    const scheduleSync = () => {
      if (syncQueued) return;
      syncQueued = true;
      queueMicrotask(() => {
        syncQueued = false;
        if (rail.isConnected === false) return;
        syncRail();
      });
    };
    const obs = new MutationObserver(scheduleSync);
    obs.observe(mainEl, { attributes: true, attributeFilter: ['class'] });
    obs.observe(headerTitle, { childList: true, characterData: true, subtree: true });
    obs.observe(headerMeta, { childList: true, characterData: true, subtree: true });
    if (headerAvatar) obs.observe(headerAvatar, { attributes: true, childList: true, subtree: true });
    if (notifCountEl) obs.observe(notifCountEl, { attributes: true, childList: true, subtree: true });
    if (wsStatusEl) obs.observe(wsStatusEl, { attributes: true, childList: true, subtree: true });
    if (documentRef.documentElement) {
      obs.observe(documentRef.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    const messagesEl = documentRef.getElementById('messages');
    if (messagesEl) obs.observe(messagesEl, { childList: true });
    const chatlistEl = documentRef.getElementById('chatlist');
    if (chatlistEl) obs.observe(chatlistEl, { childList: true, subtree: true });
    if (workspaceSelectEl) obs.observe(workspaceSelectEl, { childList: true, subtree: true, attributes: true });
    workspaceSelectEl?.addEventListener?.('change', syncWorkspaceButton);
    if (modalBackdrop) {
      const modalObs = new MutationObserver(() => {
        if (rail.isConnected === false) return;
        const isClosed =
          modalBackdrop.getAttribute('aria-hidden') === 'true' || modalBackdrop.style.display === 'none';
        if (isClosed) {
          setActiveRailButton('railChatsBtn');
        } else {
          closeDrawerIfNeeded();
        }
      });
      modalObs.observe(modalBackdrop, { attributes: true, attributeFilter: ['style', 'aria-hidden'] });
    }
  }
}
