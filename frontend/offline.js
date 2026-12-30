export function createOfflineQueueController({
  api,
  queueStore,
  getCurrentUser,
  getCurrentChatId,
  loadMessages,
  loadChats,
  showToast,
  banner,
  navigatorRef = globalThis.navigator,
  windowRef = globalThis.window,
}) {
  let queue = [];
  let flushPromise = null;

  function updateBanner() {
    if (!banner) return;

    const online = Boolean(navigatorRef?.onLine);
    const user = getCurrentUser();

    if (!online) {
      banner.textContent =
        queue.length > 0
          ? `Нет соединения с сервером — в очереди сообщений: ${queue.length}`
          : 'Нет соединения с сервером — сообщения будут отправлены при восстановлении сети';
      banner.style.display = 'block';
      return;
    }

    if (queue.length > 0 && user) {
      banner.textContent = `Отправка отложенных сообщений (${queue.length})…`;
      banner.style.display = 'block';
      return;
    }

    banner.style.display = 'none';
  }

  function refresh() {
    const user = getCurrentUser();
    queue = user ? queueStore.read(user.id) : [];
    updateBanner();
    return queue.length;
  }

  function enqueue(chatId, payload) {
    const user = getCurrentUser();
    if (user) {
      queue = queueStore.enqueue(user.id, chatId, payload);
    } else {
      queue.push({ id: String(Date.now()), chatId, payload });
    }
    updateBanner();
    return queue.length;
  }

  async function flush() {
    const user = getCurrentUser();
    if (!user || !navigatorRef?.onLine) return;

    queue = queueStore.read(user.id);
    if (queue.length === 0) {
      updateBanner();
      return;
    }
    if (flushPromise) return flushPromise;

    const userId = user.id;
    flushPromise = (async () => {
      const snapshot = [...queue];
      const sentIds = [];
      let deliveredCount = 0;
      let droppedCount = 0;

      for (const item of snapshot) {
        const activeUser = getCurrentUser();
        if (!activeUser || activeUser.id !== userId) break;
        try {
          await api(`/chats/${item.chatId}/messages`, {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
          sentIds.push(item.id);
          deliveredCount += 1;
        } catch (error) {
          if (
            error &&
            typeof error.status === 'number' &&
            error.status >= 400 &&
            error.status < 500 &&
            error.status !== 408 &&
            error.status !== 429
          ) {
            sentIds.push(item.id);
            droppedCount += 1;
          } else {
            break;
          }
        }
      }

      const sameSession = getCurrentUser()?.id === userId;
      let remaining = queue;
      if (sentIds.length > 0) {
        remaining = queueStore.remove(userId, sentIds);
        if (sameSession) {
          queue = remaining;
          if (deliveredCount > 0) {
            const chatId = getCurrentChatId();
            if (chatId) void loadMessages(chatId);
            void loadChats();
          }
          if (droppedCount > 0) {
            showToast(
              deliveredCount > 0
                ? `Отправлено: ${deliveredCount}, отклонено сервером: ${droppedCount}`
                : `Не удалось отправить отложенные сообщения (${droppedCount}) — отклонено сервером`
            );
          } else if (queue.length === 0 && deliveredCount > 0) {
            showToast('Отложенные сообщения отправлены');
          }
        }
      }

      updateBanner();
      return { sent: deliveredCount, dropped: droppedCount, remaining: remaining.length };
    })().finally(() => {
      flushPromise = null;
    });

    return flushPromise;
  }

  function updateOnlineState() {
    const user = getCurrentUser();
    if (user) queue = queueStore.read(user.id);
    updateBanner();
    if (navigatorRef?.onLine && queue.length > 0 && user) {
      void flush();
    }
  }

  function init() {
    windowRef?.addEventListener('online', updateOnlineState);
    windowRef?.addEventListener('offline', updateOnlineState);
    updateBanner();
  }

  return {
    enqueue,
    flush,
    hasQueuedMessages: () => queue.length > 0,
    getQueue: () => queue.slice(),
    init,
    refresh,
    updateBanner,
    updateOnlineState,
  };
}
