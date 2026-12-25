(() => {
  const TOOL_ID = 'newline';
  const PREVIEW_LIMIT = 50000;
  const enc = new TextEncoder();

  function analyzeText(text) {
    let crlf = 0;
    let lf = 0;
    let cr = 0;
    let tab = 0;
    let bom = 0;
    let zwsp = 0;

    if (text.startsWith('\uFEFF')) bom = 1;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      if (ch === 0x0d) {
        if (i + 1 < text.length && text.charCodeAt(i + 1) === 0x0a) {
          crlf++;
          i++;
        } else {
          cr++;
        }
      } else if (ch === 0x0a) {
        lf++;
      } else if (ch === 0x09) {
        tab++;
      } else if (
        ch === 0x200b ||
        ch === 0x200c ||
        ch === 0x200d ||
        ch === 0x2060 ||
        (ch === 0xfeff && i > 0)
      ) {
        zwsp++;
      }
    }

    const totalBreaks = crlf + lf + cr;
    const lines = text.length === 0 ? 0 : totalBreaks + 1;
    const bytes = enc.encode(text).length;
    const kinds = (crlf > 0 ? 1 : 0) + (lf > 0 ? 1 : 0) + (cr > 0 ? 1 : 0);
    let modeLabel = '无换行';
    if (kinds > 1) modeLabel = '混合换行';
    else if (crlf > 0) modeLabel = 'CRLF (Windows)';
    else if (lf > 0) modeLabel = 'LF (Linux/macOS)';
    else if (cr > 0) modeLabel = 'CR (旧 Mac)';

    return { crlf, lf, cr, tab, bom, zwsp, lines, bytes, kinds, modeLabel };
  }

  function convertLineEndings(text, target) {
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (target === 'CRLF') return normalized.replace(/\n/g, '\r\n');
    if (target === 'CR') return normalized.replace(/\n/g, '\r');
    return normalized;
  }

  function stripInvisible(text) {
    return text.replace(/[\uFEFF\u200B-\u200D\u2060]/g, '');
  }

  function trimTrailingSpaces(text) {
    return text.replace(/[ \t]+(?=\r?\n|\r|$)/g, '');
  }

  function buildPreviewHtml(text, showLineNumbers, escapeHtml) {
    if (!text) {
      return '<div style="color: var(--text-muted);">输入文本或拖入文件后，此处将逐字符高亮不可见控制符（CRLF / LF / CR / TAB / BOM / 零宽字符）。</div>';
    }
    const truncated = text.length > PREVIEW_LIMIT;
    const slice = truncated ? text.slice(0, PREVIEW_LIMIT) : text;

    let linesHtml = '';
    let lineBuf = '';
    let lineNum = 1;

    const flushLine = () => {
      if (showLineNumbers) {
        linesHtml += `<div class="nl-line"><span class="nl-ln">${lineNum}</span><span class="nl-code">${lineBuf}</span></div>`;
      } else {
        linesHtml += `<div class="nl-line"><span class="nl-code">${lineBuf}</span></div>`;
      }
      lineBuf = '';
      lineNum++;
    };

    for (let i = 0; i < slice.length; i++) {
      const ch = slice[i];
      const code = slice.charCodeAt(i);
      if (code === 0x0d) {
        if (i + 1 < slice.length && slice.charCodeAt(i + 1) === 0x0a) {
          lineBuf += '<span class="nl-tok nl-crlf">CRLF</span>';
          i++;
          flushLine();
        } else {
          lineBuf += '<span class="nl-tok nl-cr">CR</span>';
          flushLine();
        }
      } else if (code === 0x0a) {
        lineBuf += '<span class="nl-tok nl-lf">LF</span>';
        flushLine();
      } else if (code === 0x09) {
        lineBuf += '<span class="nl-tok nl-tab">TAB</span>';
      } else if (code === 0xfeff && i === 0) {
        lineBuf += '<span class="nl-tok nl-bom">BOM</span>';
      } else if (code === 0x200b || code === 0x200c || code === 0x200d || code === 0x2060 || code === 0xfeff) {
        lineBuf += `<span class="nl-tok nl-zwsp" title="U+${code.toString(16).toUpperCase().padStart(4, '0')}">ZWSP</span>`;
      } else {
        lineBuf += escapeHtml(ch);
      }
    }
    if (lineBuf || lineNum === 1) flushLine();

    if (truncated) {
      linesHtml += `<div class="nl-trunc-note">提示：内容较长，预览区仅展示前 ${PREVIEW_LIMIT.toLocaleString()} 个字符；统计结果与转换/复制/下载均作用于完整内容。</div>`;
    }
    return linesHtml;
  }

  function mount() {
    const app = document.getElementById('tool-app');
    if (!app) return;
    const T = window.CastleTools;

    // Authoritative raw text kept in JS memory because HTML <textarea> normalizes \r\n and \r to \n.
    let currentText = '';
    let currentFileName = 'converted.txt';

    app.innerHTML = `
      <div class="tool-dropzone tool-dropzone-compact" id="nl-dropzone" role="button" tabindex="0" aria-label="点击或拖拽文本文件到此处检测换行符">
        <input type="file" id="nl-file-input" hidden>
        <strong>点击或拖入本地文件检测（保留原始 CRLF / CR / BOM 字节）</strong>
        <span id="nl-file-info">支持 .sh / .txt / .md / .csv / .py / .js 等文本文件</span>
      </div>

      <div class="tool-field" style="margin-top: 0.95rem;">
        <div class="tool-field-head">
          <label class="tool-label" for="nl-input">文本输入（可直接粘贴编辑）</label>
          <span class="tool-hint" id="nl-mode-badge">当前模式：无换行</span>
        </div>
        <textarea id="nl-input" class="tool-textarea" placeholder="在此输入或粘贴文本，或通过上方拖入本地文件以精确检测 CRLF / LF / CR / BOM…"></textarea>
      </div>

      <div class="tool-toolbar">
        <button type="button" class="tool-btn tool-btn-primary" id="nl-to-lf">全部转为 LF (\\n)</button>
        <button type="button" class="tool-btn" id="nl-to-crlf">全部转为 CRLF (\\r\\n)</button>
        <button type="button" class="tool-btn" id="nl-to-cr">全部转为 CR (\\r)</button>
        <button type="button" class="tool-btn" id="nl-strip-inv">清除 BOM 与零宽字符</button>
        <button type="button" class="tool-btn" id="nl-trim-end">去除行尾空格</button>
        <div class="tool-toolbar-spacer"></div>
        <button type="button" class="tool-btn tool-btn-ghost" id="nl-sample">填入混合示例</button>
        <button type="button" class="tool-btn tool-btn-ghost" id="nl-clear">清空</button>
      </div>

      <div class="tool-stat-grid" id="nl-stats"></div>
      <div class="tool-status" id="nl-status" hidden></div>

      <div class="tool-field" style="margin-top: 0.95rem;">
        <div class="tool-field-head">
          <span class="tool-label">不可见字符可视化预览</span>
          <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
            <label class="tool-checkbox">
              <input type="checkbox" id="nl-show-ln" checked>
              <span>显示行号</span>
            </label>
            <button type="button" class="tool-btn tool-btn-sm" id="nl-copy">复制结果</button>
            <button type="button" class="tool-btn tool-btn-sm tool-btn-primary" id="nl-download">下载文件</button>
          </div>
        </div>
        <div class="nl-legend">
          <span>图例：</span>
          <span class="nl-tok nl-crlf">CRLF</span>
          <span class="nl-tok nl-lf">LF</span>
          <span class="nl-tok nl-cr">CR</span>
          <span class="nl-tok nl-tab">TAB</span>
          <span class="nl-tok nl-bom">BOM</span>
          <span class="nl-tok nl-zwsp">ZWSP</span>
        </div>
        <div class="nl-preview-box" id="nl-preview"></div>
      </div>
    `;

    const textarea = document.getElementById('nl-input');
    const modeBadge = document.getElementById('nl-mode-badge');
    const fileInfo = document.getElementById('nl-file-info');
    const statsEl = document.getElementById('nl-stats');
    const statusEl = document.getElementById('nl-status');
    const previewEl = document.getElementById('nl-preview');
    const showLnCheck = document.getElementById('nl-show-ln');

    function render() {
      const stats = analyzeText(currentText);
      modeBadge.textContent = `当前模式：${stats.modeLabel}`;

      const cards = [
        { label: 'CRLF (\\r\\n)', val: stats.crlf, alert: stats.kinds > 1 && stats.crlf > 0 },
        { label: 'LF (\\n)', val: stats.lf, alert: stats.kinds > 1 && stats.lf > 0 },
        { label: 'CR (\\r)', val: stats.cr, alert: stats.cr > 0 },
        { label: 'Tab (\\t)', val: stats.tab, alert: false },
        { label: 'UTF-8 BOM', val: stats.bom, alert: stats.bom > 0 },
        { label: '零宽字符', val: stats.zwsp, alert: stats.zwsp > 0 },
        { label: '总行数', val: stats.lines, alert: false },
        { label: 'UTF-8 字节', val: stats.bytes, alert: false }
      ];
      statsEl.innerHTML = cards
        .map(c => `
          <div class="tool-stat-card${c.alert ? ' is-alert' : ''}">
            <span class="tool-stat-label">${c.label}</span>
            <span class="tool-stat-val">${c.val.toLocaleString()}</span>
          </div>
        `)
        .join('');

      if (stats.kinds > 1) {
        statusEl.className = 'tool-status is-warn';
        statusEl.textContent = '检测到混合换行符！跨平台脚本（如 Shell）或 Git 提交前建议统一为 LF (\\n)。';
        statusEl.removeAttribute('hidden');
      } else if (stats.bom > 0 || stats.zwsp > 0) {
        statusEl.className = 'tool-status is-warn';
        statusEl.textContent = `检测到隐藏字符（BOM: ${stats.bom}，零宽字符: ${stats.zwsp}），可能导致 Shell 报 "cannot execute" 或配置解析失败。`;
        statusEl.removeAttribute('hidden');
      } else {
        statusEl.setAttribute('hidden', '');
      }

      previewEl.innerHTML = buildPreviewHtml(currentText, showLnCheck.checked, T.escapeHtml);
    }

    function applyText(nextText, notice, syncTextarea = false) {
      currentText = nextText;
      if (syncTextarea) {
        textarea.value = nextText;
      }
      render();
      if (notice) T.toast(notice, 'ok');
    }

    textarea.addEventListener('input', () => {
      currentText = textarea.value;
      render();
    });

    showLnCheck.addEventListener('change', render);

    document.getElementById('nl-to-lf').addEventListener('click', () => {
      applyText(convertLineEndings(currentText, 'LF'), '已统一转换为 LF (\\n)', true);
      T.track(TOOL_ID, 'to_lf');
    });

    document.getElementById('nl-to-crlf').addEventListener('click', () => {
      // Do not rewrite textarea.value so browser doesn't silently normalize \r\n back to \n
      applyText(convertLineEndings(currentText, 'CRLF'), '已转换为 CRLF (\\r\\n)（复制与下载保留 \\r\\n 字节）', false);
      T.track(TOOL_ID, 'to_crlf');
    });

    document.getElementById('nl-to-cr').addEventListener('click', () => {
      applyText(convertLineEndings(currentText, 'CR'), '已转换为 CR (\\r)（复制与下载保留 \\r 字节）', false);
      T.track(TOOL_ID, 'to_cr');
    });

    document.getElementById('nl-strip-inv').addEventListener('click', () => {
      const cleaned = stripInvisible(currentText);
      const removed = currentText.length - cleaned.length;
      applyText(cleaned, removed > 0 ? `已清除 ${removed} 个 BOM / 零宽字符` : '未检测到 BOM 或零宽字符', false);
      T.track(TOOL_ID, 'strip_invisible');
    });

    document.getElementById('nl-trim-end').addEventListener('click', () => {
      applyText(trimTrailingSpaces(currentText), '已去除行尾多余空格与 Tab', false);
      T.track(TOOL_ID, 'trim_end');
    });

    document.getElementById('nl-sample').addEventListener('click', () => {
      const sample = '\uFEFF#!/usr/bin/env bash\r\n\techo "hello\u200B world"   \nprintf "ok"\r# end';
      currentFileName = 'sample.sh';
      fileInfo.textContent = '已载入混合示例（包含 BOM / CRLF / LF / CR / TAB / 零宽字符）';
      applyText(sample, '已填入混合示例', true);
    });

    document.getElementById('nl-clear').addEventListener('click', () => {
      currentFileName = 'converted.txt';
      fileInfo.textContent = '支持 .sh / .txt / .md / .csv / .py / .js 等文本文件';
      applyText('', '', true);
    });

    document.getElementById('nl-copy').addEventListener('click', e => {
      T.copy(currentText, e.currentTarget);
      T.track(TOOL_ID, 'copy');
    });

    document.getElementById('nl-download').addEventListener('click', () => {
      if (!currentText) {
        T.toast('没有可下载的内容', 'err');
        return;
      }
      // Encode exact JS string to UTF-8 bytes so \r\n / \r are preserved verbatim.
      T.download(currentFileName, enc.encode(currentText), 'application/octet-stream');
      T.toast(`已下载 ${currentFileName}`, 'ok');
      T.track(TOOL_ID, 'download');
    });

    T.bindDropzone(
      document.getElementById('nl-dropzone'),
      document.getElementById('nl-file-input'),
      async file => {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
          const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
          const raw = (hasBom ? '\uFEFF' : '') + decoder.decode(hasBom ? bytes.slice(3) : bytes);
          currentFileName = file.name || 'converted.txt';
          fileInfo.textContent = `已加载：${file.name}（${T.formatBytes(file.size)}${hasBom ? '，含 UTF-8 BOM' : ''}）`;
          // Populate textarea for editing convenience, keep exact bytes in currentText.
          textarea.value = raw;
          currentText = raw;
          render();
          T.toast(`已读取 ${file.name}`, 'ok');
          T.track(TOOL_ID, 'load_file');
        } catch (err) {
          T.toast(`读取文件失败：${err.message}`, 'err');
        }
      }
    );

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
