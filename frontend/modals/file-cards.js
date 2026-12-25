import { formatBytes, getFileTone } from '../format.js';
import { createIcon, setButtonIcon } from '../icons.js';

export function triggerFileDownload(file, blob) {
  if (
    typeof window !== 'undefined' &&
    window.KrugAndroid &&
    typeof window.KrugAndroid.saveBase64File === 'function'
  ) {
    const reader = new FileReader();
    reader.onloadend = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = raw.indexOf(',');
      const b64 = commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw;
      if (b64) {
        window.KrugAndroid.saveBase64File(
          file.filename || 'file',
          file.mime_type || 'application/octet-stream',
          b64
        );
      }
    };
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename || 'file';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function buildSharedFileCard({
  item,
  metaText,
  jumpLabel,
  fetchFileBlob,
  showToast,
  onJump,
}) {
  const card = document.createElement('div');
  card.className = 'card-item media-file-card';

  const iconBox = document.createElement('span');
  iconBox.className = `info-rail-file-icon ${getFileTone(item.file.filename)}`;
  iconBox.appendChild(createIcon('fileText', 16));

  const main = document.createElement('div');
  main.className = 'media-file-main';
  const titleEl = document.createElement('div');
  titleEl.className = 'media-file-name';
  titleEl.textContent = item.file.filename || 'Файл';

  const subEl = document.createElement('div');
  subEl.className = 'muted-text tabular-nums media-file-meta';
  subEl.textContent = `${formatBytes(item.file.size || 0)} · ${metaText}`;
  main.append(titleEl, subEl);

  const actions = document.createElement('div');
  actions.className = 'media-file-actions';

  if (typeof fetchFileBlob === 'function') {
    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'secondary sm';
    setButtonIcon(dlBtn, 'arrowDown', 'Скачать', 13);
    dlBtn.setAttribute('aria-label', `Скачать ${item.file.filename || 'файл'}`);
    dlBtn.addEventListener('click', async () => {
      if (dlBtn.disabled) return;
      dlBtn.disabled = true;
      try {
        const blob = await fetchFileBlob(item.file, false);
        triggerFileDownload(item.file, blob);
      } catch (err) {
        if (typeof showToast === 'function') {
          showToast(err?.message || 'Не удалось скачать файл');
        }
      } finally {
        dlBtn.disabled = false;
      }
    });
    actions.appendChild(dlBtn);
  }

  const jumpBtn = document.createElement('button');
  jumpBtn.type = 'button';
  jumpBtn.className = 'secondary sm';
  jumpBtn.textContent = jumpLabel || 'Перейти';
  jumpBtn.addEventListener('click', onJump);
  actions.appendChild(jumpBtn);

  card.append(iconBox, main, actions);
  return card;
}
