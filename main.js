document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U' || e.key === 's' || e.key === 'S')) e.preventDefault();
  if (e.key === 'F12') e.preventDefault();
});

const gallery = document.querySelector('.gallery');

// ── Mobile: Lenis smooth vertical scroll ──────────────
let lenis = null;

function initLenis() {
  if (lenis) { lenis.destroy(); lenis = null; }
  if (window.innerWidth <= 768) {
    lenis = new Lenis({ duration: 1.2 });
  }
}

function raf(time) {
  if (lenis) lenis.raf(time);
  requestAnimationFrame(raf);
}

initLenis();
requestAnimationFrame(raf);
window.addEventListener('resize', initLenis);

// ── Desktop: smooth horizontal gallery scroll (lerp) ──
let targetX      = 0;
let scrollTicking = false;

function stepScroll() {
  const diff = targetX - gallery.scrollLeft;
  if (Math.abs(diff) < 0.5) {
    gallery.scrollLeft = targetX;
    scrollTicking = false;
    return;
  }
  gallery.scrollLeft += diff * 0.09;
  requestAnimationFrame(stepScroll);
}

gallery.addEventListener('wheel', e => {
  if (window.innerWidth <= 768) return;
  const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (!delta) return;
  e.preventDefault();
  targetX = Math.max(0,
    Math.min(gallery.scrollWidth - gallery.clientWidth, targetX + delta));
  if (!scrollTicking) { scrollTicking = true; requestAnimationFrame(stepScroll); }
}, { passive: false });

// ── CMS SYNC ──────────────────────────────────────────────
// Reads from the same localStorage key admin.html writes to.
// If data exists the nav and gallery are rebuilt dynamically;
// if not, the hardcoded HTML above is used as-is.
(async function initCMS() {
  const STORAGE_KEY = 'ognjen_portfolio';
  let raw;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { return; }
  if (!raw) return;

  let portfolio;
  try { portfolio = JSON.parse(raw); } catch (e) { return; }

  const { yearOrder, monthOrder, meta, data, hiddenMonths = {}, activeYear, activeMonth } = portfolio;
  if (!yearOrder || !data) return;

  // load photo blobs from IndexedDB
  const srcMap = {};
  try {
    const idb = await new Promise((res, rej) => {
      const r = indexedDB.open('ognjen_photos', 1);
      r.onsuccess = e => res(e.target.result);
      r.onerror = e => rej(e.target.error);
      r.onupgradeneeded = e => e.target.result.createObjectStore('photos', { keyPath: 'id' });
    });
    const entries = await new Promise((res, rej) => {
      const tx = idb.transaction('photos', 'readonly');
      const r = tx.objectStore('photos').getAll();
      r.onsuccess = e => res(e.target.result);
      r.onerror = e => rej(e.target.error);
    });
    entries.forEach(({ id, blob }) => { srcMap[id] = URL.createObjectURL(blob); });
  } catch (e) { /* IDB unavailable — photos won't display */ }

  // visible months = not hidden AND has at least one non-hidden photo
  function visibleMonths(year) {
    return (monthOrder[year] || []).filter(month => {
      if (hiddenMonths[`${year}/${month}`]) return false;
      return (data[year]?.[month] || []).some(p => !p.hidden);
    });
  }
  // visible years = have at least one visible month
  const visibleYears = yearOrder.filter(y => visibleMonths(y).length > 0);

  // deep link from URL (?year=2025&month=march) takes priority over saved admin state
  const urlParams = new URLSearchParams(window.location.search);
  const urlYear = urlParams.get('year');
  const urlMonth = urlParams.get('month');

  let selYear = (visibleYears.includes(urlYear) ? urlYear : null)
    ?? (visibleYears.includes(activeYear) ? activeYear : visibleYears[0]) ?? null;
  let selMonth = (visibleMonths(selYear).includes(urlMonth) ? urlMonth : null)
    ?? (visibleMonths(selYear).includes(activeMonth) ? activeMonth : visibleMonths(selYear)[0]) ?? null;
  let monthsExpanded = false;

  // keep the URL in sync with the selected year/month so it can be shared/bookmarked
  function updateURL() {
    const url = new URL(window.location.href);
    if (selYear) url.searchParams.set('year', selYear); else url.searchParams.delete('year');
    if (selMonth) url.searchParams.set('month', selMonth); else url.searchParams.delete('month');
    history.replaceState(null, '', url);
  }

  // ── footer ──
  function renderFooter() {
    const m = meta?.[`${selYear}/${selMonth}`] || {};
    const metas = document.querySelectorAll('footer .meta');
    if (metas[0]) metas[0].querySelector('span:last-child').textContent = m.camera || 'Ricoh GRx III';
    if (metas[1]) metas[1].querySelector('span:last-child').textContent = m.location || 'Guča/Serbia';
  }

  // ── nav ──
  function renderNav() {
    const yearsEl = document.querySelector('.years');
    yearsEl.innerHTML = '';
    [...visibleYears].sort((a, b) => a - b).forEach(year => {
      const span = document.createElement('span');
      span.textContent = year;
      if (year !== selYear) span.classList.add('muted');
      span.style.cursor = 'pointer';
      span.addEventListener('click', () => {
        selYear = year;
        selMonth = visibleMonths(year)[0] || null;
        monthsExpanded = false;
        updateURL();
        renderNav();
        renderGallery();
        renderFooter();
      });
      yearsEl.appendChild(span);
    });

    const monthsEl = document.querySelector('.months');
    monthsEl.innerHTML = '';
    const allMonths = visibleMonths(selYear);
    const LIMIT = 6;
    const showAll = monthsExpanded || allMonths.length <= LIMIT;
    const toShow = showAll ? allMonths : allMonths.slice(0, LIMIT);

    toShow.forEach(month => {
      const li = document.createElement('li');
      li.textContent = month.charAt(0).toUpperCase() + month.slice(1);
      if (month === selMonth) li.classList.add('active');
      li.addEventListener('click', () => {
        selMonth = month;
        updateURL();
        renderNav();
        renderGallery();
        renderFooter();
      });
      monthsEl.appendChild(li);
    });

    if (!showAll) {
      const more = document.createElement('li');
      more.textContent = '+';
      more.addEventListener('click', () => {
        monthsExpanded = true;
        renderNav();
      });
      monthsEl.appendChild(more);
    }
  }

  // ── gallery ──
  function renderGallery() {
    targetX = 0;
    gallery.scrollLeft = 0;

    const photos = selMonth
      ? (data[selYear]?.[selMonth] || []).filter(p => !p.hidden)
      : [];

    while (gallery.firstChild) gallery.removeChild(gallery.firstChild);

    // width/height attrs (not inline style) let the browser reserve the
    // correct aspect ratio before the image loads, without cropping it
    function sizeImg(img, p) {
      if (p.w && p.h) { img.width = p.w; img.height = p.h; }
    }
    // pair/item width is driven by --photo-scale, set from the admin's
    // per-photo size scale (defaults to 100 = no override)
    function applyScale(el, scale) {
      if (scale && scale !== 100) el.style.setProperty('--photo-scale', scale / 100);
    }

    let i = 0;
    while (i < photos.length) {
      const photo = photos[i];
      const next = photos[i + 1];

      // two consecutive photos sharing the same stackId → render as a pair
      if (photo.stackId && next?.stackId === photo.stackId) {
        const pair = document.createElement('div');
        pair.className = 'gallery-pair';
        applyScale(pair, photo.scale);

        [photo, next].forEach(p => {
          const item = document.createElement('div');
          item.className = 'gallery-item';
          const img = document.createElement('img');
          img.src = srcMap[p.id] || '';
          img.alt = '';
          sizeImg(img, p);
          item.appendChild(img);
          pair.appendChild(item);
        });

        gallery.appendChild(pair);
        i += 2;
      } else {
        const item = document.createElement('div');
        item.className = 'gallery-item';
        applyScale(item, photo.scale);
        const img = document.createElement('img');
        img.src = srcMap[photo.id] || '';
        img.alt = '';
        sizeImg(img, photo);
        item.appendChild(img);
        gallery.appendChild(item);
        i++;
      }
    }
  }

  updateURL();
  renderNav();
  renderGallery();
  renderFooter();
  targetX = 0;
  initLenis();
})();
