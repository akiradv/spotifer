const element = id => document.getElementById(id);
const storageKey = 'spotifer_album_v4';
const legacyKey = 'spotifer_album_v3';
const multiKey = 'spotifer_albums_v3';
const FILES_DB = 'spotifer_files';
const FILES_STORE = 'files';
const audioExtension = /\.(mp3|wav|ogg|flac|m4a|aac|opus|aiff?)$/i;
const ui = {
  uploadArea: element('uploadArea'),
  uploadTitle: element('uploadTitle'),
  uploadHint: element('uploadHint'),
  uploadFormats: element('uploadFormats'),
  uploadProgress: element('uploadProgress'),
  fileProgress: element('fileProgress'),
  selectFiles: element('selectFilesBtn'),
  musicFiles: element('musicFiles'),
  albumName: element('albumName'),
  albumCover: element('albumCover'),
  coverPlaceholder: element('coverPlaceholder'),
  coverButton: element('coverButton'),
  coverFile: element('coverFile'),
  albumType: element('albumType'),
  albumDuration: element('albumDuration'),
  trackCount: element('trackCount'),
  sortButton: element('sortButton'),
  sortLabel: element('sortLabel'),
  sortMenu: element('sortMenu'),
  tracklist: element('tracklist'),
  emptyState: element('emptyState'),
  exportButton: element('exportButton'),
  clearButton: element('clearButton'),
  settings: element('settingsDialog'),
  decision: element('decisionDialog'),
  toast: element('toast'),
  renameDialog: element('renameDialog'),
  renameForm: element('renameForm'),
  renameInput: element('renameInput'),
  coverDialog: element('coverDialog'),
  exportDialog: element('exportDialog'),
  exportPreview: element('exportPreview'),
  albumArtist: element('albumArtist'),
  audio: element('audio'),
  player: element('player'),
  playerCover: element('playerCover'),
  playerCoverIcon: element('playerCoverIcon'),
  playerName: element('playerName'),
  playerArtist: element('playerArtist'),
  playPause: element('playPause'),
  prevTrack: element('prevTrack'),
  nextTrack: element('nextTrack'),
  playerProgress: element('playerProgress'),
  playerProgressFill: element('playerProgressFill'),
  playerCurrent: element('playerCurrent'),
  playerTotal: element('playerTotal'),
  dropOverlay: element('dropOverlay'),
  selectFolderBtn: element('selectFolderBtn'),
  folderFiles: element('folderFiles'),
  trackSearch: element('trackSearch'),
  ambient: element('ambient'),
  autoThemeToggle: element('autoThemeToggle'),
  pngExportButton: element('pngExportButton')
};

let album = restoreState();
let busy = false;
let nextTrackId = Date.now();
let draggedId = null;
let toastTimeout;
let saveTimeout;
let storageWarningShown = false;
let resolveDecision = null;
let renamingTrackId = null;
let exportJson = '';
let currentTrackId = null;
let seeking = false;
let searchQuery = '';
let autoTheme = false;
const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
const undoStack = [];
const redoStack = [];

autoTheme = readStorage('spotifer_auto_theme') === '1';
applyTheme(autoTheme ? mediaQuery.matches : readStorage('spotifer_theme') === 'light');
ui.autoThemeToggle.setAttribute('aria-checked', String(autoTheme));
mediaQuery.addEventListener('change', event => {
  if (autoTheme) applyTheme(event.matches);
});
bindEvents();
restoreFileUrls()
  .then(() => collectOrphanBlobs())
  .then(() => {
    renderAlbum();
  });

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function emptyAlbum() {
  return { id: uid(), name: 'Meu Álbum', cover: '', artist: '', tracks: [], sort: 'original', createdAt: Date.now(), updatedAt: Date.now() };
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function normalizeAlbum(data) {
  if (!data || typeof data !== 'object') return null;
  return {
    id: typeof data.id === 'string' && data.id ? data.id : uid(),
    name: typeof data.name === 'string' ? data.name.slice(0, 120) : 'Meu Álbum',
    cover: typeof data.cover === 'string' && data.cover.startsWith('data:image/') ? data.cover : '',
    artist: typeof data.artist === 'string' ? data.artist.slice(0, 120) : '',
    sort: ['original', 'name', 'duration'].includes(data.sort) ? data.sort : 'original',
    createdAt: Number.isFinite(data.createdAt) ? data.createdAt : Date.now(),
    updatedAt: Number.isFinite(data.updatedAt) ? data.updatedAt : Date.now(),
    tracks: Array.isArray(data.tracks) ? data.tracks.filter(track => track && typeof track.name === 'string').map((track, index) => ({
      id: String(track.id ?? index),
      name: track.name.slice(0, 160),
      originalName: typeof track.originalName === 'string' ? track.originalName.slice(0, 160) : track.name.slice(0, 160),
      artist: typeof track.artist === 'string' ? track.artist.slice(0, 160) : '',
      duration: Number.isFinite(track.duration) && track.duration >= 0 ? track.duration : 0,
      size: Number.isFinite(track.size) ? track.size : 0
    })) : []
  };
}

function restoreState() {
  const saved = readStorage(storageKey);
  if (saved) {
    try {
      const restored = normalizeAlbum(JSON.parse(saved));
      if (restored) return restored;
    } catch {}
  }
  const multi = readStorage(multiKey);
  if (multi) {
    try {
      const data = JSON.parse(multi);
      const list = Array.isArray(data && data.albums) ? data.albums.map(normalizeAlbum).filter(Boolean) : [];
      if (list.length) {
        const active = list.find(item => item.id === data.activeId) || list[0];
        try { localStorage.setItem(storageKey, JSON.stringify(active, stripUrls)); } catch {}
        return active;
      }
    } catch {}
  }
  const legacy = readStorage(legacyKey);
  if (legacy) {
    try {
      const migrated = normalizeAlbum(JSON.parse(legacy));
      if (migrated) return migrated;
    } catch {}
  }
  return emptyAlbum();
}

function stripUrls(key, value) {
  return key === 'url' ? undefined : value;
}

function saveAlbum() {
  album.updatedAt = Date.now();
  clearTimeout(saveTimeout);
  try {
    localStorage.setItem(storageKey, JSON.stringify(album, stripUrls));
  } catch {
    if (!storageWarningShown) {
      notify('Não foi possível salvar neste navegador. Você ainda pode exportar o álbum.');
      storageWarningShown = true;
    }
  }
}

function snapshot() {
  undoStack.push({ data: JSON.stringify(album, stripUrls) });
  if (undoStack.length > 50) undoStack.shift();
  redoStack.length = 0;
}

function restoreSnapshot(entry) {
  const prev = JSON.parse(entry.data);
  const urls = new Map(album.tracks.map(track => [track.id, track.url]));
  album = prev;
  album.tracks.forEach(track => {
    if (urls.has(track.id)) track.url = urls.get(track.id);
    else attachTrackUrl(track);
  });
  if (currentTrackId && !album.tracks.some(track => track.id === currentTrackId)) stopPlayer();
  saveAlbum();
  renderAlbum();
}

async function attachTrackUrl(track) {
  if (track.url) return;
  const blob = await getFileBlob(track.id);
  if (blob) track.url = URL.createObjectURL(blob);
}

function undo() {
  const entry = undoStack.pop();
  if (!entry) return;
  redoStack.push({ data: JSON.stringify(album, stripUrls) });
  restoreSnapshot(entry);
}

function redo() {
  const entry = redoStack.pop();
  if (!entry) return;
  if (entry.id !== album.id) {
    notify('Nada para refazer neste álbum.');
    return;
  }
  undoStack.push({ data: JSON.stringify(album, stripUrls) });
  restoreSnapshot(entry);
}

function removeTrack(id) {
  const index = album.tracks.findIndex(track => track.id === id);
  if (index < 0) return;
  snapshot();
  const [removed] = album.tracks.splice(index, 1);
  if (removed.url) URL.revokeObjectURL(removed.url);
  if (currentTrackId === removed.id) stopPlayer();
  saveAlbum();
  renderAlbum();
  notify('Faixa removida. Ctrl+Z para desfazer.');
}

function openFilesDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(FILES_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FILES_STORE)) db.createObjectStore(FILES_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveFileBlob(id, file) {
  try {
    const db = await openFilesDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, 'readwrite');
      tx.objectStore(FILES_STORE).put(file, id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

async function getFileBlob(id) {
  try {
    const db = await openFilesDb();
    const blob = await new Promise((resolve, reject) => {
      const request = db.transaction(FILES_STORE).objectStore(FILES_STORE).get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

async function deleteFileBlob(id) {
  try {
    const db = await openFilesDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, 'readwrite');
      tx.objectStore(FILES_STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

async function restoreFileUrls() {
  for (const track of album.tracks) {
    const blob = await getFileBlob(track.id);
    if (blob) track.url = URL.createObjectURL(blob);
  }
}

async function collectOrphanBlobs() {
  try {
    const db = await openFilesDb();
    const keys = await new Promise((resolve, reject) => {
      const request = db.transaction(FILES_STORE).objectStore(FILES_STORE).getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const used = new Set(album.tracks.map(track => track.id));
    await new Promise((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, 'readwrite');
      const store = tx.objectStore(FILES_STORE);
      keys.forEach(key => { if (!used.has(key)) store.delete(key); });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

function bindEvents() {
  ui.selectFiles.addEventListener('click', event => {
    event.stopPropagation();
    if (!busy) ui.musicFiles.click();
  });

  ui.uploadArea.addEventListener('click', event => {
    if (!busy && !event.target.closest('button')) ui.musicFiles.click();
  });

  ui.musicFiles.addEventListener('change', event => {
    const files = Array.from(event.target.files);
    event.target.value = '';
    importFiles(files);
  });

  ui.selectFolderBtn.addEventListener('click', event => {
    event.stopPropagation();
    if (!busy) ui.folderFiles.click();
  });

  ui.folderFiles.addEventListener('change', event => {
    const files = Array.from(event.target.files);
    event.target.value = '';
    importFiles(files);
  });

  for (const eventName of ['dragenter', 'dragover']) {
    ui.uploadArea.addEventListener(eventName, event => {
      event.preventDefault();
      if (!busy && Array.from(event.dataTransfer.types).includes('Files')) {
        ui.uploadArea.classList.add('dragover');
        event.dataTransfer.dropEffect = 'copy';
      }
    });
  }

  ui.uploadArea.addEventListener('dragleave', event => {
    if (!ui.uploadArea.contains(event.relatedTarget)) ui.uploadArea.classList.remove('dragover');
  });

  let dragDepth = 0;
  window.addEventListener('dragenter', event => {
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    dragDepth++;
    ui.dropOverlay.hidden = false;
  });

  window.addEventListener('dragleave', event => {
    if (!event.relatedTarget) {
      dragDepth = 0;
      ui.dropOverlay.hidden = true;
      return;
    }
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) ui.dropOverlay.hidden = true;
  });

  window.addEventListener('dragover', event => {
    if (Array.from(event.dataTransfer?.types || []).includes('Files')) event.preventDefault();
  });

  window.addEventListener('drop', event => {
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    event.preventDefault();
    dragDepth = 0;
    ui.dropOverlay.hidden = true;
    importFiles(Array.from(event.dataTransfer.files));
  });

  document.addEventListener('paste', event => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const files = Array.from(event.clipboardData?.files || []);
    if (files.length) importFiles(files);
  });

  ui.albumName.addEventListener('input', () => {
    album.name = ui.albumName.value;
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveAlbum, 250);
  });

  ui.albumName.addEventListener('change', () => {
    snapshot();
    album.name = ui.albumName.value.trim() || 'Meu Álbum';
    ui.albumName.value = album.name;
    saveAlbum();
  });

  ui.albumArtist.addEventListener('input', () => {
    album.artist = ui.albumArtist.value;
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveAlbum, 250);
  });

  ui.albumArtist.addEventListener('change', () => {
    snapshot();
    album.artist = ui.albumArtist.value.trim();
    ui.albumArtist.value = album.artist;
    saveAlbum();
  });


  ui.coverButton.addEventListener('click', openCoverOptions);
  ui.coverFile.addEventListener('change', changeCover);
  ui.albumCover.addEventListener('error', () => {
    ui.albumCover.hidden = true;
    ui.coverPlaceholder.hidden = false;
  });

  ui.sortButton.addEventListener('click', () => {
    if (ui.sortButton.disabled) return;
    const open = !ui.sortMenu.hidden;
    if (open) closeSortMenu();
    else {
      ui.sortMenu.hidden = false;
      const buttonBottom = ui.sortButton.getBoundingClientRect().bottom;
      ui.sortMenu.classList.toggle('sort-menu--up', window.innerHeight - buttonBottom < ui.sortMenu.offsetHeight + 12);
      ui.sortButton.setAttribute('aria-expanded', 'true');
      ui.sortMenu.querySelector('.sort-option.selected')?.focus();
    }
  });

  ui.sortMenu.addEventListener('click', event => {
    const option = event.target.closest('.sort-option');
    if (!option) return;
    album.sort = option.dataset.sort;
    saveAlbum();
    syncSortUi();
    renderTracks();
    closeSortMenu();
    ui.sortButton.focus();
  });

  document.addEventListener('click', event => {
    if (!ui.sortMenu.hidden && !event.target.closest('.sort-wrap')) closeSortMenu();
  });

  document.addEventListener('keydown', event => {
    if (!ui.sortMenu.hidden && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const options = Array.from(ui.sortMenu.querySelectorAll('.sort-option'));
      const index = options.indexOf(document.activeElement);
      event.preventDefault();
      if (event.key === 'Home') options[0].focus();
      else if (event.key === 'End') options[options.length - 1].focus();
      else if (event.key === 'ArrowDown') options[(index + 1 + options.length) % options.length].focus();
      else options[(index - 1 + options.length) % options.length].focus();
      return;
    }
    if (event.key === 'Escape' && !ui.sortMenu.hidden) {
      event.stopPropagation();
      closeSortMenu();
      ui.sortButton.focus();
    }
  });

  ui.exportButton.addEventListener('click', openExportModal);
  ui.clearButton.addEventListener('click', clearAlbum);
  element('themeToggle').addEventListener('click', toggleTheme);

  ui.autoThemeToggle.addEventListener('click', () => {
    autoTheme = !autoTheme;
    ui.autoThemeToggle.setAttribute('aria-checked', String(autoTheme));
    writeStorage('spotifer_auto_theme', autoTheme ? '1' : '0');
    applyTheme(autoTheme ? mediaQuery.matches : document.body.classList.contains('light-theme'));
  });

  ui.trackSearch.addEventListener('input', () => {
    searchQuery = ui.trackSearch.value.trim().toLowerCase();
    renderTracks();
  });

  ui.pngExportButton.addEventListener('click', exportPng);
  element('settingsButton').addEventListener('click', () => ui.settings.showModal());
  element('closeSettings').addEventListener('click', () => ui.settings.close());
  element('doneSettings').addEventListener('click', () => ui.settings.close());
  element('closeDecision').addEventListener('click', () => finishDecision(null));
  element('closeCover').addEventListener('click', () => ui.coverDialog.close());
  element('uploadCoverButton').addEventListener('click', () => {
    ui.coverDialog.close();
    ui.coverFile.click();
  });
  element('removeCoverButton').addEventListener('click', removeCover);
  ui.renameForm.addEventListener('submit', event => {
    event.preventDefault();
    saveRename();
  });
  element('closeRename').addEventListener('click', () => ui.renameDialog.close());
  element('cancelRename').addEventListener('click', () => ui.renameDialog.close());
  ui.renameDialog.addEventListener('close', () => { renamingTrackId = null; });
  element('closeExport').addEventListener('click', () => ui.exportDialog.close());
  element('copyExportButton').addEventListener('click', copyExport);
  element('downloadExportButton').addEventListener('click', downloadExport);
  bindShortcuts();

  for (const dialog of [ui.settings, ui.decision, ui.renameDialog, ui.coverDialog, ui.exportDialog]) {
    dialog.addEventListener('click', event => {
      const rect = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) {
        if (dialog === ui.decision) finishDecision(null);
        else dialog.close();
      }
    });
  }

  ui.decision.addEventListener('cancel', event => {
    event.preventDefault();
    finishDecision(null);
  });
  ui.decision.addEventListener('close', () => {
    if (!ui.decision.open && resolveDecision) finishDecision(null);
  });

  ui.tracklist.addEventListener('dragover', trackDragOver);
  ui.tracklist.addEventListener('drop', trackDrop);
  window.addEventListener('pagehide', () => {
    if (saveTimeout) saveAlbum();
  });

  bindPlayer();
}

function renderAlbum() {
  ui.albumName.value = album.name || 'Meu Álbum';
  ui.albumArtist.value = album.artist || '';
  ui.albumType.hidden = album.tracks.length === 0;
  ui.albumType.textContent = classifyAlbum(album.tracks.length);
  const duration = sumDurations(album.tracks);
  ui.albumDuration.textContent = formatDuration(duration);
  ui.albumDuration.dateTime = `PT${Math.floor(duration)}S`;
  ui.albumDuration.title = 'Duração total em minutos e segundos';
  ui.trackCount.textContent = album.tracks.length;
  syncSortUi();
  ui.sortButton.disabled = album.tracks.length === 0;
  ui.exportButton.disabled = album.tracks.length === 0;
  ui.albumCover.hidden = !album.cover;
  ui.coverPlaceholder.hidden = Boolean(album.cover);
  if (album.cover) {
    ui.albumCover.src = album.cover;
    ui.albumCover.alt = 'Capa do álbum';
  } else {
    ui.albumCover.removeAttribute('src');
  }
  if (currentTrackId && !album.tracks.some(track => track.id === currentTrackId)) stopPlayer();
  updateAmbient();
  renderTracks();
}

const sortLabels = {
  original: 'Ordem original',
  name: 'Nome de A a Z',
  duration: 'Maior duração'
};

function closeSortMenu() {
  ui.sortMenu.hidden = true;
  ui.sortButton.setAttribute('aria-expanded', 'false');
}

function syncSortUi() {
  ui.sortLabel.textContent = sortLabels[album.sort] || sortLabels.original;
  ui.sortMenu.querySelectorAll('.sort-option').forEach(option => {
    const selected = option.dataset.sort === album.sort;
    option.classList.toggle('selected', selected);
    option.setAttribute('aria-checked', String(selected));
  });
}

function visibleTracks() {
  let tracks = [...album.tracks];
  if (album.sort === 'name') tracks.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  if (album.sort === 'duration') tracks.sort((a, b) => b.duration - a.duration);
  if (searchQuery) {
    tracks = tracks.filter(track => track.name.toLowerCase().includes(searchQuery) || (track.artist || '').toLowerCase().includes(searchQuery));
  }
  return tracks;
}

function updateAmbient() {
  if (album.cover) {
    ui.ambient.style.backgroundImage = `url("${album.cover}")`;
    ui.ambient.classList.add('visible');
  } else {
    ui.ambient.classList.remove('visible');
  }
}

function renderTracks() {
  ui.tracklist.replaceChildren(...visibleTracks().map(createTrack));
  ui.emptyState.hidden = album.tracks.length > 0;
}

const ICONS = {
  'trash-2': '<path d=\"M10 11v6\" /> <path d=\"M14 11v6\" /> <path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\" /> <path d=\"M3 6h18\" /> <path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\" />',
  'pencil': '<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /> <path d=\"m15 5 4 4\" />',
  'grip-vertical': '<circle cx=\"9\" cy=\"12\" r=\"1\" /> <circle cx=\"9\" cy=\"5\" r=\"1\" /> <circle cx=\"9\" cy=\"19\" r=\"1\" /> <circle cx=\"15\" cy=\"12\" r=\"1\" /> <circle cx=\"15\" cy=\"5\" r=\"1\" /> <circle cx=\"15\" cy=\"19\" r=\"1\" />'
};

function svgIcon(name) {
  const template = document.createElement('template');
  template.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  return template.content.firstElementChild;
}

function createTrack(track, index) {
  const row = document.createElement('li');
  row.className = 'track';
  row.dataset.trackId = track.id;
  row.draggable = album.tracks.length > 1;

  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'drag-handle';
  handle.title = 'Arraste para reordenar ou use as setas do teclado';
  handle.setAttribute('aria-label', `Reordenar ${track.name}`);
  handle.append(svgIcon('grip-vertical'));
  handle.addEventListener('keydown', event => {
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    moveWithKeyboard(track.id, event.key === 'ArrowUp' ? -1 : 1);
  });

  const number = document.createElement('span');
  number.className = 'track-number';
  number.textContent = index + 1;

  const info = document.createElement('div');
  info.className = 'track-info';
  const name = document.createElement('span');
  name.className = 'track-name';
  name.textContent = track.name;
  name.title = 'Clique para tocar';
  name.addEventListener('click', () => playTrack(track));
  const sub = document.createElement('span');
  sub.className = 'track-sub';
  const artist = document.createElement('span');
  artist.className = 'track-artist';
  artist.textContent = track.artist || '';
  artist.hidden = !track.artist;
  const duration = document.createElement('time');
  duration.className = 'track-duration';
  duration.dateTime = `PT${Math.floor(track.duration)}S`;
  duration.textContent = formatDuration(track.duration);
  sub.append(artist, duration);
  info.append(name, sub);

  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'icon-button track-edit';
  edit.title = 'Renomear faixa';
  edit.setAttribute('aria-label', `Renomear ${track.name}`);
  edit.append(svgIcon('pencil'));
  edit.addEventListener('click', () => openRenameModal(track));

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'icon-button track-remove';
  remove.title = 'Remover faixa';
  remove.setAttribute('aria-label', `Remover ${track.name}`);
  remove.append(svgIcon('trash-2'));
  remove.addEventListener('click', () => removeTrack(track.id));

  row.append(handle, number, info, edit, remove);
  if (track.id === currentTrackId) row.classList.add('playing');
  row.addEventListener('dragstart', event => {
    if (row.querySelector('input')) {
      event.preventDefault();
      return;
    }
    draggedId = track.id;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', track.id);
    requestAnimationFrame(() => row.classList.add('dragging'));
  });
  row.addEventListener('dragend', () => {
    draggedId = null;
    row.classList.remove('dragging');
    clearDropIndicators();
  });
  return row;
}

function openRenameModal(track) {
  renamingTrackId = track.id;
  ui.renameInput.value = track.name;
  ui.renameDialog.showModal();
  ui.renameInput.focus();
  ui.renameInput.select();
}

function saveRename() {
  const track = album.tracks.find(item => item.id === renamingTrackId);
  if (track) {
    snapshot();
    track.name = ui.renameInput.value.trim() || track.originalName;
    saveAlbum();
    renderTracks();
    ui.tracklist.querySelector(`[data-track-id="${track.id}"] .track-edit`)?.focus();
  }
  ui.renameDialog.close();
}

async function importFiles(files) {
  if (busy || files.length === 0) return;
  const audioFiles = files.filter(file => file.type.startsWith('audio/') || audioExtension.test(file.name));
  if (audioFiles.length === 0) {
    notify('Selecione arquivos de áudio.');
    return;
  }

  busy = true;
  let mode = 'replace';
  try {
    if (album.tracks.length > 0) {
      mode = await askDecision({
        title: 'Adicionar arquivos',
        description: `O álbum já tem ${album.tracks.length} ${album.tracks.length === 1 ? 'faixa' : 'faixas'}. Você pode adicionar os arquivos ou substituir as faixas atuais.`,
        choices: [
          { value: 'replace', label: 'Substituir faixas', style: 'secondary' },
          { value: 'add', label: 'Adicionar às atuais', style: 'primary' }
        ]
      });
      if (!mode) return;
    }

    const seen = new Set(mode === 'add' ? album.tracks.map(track => `${track.originalName}::${track.size}`) : []);
    const freshFiles = [];
    let skipped = 0;
    for (const file of audioFiles) {
      const baseName = file.name.replace(/\.[^/.]+$/, '') || file.name;
      const key = `${baseName}::${file.size}`;
      if (seen.has(key)) {
        skipped++;
        continue;
      }
      seen.add(key);
      freshFiles.push(file);
    }

    if (freshFiles.length === 0) {
      notify(skipped ? 'Esses arquivos já estão no álbum.' : 'Não foi possível ler os arquivos selecionados.');
      return;
    }

    const wasEmpty = album.tracks.length === 0;
    let firstTags = null;
    setProcessing(true);
    const tracks = [];
    for (let index = 0; index < freshFiles.length; index++) {
      updateProgress(index, freshFiles.length);
      const file = freshFiles[index];
      const [duration, tags] = await Promise.all([readDuration(file), readTags(file)]);
      if (!firstTags && (tags.album || tags.artist || tags.picture)) firstTags = tags;
      if (duration !== null) {
        const name = tags.title || file.name.replace(/\.[^/.]+$/, '') || file.name;
        const track = { id: String(nextTrackId++), name, originalName: name, artist: tags.artist || '', duration, size: file.size };
        tracks.push(track);
        saveFileBlob(track.id, file);
      }
      updateProgress(index + 1, freshFiles.length);
    }

    if (tracks.length === 0) {
      notify('Não foi possível ler os arquivos selecionados.');
      return;
    }
    snapshot();
    if (wasEmpty && firstTags) {
      if (firstTags.album && album.name === 'Meu Álbum') album.name = firstTags.album;
      if (firstTags.artist && !album.artist) album.artist = firstTags.artist;
      if (firstTags.picture && !album.cover) {
        try {
          album.cover = await downscaleDataUrl(firstTags.picture);
        } catch {}
      }
    }
    if (mode === 'replace') {
      album.tracks.forEach(track => {
        if (track.url) URL.revokeObjectURL(track.url);
        deleteFileBlob(track.id);
      });
      album.tracks = [];
    }
    album.tracks.push(...tracks);
    saveAlbum();
    renderAlbum();
    const count = tracks.length;
    const failed = freshFiles.length - count;
    notify(`${count} ${count === 1 ? 'faixa adicionada' : 'faixas adicionadas'}.${skipped ? ` ${skipped} ${skipped === 1 ? 'duplicada ignorada' : 'duplicadas ignoradas'}.` : ''}${failed ? ` ${failed} ${failed === 1 ? 'arquivo não pôde ser lido' : 'arquivos não puderam ser lidos'}.` : ''}`);
  } catch {
    notify('Não foi possível importar os arquivos. Tente novamente.');
  } finally {
    busy = false;
    setProcessing(false);
  }
}

function readTags(file) {
  return new Promise(resolve => {
    if (!window.jsmediatags) {
      resolve({});
      return;
    }
    jsmediatags.read(file, {
      onSuccess: tag => {
        const tags = tag.tags || {};
        let picture = '';
        if (tags.picture && tags.picture.data) {
          const bytes = new Uint8Array(tags.picture.data);
          let binary = '';
          bytes.forEach(byte => { binary += String.fromCharCode(byte); });
          picture = `data:${tags.picture.format || 'image/jpeg'};base64,${btoa(binary)}`;
        }
        resolve({ title: tags.title || '', artist: tags.artist || '', album: tags.album || '', picture });
      },
      onError: () => resolve({})
    });
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Imagem inválida'));
    image.src = src;
  });
}

function downscaleImage(image) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 640;
  const size = Math.min(image.width, image.height);
  canvas.getContext('2d').drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 640, 640);
  return canvas.toDataURL('image/webp', .86);
}

async function downscaleDataUrl(src) {
  const image = await loadImage(src);
  return downscaleImage(image);
}

function readDuration(file) {
  return new Promise(resolve => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    let finished = false;
    const timeout = setTimeout(() => finish(null), 10000);
    const finish = value => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => finish(null);
    audio.src = url;
  });
}

function setProcessing(processing) {
  ui.uploadArea.setAttribute('aria-busy', String(processing));
  ui.selectFiles.disabled = processing;
  ui.coverButton.disabled = processing;
  ui.albumName.disabled = processing;
  ui.clearButton.disabled = processing;
  ui.exportButton.disabled = processing || album.tracks.length === 0;
  ui.sortButton.disabled = processing || album.tracks.length === 0;
  ui.uploadProgress.hidden = !processing;
  ui.uploadTitle.textContent = processing ? 'Lendo arquivos' : 'Adicionar músicas';
  ui.uploadHint.textContent = processing ? 'Calculando a duração das faixas.' : 'Arraste os arquivos de áudio para cá.';
  ui.uploadFormats.hidden = processing;
}

function updateProgress(current, total) {
  ui.fileProgress.value = Math.round(current / total * 100);
  ui.uploadHint.textContent = `${current} de ${total} ${total === 1 ? 'arquivo' : 'arquivos'}`;
}

function openCoverOptions() {
  if (!album.cover) {
    ui.coverFile.click();
    return;
  }
  ui.coverDialog.showModal();
}

function removeCover() {
  snapshot();
  album.cover = '';
  ui.coverDialog.close();
  saveAlbum();
  renderAlbum();
  notify('Capa removida.');
}

async function changeCover(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) {
    notify('Selecione uma imagem PNG, JPG, WebP, GIF ou AVIF.');
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    notify('Use uma imagem de até 15 MB.');
    return;
  }
  try {
    const cover = await prepareCover(file);
    snapshot();
    album.cover = cover;
    saveAlbum();
    renderAlbum();
    notify('Capa atualizada.');
  } catch {
    notify('Não foi possível abrir essa imagem.');
  }
}

function prepareCover(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    loadImage(url).then(image => {
      URL.revokeObjectURL(url);
      resolve(downscaleImage(image));
    }).catch(() => {
      URL.revokeObjectURL(url);
      reject(new Error('Imagem inválida'));
    });
  });
}

function clearDropIndicators() {
  ui.tracklist.querySelectorAll('.drop-before, .drop-after').forEach(row => row.classList.remove('drop-before', 'drop-after'));
}

function trackDragOver(event) {
  if (!draggedId) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const target = event.target.closest('.track');
  clearDropIndicators();
  if (!target || target.dataset.trackId === draggedId) return;
  const rect = target.getBoundingClientRect();
  target.classList.add(event.clientY < rect.top + rect.height / 2 ? 'drop-before' : 'drop-after');
}

function trackDrop(event) {
  if (!draggedId) return;
  event.preventDefault();
  const target = event.target.closest('.track');
  clearDropIndicators();
  if (!target || target.dataset.trackId === draggedId) return;
  const rect = target.getBoundingClientRect();
  const after = event.clientY >= rect.top + rect.height / 2;
  const tracks = visibleTracks();
  const from = tracks.findIndex(track => track.id === draggedId);
  if (from < 0) return;
  const [moved] = tracks.splice(from, 1);
  const to = tracks.findIndex(track => track.id === target.dataset.trackId);
  if (to < 0) return;
  tracks.splice(to + Number(after), 0, moved);
  draggedId = null;
  saveTrackOrder(tracks);
}

function moveWithKeyboard(id, direction) {
  const tracks = visibleTracks();
  const from = tracks.findIndex(track => track.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= tracks.length) return;
  [tracks[from], tracks[to]] = [tracks[to], tracks[from]];
  saveTrackOrder(tracks);
  Array.from(ui.tracklist.children).find(row => row.dataset.trackId === id)?.querySelector('.drag-handle').focus();
  notify(`Faixa movida para a posição ${to + 1}.`);
}

function saveTrackOrder(tracks) {
  snapshot();
  album.tracks = tracks;
  album.sort = 'original';
  syncSortUi();
  saveAlbum();
  renderTracks();
}

function openExportModal() {
  if (!album.tracks.length) return;
  exportJson = JSON.stringify(buildExportData(album, visibleTracks()), null, 2);
  ui.exportPreview.value = exportJson;
  ui.exportDialog.showModal();
}

async function copyExport() {
  try {
    await navigator.clipboard.writeText(exportJson);
  } catch {
    ui.exportPreview.select();
    document.execCommand('copy');
  }
  notify('JSON copiado.');
}

function downloadExport() {
  const blob = new Blob([exportJson], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const name = slugifyName(album.name);
  link.href = url;
  link.download = `${name}_info.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('Informações exportadas.');
}

async function clearAlbum() {
  const choice = await askDecision({
    title: 'Limpar álbum?',
    description: 'O nome, a capa e as faixas serão removidos. Os arquivos no seu dispositivo não serão apagados.',
    choices: [
      { value: 'cancel', label: 'Cancelar', style: 'secondary' },
      { value: 'clear', label: 'Limpar tudo', style: 'danger' }
    ]
  });
  if (choice !== 'clear') return;
  snapshot();
  album.tracks.forEach(track => {
    if (track.url) URL.revokeObjectURL(track.url);
    deleteFileBlob(track.id);
  });
  album.name = 'Meu Álbum';
  album.cover = '';
  album.artist = '';
  album.tracks = [];
  album.sort = 'original';
  if (currentTrackId) stopPlayer();
  saveAlbum();
  renderAlbum();
  notify('Álbum limpo.');
}

function askDecision({ title, description, choices }) {
  return new Promise(resolve => {
    resolveDecision = resolve;
    element('decisionTitle').textContent = title;
    element('decisionDescription').textContent = description;
    const actions = element('decisionActions');
    actions.replaceChildren();
    choices.forEach((choice, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `button button-${choice.style}`;
      button.textContent = choice.label;
      if (index === 0) button.autofocus = true;
      button.addEventListener('click', () => finishDecision(choice.value));
      actions.append(button);
    });
    ui.decision.showModal();
  });
}

function finishDecision(value) {
  const resolve = resolveDecision;
  resolveDecision = null;
  if (ui.decision.open) ui.decision.close();
  if (resolve) resolve(value);
}

function applyTheme(light) {
  document.body.classList.toggle('light-theme', light);
  const label = light ? 'Ativar tema escuro' : 'Ativar tema claro';
  element('themeToggle').setAttribute('aria-label', label);
  element('themeToggle').title = label;
  document.querySelector('meta[name="theme-color"]').content = light ? '#f3f5f2' : '#111412';
}

function toggleTheme() {
  autoTheme = false;
  ui.autoThemeToggle.setAttribute('aria-checked', 'false');
  writeStorage('spotifer_auto_theme', '0');
  const light = !document.body.classList.contains('light-theme');
  applyTheme(light);
  writeStorage('spotifer_theme', light ? 'light' : 'dark');
}

function playTrack(track) {
  if (!track.url) {
    notify('Arquivo indisponível. Importe novamente para tocar.');
    return;
  }
  if (currentTrackId === track.id) {
    togglePlay();
    return;
  }
  currentTrackId = track.id;
  ui.audio.src = track.url;
  ui.audio.play().catch(() => {});
  updatePlayerUi(track);
  setMediaSession(track);
}

function togglePlay() {
  if (!currentTrackId) {
    const first = visibleTracks()[0];
    if (first) playTrack(first);
    return;
  }
  if (ui.audio.paused) ui.audio.play().catch(() => {});
  else ui.audio.pause();
}

function playNext() {
  const tracks = visibleTracks();
  if (!tracks.length) return;
  const index = tracks.findIndex(track => track.id === currentTrackId);
  playTrack(tracks[index + 1] || tracks[0]);
}

function playPrevious() {
  const tracks = visibleTracks();
  if (!tracks.length) return;
  if (ui.audio.currentTime > 3) {
    ui.audio.currentTime = 0;
    return;
  }
  const index = tracks.findIndex(track => track.id === currentTrackId);
  playTrack(tracks[index - 1] || tracks[tracks.length - 1]);
}

function stopPlayer() {
  ui.audio.pause();
  ui.audio.removeAttribute('src');
  ui.audio.load();
  currentTrackId = null;
  ui.player.hidden = true;
  ui.player.classList.remove('playing');
  document.body.classList.remove('has-player');
  document.querySelectorAll('.track.playing').forEach(el => el.classList.remove('playing'));
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}

function updatePlayerUi(track) {
  ui.player.hidden = false;
  document.body.classList.add('has-player');
  ui.playerName.textContent = track.name;
  ui.playerArtist.textContent = track.artist || album.artist || '';
  if (album.cover) {
    ui.playerCover.src = album.cover;
    ui.playerCover.hidden = false;
    ui.playerCoverIcon.hidden = true;
  } else {
    ui.playerCover.hidden = true;
    ui.playerCoverIcon.hidden = false;
  }
  ui.playerProgressFill.style.width = '0%';
  ui.playerCurrent.textContent = '0:00';
  ui.playerTotal.textContent = formatDuration(track.duration);
  document.querySelectorAll('.track.playing').forEach(el => el.classList.remove('playing'));
  ui.tracklist.querySelector(`[data-track-id="${track.id}"]`)?.classList.add('playing');
}

function setMediaSession(track) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.name,
    artist: track.artist || album.artist || '',
    album: album.name,
    artwork: album.cover ? [{ src: album.cover, sizes: '640x640', type: 'image/webp' }] : []
  });
}

function seekFromEvent(event) {
  if (!ui.audio.duration) return;
  const rect = ui.playerProgress.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  ui.audio.currentTime = ratio * ui.audio.duration;
}

function bindPlayer() {
  ui.playPause.addEventListener('click', togglePlay);
  ui.prevTrack.addEventListener('click', playPrevious);
  ui.nextTrack.addEventListener('click', playNext);
  ui.audio.addEventListener('play', () => ui.player.classList.add('playing'));
  ui.audio.addEventListener('pause', () => ui.player.classList.remove('playing'));
  ui.audio.addEventListener('ended', playNext);
  ui.audio.addEventListener('loadedmetadata', () => {
    ui.playerTotal.textContent = formatDuration(ui.audio.duration);
  });
  ui.audio.addEventListener('timeupdate', () => {
    if (seeking || !ui.audio.duration) return;
    const ratio = ui.audio.currentTime / ui.audio.duration;
    ui.playerProgressFill.style.width = `${ratio * 100}%`;
    ui.playerCurrent.textContent = formatDuration(ui.audio.currentTime);
    ui.playerProgress.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  });
  ui.playerProgress.addEventListener('pointerdown', event => {
    seeking = true;
    ui.playerProgress.setPointerCapture(event.pointerId);
    seekFromEvent(event);
  });
  ui.playerProgress.addEventListener('pointermove', event => {
    if (seeking) seekFromEvent(event);
  });
  ui.playerProgress.addEventListener('pointerup', () => { seeking = false; });
  ui.playerProgress.addEventListener('keydown', event => {
    if (!ui.audio.duration) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      ui.audio.currentTime = Math.min(ui.audio.duration, ui.audio.currentTime + 5);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      ui.audio.currentTime = Math.max(0, ui.audio.currentTime - 5);
    }
  });
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => ui.audio.play());
    navigator.mediaSession.setActionHandler('pause', () => ui.audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', playPrevious);
    navigator.mediaSession.setActionHandler('nexttrack', playNext);
  }
}

function exportPng() {
  const data = buildExportData(album, visibleTracks());
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  const light = document.body.classList.contains('light-theme');
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--green').trim() || '#1db954';
  ctx.fillStyle = light ? '#f5f5f3' : '#111412';
  ctx.fillRect(0, 0, 1080, 1080);

  const draw = () => {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 1080, 10);
    ctx.fillStyle = light ? '#0a0a0a' : '#f5f5f3';
    ctx.font = '700 56px "DM Sans", sans-serif';
    ctx.fillText(data.album.name, 80, 140);
    ctx.font = '500 28px "DM Sans", sans-serif';
    ctx.fillStyle = light ? '#666' : '#a7b0a9';
    ctx.fillText(`${data.album.type} · ${data.album.trackCount} ${data.album.trackCount === 1 ? 'faixa' : 'faixas'} · ${formatDuration(data.album.duration)}`, 80, 190);
    ctx.font = '400 30px "DM Sans", sans-serif';
    const max = 12;
    data.tracks.slice(0, max).forEach((track, index) => {
      const y = 280 + index * 58;
      ctx.fillStyle = accent;
      ctx.fillText(String(index + 1).padStart(2, '0'), 80, y);
      ctx.fillStyle = light ? '#0a0a0a' : '#f5f5f3';
      ctx.fillText(track.name.slice(0, 40), 170, y);
      ctx.textAlign = 'right';
      ctx.fillText(track.duration, 1000, y);
      ctx.textAlign = 'left';
    });
    if (data.tracks.length > max) {
      ctx.fillStyle = light ? '#666' : '#a7b0a9';
      ctx.fillText(`+ ${data.tracks.length - max} faixas`, 80, 280 + max * 58);
    }
    ctx.fillStyle = light ? '#999' : '#6b726c';
    ctx.font = '400 24px "DM Sans", sans-serif';
    ctx.fillText('spotifer', 80, 1020);
    canvas.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      downloadBlob(blob, `${slugifyName(album.name)}_tracklist.png`);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  if (album.cover) {
    loadImage(album.cover).then(image => {
      ctx.drawImage(image, 80, 230, 200, 200);
      draw();
    }).catch(draw);
  } else {
    draw();
  }
}

function bindShortcuts() {
  document.addEventListener('keydown', event => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.querySelector('dialog[open]')) return;
    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      } else if (key === 'y') {
        event.preventDefault();
        redo();
      } else if (key === 's') {
        event.preventDefault();
        openExportModal();
      } else if (key === ',') {
        event.preventDefault();
        ui.settings.showModal();
      }
      return;
    }
    if (event.key.toLowerCase() === 'u' && !event.altKey && !busy) {
      ui.musicFiles.click();
    }
  });
}

function notify(message) {
  clearTimeout(toastTimeout);
  element('toastMessage').textContent = message;
  ui.toast.hidden = false;
  toastTimeout = setTimeout(() => { ui.toast.hidden = true; }, 3800);
}
