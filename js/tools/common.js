(() => {
  let toastEl = null;
  let toastTimer = null;
  const trackLast = Object.create(null);

  function ensureToast() {
    if (toastEl) return toastEl;
    toastEl = document.createElement('div');
    toastEl.className = 'tool-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
    return toastEl;
  }

  function toast(message, type = 'info') {
    const el = ensureToast();
    el.textContent = message;
    el.className = 'tool-toast is-show' + (type === 'ok' ? ' is-ok' : type === 'err' ? ' is-err' : '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-show');
    }, 2000);
  }

  async function copy(text, btn) {
    if (!text && text !== '') return false;
    const str = String(text);
    if (!str) {
      toast('没有可复制的内容', 'err');
      return false;
    }
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(str);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = str;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      toast('已复制到剪贴板', 'ok');
      if (btn) {
        if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
        btn.textContent = '已复制';
        btn.classList.add('is-copied');
        clearTimeout(btn._copyTimer);
        btn._copyTimer = setTimeout(() => {
          btn.textContent = btn.dataset.origText;
          btn.classList.remove('is-copied');
        }, 1600);
      }
    } else {
      toast('复制失败，请手动选中复制', 'err');
    }
    return ok;
  }

  function download(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = content instanceof Uint8Array
      ? new Blob([content], { type: mime })
      : new Blob([String(content)], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(2)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function bindDropzone(dropEl, inputEl, onFile) {
    if (!dropEl || !inputEl) return;
    dropEl.addEventListener('click', e => {
      if (e.target === inputEl) return;
      inputEl.click();
    });
    dropEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        inputEl.click();
      }
    });
    inputEl.addEventListener('change', () => {
      const file = inputEl.files && inputEl.files[0];
      if (file) onFile(file);
      inputEl.value = '';
    });
    ['dragenter', 'dragover'].forEach(evt => {
      dropEl.addEventListener(evt, e => {
        e.preventDefault();
        e.stopPropagation();
        dropEl.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(evt => {
      dropEl.addEventListener(evt, e => {
        e.preventDefault();
        e.stopPropagation();
        dropEl.classList.remove('is-dragover');
      });
    });
    dropEl.addEventListener('drop', e => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) onFile(file);
    });
  }

  function track(toolId, action) {
    if (typeof window.gtag !== 'function') return;
    const key = `${toolId}:${action}`;
    const now = Date.now();
    if (trackLast[key] && now - trackLast[key] < 5000) return;
    trackLast[key] = now;
    try {
      window.gtag('event', 'tool_use', { tool_id: toolId, action });
    } catch {
      // ignore analytics errors
    }
  }

  function initToolsIndex() {
    const grid = document.getElementById('tools-grid');
    if (!grid) return;
    const cards = Array.from(grid.querySelectorAll('.tool-card'));
    const pills = Array.from(document.querySelectorAll('.tools-cat-pill[data-cat]'));
    const searchInput = document.getElementById('tools-filter-input');
    const emptyEl = document.getElementById('tools-empty');

    let activeCat = 'all';
    let query = '';

    const applyFilter = () => {
      let visible = 0;
      cards.forEach(card => {
        const matchCat = activeCat === 'all' || card.dataset.cat === activeCat;
        const matchQ = !query || (card.dataset.search || '').includes(query);
        const show = matchCat && matchQ;
        if (show) {
          card.removeAttribute('hidden');
          visible++;
        } else {
          card.setAttribute('hidden', '');
        }
      });
      if (emptyEl) {
        if (visible === 0) emptyEl.removeAttribute('hidden');
        else emptyEl.setAttribute('hidden', '');
      }
    };

    pills.forEach(pill => {
      pill.addEventListener('click', () => {
        activeCat = pill.dataset.cat || 'all';
        pills.forEach(p => {
          const active = p === pill;
          p.classList.toggle('is-active', active);
          p.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        applyFilter();
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', e => {
        query = String(e.target.value || '').trim().toLowerCase();
        applyFilter();
      });
    }
  }

  window.CastleTools = {
    copy,
    download,
    toast,
    escapeHtml,
    formatBytes,
    bindDropzone,
    track
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initToolsIndex);
  } else {
    initToolsIndex();
  }
})();
