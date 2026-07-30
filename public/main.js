document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U' || e.key === 's' || e.key === 'S')) e.preventDefault();
  if (e.key === 'F12') e.preventDefault();
});

const gallery = document.querySelector('.gallery');
const monthsEl = document.querySelector('.months');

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

// ── Desktop: click-and-drag scroll (gallery + months nav) ──
function makeDragScrollable(el, onDrag) {
  let isDragging = false, startX = 0, startScroll = 0, moved = false;

  el.addEventListener('mousedown', e => {
    if (window.innerWidth <= 768) return;
    isDragging = true;
    moved = false;
    startX = e.pageX;
    startScroll = el.scrollLeft;
    el.classList.add('dragging');
  });

  window.addEventListener('mousemove', e => {
    if (!isDragging) return;
    const dx = e.pageX - startX;
    if (Math.abs(dx) > 3) moved = true;
    const next = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, startScroll - dx));
    el.scrollLeft = next;
    if (onDrag) onDrag(next);
  });

  window.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    el.classList.remove('dragging');
  });

  // a real drag shouldn't also fire a click on whatever's under the cursor
  el.addEventListener('click', e => {
    if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
  }, true);

  el.addEventListener('dragstart', e => e.preventDefault());
}

makeDragScrollable(gallery, next => { targetX = next; });
makeDragScrollable(monthsEl);

// ── CMS SYNC ──────────────────────────────────────────────
// Reads from the /api/manifest endpoint (server-side JSON file),
// which admin.html writes to via PUT. If data exists the nav and
// gallery are rebuilt dynamically; if not, the hardcoded HTML
// above is used as-is.
(async function initCMS() {
  let portfolio;
  try {
    const res = await fetch('/api/manifest', { cache: 'no-store' });
    if (!res.ok) return;
    portfolio = await res.json();
  } catch (e) { return; }

  const { yearOrder, monthOrder, meta, data, hiddenMonths = {}, highlight = null } = portfolio;
  if (!yearOrder || !yearOrder.length || !data) return;

  // visible months = not hidden AND has at least one non-hidden photo
  function visibleMonths(year) {
    return (monthOrder[year] || []).filter(month => {
      if (hiddenMonths[`${year}/${month}`]) return false;
      return (data[year]?.[month] || []).some(p => !p.hidden);
    });
  }
  // visible years = have at least one visible month
  const visibleYears = yearOrder.filter(y => visibleMonths(y).length > 0);
  if (!visibleYears.length) return;

  // admin-picked default gallery, if still valid and visible
  const highlightValid = (highlight && visibleYears.includes(highlight.year) && visibleMonths(highlight.year).includes(highlight.month))
    ? highlight : null;

  // deep link from URL (?year=2025&month=march) takes priority over the default
  const urlParams = new URLSearchParams(window.location.search);
  const urlYear = urlParams.get('year');
  const urlMonth = urlParams.get('month');

  let selYear = (visibleYears.includes(urlYear) ? urlYear : null) ?? highlightValid?.year ?? visibleYears[0];
  let selMonth = (visibleMonths(selYear).includes(urlMonth) ? urlMonth : null)
    ?? (selYear === highlightValid?.year ? highlightValid.month : null)
    ?? visibleMonths(selYear)[0] ?? null;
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
    if (metas[0]) metas[0].querySelector('span:last-child').textContent = m.camera || 'Ricoh GR IIIx';
    if (metas[1]) metas[1].querySelector('span:last-child').textContent = m.location || '';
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

    monthsEl.innerHTML = '';
    const allMonths = visibleMonths(selYear);
    const LIMIT = 6;
    // mobile already scrolls horizontally, so there's no need to truncate
    const showAll = monthsExpanded || allMonths.length <= LIMIT || window.innerWidth <= 768;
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
    if (lenis) lenis.scrollTo(0, { immediate: true });
    else window.scrollTo(0, 0);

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
          img.src = p.url || '';
          img.alt = '';
          img.draggable = false;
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
        img.src = photo.url || '';
        img.alt = '';
        img.draggable = false;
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

  // re-check the mobile month-truncation cutoff if the viewport crosses it
  let wasMobile = window.innerWidth <= 768;
  window.addEventListener('resize', () => {
    const isMobile = window.innerWidth <= 768;
    if (isMobile !== wasMobile) { wasMobile = isMobile; renderNav(); }
  });
})();
