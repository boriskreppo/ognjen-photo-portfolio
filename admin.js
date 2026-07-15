// ── AUTH ──────────────────────────────────────────────────
// SHA-256 of the admin password (never store plaintext here).
// To change: run  echo -n 'yourpassword' | shasum -a 256  and paste the hash below.
const ADMIN_PW_HASH = 'b3d934cab5ca541af0d9aaf257c7af173fd6a0f4eb751c0c20886b5e78cbe165';

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

(function () {
  if (sessionStorage.getItem('admin_authed') === '1') {
    document.getElementById('login-overlay').style.display = 'none';
  }
  document.getElementById('login-pw').focus();
})();

async function submitLogin() {
  const hash = await sha256(document.getElementById('login-pw').value);
  if (hash === ADMIN_PW_HASH) {
    sessionStorage.setItem('admin_authed', '1');
    document.getElementById('login-overlay').style.display = 'none';
  } else {
    document.getElementById('login-err').style.display = 'block';
    document.getElementById('login-pw').value = '';
    document.getElementById('login-pw').focus();
  }
}

// ── CONSTANTS ─────────────────────────────────────────────
const ALL_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december'];
const YEAR_RANGE = Array.from({ length: 44 }, (_, i) => String(1987 + i)); // 1987-2030
const STORAGE_KEY = 'ognjen_portfolio';

// ── DEFAULT DATA ──────────────────────────────────────────
const DEFAULTS = {
  yearOrder: ['2026', '2025', '2024'],
  monthOrder: { '2026': [], '2025': ['january', 'march', 'april', 'july', 'october', 'november'], '2024': [] },
  meta: {
    '2025/january': { camera: 'Ricoh GRx III', location: 'Guča/Serbia' },
  },
  data: {
    '2026': {},
    '2025': {
      january: [],
      march: [], april: [], july: [], october: [], november: [],
    },
    '2024': {},
  },
};

// ── INDEXEDDB ─────────────────────────────────────────────
const IDB_NAME = 'ognjen_photos';
const IDB_STORE = 'photos';
let db = null;
const srcCache = {}; // photo id → object URL

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = e => e.target.result.createObjectStore(IDB_STORE, { keyPath: 'id' });
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
}
function idbPut(id, blob) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put({ id, blob });
    tx.oncomplete = resolve;
    tx.onerror = e => reject(e.target.error);
  });
}
function idbDelete(ids) {
  if (!ids.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    ids.forEach(id => store.delete(id));
    tx.oncomplete = resolve;
    tx.onerror = e => reject(e.target.error);
  });
}
function idbGetAll() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
}
function dataURLtoBlob(dataURL) {
  const [header, b64] = dataURL.split(',');
  const mime = header.match(/:(.*?);/)[1];
  const bytes = atob(b64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

// ── STATE ─────────────────────────────────────────────────
let yearOrder, monthOrder, meta, data, hiddenMonths, currentYear, currentMonth;
let nextId = 1;
let sortableInstance = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      yearOrder = s.yearOrder;
      monthOrder = s.monthOrder;
      meta = s.meta || {};
      data = s.data;
      hiddenMonths = s.hiddenMonths || {};
      nextId = s.nextId || 1;
      currentYear = s.activeYear || yearOrder[0];
      currentMonth = s.activeMonth || monthOrder[currentYear]?.[0] || null;
      return;
    }
  } catch (e) { /* fall through */ }
  yearOrder = JSON.parse(JSON.stringify(DEFAULTS.yearOrder));
  monthOrder = JSON.parse(JSON.stringify(DEFAULTS.monthOrder));
  meta = JSON.parse(JSON.stringify(DEFAULTS.meta));
  data = JSON.parse(JSON.stringify(DEFAULTS.data));
  hiddenMonths = {};
  nextId = 1;
  currentYear = '2025';
  currentMonth = 'january';
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      yearOrder, monthOrder, meta, data, hiddenMonths, nextId,
      activeYear: currentYear, activeMonth: currentMonth,
    }));
  } catch (e) {
    alert('Storage limit reached — large uploaded images may not persist. Consider using smaller files.');
  }
}

function getPhotos() { return data[currentYear]?.[currentMonth] ?? []; }
function metaKey() { return `${currentYear}/${currentMonth}`; }
function getMeta() {
  const k = metaKey();
  if (!meta[k]) meta[k] = { camera: '', location: '' };
  return meta[k];
}

function markDirty() {
  document.getElementById('btn-save').classList.add('active');
  document.getElementById('save-status').textContent = 'unsaved changes';
}

window.addEventListener('beforeunload', e => {
  if (document.getElementById('btn-save').classList.contains('active')) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// ── CONFIRM DIALOG ────────────────────────────────────────
let _confirmCb = null;
function showConfirm(message, onConfirm) {
  document.getElementById('confirm-message').textContent = message;
  document.getElementById('confirm-overlay').classList.add('open');
  _confirmCb = onConfirm;
}
function closeConfirm() {
  document.getElementById('confirm-overlay').classList.remove('open');
  _confirmCb = null;
}
function executeConfirm() {
  const cb = _confirmCb;
  closeConfirm();
  if (cb) cb();
}

// ── META INPUTS ───────────────────────────────────────────
function syncMetaInputs() {
  const hasMonth = !!currentMonth;
  document.getElementById('gallery-meta').classList.toggle('hidden', !hasMonth);
  if (!hasMonth) return;
  const m = getMeta();
  document.getElementById('meta-camera').value = m.camera || '';
  document.getElementById('meta-location').value = m.location || '';
}

function updateMeta(field, value) {
  getMeta()[field] = value;
  markDirty();
}

// ── SIDEBAR ───────────────────────────────────────────────
function renderSidebar() {
  const nav = document.getElementById('sidebar-nav');
  nav.innerHTML = '';

  yearOrder.forEach(year => {
    const yearItem = document.createElement('div');
    yearItem.className = 'year-item';

    const yearEl = document.createElement('span');
    yearEl.className = 'year-label' + (year === currentYear ? ' active' : '');
    yearEl.textContent = year;
    yearEl.onclick = () => {
      currentYear = year;
      currentMonth = monthOrder[year]?.[0] ?? null;
      renderSidebar();
      renderMain();
    };

    const yearDel = document.createElement('button');
    yearDel.className = 'year-del';
    yearDel.title = `Delete ${year}`;
    yearDel.innerHTML = '<i data-lucide="trash-2" style="width:20px;height:20px;"></i>';
    yearDel.onclick = (e) => { e.stopPropagation(); deleteYear(year); };

    yearItem.appendChild(yearEl);
    yearItem.appendChild(yearDel);
    nav.appendChild(yearItem);

    if (year === currentYear) {
      const ul = document.createElement('ul');
      ul.className = 'month-list';
      (monthOrder[year] || []).forEach(month => {
        const key = `${year}/${month}`;
        const isHidden = !!hiddenMonths[key];

        const li = document.createElement('li');
        li.className = 'month-item';

        const photoCount = (data[year]?.[month] || []).length;
        const nameEl = document.createElement('span');
        nameEl.className = 'month-name'
          + (month === currentMonth ? ' active' : '')
          + (isHidden ? ' is-hidden' : '');
        nameEl.textContent = `${month} (${photoCount})`;
        nameEl.onclick = () => {
          currentMonth = month;
          renderSidebar();
          renderMain();
        };

        const hideBtn = document.createElement('button');
        hideBtn.className = 'month-hide' + (isHidden ? ' is-hidden' : '');
        hideBtn.title = isHidden ? `Show ${month}` : `Hide ${month}`;
        hideBtn.innerHTML = `<i data-lucide="${isHidden ? 'eye' : 'eye-off'}" style="width:18px;height:18px;"></i>`;
        hideBtn.onclick = (e) => { e.stopPropagation(); toggleHideMonth(year, month); };

        const delBtn = document.createElement('button');
        delBtn.className = 'month-del';
        delBtn.title = `Delete ${month}`;
        delBtn.innerHTML = '<i data-lucide="trash-2" style="width:20px;height:20px;"></i>';
        delBtn.onclick = (e) => { e.stopPropagation(); deleteMonth(year, month); };

        li.appendChild(nameEl);
        li.appendChild(hideBtn);
        li.appendChild(delBtn);
        ul.appendChild(li);
      });
      nav.appendChild(ul);
    }
  });

  lucide.createIcons({ attrs: { 'stroke-width': 2 } });
}

// ── MAIN ──────────────────────────────────────────────────
function renderMain() {
  const list = document.getElementById('photo-list');
  const empty = document.getElementById('empty-state');
  const photos = getPhotos();

  document.getElementById('main-title').textContent =
    currentMonth ? `${currentYear} - ${currentMonth}` : currentYear;
  document.getElementById('main-count').textContent =
    currentMonth ? `${photos.length} photo${photos.length !== 1 ? 's' : ''}` : '';

  syncMetaInputs();

  list.innerHTML = '';

  if (!currentMonth || photos.length === 0) {
    empty.classList.add('visible');
    lucide.createIcons({ attrs: { 'stroke-width': 1.5 } });
    return;
  }
  empty.classList.remove('visible');

  photos.forEach((photo, idx) => {
    const isStackTop = photo.stackId && photos[idx - 1]?.stackId !== photo.stackId;
    const isStackBottom = photo.stackId && photos[idx + 1]?.stackId !== photo.stackId;
    const isStacked = !!photo.stackId;
    // can stack: not already stacked, has a next photo, next photo isn't already stacked
    const nextPhoto = photos[idx + 1];
    const canStack = !isStacked && !!nextPhoto && !nextPhoto.stackId;

    const row = document.createElement('div');
    let rowClass = 'photo-row';
    if (isStackTop) rowClass += ' stack-top';
    if (isStackBottom) rowClass += ' stack-bottom';
    row.className = rowClass;
    row.dataset.id = photo.id;

    const stackIcon = isStacked ? 'unlink-2' : 'link-2';
    const stackTitle = isStacked ? 'Unstack' : 'Stack with next';
    const stackClass = isStacked ? 'btn-stack is-stacked' : 'btn-stack';
    const stackDisabled = (!isStacked && !canStack) ? 'disabled' : '';

    row.innerHTML = `
      <div class="drag-handle">
        <i data-lucide="grip-vertical" style="width:20px;height:20px;"></i>
      </div>
      <img class="photo-thumb" src="${srcCache[photo.id] || ''}" alt="${photo.name}" />
      <div class="photo-meta has-scale-field">
        <div class="photo-field">
          <span class="photo-field-label">Image name</span>
          <span class="photo-field-value">${photo.name}</span>
        </div>
        <div class="photo-field">
          <span class="photo-field-label">Date uploaded</span>
          <span class="photo-field-value">${photo.date}</span>
        </div>
        <div class="photo-field" style="align-items: center;">
          <span class="photo-field-label">Size scale</span>
          <div class="photo-scale-control">
            <button type="button" class="photo-scale-btn" onclick="changeScale(${photo.id}, -10)">− 10%</button>
            <div class="photo-scale-info">
              <span class="photo-scale-percent">${photo.scale || 100}%</span>
            </div>
            <button type="button" class="photo-scale-btn" onclick="changeScale(${photo.id}, 10)">+ 10%</button>
          </div>
        </div>
      </div>
      <div class="photo-actions">
        <button class="btn-hide${photo.hidden ? ' is-hidden' : ''}" onclick="toggleHide(${photo.id})">
          ${photo.hidden ? 'Show photo' : 'Hide photo'}
        </button>
        <button class="${stackClass}" onclick="toggleStack(${photo.id})" title="${stackTitle}" ${stackDisabled}>
          <i data-lucide="${stackIcon}" style="width:20px;height:20px;"></i>
        </button>
        <button class="btn-delete" onclick="deletePhoto(${photo.id})">
          <i data-lucide="trash-2" style="width:20px;height:20px;"></i>
        </button>
      </div>
    `;
    list.appendChild(row);
  });

  lucide.createIcons({ attrs: { 'stroke-width': 1.5 } });
  initSortable();
}

function initSortable() {
  if (sortableInstance) { sortableInstance.destroy(); sortableInstance = null; }
  sortableInstance = Sortable.create(document.getElementById('photo-list'), {
    handle: '.drag-handle',
    animation: 150,
    ghostClass: 'sortable-ghost',
    chosenClass: 'sortable-chosen',
    onEnd(evt) {
      const photos = getPhotos();
      const [moved] = photos.splice(evt.oldIndex, 1);
      photos.splice(evt.newIndex, 0, moved);
      markDirty();
    },
  });
}

// ── PHOTO ACTIONS ─────────────────────────────────────────
function changeScale(id, amount) {
  const p = getPhotos().find(p => p.id === id);
  if (!p) return;
  const scale = Math.max(10, Math.min(300, (p.scale || 100) + amount));
  p.scale = scale;
  markDirty();

  const row = document.querySelector(`.photo-row[data-id="${id}"]`);
  const percentEl = row?.querySelector('.photo-scale-percent');
  if (percentEl) percentEl.textContent = `${scale}%`;
}

function toggleHide(id) {
  const p = getPhotos().find(p => p.id === id);
  if (!p) return;
  p.hidden = !p.hidden;
  markDirty();
  renderMain();
}

function deletePhoto(id) {
  const photos = getPhotos();
  const photo = photos.find(p => p.id === id);
  if (!photo) return;
  showConfirm(`Delete "${photo.name}"?`, () => {
    const i = photos.findIndex(p => p.id === id);
    if (i !== -1) photos.splice(i, 1);
    idbDelete([id]);
    if (srcCache[id]) { URL.revokeObjectURL(srcCache[id]); delete srcCache[id]; }
    markDirty();
    renderMain();
  });
}

// ── MONTH DELETE ──────────────────────────────────────────
function deleteMonth(year, month) {
  const count = (data[year]?.[month] || []).length;
  const msg = count > 0
    ? `Delete "${month} ${year}"? This will also remove ${count} photo${count !== 1 ? 's' : ''}.`
    : `Delete "${month} ${year}"?`;

  showConfirm(msg, () => {
    const ids = (data[year]?.[month] || []).map(p => p.id);
    monthOrder[year] = (monthOrder[year] || []).filter(m => m !== month);
    if (data[year]) delete data[year][month];
    delete meta[`${year}/${month}`];
    idbDelete(ids);
    ids.forEach(id => { if (srcCache[id]) { URL.revokeObjectURL(srcCache[id]); delete srcCache[id]; } });

    if (currentYear === year && currentMonth === month) {
      currentMonth = monthOrder[year]?.[0] ?? null;
      if (!currentMonth) {
        for (const y of yearOrder) {
          if (monthOrder[y]?.length) { currentYear = y; currentMonth = monthOrder[y][0]; break; }
        }
      }
    }

    markDirty();
    renderSidebar();
    renderMain();
  });
}

// ── MONTH HIDE ────────────────────────────────────────────
function toggleHideMonth(year, month) {
  const key = `${year}/${month}`;
  if (hiddenMonths[key]) {
    delete hiddenMonths[key];
  } else {
    hiddenMonths[key] = true;
  }
  markDirty();
  renderSidebar();
}

// ── YEAR DELETE ───────────────────────────────────────────
function deleteYear(year) {
  const months = monthOrder[year] || [];
  const photoCount = months.reduce((n, m) => n + (data[year]?.[m]?.length || 0), 0);
  const msg = photoCount > 0
    ? `Delete ${year}? This will remove ${months.length} gallery${months.length !== 1 ? 's' : ''} and ${photoCount} photo${photoCount !== 1 ? 's' : ''}.`
    : months.length > 0
      ? `Delete ${year}? This will remove ${months.length} empty gallery${months.length !== 1 ? 's' : ''}.`
      : `Delete ${year}?`;

  showConfirm(msg, () => {
    const ids = months.flatMap(m => (data[year]?.[m] || []).map(p => p.id));
    yearOrder = yearOrder.filter(y => y !== year);
    delete monthOrder[year];
    delete data[year];
    Object.keys(meta).forEach(k => { if (k.startsWith(`${year}/`)) delete meta[k]; });
    idbDelete(ids);
    ids.forEach(id => { if (srcCache[id]) { URL.revokeObjectURL(srcCache[id]); delete srcCache[id]; } });

    if (currentYear === year) {
      currentYear = yearOrder[0] ?? null;
      currentMonth = currentYear ? (monthOrder[currentYear]?.[0] ?? null) : null;
    }

    markDirty();
    renderSidebar();
    renderMain();
  });
}

// ── SAVE ──────────────────────────────────────────────────
function saveChanges() {
  persist();
  document.getElementById('btn-save').classList.remove('active');
  const btn = document.getElementById('btn-save');
  btn.textContent = 'Saved ✓';
  document.getElementById('save-status').textContent = '';
  setTimeout(() => { btn.textContent = 'Save changes'; }, 1400);
}

// ── UPLOAD ────────────────────────────────────────────────
function openUpload() { document.getElementById('upload-overlay').classList.add('open'); }
function closeUpload() {
  document.getElementById('upload-overlay').classList.remove('open');
  document.getElementById('file-input').value = '';
}

async function handleFiles(files) {
  if (!files.length) return;
  const today = new Date();
  const dateStr = `${String(today.getDate()).padStart(2, '0')}.${String(today.getMonth() + 1).padStart(2, '0')}.${today.getFullYear()}.`;
  const photos = getPhotos();
  const fileArr = Array.from(files);
  const total = fileArr.length;

  const progressEl = document.getElementById('upload-progress');
  const fillEl = document.getElementById('upload-progress-fill');
  const labelEl = document.getElementById('upload-progress-label');
  const cancelBtn = document.getElementById('upload-cancel-btn');
  const errorEl = document.getElementById('upload-error');
  errorEl.classList.remove('visible');
  progressEl.style.display = 'flex';
  fillEl.style.width = '0%';
  labelEl.textContent = `0 / ${total}`;
  cancelBtn.disabled = true;

  let failed = 0;
  const failReasons = [];
  for (let i = 0; i < total; i++) {
    try {
      const { blob, w, h } = await readFile(fileArr[i]);
      if (!blob) throw new Error('encode failed');
      const id = nextId++;
      await idbPut(id, blob);
      srcCache[id] = URL.createObjectURL(blob);
      photos.push({ id, name: fileArr[i].name, date: dateStr, hidden: false, w, h });
      markDirty();
    } catch (e) {
      failed++;
      if (!failReasons.includes(e.message)) failReasons.push(e.message);
    }
    fillEl.style.width = `${Math.round(((i + 1) / total) * 100)}%`;
    labelEl.textContent = `${i + 1} / ${total}`;
  }

  progressEl.style.display = 'none';
  cancelBtn.disabled = false;
  if (failed) {
    errorEl.textContent = `${failed} file${failed !== 1 ? 's' : ''} failed — ${failReasons.join('; ')}`;
    errorEl.classList.add('visible');
  } else {
    closeUpload();
  }
  renderMain();
}

const MAX_DIMENSION = 2000;
const WEBP_QUALITY = 0.85;

function readFile(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const ow = img.naturalWidth;
        const oh = img.naturalHeight;
        const scale = Math.min(1, MAX_DIMENSION / Math.max(ow, oh));
        const w = Math.round(ow * scale);
        const h = Math.round(oh * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.toBlob(blob => resolve({ blob, w, h }), 'image/webp', WEBP_QUALITY);
      };
      img.onerror = () => resolve({ blob: file, w: null, h: null });
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

const dropZone = document.getElementById('drop-zone');
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  handleFiles(e.dataTransfer.files);
});

// ── CUSTOM SELECT ENGINE ──────────────────────────────────
const _csValues = {};   // id → selected value string

function buildCustomSelect(id, options, defaultValue) {
  const container = document.getElementById(id);
  const valueEl = container.querySelector('.custom-select-value');
  const trigger = container.querySelector('.custom-select-trigger');
  const dropdown = container.querySelector('.custom-select-dropdown');

  _csValues[id] = defaultValue || '';

  // populate options
  dropdown.innerHTML = '';
  options.forEach(({ value, label }) => {
    const opt = document.createElement('div');
    opt.className = 'custom-select-option' + (value === defaultValue ? ' is-selected' : '');
    opt.textContent = label;
    opt.onclick = e => {
      e.stopPropagation();
      _csValues[id] = value;
      valueEl.textContent = label;
      container.classList.remove('is-placeholder', 'open');
      dropdown.querySelectorAll('.custom-select-option')
        .forEach(o => o.classList.remove('is-selected'));
      opt.classList.add('is-selected');
      document.getElementById('nm-error').classList.remove('visible');
    };
    dropdown.appendChild(opt);
  });

  // set initial display
  if (defaultValue) {
    const match = options.find(o => o.value === defaultValue);
    if (match) {
      valueEl.textContent = match.label;
      container.classList.remove('is-placeholder');
    }
  } else {
    container.classList.add('is-placeholder');
  }

  // toggle open — position dropdown via fixed coords to escape any overflow clipping
  trigger.onclick = e => {
    e.stopPropagation();
    const wasOpen = container.classList.contains('open');
    closeAllCustomSelects();
    if (!wasOpen) {
      const rect = trigger.getBoundingClientRect();
      dropdown.style.top = rect.bottom + 'px';
      dropdown.style.left = rect.left + 'px';
      dropdown.style.width = rect.width + 'px';
      container.classList.add('open');
    }
  };
}

function closeAllCustomSelects() {
  document.querySelectorAll('.custom-select.open').forEach(el => el.classList.remove('open'));
}

document.addEventListener('click', closeAllCustomSelects);

// ── NEW MONTH MODAL ───────────────────────────────────────
function openNewMonth() {
  buildCustomSelect('nm-year-cs',
    YEAR_RANGE.map(y => ({ value: y, label: y })),
    currentYear || YEAR_RANGE[5]
  );
  buildCustomSelect('nm-month-cs',
    ALL_MONTHS.map(m => ({ value: m, label: m })),
    ''
  );
  document.getElementById('nm-error').classList.remove('visible');
  document.getElementById('nm-overlay').classList.add('open');
}

function closeNewMonth() {
  closeAllCustomSelects();
  document.getElementById('nm-overlay').classList.remove('open');
}

function confirmNewMonth() {
  const year = _csValues['nm-year-cs'] || '';
  const month = _csValues['nm-month-cs'] || '';
  const err = document.getElementById('nm-error');

  if (!year || !month) {
    err.textContent = 'Please select both year and month.';
    err.classList.add('visible');
    return;
  }
  if (monthOrder[year]?.includes(month)) {
    err.textContent = `${month} ${year} already exists.`;
    err.classList.add('visible');
    return;
  }

  if (!yearOrder.includes(year)) {
    yearOrder.unshift(year);
    monthOrder[year] = [];
    data[year] = {};
  }
  monthOrder[year].push(month);
  if (!data[year]) data[year] = {};
  data[year][month] = [];

  currentYear = year;
  currentMonth = month;

  markDirty();
  closeNewMonth();
  renderSidebar();
  renderMain();
}

// ── STACK ─────────────────────────────────────────────────
function generateStackId() {
  return 'stack-' + Math.random().toString(36).slice(2, 8);
}

function toggleStack(id) {
  const photos = getPhotos();
  const idx = photos.findIndex(p => p.id === id);
  if (idx === -1) return;

  const photo = photos[idx];

  if (photo.stackId) {
    // unstack: clear stackId from both photos in the pair
    const sid = photo.stackId;
    photos.forEach(p => { if (p.stackId === sid) p.stackId = null; });
  } else {
    // stack with next photo — enforce max 2 per pair
    const next = photos[idx + 1];
    if (!next || next.stackId) return;
    const sid = generateStackId();
    photo.stackId = sid;
    next.stackId = sid;
  }

  markDirty();
  renderMain();
}

// ── INIT ──────────────────────────────────────────────────
async function initApp() {
  db = await openDB();
  loadState();

  // migrate any legacy base64/localhost src values → IDB blobs
  let migrated = false;
  for (const yearData of Object.values(data)) {
    for (const photos of Object.values(yearData)) {
      if (!Array.isArray(photos)) continue;
      // remove localhost demo photos (they never had valid blobs)
      const bad = photos.filter(p => p.src?.startsWith('http://localhost'));
      bad.forEach(p => photos.splice(photos.indexOf(p), 1));
      if (bad.length) migrated = true;
      // convert remaining base64 srcs to IDB blobs
      for (const photo of photos) {
        if (photo.src?.startsWith('data:')) {
          try {
            const blob = dataURLtoBlob(photo.src);
            await idbPut(photo.id, blob);
            srcCache[photo.id] = URL.createObjectURL(blob);
          } catch (e) { /* skip if conversion fails */ }
          delete photo.src;
          migrated = true;
        }
      }
    }
  }

  // ensure nextId is above any existing photo id
  let maxId = 0;
  Object.values(data).forEach(yd => Object.values(yd).forEach(photos => {
    if (Array.isArray(photos)) photos.forEach(p => { if (p.id > maxId) maxId = p.id; });
  }));
  if (maxId >= nextId) nextId = maxId + 1;

  if (migrated) persist();

  // populate srcCache from IDB for photos not yet cached
  const entries = await idbGetAll();
  entries.forEach(({ id, blob }) => {
    if (!srcCache[id]) srcCache[id] = URL.createObjectURL(blob);
  });

  renderSidebar();
  renderMain();
  lucide.createIcons({ attrs: { 'stroke-width': 1.5 } });
}

initApp().catch(err => console.error('Admin init failed:', err));
