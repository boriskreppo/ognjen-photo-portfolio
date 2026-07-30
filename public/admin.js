// ── AUTH ──────────────────────────────────────────────────
// Password is checked server-side (see /api/auth) — nothing
// secret lives in this file.
document.getElementById('login-pw').focus();

async function submitLogin() {
  const pw = document.getElementById('login-pw').value;
  const res = await fetch('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: pw }),
  });
  if (res.ok) {
    document.getElementById('login-overlay').style.display = 'none';
    document.getElementById('login-err').style.display = 'none';
    initApp();
  } else {
    document.getElementById('login-err').style.display = 'block';
    document.getElementById('login-pw').value = '';
    document.getElementById('login-pw').focus();
  }
}

// wraps fetch — re-shows the login overlay if the session expired mid-use
async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  if (res.status === 401) {
    document.getElementById('login-overlay').style.display = 'flex';
    throw new Error('Unauthorized');
  }
  return res;
}

// ── CONSTANTS ─────────────────────────────────────────────
const ALL_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december'];
const YEAR_RANGE = Array.from({ length: 44 }, (_, i) => String(1987 + i)); // 1987-2030

// ── STATE ─────────────────────────────────────────────────
let yearOrder = [], monthOrder = {}, meta = {}, data = {}, hiddenMonths = {};
let highlight = null; // { year, month } — the gallery shown by default when the site loads
let currentYear = null, currentMonth = null;
let deletedUrls = [];  // photo URLs queued for server deletion until Save
let sortableInstance = null;

async function loadState() {
  try {
    const res = await fetch('/api/manifest', { cache: 'no-store' });
    if (res.ok) {
      const s = await res.json();
      yearOrder = s.yearOrder || [];
      monthOrder = s.monthOrder || {};
      meta = s.meta || {};
      data = s.data || {};
      hiddenMonths = s.hiddenMonths || {};
      highlight = s.highlight || null;
    }
  } catch (e) { /* start empty */ }
  currentYear = yearOrder[0] ?? null;
  currentMonth = currentYear ? (monthOrder[currentYear]?.[0] ?? null) : null;
}

function getPhotos() { return data[currentYear]?.[currentMonth] ?? []; }
function metaKey() { return `${currentYear}/${currentMonth}`; }
function getMeta() {
  const k = metaKey();
  if (!meta[k]) meta[k] = { camera: 'Ricoh GR IIIx', location: '' };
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
function showConfirm(message, onConfirm, confirmLabel = 'Delete') {
  document.getElementById('confirm-message').textContent = message;
  document.getElementById('confirm-btn').textContent = confirmLabel;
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

        const isHighlighted = highlight?.year === year && highlight?.month === month;
        const highlightBtn = document.createElement('button');
        highlightBtn.className = 'month-highlight' + (isHighlighted ? ' is-highlighted' : '');
        highlightBtn.title = isHighlighted ? `Unset as default gallery` : `Show ${month} by default when the site loads`;
        highlightBtn.innerHTML = `<i data-lucide="star" style="width:18px;height:18px;"></i>`;
        highlightBtn.onclick = (e) => { e.stopPropagation(); toggleHighlightMonth(year, month); };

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
        li.appendChild(highlightBtn);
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
    currentMonth ? `${currentYear} - ${currentMonth}` : (currentYear || '—');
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
      <img class="photo-thumb" src="${photo.url || ''}" alt="${photo.name}" />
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
            <button type="button" class="photo-scale-btn" onclick="changeScale('${photo.id}', -10)">− 10%</button>
            <div class="photo-scale-info">
              <span class="photo-scale-percent">${photo.scale || 100}%</span>
            </div>
            <button type="button" class="photo-scale-btn" onclick="changeScale('${photo.id}', 10)">+ 10%</button>
          </div>
        </div>
      </div>
      <div class="photo-actions">
        <button class="btn-hide${photo.hidden ? ' is-hidden' : ''}" onclick="toggleHide('${photo.id}')">
          ${photo.hidden ? 'Show photo' : 'Hide photo'}
        </button>
        <button class="${stackClass}" onclick="toggleStack('${photo.id}')" title="${stackTitle}" ${stackDisabled}>
          <i data-lucide="${stackIcon}" style="width:20px;height:20px;"></i>
        </button>
        <button class="btn-delete" onclick="deletePhoto('${photo.id}')">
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
    if (photo.url) deletedUrls.push(photo.url);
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
    const urls = (data[year]?.[month] || []).map(p => p.url).filter(Boolean);
    deletedUrls.push(...urls);
    monthOrder[year] = (monthOrder[year] || []).filter(m => m !== month);
    if (data[year]) delete data[year][month];
    delete meta[`${year}/${month}`];
    if (highlight?.year === year && highlight?.month === month) highlight = null;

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

// ── MONTH HIGHLIGHT (default gallery on site load) ───────
function toggleHighlightMonth(year, month) {
  const isHighlighted = highlight?.year === year && highlight?.month === month;
  highlight = isHighlighted ? null : { year, month };
  markDirty();
  renderSidebar();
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
    const urls = months.flatMap(m => (data[year]?.[m] || []).map(p => p.url).filter(Boolean));
    deletedUrls.push(...urls);
    yearOrder = yearOrder.filter(y => y !== year);
    delete monthOrder[year];
    delete data[year];
    Object.keys(meta).forEach(k => { if (k.startsWith(`${year}/`)) delete meta[k]; });
    if (highlight?.year === year) highlight = null;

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
async function saveChanges() {
  const btn = document.getElementById('btn-save');
  btn.textContent = 'Saving…';
  try {
    if (deletedUrls.length) {
      await api('/api/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: deletedUrls }),
      });
      deletedUrls = [];
    }
    const res = await api('/api/manifest', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yearOrder, monthOrder, meta, data, hiddenMonths, highlight }),
    });
    if (!res.ok) throw new Error('Save failed');
    btn.classList.remove('active');
    btn.textContent = 'Saved ✓';
    document.getElementById('save-status').textContent = '';
    setTimeout(() => { btn.textContent = 'Save changes'; }, 1400);
  } catch (e) {
    btn.textContent = 'Save changes';
    document.getElementById('save-status').textContent = 'save failed — try again';
  }
}

// ── BACKUPS / RESTORE ─────────────────────────────────────
async function openBackups() {
  const list = document.getElementById('backups-list');
  list.innerHTML = '<p class="backups-empty">Loading…</p>';
  document.getElementById('backups-overlay').classList.add('open');
  try {
    const res = await api('/api/manifest?backups=1');
    const backups = await res.json();
    renderBackups(backups);
  } catch (e) {
    list.innerHTML = '<p class="backups-empty">Failed to load backups.</p>';
  }
}

function closeBackups() {
  document.getElementById('backups-overlay').classList.remove('open');
}

function renderBackups(backups) {
  const list = document.getElementById('backups-list');
  list.innerHTML = '';
  if (!backups.length) {
    list.innerHTML = '<p class="backups-empty">No backups yet — they\'re created automatically every time you save.</p>';
    return;
  }
  backups.forEach(b => {
    const label = new Date(b.uploadedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

    const row = document.createElement('div');
    row.className = 'backup-row';

    const dateEl = document.createElement('span');
    dateEl.className = 'backup-date';
    dateEl.textContent = label;

    const btn = document.createElement('button');
    btn.className = 'btn btn-ghost';
    btn.textContent = 'Restore';
    btn.onclick = () => restoreBackup(b.url, label);

    row.appendChild(dateEl);
    row.appendChild(btn);
    list.appendChild(row);
  });
}

function restoreBackup(url, label) {
  showConfirm(
    `Restore backup from ${label}? This overwrites the current gallery — any unsaved changes will be lost.`,
    async () => {
      try {
        await api('/api/manifest', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restoreUrl: url }),
        });
        deletedUrls = [];
        await loadState();
        renderSidebar();
        renderMain();
        document.getElementById('btn-save').classList.remove('active');
        document.getElementById('save-status').textContent = '';
        closeBackups();
      } catch (e) {
        alert('Restore failed — try again.');
      }
    },
    'Restore'
  );
}

// ── UPLOAD ────────────────────────────────────────────────
function openUpload() {
  if (!currentMonth) { alert('Create or select a gallery (year/month) first.'); return; }
  document.getElementById('upload-overlay').classList.add('open');
}
function closeUpload() {
  document.getElementById('upload-overlay').classList.remove('open');
  document.getElementById('file-input').value = '';
}

async function handleFiles(files) {
  if (!files.length || !currentMonth) return;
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
      const qs = `year=${encodeURIComponent(currentYear)}&month=${encodeURIComponent(currentMonth)}&name=${encodeURIComponent(fileArr[i].name)}`;
      const res = await api(`/api/upload?${qs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: blob,
      });
      if (!res.ok) {
        let msg = `server error ${res.status}`;
        try { const j = await res.json(); if (j.error) msg = `${res.status}: ${j.error}`; } catch {}
        throw new Error(msg);
      }
      const { id, url } = await res.json();
      photos.push({ id, url, name: fileArr[i].name, date: dateStr, hidden: false, w, h, scale: 100 });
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
      img.onerror = () => resolve({ blob: null, w: null, h: null });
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
  const insertAt = ALL_MONTHS.indexOf(month);
  const pos = monthOrder[year].findIndex(m => ALL_MONTHS.indexOf(m) > insertAt);
  if (pos === -1) monthOrder[year].push(month);
  else monthOrder[year].splice(pos, 0, month);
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
  await loadState();
  renderSidebar();
  renderMain();
  lucide.createIcons({ attrs: { 'stroke-width': 1.5 } });
}

(async function boot() {
  const res = await fetch('/api/auth').then(r => r.json()).catch(() => ({ authed: false }));
  if (res.authed) {
    document.getElementById('login-overlay').style.display = 'none';
    initApp();
  } else {
    document.getElementById('login-pw').focus();
  }
})();
