import { renderSafeMarkdownHtml } from '../format.js';
import { createIcon } from '../icons.js';
import { buildAccessNoticeCard, isAccessDeniedError, wireInlineConfirm } from '../ui.js';

function buildHierarchyList(pages) {
  const byParent = new Map();
  const idSet = new Set(pages.map((p) => p.id));
  for (const p of pages) {
    const key = p.parent_id && idSet.has(p.parent_id) ? p.parent_id : null;
    const arr = byParent.get(key) || [];
    arr.push(p);
    byParent.set(key, arr);
  }
  const ordered = [];
  const visit = (parentId, depth) => {
    const children = (byParent.get(parentId) || []).sort((a, b) => a.title.localeCompare(b.title));
    for (const p of children) {
      ordered.push({ page: p, depth });
      visit(p.id, depth + 1);
    }
  };
  visit(null, 0);
  return ordered;
}

export async function openWorkspaceWikiModal({
  workspaceId, workspaceName, api, getAuthHeaders, state,
  formatTime, openModal, closeModal, showToast, onOpenChat,
}) {
  let currentWsId = Number(workspaceId);
  let currentWsName = workspaceName || `#${currentWsId}`;
  let pages = [];
  let searchQuery = '';
  let activePage = null;
  let closed = false;
  let requestSeq = 0;

  const loadPages = async (wsId = currentWsId, qRaw = searchQuery) => {
    const seq = ++requestSeq;
    const q = qRaw.trim();
    const res = await api(`/workspaces/${wsId}/wiki${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    if (closed || seq !== requestSeq) return false;
    pages = Array.isArray(res?.pages) ? res.pages : [];
    return true;
  };

  let onAccessRevoked = null;
  const downloadExport = async (url, fallbackFilename, expectedWsId = currentWsId) => {
    try {
      const res = await fetch(url, {
        headers: typeof getAuthHeaders === 'function' ? getAuthHeaders() : {},
        credentials: 'same-origin',
      });
      if (!res.ok) throw Object.assign(new Error(res.status === 403 ? 'Нет доступа к этому рабочему пространству' : 'Не удалось экспортировать Wiki'), { status: res.status });
      const blob = await res.blob();
      if (closed) return;
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = fallbackFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    } catch (err) {
      if (closed || expectedWsId !== currentWsId) return;
      if (onAccessRevoked && isAccessDeniedError(err)) return onAccessRevoked(err);
      showToast(err?.message || 'Ошибка экспорта');
    }
  };

  try {
    await loadPages();
  } catch (err) {
    showToast(err?.message || 'Не удалось загрузить базу знаний');
    return;
  }

  openModal(`База знаний · ${currentWsName}`, (body, onCleanup) => {
    if (typeof onCleanup === 'function') onCleanup(() => { closed = true; requestSeq += 1; });
    const root = document.createElement('div');
    root.className = 'stack wiki-modal-view';

    const syncModalTitle = () => {
      const titleNode = globalThis.document?.getElementById?.('modalTitle');
      if (titleNode) titleNode.textContent = `База знаний · ${currentWsName}`;
    };

    const renderAccessRevoked = (err) => {
      pages = [];
      activePage = null;
      const msg = err?.message || 'Нет доступа к базе знаний этого пространства.';
      root.innerHTML = '';
      root.appendChild(buildAccessNoticeCard(msg, { actionLabel: 'Закрыть', onAction: closeModal }));
    };
    onAccessRevoked = renderAccessRevoked;

    const renderList = () => {
      root.innerHTML = '';

      const workspaces = Array.isArray(state?.workspaces) ? state.workspaces : [];
      if (workspaces.length > 1) {
        const wsSel = document.createElement('select');
        wsSel.id = 'wikiWorkspaceSelect';
        wsSel.setAttribute('aria-label', 'Рабочее пространство Wiki');
        for (const w of workspaces) {
          const opt = document.createElement('option');
          opt.value = String(w.id);
          opt.textContent = `Пространство: ${w.name}`;
          if (Number(w.id) === currentWsId) opt.selected = true;
          wsSel.appendChild(opt);
        }
        wsSel.addEventListener('change', async () => {
          const prevId = currentWsId;
          const prevName = currentWsName;
          const nextId = Number(wsSel.value);
          const found = workspaces.find((w) => Number(w.id) === nextId);
          currentWsId = nextId;
          currentWsName = found?.name || `#${nextId}`;
          const mySeq = requestSeq + 1;
          try {
            if (!(await loadPages(nextId, searchQuery))) return;
            syncModalTitle();
            renderList();
          } catch (err) {
            if (closed || mySeq !== requestSeq) return;
            currentWsId = prevId;
            currentWsName = prevName;
            wsSel.value = String(prevId);
            syncModalTitle();
            showToast(err?.message || 'Не удалось загрузить базу знаний');
          }
        });
        root.appendChild(wsSel);
      }

      const topRow = document.createElement('div');
      topRow.className = 'row wiki-toolbar';
      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.placeholder = 'Поиск по страницам Wiki…';
      searchInput.value = searchQuery;
      searchInput.className = 'wiki-search-input';
      searchInput.setAttribute('aria-label', 'Поиск по Wiki');

      const runSearch = async () => {
        searchQuery = searchInput.value;
        searchBtn.disabled = true;
        const mySeq = requestSeq + 1;
        try {
          if (!(await loadPages(currentWsId, searchQuery))) return;
          renderList();
        } catch (err) {
          if (closed || mySeq !== requestSeq) return;
          if (isAccessDeniedError(err)) return renderAccessRevoked(err);
          showToast(err?.message || 'Ошибка поиска');
          searchBtn.disabled = false;
        }
      };

      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void runSearch();
        }
      });

      const searchBtn = document.createElement('button');
      searchBtn.type = 'button';
      searchBtn.className = 'secondary sm';
      searchBtn.textContent = 'Найти';
      searchBtn.addEventListener('click', runSearch);

      const newBtn = document.createElement('button');
      newBtn.type = 'button';
      newBtn.className = 'sm';
      newBtn.textContent = '+ Страница';
      newBtn.addEventListener('click', () => renderEditor(null));

      const exportMdBtn = document.createElement('button');
      exportMdBtn.type = 'button';
      exportMdBtn.className = 'secondary sm';
      exportMdBtn.textContent = 'Экспорт MD';
      exportMdBtn.addEventListener('click', () => {
        downloadExport(`/workspaces/${currentWsId}/wiki/export?format=md`, `wiki_${currentWsId}.md`);
      });

      topRow.append(searchInput, searchBtn, newBtn, exportMdBtn);
      root.appendChild(topRow);

      const ordered = buildHierarchyList(pages);
      if (ordered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'card-item muted-text';
        empty.textContent = searchQuery.trim()
          ? 'По запросу ничего не найдено.'
          : 'Страниц пока нет. Создайте первую заметку или документацию.';
        root.appendChild(empty);
        return;
      }

      for (const { page, depth } of ordered) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'card-item wiki-page-card';
        card.style.marginLeft = `${Math.min(depth, 4) * 18}px`;

        const iconWrap = document.createElement('span');
        iconWrap.className = `wiki-page-icon${depth === 0 ? ' is-root' : ''}`;
        iconWrap.appendChild(createIcon(depth === 0 ? 'bookOpen' : 'fileText', 15));

        const left = document.createElement('div');
        left.className = 'wiki-page-info';
        const titleEl = document.createElement('div');
        titleEl.className = 'wiki-page-title';
        titleEl.textContent = page.title;
        const metaEl = document.createElement('div');
        metaEl.className = 'muted-text tabular-nums wiki-page-meta';
        metaEl.textContent = `v${page.version} · ${page.updated_by_name || 'Автор'} · ${formatTime(page.updated_at)}`;
        left.append(titleEl, metaEl);

        const chevron = document.createElement('span');
        chevron.className = 'wiki-page-chevron';
        chevron.appendChild(createIcon('chevronRight', 15));

        card.append(iconWrap, left, chevron);

        card.addEventListener('click', async () => {
          if (card.disabled) return;
          card.disabled = true;
          try {
            const detail = await api(`/workspaces/${currentWsId}/wiki/${page.id}`);
            activePage = detail?.page || null;
            if (activePage) renderView(activePage);
            else card.disabled = false;
          } catch (err) {
            if (isAccessDeniedError(err)) return renderAccessRevoked(err);
            showToast(err?.message || 'Не удалось открыть страницу');
            card.disabled = false;
          }
        });
        root.appendChild(card);
      }
    };

    const renderView = (page) => {
      root.innerHTML = '';

      const bar = document.createElement('div');
      bar.className = 'row wiki-view-bar';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'secondary sm';
      backBtn.textContent = '← Список';
      backBtn.addEventListener('click', async () => {
        if (backBtn.disabled) return;
        backBtn.disabled = true;
        try {
          await loadPages();
          renderList();
        } catch (err) {
          if (isAccessDeniedError(err)) return renderAccessRevoked(err);
          showToast(err?.message || 'Не удалось загрузить список страниц');
          backBtn.disabled = false;
        }
      });
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'sm';
      editBtn.textContent = 'Редактировать';
      editBtn.addEventListener('click', () => renderEditor(page));
      const histBtn = document.createElement('button');
      histBtn.type = 'button';
      histBtn.className = 'secondary sm';
      histBtn.textContent = `История (v${page.version})`;
      histBtn.addEventListener('click', () => renderHistory(page));
      const expMd = document.createElement('button');
      expMd.type = 'button';
      expMd.className = 'secondary sm';
      expMd.textContent = 'MD';
      expMd.addEventListener('click', () => {
        downloadExport(`/workspaces/${currentWsId}/wiki/${page.id}/export?format=md`, `wiki_${page.id}.md`);
      });
      const expJson = document.createElement('button');
      expJson.type = 'button';
      expJson.className = 'secondary sm';
      expJson.textContent = 'JSON';
      expJson.addEventListener('click', () => {
        downloadExport(`/workspaces/${currentWsId}/wiki/${page.id}/export?format=json`, `wiki_${page.id}.json`);
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'danger sm';
      wireInlineConfirm(delBtn, 'Удалить', 'Точно удалить?', async () => {
        try {
          await api(`/workspaces/${currentWsId}/wiki/${page.id}`, { method: 'DELETE' });
          showToast('Страница удалена');
          await loadPages();
          renderList();
          return true;
        } catch (err) {
          if (isAccessDeniedError(err)) { renderAccessRevoked(err); return true; }
          showToast(err?.message || 'Не удалось удалить страницу');
          return false;
        }
      });
      bar.append(backBtn, editBtn, histBtn, expMd, expJson, delBtn);
      root.appendChild(bar);

      const breadcrumb = document.createElement('div');
      breadcrumb.className = 'wiki-breadcrumb muted-text';
      breadcrumb.textContent = `Wiki · ${currentWsName} / ${page.title}`;
      root.appendChild(breadcrumb);

      const titleEl = document.createElement('h3');
      titleEl.textContent = page.title;
      titleEl.className = 'wiki-doc-title';
      root.appendChild(titleEl);

      const metaEl = document.createElement('div');
      metaEl.className = 'muted-text tabular-nums wiki-doc-meta';
      metaEl.textContent = `Версия ${page.version} · Обновил(а): ${page.updated_by_name || ''} · ${formatTime(page.updated_at)}`;
      root.appendChild(metaEl);

      if ((page.linked_chats || []).length > 0) {
        const linksRow = document.createElement('div');
        linksRow.className = 'row wiki-linked-chats';
        for (const ch of page.linked_chats) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'secondary sm';
          chip.textContent = `Чат: ${ch.title}`;
          chip.addEventListener('click', () => {
            if (typeof onOpenChat === 'function') {
              closeModal();
              onOpenChat(ch.id);
            }
          });
          linksRow.appendChild(chip);
        }
        root.appendChild(linksRow);
      }

      const contentBox = document.createElement('div');
      contentBox.className = 'card-item wiki-content-view';
      if (page.content && page.content.trim()) {
        contentBox.innerHTML = renderSafeMarkdownHtml(page.content);
      } else {
        const emptyBody = document.createElement('span');
        emptyBody.className = 'muted-text';
        emptyBody.textContent = '(Пустая страница)';
        contentBox.appendChild(emptyBody);
      }
      root.appendChild(contentBox);
    };

    const renderHistory = async (page) => {
      root.innerHTML = '';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'secondary sm';
      backBtn.textContent = '← К странице';
      backBtn.addEventListener('click', () => renderView(page));
      root.appendChild(backBtn);

      try {
        const res = await api(`/workspaces/${currentWsId}/wiki/${page.id}/revisions`);
        const revs = Array.isArray(res?.revisions) ? res.revisions : [];
        if (revs.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'card-item muted-text';
          empty.textContent = 'История изменений пока пуста.';
          root.appendChild(empty);
          return;
        }
        for (const r of revs) {
          const row = document.createElement('div');
          row.className = 'card-item row wiki-rev-row';
          const info = document.createElement('div');
          const head = document.createElement('div');
          head.className = 'wiki-rev-title';
          head.textContent = `v${r.version} · ${r.title}`;
          const meta = document.createElement('div');
          meta.className = 'muted-text tabular-nums wiki-rev-meta';
          meta.textContent = `${r.editor_name || ''} · ${formatTime(r.created_at)}`;
          info.append(head, meta);
          row.appendChild(info);

          if (r.version !== page.version) {
            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.className = 'secondary sm';
            wireInlineConfirm(restoreBtn, 'Восстановить', 'Точно восстановить?', async () => {
              try {
                const restored = await api(`/workspaces/${currentWsId}/wiki/${page.id}/revisions/${r.id}/restore`, {
                  method: 'POST',
                });
                activePage = restored?.page || page;
                showToast(`Восстановлено из версии v${r.version}`);
                renderView(activePage);
                return true;
              } catch (err) {
                if (isAccessDeniedError(err)) { renderAccessRevoked(err); return true; }
                showToast(err?.message || 'Не удалось восстановить версию');
                return false;
              }
            });
            row.appendChild(restoreBtn);
          }
          root.appendChild(row);
        }
      } catch (err) {
        if (isAccessDeniedError(err)) return renderAccessRevoked(err);
        const errCard = document.createElement('div');
        errCard.className = 'card-item stack';
        const errText = document.createElement('div');
        errText.className = 'muted-text';
        errText.textContent = err?.message || 'Не удалось загрузить историю';
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'secondary sm';
        retryBtn.textContent = 'Повторить';
        retryBtn.addEventListener('click', () => void renderHistory(page));
        errCard.append(errText, retryBtn);
        root.appendChild(errCard);
        showToast(err?.message || 'Не удалось загрузить историю');
      }
    };

    const renderEditor = (page) => {
      root.innerHTML = '';
      const makeLabel = (text, htmlFor) => {
        const lbl = document.createElement('label');
        lbl.className = 'modal-field-label wiki-editor-label';
        lbl.textContent = text;
        if (htmlFor) lbl.htmlFor = htmlFor;
        return lbl;
      };

      const titleId = `wikiTitle-${currentWsId}`;
      const parentId = `wikiParent-${currentWsId}`;
      const contentId = `wikiContent-${currentWsId}`;
      const chatsId = `wikiChats-${currentWsId}`;

      const titleInput = document.createElement('input');
      titleInput.id = titleId;
      titleInput.placeholder = 'Заголовок страницы';
      titleInput.maxLength = 120;
      titleInput.value = page?.title || '';
      titleInput.setAttribute('aria-label', 'Заголовок страницы Wiki');

      const parentSelect = document.createElement('select');
      parentSelect.id = parentId;
      parentSelect.setAttribute('aria-label', 'Родительский раздел');
      const rootOpt = document.createElement('option');
      rootOpt.value = '';
      rootOpt.textContent = 'Корневой раздел';
      parentSelect.appendChild(rootOpt);
      for (const p of pages) {
        if (page && p.id === page.id) continue;
        const opt = document.createElement('option');
        opt.value = String(p.id);
        opt.textContent = p.title;
        if (page && page.parent_id === p.id) opt.selected = true;
        parentSelect.appendChild(opt);
      }

      const contentInput = document.createElement('textarea');
      contentInput.id = contentId;
      contentInput.rows = 8;
      contentInput.maxLength = 50000;
      contentInput.placeholder = 'Текст заметки (поддерживается Markdown)…';
      contentInput.value = page?.content || '';
      contentInput.setAttribute('aria-label', 'Содержимое страницы Wiki');

      const contentCounter = document.createElement('div');
      contentCounter.className = 'muted-text tabular-nums wiki-char-counter';
      const syncCounter = () => {
        contentCounter.textContent = `${contentInput.value.length} / 50000`;
      };
      syncCounter();
      contentInput.addEventListener('input', syncCounter);

      const chatIdsSet = new Set(page?.linked_chat_ids || []);
      const chatSelect = document.createElement('select');
      chatSelect.id = chatsId;
      chatSelect.multiple = true;
      chatSelect.size = Math.min(4, Math.max(2, (state?.chats || []).length));
      chatSelect.setAttribute('aria-label', 'Связанные чаты');
      for (const item of state?.chats || []) {
        if (!item?.chat) continue;
        const opt = document.createElement('option');
        opt.value = String(item.chat.id);
        opt.textContent = item.chat.title || `Чат #${item.chat.id}`;
        if (chatIdsSet.has(item.chat.id)) opt.selected = true;
        chatSelect.appendChild(opt);
      }

      const actions = document.createElement('div');
      actions.className = 'row';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'sm';
      saveBtn.textContent = page ? 'Сохранить' : 'Создать';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'secondary sm';
      cancelBtn.textContent = 'Отмена';
      cancelBtn.addEventListener('click', () => (page ? renderView(page) : renderList()));

      const submitWiki = async () => {
        if (saveBtn.disabled) return;
        const title = titleInput.value.trim();
        if (!title) {
          showToast('Укажите заголовок');
          titleInput.focus();
          return;
        }
        const linkedChatIds = Array.from(chatSelect.selectedOptions).map((o) => Number(o.value));
        const payload = {
          title,
          content: contentInput.value,
          parent_id: parentSelect.value ? Number(parentSelect.value) : null,
          linked_chat_ids: linkedChatIds,
        };
        saveBtn.disabled = true;
        try {
          const res = page
            ? await api(`/workspaces/${currentWsId}/wiki/${page.id}`, { method: 'PUT', body: JSON.stringify(payload) })
            : await api(`/workspaces/${currentWsId}/wiki`, { method: 'POST', body: JSON.stringify(payload) });
          await loadPages();
          activePage = res?.page || null;
          showToast(page ? 'Страница обновлена' : 'Страница создана');
          if (activePage) renderView(activePage);
          else renderList();
        } catch (err) {
          if (isAccessDeniedError(err)) return renderAccessRevoked(err);
          showToast(err?.message || 'Ошибка сохранения');
          saveBtn.disabled = false;
        }
      };
      saveBtn.addEventListener('click', submitWiki);
      titleInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          void submitWiki();
        }
      });
      contentInput.addEventListener('keydown', (ev) => {
        if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
          ev.preventDefault();
          void submitWiki();
        }
      });

      actions.append(saveBtn, cancelBtn);
      root.append(
        makeLabel('Заголовок страницы', titleId),
        titleInput,
        makeLabel('Родительский раздел', parentId),
        parentSelect,
        makeLabel('Содержимое (Markdown)', contentId),
        contentInput,
        contentCounter,
        makeLabel('Связанные чаты (необязательно)', chatsId),
        chatSelect,
        actions
      );
    };

    renderList();
    body.appendChild(root);
  });
}
