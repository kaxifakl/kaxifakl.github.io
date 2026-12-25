(() => {
  const TOOL_ID = 'hash';
  const MAX_WARN_BYTES = 200 * 1024 * 1024;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // RFC 1321 pure-JS MD5 operating on Uint8Array
  function md5Bytes(input) {
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) {
      K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
    }
    const S = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    ];

    const len = input.length;
    const bitLen = len * 8;
    const paddedLen = (((len + 8) >>> 6) + 1) << 6;
    const buf = new Uint8Array(paddedLen);
    buf.set(input);
    buf[len] = 0x80;

    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, bitLen >>> 0, true);
    view.setUint32(paddedLen - 4, Math.floor(len / 0x20000000) >>> 0, true);

    let a0 = 0x67452301;
    let b0 = 0xefcdab89;
    let c0 = 0x98badcfe;
    let d0 = 0x10325476;
    const M = new Uint32Array(16);

    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) {
        M[i] = view.getUint32(offset + i * 4, true);
      }
      let A = a0;
      let B = b0;
      let C = c0;
      let D = d0;

      for (let i = 0; i < 64; i++) {
        let F;
        let g;
        if (i < 16) {
          F = (B & C) | (~B & D);
          g = i;
        } else if (i < 32) {
          F = (D & B) | (~D & C);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          F = B ^ C ^ D;
          g = (3 * i + 5) % 16;
        } else {
          F = C ^ (B | ~D);
          g = (7 * i) % 16;
        }
        F = (F + A + K[i] + M[g]) >>> 0;
        A = D;
        D = C;
        C = B;
        const shift = S[i];
        B = (B + ((F << shift) | (F >>> (32 - shift)))) >>> 0;
      }

      a0 = (a0 + A) >>> 0;
      b0 = (b0 + B) >>> 0;
      c0 = (c0 + C) >>> 0;
      d0 = (d0 + D) >>> 0;
    }

    const out = new Uint8Array(16);
    const outView = new DataView(out.buffer);
    outView.setUint32(0, a0, true);
    outView.setUint32(4, b0, true);
    outView.setUint32(8, c0, true);
    outView.setUint32(12, d0, true);
    return toHex(out);
  }

  function toHex(bytes) {
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  async function digestHex(algo, uint8Array) {
    if (algo === 'MD5') return md5Bytes(uint8Array);
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('当前环境不支持 Web Crypto API（需 HTTPS 或 localhost）');
    }
    const buf = await window.crypto.subtle.digest(algo, uint8Array);
    return toHex(new Uint8Array(buf));
  }

  async function hmacHex(algo, keyStr, msgStr) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('当前环境不支持 Web Crypto API（需 HTTPS 或 localhost）');
    }
    const key = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(keyStr),
      { name: 'HMAC', hash: algo },
      false,
      ['sign']
    );
    const sig = await window.crypto.subtle.sign('HMAC', key, enc.encode(msgStr));
    return toHex(new Uint8Array(sig));
  }

  // UTF-8 safe Base64 helpers
  function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const clean = b64.replace(/\s+/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function encodeCodec(mode, text) {
    switch (mode) {
      case 'base64':
        return bytesToBase64(enc.encode(text));
      case 'base64url':
        return bytesToBase64(enc.encode(text)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      case 'url':
        return encodeURIComponent(text);
      case 'unicode':
        return Array.from(text)
          .map(ch => {
            const cp = ch.codePointAt(0);
            if (cp < 128) return ch;
            if (cp <= 0xffff) return '\\u' + cp.toString(16).padStart(4, '0');
            return '\\u{' + cp.toString(16) + '}';
          })
          .join('');
      case 'html':
        return text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      default:
        return text;
    }
  }

  function decodeCodec(mode, text) {
    switch (mode) {
      case 'base64':
        return dec.decode(base64ToBytes(text));
      case 'base64url': {
        let s = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
        while (s.length % 4) s += '=';
        return dec.decode(base64ToBytes(s));
      }
      case 'url':
        return decodeURIComponent(text);
      case 'unicode':
        return text
          .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
          .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      case 'html': {
        const ta = document.createElement('textarea');
        ta.innerHTML = text;
        return ta.value;
      }
      default:
        return text;
    }
  }

  function mount() {
    const app = document.getElementById('tool-app');
    if (!app) return;
    const T = window.CastleTools;

    app.innerHTML = `
      <div class="tool-tabs" role="tablist">
        <button type="button" class="tool-tab is-active" role="tab" aria-selected="true" data-tab="text">文本哈希</button>
        <button type="button" class="tool-tab" role="tab" aria-selected="false" data-tab="file">文件哈希校验</button>
        <button type="button" class="tool-tab" role="tab" aria-selected="false" data-tab="codec">常用编解码</button>
      </div>

      <!-- Tab 1: Text Hash -->
      <div class="tool-panel" data-panel="text">
        <div class="tool-field">
          <div class="tool-field-head">
            <label class="tool-label" for="hash-text-input">输入文本（实时计算）</label>
            <span class="tool-hint" id="hash-text-bytes">0 字节</span>
          </div>
          <textarea id="hash-text-input" class="tool-textarea" placeholder="输入或粘贴需要计算哈希的字符串，支持中文与多行文本…"></textarea>
        </div>

        <div class="tool-toolbar">
          <button type="button" class="tool-btn" id="hash-sample-btn">填入示例</button>
          <button type="button" class="tool-btn tool-btn-ghost" id="hash-clear-btn">清空</button>
          <label class="tool-checkbox">
            <input type="checkbox" id="hash-upper">
            <span>大写输出</span>
          </label>
          <div class="tool-toolbar-spacer"></div>
          <input type="text" id="hash-hmac-key" class="tool-input" style="max-width: 260px;" placeholder="可选：HMAC 密钥">
        </div>

        <div id="hash-text-status" class="tool-status" hidden></div>
        <div id="hash-text-results" class="tool-result-list"></div>
      </div>

      <!-- Tab 2: File Hash -->
      <div class="tool-panel" data-panel="file" hidden>
        <div class="tool-dropzone" id="hash-dropzone" role="button" tabindex="0" aria-label="点击或拖拽文件到此处计算哈希">
          <input type="file" id="hash-file-input" hidden>
          <strong>点击选择文件，或将文件拖拽到这里</strong>
          <span>支持任意格式，文件仅在本地浏览器内存中读取，绝不上传服务器</span>
        </div>

        <div class="tool-status" id="hash-file-status" hidden></div>

        <div class="tool-field" style="margin-top: 0.9rem;">
          <label class="tool-label" for="hash-compare-input">校验值比对（粘贴官方 MD5 / SHA-1 / SHA-256 / SHA-512）</label>
          <input type="text" id="hash-compare-input" class="tool-input" placeholder="粘贴预期哈希值，不区分大小写，自动匹配算法并提示是否一致">
        </div>
        <div class="tool-status" id="hash-compare-status" hidden></div>

        <div id="hash-file-results" class="tool-result-list"></div>
      </div>

      <!-- Tab 3: Codec -->
      <div class="tool-panel" data-panel="codec" hidden>
        <div class="tool-toolbar" style="margin-top: 0;">
          <label class="tool-label" for="codec-mode">方式</label>
          <select id="codec-mode" class="tool-select">
            <option value="base64">Base64（UTF-8 安全）</option>
            <option value="base64url">Base64 URL-Safe</option>
            <option value="url">URL 编码</option>
            <option value="unicode">Unicode (\\uXXXX)</option>
            <option value="html">HTML 实体</option>
          </select>
          <button type="button" class="tool-btn tool-btn-primary" id="codec-encode-btn">编码 →</button>
          <button type="button" class="tool-btn" id="codec-decode-btn">← 解码</button>
          <button type="button" class="tool-btn tool-btn-ghost" id="codec-swap-btn">交换</button>
          <button type="button" class="tool-btn tool-btn-ghost" id="codec-sample-btn">示例</button>
          <button type="button" class="tool-btn tool-btn-ghost" id="codec-clear-btn">清空</button>
        </div>

        <div id="codec-status" class="tool-status" hidden></div>

        <div class="tool-split">
          <div class="tool-field">
            <div class="tool-field-head">
              <label class="tool-label" for="codec-input">输入 / 原文</label>
              <button type="button" class="tool-btn tool-btn-sm" id="codec-copy-in">复制</button>
            </div>
            <textarea id="codec-input" class="tool-textarea tool-textarea-tall" placeholder="输入原文或待解码内容…"></textarea>
          </div>
          <div class="tool-field">
            <div class="tool-field-head">
              <label class="tool-label" for="codec-output">结果 / 输出</label>
              <button type="button" class="tool-btn tool-btn-sm" id="codec-copy-out">复制</button>
            </div>
            <textarea id="codec-output" class="tool-textarea tool-textarea-tall" placeholder="编解码结果将显示在这里…" readonly></textarea>
          </div>
        </div>
      </div>
    `;

    // Tabs
    const tabs = Array.from(app.querySelectorAll('.tool-tab'));
    const panels = Array.from(app.querySelectorAll('.tool-panel'));
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const name = tab.dataset.tab;
        tabs.forEach(t => {
          const act = t === tab;
          t.classList.toggle('is-active', act);
          t.setAttribute('aria-selected', act ? 'true' : 'false');
        });
        panels.forEach(p => {
          if (p.dataset.panel === name) p.removeAttribute('hidden');
          else p.setAttribute('hidden', '');
        });
      });
    });

    // Helper to render hash rows
    function renderHashRows(container, rows, upper, matchAlgo) {
      container.innerHTML = rows
        .map(r => {
          const val = r.value ? (upper ? r.value.toUpperCase() : r.value.toLowerCase()) : '';
          const matched = matchAlgo && matchAlgo === r.algo;
          return `
            <div class="tool-result-row${matched ? ' is-match' : ''}">
              <span class="tool-result-label">${T.escapeHtml(r.algo)}</span>
              <span class="tool-result-value${val ? '' : ' is-empty'}">${val ? T.escapeHtml(val) : '等待输入…'}</span>
              <button type="button" class="tool-btn tool-btn-sm" data-copy-val="${T.escapeHtml(val)}" ${val ? '' : 'disabled'}>复制</button>
            </div>
          `;
        })
        .join('');
      container.querySelectorAll('button[data-copy-val]').forEach(btn => {
        btn.addEventListener('click', () => {
          T.copy(btn.dataset.copyVal || '', btn);
          T.track(TOOL_ID, 'copy');
        });
      });
    }

    // --- Tab 1: Text Hash ---
    const textInput = document.getElementById('hash-text-input');
    const textBytes = document.getElementById('hash-text-bytes');
    const upperCheck = document.getElementById('hash-upper');
    const hmacKeyInput = document.getElementById('hash-hmac-key');
    const textStatus = document.getElementById('hash-text-status');
    const textResults = document.getElementById('hash-text-results');

    let textRunSeq = 0;
    async function computeTextHashes() {
      const seq = ++textRunSeq;
      const text = textInput.value;
      const bytes = enc.encode(text);
      textBytes.textContent = `${bytes.length} 字节`;
      const upper = upperCheck.checked;
      const hmacKey = hmacKeyInput.value;
      textStatus.setAttribute('hidden', '');

      if (!text) {
        renderHashRows(
          textResults,
          ['MD5', 'SHA-1', 'SHA-256', 'SHA-512'].map(a => ({ algo: a, value: '' })),
          upper
        );
        return;
      }

      const algos = ['MD5', 'SHA-1', 'SHA-256', 'SHA-512'];
      const rows = [];
      let subtleErr = '';
      for (const algo of algos) {
        try {
          rows.push({ algo, value: await digestHex(algo, bytes) });
        } catch (err) {
          subtleErr = err.message;
          rows.push({ algo, value: '' });
        }
      }
      if (hmacKey) {
        for (const algo of ['SHA-256', 'SHA-512']) {
          try {
            rows.push({ algo: `HMAC-${algo}`, value: await hmacHex(algo, hmacKey, text) });
          } catch (err) {
            subtleErr = err.message;
          }
        }
      }
      if (seq !== textRunSeq) return;
      if (subtleErr) {
        textStatus.className = 'tool-status is-warn';
        textStatus.textContent = subtleErr;
        textStatus.removeAttribute('hidden');
      }
      renderHashRows(textResults, rows, upper);
      T.track(TOOL_ID, 'text_hash');
    }

    textInput.addEventListener('input', computeTextHashes);
    upperCheck.addEventListener('change', () => {
      computeTextHashes();
      renderFileResult();
    });
    hmacKeyInput.addEventListener('input', computeTextHashes);
    document.getElementById('hash-sample-btn').addEventListener('click', () => {
      textInput.value = '移动城堡 kaxifa.eu.org - 纯浏览器本地哈希计算';
      hmacKeyInput.value = '';
      computeTextHashes();
    });
    document.getElementById('hash-clear-btn').addEventListener('click', () => {
      textInput.value = '';
      hmacKeyInput.value = '';
      computeTextHashes();
    });
    computeTextHashes();

    // --- Tab 2: File Hash ---
    const dropzone = document.getElementById('hash-dropzone');
    const fileInput = document.getElementById('hash-file-input');
    const fileStatus = document.getElementById('hash-file-status');
    const compareInput = document.getElementById('hash-compare-input');
    const compareStatus = document.getElementById('hash-compare-status');
    const fileResults = document.getElementById('hash-file-results');

    let lastFileRows = [];
    function renderFileResult() {
      if (!lastFileRows.length) {
        compareStatus.setAttribute('hidden', '');
        return;
      }
      const target = compareInput.value.trim().toLowerCase();
      let matchedAlgo = '';
      if (target) {
        const hit = lastFileRows.find(r => r.value && r.value.toLowerCase() === target);
        if (hit) {
          matchedAlgo = hit.algo;
          compareStatus.className = 'tool-status is-ok';
          compareStatus.textContent = `✓ 校验一致！与 ${hit.algo} 计算结果完全匹配。`;
        } else {
          compareStatus.className = 'tool-status is-err';
          compareStatus.textContent = '✗ 校验不一致，未匹配到任何已计算的算法结果，请确认预期哈希或文件完整性。';
        }
        compareStatus.removeAttribute('hidden');
      } else {
        compareStatus.setAttribute('hidden', '');
      }
      renderHashRows(fileResults, lastFileRows, upperCheck.checked, matchedAlgo);
    }

    async function handleFile(file) {
      if (!file) return;
      fileStatus.className = 'tool-status';
      if (file.size > MAX_WARN_BYTES) {
        fileStatus.className = 'tool-status is-warn';
        fileStatus.textContent = `文件较大（${T.formatBytes(file.size)}），正在本地计算哈希，请稍候（若浏览器内存不足可改用命令行工具）…`;
      } else {
        fileStatus.textContent = `正在本地计算：${file.name}（${T.formatBytes(file.size)}）…`;
      }
      fileStatus.removeAttribute('hidden');

      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const start = performance.now();
        const algos = ['MD5', 'SHA-1', 'SHA-256', 'SHA-512'];
        const rows = [];
        for (const algo of algos) {
          rows.push({ algo, value: await digestHex(algo, buf) });
        }
        const elapsed = Math.round(performance.now() - start);
        lastFileRows = rows;
        fileStatus.className = 'tool-status is-ok';
        fileStatus.textContent = `完成：${file.name}（${T.formatBytes(file.size)}），耗时 ${elapsed} ms`;
        renderFileResult();
        T.track(TOOL_ID, 'file_hash');
      } catch (err) {
        fileStatus.className = 'tool-status is-err';
        fileStatus.textContent = `计算失败：${err.message}`;
      }
    }

    T.bindDropzone(dropzone, fileInput, handleFile);
    compareInput.addEventListener('input', renderFileResult);

    // --- Tab 3: Codec ---
    const codecMode = document.getElementById('codec-mode');
    const codecInput = document.getElementById('codec-input');
    const codecOutput = document.getElementById('codec-output');
    const codecStatus = document.getElementById('codec-status');

    function runCodec(direction) {
      const mode = codecMode.value;
      const val = codecInput.value;
      codecStatus.setAttribute('hidden', '');
      if (!val) {
        codecOutput.value = '';
        return;
      }
      try {
        codecOutput.value = direction === 'encode' ? encodeCodec(mode, val) : decodeCodec(mode, val);
        T.track(TOOL_ID, `codec_${direction}`);
      } catch (err) {
        codecStatus.className = 'tool-status is-err';
        codecStatus.textContent = `${direction === 'encode' ? '编码' : '解码'}失败：${err.message}`;
        codecStatus.removeAttribute('hidden');
      }
    }

    document.getElementById('codec-encode-btn').addEventListener('click', () => runCodec('encode'));
    document.getElementById('codec-decode-btn').addEventListener('click', () => runCodec('decode'));
    document.getElementById('codec-swap-btn').addEventListener('click', () => {
      const out = codecOutput.value;
      codecOutput.value = codecInput.value;
      codecInput.value = out;
    });
    document.getElementById('codec-sample-btn').addEventListener('click', () => {
      codecInput.value = '你好，移动城堡 https://kaxifa.eu.org/?from=tools&tab=hash';
      runCodec('encode');
    });
    document.getElementById('codec-clear-btn').addEventListener('click', () => {
      codecInput.value = '';
      codecOutput.value = '';
      codecStatus.setAttribute('hidden', '');
    });
    document.getElementById('codec-copy-in').addEventListener('click', e => T.copy(codecInput.value, e.currentTarget));
    document.getElementById('codec-copy-out').addEventListener('click', e => T.copy(codecOutput.value, e.currentTarget));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
