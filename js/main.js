(() => {
  const cfg = window.CASTLE_CONFIG || {};

  // 1. Dark / Light Theme Toggle + Giscus Theme Sync
  const syncGiscusTheme = theme => {
    const iframe = document.querySelector('iframe.giscus-frame');
    if (!iframe) return;
    const giscusTheme = theme === 'dark' ? (cfg.giscusDark || 'dark_dimmed') : (cfg.giscusLight || 'light');
    iframe.contentWindow.postMessage(
      { giscus: { setConfig: { theme: giscusTheme } } },
      'https://giscus.app'
    );
  };

  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('castle-theme', next);
      const meta = document.getElementById('meta-theme-color');
      if (meta) meta.setAttribute('content', next === 'dark' ? '#08080a' : '#f2f3f5');
      syncGiscusTheme(next);
    });
  }

  window.addEventListener('message', e => {
    if (e.origin !== 'https://giscus.app') return;
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    syncGiscusTheme(current);
  });

  // 2. Mobile Navigation Toggle
  const mobileBtn = document.getElementById('mobile-menu-btn');
  const mobileNav = document.getElementById('mobile-nav');
  if (mobileBtn && mobileNav) {
    mobileBtn.addEventListener('click', () => {
      const isHidden = mobileNav.hasAttribute('hidden');
      if (isHidden) {
        mobileNav.removeAttribute('hidden');
        mobileBtn.setAttribute('aria-expanded', 'true');
      } else {
        mobileNav.setAttribute('hidden', '');
        mobileBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // 3. Back to Top
  const backToTop = document.getElementById('back-to-top');
  if (backToTop) {
    backToTop.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // 4. Homepage Instant Left-Rail Tag Filtering & Top Tab Sorting
  const feedList = document.getElementById('feed-list');
  if (feedList) {
    const railItems = Array.from(document.querySelectorAll('.rail-item[data-filter-tag]'));
    const tabBtns = Array.from(document.querySelectorAll('.feed-tab[data-sort]'));
    const rows = Array.from(feedList.querySelectorAll('.feed-row'));
    const filterStatus = document.getElementById('feed-filter-status');
    const feedEmpty = document.getElementById('feed-empty');

    let activeTag = 'all';
    let activeSort = 'latest';

    const applyFeedState = () => {
      const sorted = rows.slice().sort((a, b) => {
        if (activeSort === 'updated') {
          return Number(b.dataset.updated || 0) - Number(a.dataset.updated || 0);
        }
        if (activeSort === 'words') {
          return Number(b.dataset.words || 0) - Number(a.dataset.words || 0);
        }
        return Number(b.dataset.date || 0) - Number(a.dataset.date || 0);
      });

      let visibleCount = 0;
      sorted.forEach(row => {
        const rowTags = (row.dataset.tags || '').split(',').filter(Boolean);
        const match = activeTag === 'all' || rowTags.includes(activeTag);
        if (match) {
          row.removeAttribute('hidden');
          visibleCount++;
        } else {
          row.setAttribute('hidden', '');
        }
        feedList.appendChild(row);
      });

      if (feedEmpty) {
        if (visibleCount === 0) feedEmpty.removeAttribute('hidden');
        else feedEmpty.setAttribute('hidden', '');
      }

      if (filterStatus) {
        if (activeTag === 'all') {
          filterStatus.setAttribute('hidden', '');
          filterStatus.textContent = '';
        } else {
          filterStatus.textContent = `#${activeTag} · ${visibleCount} 篇`;
          filterStatus.removeAttribute('hidden');
        }
      }
    };

    railItems.forEach(item => {
      item.addEventListener('click', e => {
        e.preventDefault();
        activeTag = item.dataset.filterTag || 'all';
        railItems.forEach(el => el.classList.toggle('is-active', el === item));
        applyFeedState();
      });
    });

    tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        activeSort = btn.dataset.sort || 'latest';
        tabBtns.forEach(el => {
          const isAct = el === btn;
          el.classList.toggle('is-active', isAct);
          el.setAttribute('aria-selected', isAct ? 'true' : 'false');
        });
        applyFeedState();
      });
    });
  }

  // 5. Reading Progress Bar & TOC Active Scrollspy
  const progressBar = document.getElementById('reading-progress');
  const tocLinks = Array.from(document.querySelectorAll('#toc-body a'));
  const headings = tocLinks
    .map(link => {
      const href = link.getAttribute('href');
      if (!href || !href.startsWith('#')) return null;
      const id = decodeURIComponent(href.slice(1));
      const el = document.getElementById(id);
      return el ? { link, el } : null;
    })
    .filter(Boolean);

  const onScroll = () => {
    if (progressBar) {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
      progressBar.style.width = `${pct}%`;
    }

    if (headings.length) {
      const offset = 100;
      let active = headings[0];
      for (const item of headings) {
        if (item.el.getBoundingClientRect().top <= offset) {
          active = item;
        } else {
          break;
        }
      }
      headings.forEach(item => item.link.classList.toggle('is-active', item === active));
    }
  };

  if (progressBar || headings.length) {
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // 6. Enhance Code Blocks (Header + Language + Copy Button)
  document.querySelectorAll('.prose figure.highlight').forEach(figure => {
    const classes = Array.from(figure.classList).filter(c => c !== 'highlight');
    const lang = classes[0] || 'code';

    const toolbar = document.createElement('div');
    toolbar.className = 'code-toolbar';
    toolbar.innerHTML = `
      <span class="code-lang">
        <span class="code-dots"><span></span><span></span><span></span></span>
        <span>${lang}</span>
      </span>
      <button type="button" class="code-copy-btn">复制</button>
    `;

    const copyBtn = toolbar.querySelector('.code-copy-btn');
    copyBtn.addEventListener('click', async () => {
      const codeEl = figure.querySelector('td.code pre') || figure.querySelector('pre');
      if (!codeEl) return;
      const lines = Array.from(codeEl.querySelectorAll('.line'));
      const text = lines.length ? lines.map(l => l.textContent).join('\n') : codeEl.textContent;
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = '已复制';
        copyBtn.classList.add('is-copied');
        setTimeout(() => {
          copyBtn.textContent = '复制';
          copyBtn.classList.remove('is-copied');
        }, 1800);
      } catch {
        copyBtn.textContent = '失败';
      }
    });

    const table = figure.querySelector('table');
    if (table) {
      const wrap = document.createElement('div');
      wrap.className = 'code-scroll';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    }
    figure.insertBefore(toolbar, figure.firstChild);
  });

  // 7. Local Search Modal (Ctrl+K / Cmd+K / /)
  const searchModal = document.getElementById('search-modal');
  const searchTrigger = document.getElementById('search-trigger');
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');
  const searchClose = document.getElementById('search-close');

  let searchData = null;
  let selectedIdx = -1;

  const escapeHtml = s =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const highlightText = (text, query) => {
    const safe = escapeHtml(text);
    if (!query) return safe;
    const escapedQ = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(`(${escapedQ})`, 'gi'), '<mark>$1</mark>');
  };

  const loadSearchData = async () => {
    if (searchData) return searchData;
    try {
      const res = await fetch(cfg.searchUrl || '/search.json');
      if (!res.ok) throw new Error('fetch failed');
      searchData = await res.json();
    } catch {
      searchData = [];
    }
    return searchData;
  };

  const openSearch = async () => {
    if (!searchModal) return;
    searchModal.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
    }
    await loadSearchData();
    if (searchInput && searchInput.value.trim()) {
      renderSearch(searchInput.value.trim());
    }
  };

  const closeSearch = () => {
    if (!searchModal) return;
    searchModal.setAttribute('hidden', '');
    document.body.style.overflow = '';
  };

  const renderSearch = query => {
    if (!searchResults) return;
    selectedIdx = -1;
    if (!query) {
      searchResults.innerHTML = '<div class="search-hint">输入关键词开始搜索，支持方向键选择、回车跳转</div>';
      return;
    }
    const q = query.toLowerCase();
    const matches = (searchData || [])
      .map(item => {
        const inTitle = item.title.toLowerCase().includes(q);
        const inTags = (item.tags || []).some(t => t.toLowerCase().includes(q));
        const inDesc = (item.description || '').toLowerCase().includes(q);
        const contentIdx = (item.content || '').toLowerCase().indexOf(q);
        if (!inTitle && !inTags && !inDesc && contentIdx === -1) return null;

        let snippet = item.description || '';
        if (contentIdx !== -1) {
          const start = Math.max(0, contentIdx - 32);
          const end = Math.min(item.content.length, contentIdx + query.length + 68);
          snippet = (start > 0 ? '...' : '') + item.content.slice(start, end) + (end < item.content.length ? '...' : '');
        }
        const score = (inTitle ? 10 : 0) + (inTags ? 5 : 0) + (inDesc ? 3 : 0) + (contentIdx !== -1 ? 1 : 0);
        return { item, snippet, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);

    if (!matches.length) {
      searchResults.innerHTML = `<div class="search-empty">未找到与「${escapeHtml(query)}」相关的文章</div>`;
      return;
    }

    searchResults.innerHTML = matches
      .map(({ item, snippet }, idx) => {
        const tagsStr = (item.tags || []).map(t => `#${t}`).join(' ');
        return `
          <a class="search-item${idx === 0 ? ' is-selected' : ''}" href="${item.url}">
            <div class="search-item-title">${highlightText(item.title, query)}</div>
            <div class="search-item-meta">${escapeHtml(item.date)}${tagsStr ? ' · ' + highlightText(tagsStr, query) : ''}</div>
            ${snippet ? `<div class="search-item-snippet">${highlightText(snippet, query)}</div>` : ''}
          </a>
        `;
      })
      .join('');
    selectedIdx = 0;
  };

  if (searchTrigger) searchTrigger.addEventListener('click', openSearch);
  if (searchClose) searchClose.addEventListener('click', closeSearch);
  if (searchModal) {
    searchModal.addEventListener('click', e => {
      if (e.target === searchModal) closeSearch();
    });
  }
  if (searchInput) {
    searchInput.addEventListener('input', e => renderSearch(e.target.value.trim()));
    searchInput.addEventListener('keydown', e => {
      const items = Array.from(searchResults.querySelectorAll('.search-item'));
      if (!items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIdx = (selectedIdx + 1) % items.length;
        items.forEach((el, i) => el.classList.toggle('is-selected', i === selectedIdx));
        items[selectedIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIdx = (selectedIdx - 1 + items.length) % items.length;
        items.forEach((el, i) => el.classList.toggle('is-selected', i === selectedIdx));
        items[selectedIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && selectedIdx >= 0 && items[selectedIdx]) {
        e.preventDefault();
        window.location.href = items[selectedIdx].getAttribute('href');
      }
    });
  }

  document.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable);

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchModal && searchModal.hasAttribute('hidden')) openSearch();
      else closeSearch();
    } else if (e.key === '/' && !isTyping && searchModal && searchModal.hasAttribute('hidden')) {
      e.preventDefault();
      openSearch();
    } else if (e.key === 'Escape') {
      if (searchModal && !searchModal.hasAttribute('hidden')) closeSearch();
    }
  });

  // 8. Image Lightbox
  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lightbox-img');
  const lbCaption = document.getElementById('lightbox-caption');
  const lbCounter = document.getElementById('lightbox-counter');
  const lbClose = document.getElementById('lightbox-close');
  const lbPrev = document.getElementById('lightbox-prev');
  const lbNext = document.getElementById('lightbox-next');

  const proseImgs = Array.from(document.querySelectorAll('.prose img'));
  let currentImgIdx = 0;

  const showLightboxAt = idx => {
    if (!lightbox || !proseImgs.length) return;
    currentImgIdx = (idx + proseImgs.length) % proseImgs.length;
    const target = proseImgs[currentImgIdx];
    lbImg.src = target.currentSrc || target.src;
    lbImg.alt = target.alt || '';
    lbCaption.textContent = target.alt || '';
    lbCaption.style.display = target.alt ? 'block' : 'none';
    const multi = proseImgs.length > 1;
    if (lbPrev) lbPrev.style.display = multi ? 'inline-flex' : 'none';
    if (lbNext) lbNext.style.display = multi ? 'inline-flex' : 'none';
    if (lbCounter) lbCounter.textContent = multi ? `${currentImgIdx + 1} / ${proseImgs.length}` : '';
    lightbox.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';
  };

  const closeLightbox = () => {
    if (!lightbox) return;
    lightbox.setAttribute('hidden', '');
    document.body.style.overflow = '';
  };

  if (lightbox && proseImgs.length) {
    proseImgs.forEach((img, idx) => {
      img.addEventListener('click', () => showLightboxAt(idx));
    });
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    if (lbPrev) lbPrev.addEventListener('click', () => showLightboxAt(currentImgIdx - 1));
    if (lbNext) lbNext.addEventListener('click', () => showLightboxAt(currentImgIdx + 1));
    lightbox.addEventListener('click', e => {
      if (e.target === lightbox) closeLightbox();
    });
    document.addEventListener('keydown', e => {
      if (lightbox.hasAttribute('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') showLightboxAt(currentImgIdx - 1);
      else if (e.key === 'ArrowRight') showLightboxAt(currentImgIdx + 1);
    });
  }

  // 9. Per-Article & Site Total View Counter (Vercount: POST on current page, GET on list items)
  if (cfg.viewsEnable) {
    const endpoint = cfg.viewsEndpoint || 'https://events.vercount.one/api/v2/log';
    const isLocalHost =
      /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(window.location.hostname) ||
      window.location.protocol === 'file:';

    const formatCount = n => Number(n).toLocaleString('en-US');

    const fetchVercount = (url, increment) => {
      const req = increment
        ? fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
          })
        : fetch(`${endpoint}?url=${encodeURIComponent(url)}`);

      return req
        .then(r => (r.ok ? r.json() : null))
        .then(json => (json && json.data ? json.data : null))
        .catch(() => null);
    };

    const hitEl = document.querySelector('[data-view-hit-url]');
    const sitePvEl = document.getElementById('site-pv-count');
    const siteWrapEl = document.getElementById('site-views-wrap');
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const currentUrl =
      (hitEl && hitEl.dataset.viewHitUrl) ||
      (canonicalEl && canonicalEl.href) ||
      window.location.href;

    const applySiteTotals = data => {
      if (!data || !sitePvEl || typeof data.site_pv !== 'number') return;
      sitePvEl.textContent = formatCount(data.site_pv);
      if (siteWrapEl) {
        siteWrapEl.title = `全站累计访问量（独立访客 ${formatCount(data.site_uv || 0)}）`;
      }
    };

    fetchVercount(currentUrl, !isLocalHost).then(data => {
      if (!data) return;
      if (hitEl && typeof data.page_pv === 'number') {
        hitEl.textContent = formatCount(data.page_pv);
      }
      applySiteTotals(data);
    });

    // List pages (home / tag / category): read-only GET without incrementing
    const listEls = Array.from(document.querySelectorAll('[data-view-url]'));
    if (listEls.length) {
      const byUrl = new Map();
      listEls.forEach(el => {
        const u = el.dataset.viewUrl;
        if (!u) return;
        if (!byUrl.has(u)) byUrl.set(u, []);
        byUrl.get(u).push(el);
      });

      byUrl.forEach((els, url) => {
        fetchVercount(url, false).then(data => {
          if (!data) return;
          if (typeof data.page_pv === 'number') {
            els.forEach(el => {
              el.textContent = formatCount(data.page_pv);
            });
          }
          if (sitePvEl && sitePvEl.textContent === '--') {
            applySiteTotals(data);
          }
        });
      });
    }
  }
})();
