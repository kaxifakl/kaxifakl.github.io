(() => {
  const TOOL_ID = 'json';
  const enc = new TextEncoder();

  function getJsonStats(val) {
    let keys = 0;
    let maxDepth = 0;
    const walk = (node, depth) => {
      if (depth > maxDepth) maxDepth = depth;
      if (Array.isArray(node)) {
        for (const item of node) walk(item, depth + 1);
      } else if (node && typeof node === 'object') {
        const ks = Object.keys(node);
        keys += ks.length;
        for (const k of ks) walk(node[k], depth + 1);
      }
    };
    walk(val, 1);
    const rootType = Array.isArray(val) ? `Array (${val.length})` : val === null ? 'null' : typeof val === 'object' ? 'Object' : typeof val;
    return { rootType, keys, maxDepth };
  }

  function extractErrorLocation(msg, text) {
    const lineColMatch = msg.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    if (lineColMatch) {
      return { line: Number(lineColMatch[1]), col: Number(lineColMatch[2]) };
    }
    const posMatch = msg.match(/position\s+(\d+)/i);
    if (posMatch) {
      const pos = Math.min(Number(posMatch[1]), text.length);
      let line = 1;
      let col = 1;
      for (let i = 0; i < pos; i++) {
        if (text[i] === '\n') {
          line++;
          col = 1;
        } else {
          col++;
        }
      }
      return { line, col };
    }
    return null;
  }

  function sortObjectKeys(val) {
    if (Array.isArray(val)) return val.map(sortObjectKeys);
    if (val && typeof val === 'object') {
      const out = {};
      Object.keys(val)
        .sort((a, b) => a.localeCompare(b))
        .forEach(k => {
          out[k] = sortObjectKeys(val[k]);
        });
      return out;
    }
    return val;
  }

  function toPascal(name) {
    const parts = String(name || 'Root').split(/[^A-Za-z0-9]+/).filter(Boolean);
    const joined = parts.map(p => p[0].toUpperCase() + p.slice(1)).join('');
    if (!joined) return 'Item';
    return /^[0-9]/.test(joined) ? 'T' + joined : joined;
  }

  function safeTsKey(k) {
    return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
  }

  function jsonToTypeScript(rootVal, rootName = 'Root') {
    const defs = [];
    const usedNames = new Set();

    function uniqueName(base) {
      const clean = toPascal(base);
      if (!usedNames.has(clean)) {
        usedNames.add(clean);
        return clean;
      }
      let idx = 2;
      while (usedNames.has(`${clean}${idx}`)) idx++;
      const res = `${clean}${idx}`;
      usedNames.add(res);
      return res;
    }

    function inferType(val, hint) {
      if (val === null) return 'unknown';
      if (Array.isArray(val)) {
        if (val.length === 0) return 'unknown[]';
        const types = Array.from(new Set(val.map(item => inferType(item, hint + 'Item'))));
        return types.length === 1 ? `${types[0]}[]` : `(${types.join(' | ')})[]`;
      }
      if (typeof val === 'object') {
        const name = uniqueName(hint);
        const lines = Object.keys(val).map(k => `  ${safeTsKey(k)}: ${inferType(val[k], k)};`);
        defs.push(`export interface ${name} {\n${lines.join('\n')}\n}`);
        return name;
      }
      return typeof val;
    }

    const rootType = inferType(rootVal, rootName);
    if (!defs.length || Array.isArray(rootVal) || typeof rootVal !== 'object' || rootVal === null) {
      return (defs.reverse().join('\n\n') + (defs.length ? '\n\n' : '') + `export type ${rootName} = ${rootType};`).trim();
    }
    return defs.reverse().join('\n\n');
  }

  function jsonToGoStruct(rootVal, rootName = 'Root') {
    const defs = [];
    const usedNames = new Set();

    function uniqueName(base) {
      const clean = toPascal(base);
      if (!usedNames.has(clean)) {
        usedNames.add(clean);
        return clean;
      }
      let idx = 2;
      while (usedNames.has(`${clean}${idx}`)) idx++;
      const res = `${clean}${idx}`;
      usedNames.add(res);
      return res;
    }

    function inferGoType(val, hint) {
      if (val === null) return 'any';
      if (Array.isArray(val)) {
        if (val.length === 0) return '[]any';
        const types = Array.from(new Set(val.map(item => inferGoType(item, hint + 'Item'))));
        return types.length === 1 ? `[]${types[0]}` : '[]any';
      }
      if (typeof val === 'object') {
        const name = uniqueName(hint);
        const keys = Object.keys(val);
        if (!keys.length) {
          defs.push(`type ${name} struct{}`);
          return name;
        }
        const lines = keys.map(k => `\t${toPascal(k)} ${inferGoType(val[k], k)} \`json:"${k}"\``);
        defs.push(`type ${name} struct {\n${lines.join('\n')}\n}`);
        return name;
      }
      if (typeof val === 'number') return Number.isInteger(val) ? 'int' : 'float64';
      if (typeof val === 'boolean') return 'bool';
      if (typeof val === 'string') return 'string';
      return 'any';
    }

    const rootType = inferGoType(rootVal, rootName);
    if (!defs.length || Array.isArray(rootVal) || typeof rootVal !== 'object' || rootVal === null) {
      return (defs.reverse().join('\n\n') + (defs.length ? '\n\n' : '') + `type ${rootName} ${rootType}`).trim();
    }
    return defs.reverse().join('\n\n');
  }

  function mount() {
    const app = document.getElementById('tool-app');
    if (!app) return;
    const T = window.CastleTools;

    app.innerHTML = `
      <div class="tool-toolbar" style="margin-top: 0;">
        <button type="button" class="tool-btn tool-btn-primary" id="json-fmt2">格式化 (2空格)</button>
        <button type="button" class="tool-btn" id="json-fmt4">格式化 (4空格)</button>
        <button type="button" class="tool-btn" id="json-minify">压缩</button>
        <button type="button" class="tool-btn" id="json-sort">键名排序</button>
        <button type="button" class="tool-btn" id="json-escape">转义</button>
        <button type="button" class="tool-btn" id="json-unescape">去转义</button>
        <button type="button" class="tool-btn" id="json-ts">生成 TypeScript</button>
        <button type="button" class="tool-btn" id="json-go">生成 Go Struct</button>
        <div class="tool-toolbar-spacer"></div>
        <button type="button" class="tool-btn tool-btn-ghost" id="json-sample">填入示例</button>
        <button type="button" class="tool-btn tool-btn-ghost" id="json-clear">清空</button>
      </div>

      <div class="tool-status" id="json-status" hidden></div>

      <div class="tool-split">
        <div class="tool-field">
          <div class="tool-field-head">
            <label class="tool-label" for="json-input">输入 JSON</label>
            <span class="tool-hint" id="json-in-meta">0 字节</span>
          </div>
          <textarea id="json-input" class="tool-textarea tool-textarea-tall" placeholder="粘贴需要校验、格式化或转换的 JSON…"></textarea>
        </div>
        <div class="tool-field">
          <div class="tool-field-head">
            <label class="tool-label" for="json-output">输出结果</label>
            <div style="display: flex; gap: 0.4rem;">
              <button type="button" class="tool-btn tool-btn-sm" id="json-copy">复制输出</button>
              <button type="button" class="tool-btn tool-btn-sm" id="json-download">下载</button>
            </div>
          </div>
          <textarea id="json-output" class="tool-textarea tool-textarea-tall" placeholder="处理结果将显示在这里…" readonly></textarea>
        </div>
      </div>
    `;

    const inputEl = document.getElementById('json-input');
    const outputEl = document.getElementById('json-output');
    const statusEl = document.getElementById('json-status');
    const inMeta = document.getElementById('json-in-meta');
    let outExt = 'json';

    function validateInput() {
      const raw = inputEl.value;
      const bytes = enc.encode(raw).length;
      inMeta.textContent = `${T.formatBytes(bytes)}`;
      if (!raw.trim()) {
        statusEl.setAttribute('hidden', '');
        return { ok: false, empty: true };
      }
      try {
        const parsed = JSON.parse(raw);
        const s = getJsonStats(parsed);
        statusEl.className = 'tool-status is-ok';
        statusEl.textContent = `✓ 有效 JSON · 类型: ${s.rootType} · 键数量: ${s.keys} · 最大深度: ${s.maxDepth} · 大小: ${T.formatBytes(bytes)}`;
        statusEl.removeAttribute('hidden');
        return { ok: true, value: parsed };
      } catch (err) {
        const loc = extractErrorLocation(err.message, raw);
        statusEl.className = 'tool-status is-err';
        statusEl.textContent = `✗ 语法错误${loc ? `（约第 ${loc.line} 行，第 ${loc.col} 列）` : ''}：${err.message}`;
        statusEl.removeAttribute('hidden');
        return { ok: false, error: err };
      }
    }

    function withParsed(action, fn) {
      const res = validateInput();
      if (!res.ok) {
        if (res.empty) T.toast('请先输入 JSON 内容', 'err');
        return;
      }
      outputEl.value = fn(res.value);
      T.track(TOOL_ID, action);
    }

    inputEl.addEventListener('input', validateInput);

    document.getElementById('json-fmt2').addEventListener('click', () => {
      outExt = 'json';
      withParsed('format_2', v => JSON.stringify(v, null, 2));
    });
    document.getElementById('json-fmt4').addEventListener('click', () => {
      outExt = 'json';
      withParsed('format_4', v => JSON.stringify(v, null, 4));
    });
    document.getElementById('json-minify').addEventListener('click', () => {
      outExt = 'json';
      withParsed('minify', v => JSON.stringify(v));
    });
    document.getElementById('json-sort').addEventListener('click', () => {
      outExt = 'json';
      withParsed('sort', v => JSON.stringify(sortObjectKeys(v), null, 2));
    });
    document.getElementById('json-escape').addEventListener('click', () => {
      if (!inputEl.value) return;
      outExt = 'txt';
      outputEl.value = JSON.stringify(inputEl.value);
      T.track(TOOL_ID, 'escape');
    });
    document.getElementById('json-unescape').addEventListener('click', () => {
      const raw = inputEl.value.trim();
      if (!raw) return;
      try {
        const val = raw.startsWith('"') && raw.endsWith('"') ? JSON.parse(raw) : JSON.parse(`"${raw}"`);
        outExt = 'json';
        outputEl.value = typeof val === 'string' ? val : JSON.stringify(val, null, 2);
        statusEl.className = 'tool-status is-ok';
        statusEl.textContent = '✓ 去转义成功';
        statusEl.removeAttribute('hidden');
        T.track(TOOL_ID, 'unescape');
      } catch (err) {
        statusEl.className = 'tool-status is-err';
        statusEl.textContent = `✗ 去转义失败：${err.message}`;
        statusEl.removeAttribute('hidden');
      }
    });
    document.getElementById('json-ts').addEventListener('click', () => {
      outExt = 'ts';
      withParsed('to_ts', v => jsonToTypeScript(v, 'Root'));
    });
    document.getElementById('json-go').addEventListener('click', () => {
      outExt = 'go';
      withParsed('to_go', v => jsonToGoStruct(v, 'Root'));
    });
    document.getElementById('json-sample').addEventListener('click', () => {
      inputEl.value = JSON.stringify(
        {
          site: '移动城堡',
          url: 'https://kaxifa.eu.org/',
          version: 1.2,
          active: true,
          tags: ['Hexo', 'DevTools', 'LocalFirst'],
          author: {
            name: 'kaxifa',
            github: 'https://github.com/kaxifakl'
          },
          tools: [
            { id: 'hash', zeroBackend: true },
            { id: 'newline', zeroBackend: true }
          ]
        },
        null,
        2
      );
      outExt = 'json';
      validateInput();
      outputEl.value = jsonToTypeScript(JSON.parse(inputEl.value), 'Root');
    });
    document.getElementById('json-clear').addEventListener('click', () => {
      inputEl.value = '';
      outputEl.value = '';
      validateInput();
    });
    document.getElementById('json-copy').addEventListener('click', e => {
      T.copy(outputEl.value, e.currentTarget);
      T.track(TOOL_ID, 'copy');
    });
    document.getElementById('json-download').addEventListener('click', () => {
      if (!outputEl.value) {
        T.toast('没有可下载的输出内容', 'err');
        return;
      }
      T.download(`output.${outExt}`, outputEl.value);
      T.track(TOOL_ID, 'download');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
