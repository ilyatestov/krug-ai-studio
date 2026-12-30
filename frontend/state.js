import {
  BoundedBlobUrlCache,
  extractInviteTokenFromSearch,
} from './format.js';
import { createIcon, setButtonIcon } from './icons.js';
import { openMediaPreviewModal } from './ui.js';

export function createAppState(searchStr = '') {
  return {
    currentUser: null,
    currentChatId: null,
    currentChatInfo: null,
    chats: [],
    workspaces: [],
    activeWorkspaceId: null,
    activeCall: null,
    incomingCall: null,
    activeFolder: 'all',
    showArchived: 0,
    replyToMsg: null,
    realtimeTransport: 'off',
    typingTimer: null,
    lastTypingSentAt: 0,
    lastTypingActivity: '',
    oldestLoadedId: null,
    hasMoreOlder: false,
    loadedMessages: [],
    windowEnd: null,
    isSearchView: false,
    unreadWhileScrolled: 0,
    chatLastReadAt: null,
    firstUnreadMsgId: null,
    mentionState: null,
    mentionMatches: [],
    mentionSelectedIdx: 0,
    pinnedList: [],
    activePinnedIdx: 0,
    selectionMode: false,
    selectedMsgIds: new Set(),
    lightboxSlides: [],
    lightboxIndex: 0,
    pendingInviteToken: extractInviteTokenFromSearch(searchStr),
    renderMetrics: { chatsMs: 0, messagesMs: 0 },
    thumbUrlCache: new BoundedBlobUrlCache(180),
    avatarBlobCache: new BoundedBlobUrlCache(100),
    avatarPending: new Map(),
  };
}

export function getDomRefs(doc = document) {
  const $ = (id) => doc.getElementById(id);
  return {
    $,
    authSection: $('auth'),
    appEl: $('app'),
    mainEl: $('main'),
    chatlistEl: $('chatlist'),
    messagesEl: $('messages'),
    composerWrap: $('composerWrap'),
    composerForm: $('composer'),
    formatToolbar: $('formatToolbar'),
    channelReadOnlyBar: $('channelReadOnlyBar'),
    mentionPopup: $('mentionPopup'),
    emojiPicker: $('emojiPicker'),
    msgInput: $('msgInput'),
    fileInput: $('fileInput'),
    attachBtn: $('attachBtn'),
    emojiBtn: $('emojiBtn'),
    pollBtn: $('pollBtn'),
    callBtn: $('callBtn'),
    tasksBtn: $('tasksBtn'),
    scheduleBtn: $('scheduleBtn'),
    incomingCallBanner: $('incomingCallBanner'),
    callOverlay: $('callOverlay'),
    voiceBtn: $('voiceBtn'),
    sendBtn: $('sendBtn'),
    voiceRecordBar: $('voiceRecordBar'),
    voiceRecordTimer: $('voiceRecordTimer'),
    voiceCancelBtn: $('voiceCancelBtn'),
    voiceSendBtn: $('voiceSendBtn'),
    selectionBar: $('selectionBar'),
    selectionCount: $('selectionCount'),
    selectionForwardBtn: $('selectionForwardBtn'),
    selectionDeleteBtn: $('selectionDeleteBtn'),
    selectionCancelBtn: $('selectionCancelBtn'),
    uInput: $('u'),
    pInput: $('p'),
    togglePassBtn: $('togglePassBtn'),
    totpInput: $('totp'),
    totpWrap: $('totpWrap'),
    authErr: $('authErr'),
    loginBtn: $('loginBtn'),
    regBtn: $('regBtn'),
    googleLoginBtn: $('googleLoginBtn'),
    extraOAuthBtns: $('extraOAuthBtns'),
    logoutBtn: $('logoutBtn'),
    installPwaBtn: $('installPwaBtn'),
    themeBtn: $('themeBtn'),
    adminBtn: $('adminBtn'),
    quickSwitchBtn: $('quickSwitchBtn'),
    helpBtn: $('helpBtn'),
    newChatBtn: $('newChatBtn'),
    notifBtn: $('notifBtn'),
    notifCountEl: $('notifCount'),
    profileBtn: $('profileBtn'),
    mobileBackBtn: $('mobileBackBtn'),
    sidebarToggleBtn: $('sidebarToggleBtn'),
    wsStatusEl: $('wsStatus'),
    offlineBanner: $('offlineBanner'),
    swUpdateBanner: $('swUpdateBanner'),
    swUpdateBtn: $('swUpdateBtn'),
    swUpdateDismissBtn: $('swUpdateDismissBtn'),
    chatSearchWrap: $('chatSearchWrap'),
    chatSearchInput: $('chatSearchInput'),
    globalSearchBtn: $('globalSearchBtn'),
    savedChatBtn: $('savedChatBtn'),
    savedQuickLabel: $('savedQuickLabel'),
    workspaceSelect: $('workspaceSelect'),
    workspaceManageBtn: $('workspaceManageBtn'),
    folderTabButtons: Array.from(doc.querySelectorAll('#sidebarTabs .folder-tab')),
    tabFolderUnread: $('tabFolderUnread'),
    chatHeaderLeft: doc.querySelector('.chat-header-left'),
    chatHeaderAvatar: $('chatHeaderAvatar'),
    chatHeaderTitle: $('chatHeaderTitle'),
    chatHeaderMeta: $('chatHeaderMeta'),
    sharedMediaBtn: $('sharedMediaBtn'),
    selectModeBtn: $('selectModeBtn'),
    pinChatBtn: $('pinChatBtn'),
    muteChatBtn: $('muteChatBtn'),
    pinnedBanner: $('pinnedBanner'),
    pinnedJumpBtn: $('pinnedJumpBtn'),
    pinnedCountLabel: $('pinnedCountLabel'),
    pinnedListBtn: $('pinnedListBtn'),
    unpinBtn: $('unpinBtn'),
    searchToggleBtn: $('searchToggleBtn'),
    searchBar: $('searchBar'),
    msgSearchInput: $('msgSearchInput'),
    msgSearchType: $('msgSearchType'),
    msgSearchSender: $('msgSearchSender'),
    msgSearchDateFrom: $('msgSearchDateFrom'),
    msgSearchDateTo: $('msgSearchDateTo'),
    msgSearchBtn: $('msgSearchBtn'),
    msgSearchClearBtn: $('msgSearchClearBtn'),
    searchResultCount: $('searchResultCount'),
    membersBtn: $('membersBtn'),
    chatSettingsBtn: $('chatSettingsBtn'),
    scrollBottomBtn: $('scrollBottomBtn'),
    scrollUnreadBadge: $('scrollUnreadBadge'),
    typingBar: $('typingBar'),
    uploadProgressWrap: $('uploadProgressWrap'),
    uploadProgressBar: $('uploadProgressBar'),
    uploadProgressLabel: $('uploadProgressLabel'),
    uploadCancelBtn: $('uploadCancelBtn'),
    replyBanner: $('replyBanner'),
    replyText: $('replyText'),
    cancelReplyBtn: $('cancelReplyBtn'),
    lightboxOverlay: $('lightboxOverlay'),
    lightboxImg: $('lightboxImg'),
    lightboxCounter: $('lightboxCounter'),
    lightboxCaption: $('lightboxCaption'),
    lightboxPrevBtn: $('lightboxPrevBtn'),
    lightboxNextBtn: $('lightboxNextBtn'),
    lightboxDownloadBtn: $('lightboxDownloadBtn'),
    lightboxJumpBtn: $('lightboxJumpBtn'),
    lightboxCloseBtn: $('lightboxCloseBtn'),
    modalBackdrop: $('modalBackdrop'),
    modalTitle: $('modalTitle'),
    modalBody: $('modalBody'),
    modalCloseBtn: $('modalCloseBtn'),
  };
}

export function initStaticIcons(dom) {
  if (dom.chatSearchWrap) dom.chatSearchWrap.prepend(createIcon('search', 15));
  if (dom.globalSearchBtn) setButtonIcon(dom.globalSearchBtn, 'search', '', 16);
  if (dom.savedQuickLabel) dom.savedQuickLabel.prepend(createIcon('bookmark', 15));
  if (dom.workspaceManageBtn) setButtonIcon(dom.workspaceManageBtn, 'grid', '', 15);
  if (dom.mobileBackBtn) setButtonIcon(dom.mobileBackBtn, 'chevronLeft', 'Чаты', 15);
  if (dom.sidebarToggleBtn) setButtonIcon(dom.sidebarToggleBtn, 'panelLeft', '', 16);
  if (dom.helpBtn) setButtonIcon(dom.helpBtn, 'help', '', 16);
  if (dom.sharedMediaBtn) setButtonIcon(dom.sharedMediaBtn, 'layers', '', 16);
  if (dom.selectModeBtn) setButtonIcon(dom.selectModeBtn, 'checkSquare', '', 16);
  if (dom.pinChatBtn) setButtonIcon(dom.pinChatBtn, 'pin', '', 16);
  if (dom.muteChatBtn) setButtonIcon(dom.muteChatBtn, 'bell', '', 16);
  if (dom.searchToggleBtn) setButtonIcon(dom.searchToggleBtn, 'search', '', 16);
  if (dom.membersBtn) setButtonIcon(dom.membersBtn, 'users', '', 16);
  if (dom.chatSettingsBtn) setButtonIcon(dom.chatSettingsBtn, 'settings', '', 16);
  if (dom.attachBtn) setButtonIcon(dom.attachBtn, 'paperclip', 'Файл', 18, 'composer-btn-label');
  if (dom.emojiBtn) setButtonIcon(dom.emojiBtn, 'smile', 'Эмодзи', 18, 'composer-btn-label');
  if (dom.pollBtn) setButtonIcon(dom.pollBtn, 'poll', 'Опрос', 18, 'composer-btn-label');
  if (dom.callBtn) setButtonIcon(dom.callBtn, 'phone', '', 16);
  if (dom.tasksBtn) setButtonIcon(dom.tasksBtn, 'checkSquare', '', 16);
  if (dom.scheduleBtn) setButtonIcon(dom.scheduleBtn, 'clock', '', 16);
  if (dom.voiceBtn) setButtonIcon(dom.voiceBtn, 'mic', 'Голос', 18, 'composer-btn-label');
  if (dom.sendBtn) setButtonIcon(dom.sendBtn, 'send', '', 18);
  if (dom.togglePassBtn) setButtonIcon(dom.togglePassBtn, 'eye', '', 16);
  if (dom.lightboxPrevBtn) setButtonIcon(dom.lightboxPrevBtn, 'chevronLeft', '', 22);
  if (dom.lightboxNextBtn) setButtonIcon(dom.lightboxNextBtn, 'chevronRight', '', 22);
  if (dom.scrollBottomBtn) dom.scrollBottomBtn.prepend(createIcon('arrowDown', 18));
}

export function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function localizeChatKind(kind) {
  if (kind === 'direct') return 'Личный';
  if (kind === 'channel') return 'Канал';
  if (kind === 'topic') return 'Тема';
  return 'Группа';
}

export function createMediaTransport({
  state,
  getAuthHeaders,
  getFilePreviewKind,
  openModal,
  triggerFileSave,
  showToast,
}) {
  let cacheGen = 0;

  function clearThumbCache() {
    cacheGen += 1;
    state.thumbUrlCache.clear();
    state.avatarBlobCache.clear();
    state.avatarPending.clear();
  }

  function fetchAvatarUrl(avatarPath) {
    const clean = avatarPath ? String(avatarPath) : '';
    if (!clean) return Promise.resolve(null);
    const cached = state.avatarBlobCache.get(clean);
    if (cached) return Promise.resolve(cached);
    const inflight = state.avatarPending.get(clean);
    if (inflight) return inflight;
    const gen = cacheGen;
    const url = clean.includes('?') ? clean : `${clean}?preview=1`;
    const req = fetch(url, {
      headers: getAuthHeaders(),
      credentials: 'same-origin',
    })
      .then((res) => {
        if (!res.ok) throw new Error('Avatar fetch failed');
        return res.blob();
      })
      .then((blob) => {
        if (gen !== cacheGen) return null;
        const objUrl = URL.createObjectURL(blob);
        state.avatarBlobCache.set(clean, objUrl);
        state.avatarPending.delete(clean);
        return objUrl;
      })
      .catch(() => {
        if (gen === cacheGen) state.avatarPending.delete(clean);
        return null;
      });
    state.avatarPending.set(clean, req);
    return req;
  }

  async function fetchFileBlob(file, preview) {
    const res = await fetch(`/files/${file.id}?preview=${preview ? 1 : 0}`, {
      headers: getAuthHeaders(),
      credentials: 'same-origin',
    });
    if (!res.ok) throw new Error('Не удалось загрузить файл');
    return res.blob();
  }

  async function downloadOrPreviewFile(file, preview) {
    try {
      const kind = getFilePreviewKind(file.mime_type, file.filename);
      const canInline = preview && kind !== 'binary';
      const blob = await fetchFileBlob(file, canInline);
      if (canInline) {
        const blobUrl = URL.createObjectURL(blob);
        openMediaPreviewModal({
          file,
          blob,
          blobUrl,
          previewKind: kind,
          openModal,
          onDownload: () => triggerFileSave(file, blob),
        });
      } else {
        triggerFileSave(file, blob);
      }
    } catch (err) {
      showToast(err.message);
    }
  }

  function loadInlineImageThumbnail(file, imgEl) {
    const cached = state.thumbUrlCache.get(file.id);
    if (cached) {
      if (imgEl.isConnected !== false) imgEl.src = cached;
      return;
    }
    const gen = cacheGen;
    fetchFileBlob(file, true)
      .then((blob) => {
        if (gen !== cacheGen) return;
        const url = URL.createObjectURL(blob);
        state.thumbUrlCache.set(file.id, url);
        if (imgEl.isConnected !== false) imgEl.src = url;
      })
      .catch(() => {
        if (gen !== cacheGen || imgEl.isConnected === false) return;
        imgEl.style.display = 'none';
        const wrap = imgEl.parentElement;
        if (wrap && !wrap.querySelector('.msg-thumb-fallback')) {
          const fb = document.createElement('div');
          fb.className = 'msg-thumb-fallback muted-text';
          fb.textContent = 'Превью недоступно';
          wrap.appendChild(fb);
        }
      });
  }

  return {
    clearThumbCache,
    fetchAvatarUrl,
    fetchFileBlob,
    downloadOrPreviewFile,
    loadInlineImageThumbnail,
  };
}
