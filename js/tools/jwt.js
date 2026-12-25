(() => {
  const TOOL_ID = 'jwt';
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const CLAIM_DESC = {
    iss: '签发者 (Issuer)',
    sub: '主题 / 用户标识 (Subject)',
    aud: '受众 (Audience)',
    exp: '过期时间 (Expiration Time)',
    nbf: '生效时间 (Not Before)',
    iat: '签发时间 (Issued At)',
    jti: 'JWT 唯一标识 (JWT ID)'
  };

  function b64urlToBytes(str) {
    let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function bytesToB64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeB64urlJson(segment) {
    const text = dec.decode(b64urlToBytes(segment));
    return JSON.parse(text);
  }

  function formatTimestamp(sec) {
    const d = new Date(sec * 1000);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function relativeTime(sec) {
    const diff = Math.round(sec - Date.now() / 1000);
    const abs = Math.abs(diff);
    const unit = abs < 60 ? `${abs} 秒` : abs < 3600 ? `${Math.round(abs / 60)} 分钟` : abs < 86400 ? `${Math.round(abs / 3600)} 小时` : `${Math.round(abs / 86400)} 天`;
    return diff >= 0 ? `${unit}后` : `${unit}前`;
  }

  async function hmacSignB64url(alg, keyBytes, dataStr) {
    const hashMap = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' };
    const hash = hashMap[alg];
    if (!hash) throw new Error(`不支持的 HMAC 算法：${alg}`);
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('当前环境不支持 Web Crypto API（需 HTTPS 或 localhost）');
    }
    const key = await window.crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'HMAC', hash },
      false,
      ['sign']
    );
    const sig = await window.crypto.subtle.sign('HMAC', key, enc.encode(dataStr));
    return bytesToB64url(new Uint8Array(sig));
  }

  function constantTimeEqual(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  function mount() {
    const app = document.getElementById('tool-app');
    if (!app) return;
    const T = window.CastleTools;

    let currentHeader = null;
    let currentPayload = null;
    let currentParts = [];

    app.innerHTML = `
      <div class="tool-field">
        <div class="tool-field-head">
          <label class="tool-label" for="jwt-input">粘贴 JWT Token（自动本地解析，不上传任何服务器）</label>
        </div>
        <textarea id="jwt-input" class="tool-textarea" style="min-height: 112px;" placeholder="例如：eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."></textarea>
      </div>

      <div class="tool-toolbar">
        <button type="button" class="tool-btn tool-btn-primary" id="jwt-sample">填入示例 Token</button>
        <button type="button" class="tool-btn tool-btn-ghost" id="jwt-clear">清空</button>
        <div class="tool-toolbar-spacer"></div>
        <button type="button" class="tool-btn tool-btn-sm" id="jwt-copy-header">复制 Header</button>
        <button type="button" class="tool-btn tool-btn-sm" id="jwt-copy-payload">复制 Payload</button>
      </div>

      <div id="jwt-status" class="tool-status" hidden></div>
      <div id="jwt-visual" class="jwt-visual" hidden></div>

      <div class="tool-split" id="jwt-decoded" hidden>
        <div class="jwt-card">
          <div class="jwt-card-head">
            <span>HEADER（算法与类型）</span>
          </div>
          <pre class="jwt-pre" id="jwt-header-pre"></pre>
        </div>
        <div class="jwt-card">
          <div class="jwt-card-head">
            <span>PAYLOAD（声明数据）</span>
          </div>
          <pre class="jwt-pre" id="jwt-payload-pre"></pre>
        </div>
      </div>

      <div class="tool-table-wrap" id="jwt-claims-wrap" hidden>
        <table class="tool-table">
          <thead>
            <tr>
              <th>字段</th>
              <th>说明</th>
              <th>解析值</th>
            </tr>
          </thead>
          <tbody id="jwt-claims-body"></tbody>
        </table>
      </div>

      <div class="jwt-verify-box" id="jwt-verify-box" hidden>
        <div class="tool-field-head">
          <span class="tool-label">本地 HMAC 签名校验（仅支持 HS256 / HS384 / HS512）</span>
          <label class="tool-checkbox">
            <input type="checkbox" id="jwt-secret-b64">
            <span>Secret 为 Base64 编码</span>
          </label>
        </div>
        <div class="jwt-verify-row">
          <input type="text" id="jwt-secret-input" class="tool-input" placeholder="输入用于签名的 Secret 密钥（仅在本地浏览器验签）">
          <button type="button" class="tool-btn tool-btn-primary" id="jwt-verify-btn">验证签名</button>
        </div>
        <div class="tool-status" id="jwt-verify-status" style="margin-bottom: 0;" hidden></div>
      </div>
    `;

    const inputEl = document.getElementById('jwt-input');
    const statusEl = document.getElementById('jwt-status');
    const visualEl = document.getElementById('jwt-visual');
    const decodedEl = document.getElementById('jwt-decoded');
    const headerPre = document.getElementById('jwt-header-pre');
    const payloadPre = document.getElementById('jwt-payload-pre');
    const claimsWrap = document.getElementById('jwt-claims-wrap');
    const claimsBody = document.getElementById('jwt-claims-body');
    const verifyBox = document.getElementById('jwt-verify-box');
    const secretInput = document.getElementById('jwt-secret-input');
    const secretB64 = document.getElementById('jwt-secret-b64');
    const verifyStatus = document.getElementById('jwt-verify-status');

    function resetOutput() {
      currentHeader = null;
      currentPayload = null;
      currentParts = [];
      visualEl.setAttribute('hidden', '');
      decodedEl.setAttribute('hidden', '');
      claimsWrap.setAttribute('hidden', '');
      verifyBox.setAttribute('hidden', '');
      verifyStatus.setAttribute('hidden', '');
    }

    function parseJwt() {
      const raw = inputEl.value.trim().replace(/^Bearer\s+/i, '');
      verifyStatus.setAttribute('hidden', '');
      if (!raw) {
        statusEl.setAttribute('hidden', '');
        resetOutput();
        return;
      }
      const parts = raw.split('.');
      if (parts.length !== 3) {
        resetOutput();
        statusEl.className = 'tool-status is-err';
        statusEl.textContent = `格式错误：标准 JWT 应由 3 段（以点分隔）组成，当前为 ${parts.length} 段。`;
        statusEl.removeAttribute('hidden');
        return;
      }

      visualEl.innerHTML = `<span class="jwt-part-header">${T.escapeHtml(parts[0])}</span><span class="jwt-dot">.</span><span class="jwt-part-payload">${T.escapeHtml(parts[1])}</span><span class="jwt-dot">.</span><span class="jwt-part-sig">${T.escapeHtml(parts[2])}</span>`;
      visualEl.removeAttribute('hidden');

      let header;
      let payload;
      try {
        header = decodeB64urlJson(parts[0]);
      } catch (err) {
        statusEl.className = 'tool-status is-err';
        statusEl.textContent = `Header 解析失败：${err.message}`;
        statusEl.removeAttribute('hidden');
        decodedEl.setAttribute('hidden', '');
        claimsWrap.setAttribute('hidden', '');
        verifyBox.setAttribute('hidden', '');
        return;
      }
      try {
        payload = decodeB64urlJson(parts[1]);
      } catch (err) {
        statusEl.className = 'tool-status is-err';
        statusEl.textContent = `Payload 解析失败：${err.message}`;
        statusEl.removeAttribute('hidden');
        decodedEl.setAttribute('hidden', '');
        claimsWrap.setAttribute('hidden', '');
        verifyBox.setAttribute('hidden', '');
        return;
      }

      currentHeader = header;
      currentPayload = payload;
      currentParts = parts;

      headerPre.textContent = JSON.stringify(header, null, 2);
      payloadPre.textContent = JSON.stringify(payload, null, 2);
      decodedEl.removeAttribute('hidden');

      const alg = header && header.alg ? String(header.alg) : '未知';
      if (payload && typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
        statusEl.className = 'tool-status is-warn';
        statusEl.textContent = `解析成功（alg: ${alg}）· 注意：该 Token 已于 ${formatTimestamp(payload.exp)} 过期（${relativeTime(payload.exp)}）。`;
      } else {
        statusEl.className = 'tool-status is-ok';
        statusEl.textContent = `✓ 解析成功（alg: ${alg}）`;
      }
      statusEl.removeAttribute('hidden');

      // Standard claims table
      const claimKeys = Object.keys(CLAIM_DESC).filter(k => payload && Object.prototype.hasOwnProperty.call(payload, k));
      if (claimKeys.length) {
        claimsBody.innerHTML = claimKeys
          .map(k => {
            const val = payload[k];
            let display = T.escapeHtml(typeof val === 'object' ? JSON.stringify(val) : String(val));
            if ((k === 'exp' || k === 'nbf' || k === 'iat') && typeof val === 'number') {
              const extra = k === 'exp'
                ? (val * 1000 < Date.now()
                  ? '<span class="tool-pill tool-pill-err">已过期</span>'
                  : '<span class="tool-pill tool-pill-ok">未过期</span>')
                : '';
              display = `${formatTimestamp(val)} <span style="color: var(--text-muted);">(${relativeTime(val)} · ${val})</span>${extra}`;
            }
            return `<tr><td><code>${k}</code></td><td>${CLAIM_DESC[k]}</td><td>${display}</td></tr>`;
          })
          .join('');
        claimsWrap.removeAttribute('hidden');
      } else {
        claimsWrap.setAttribute('hidden', '');
      }

      verifyBox.removeAttribute('hidden');
      T.track(TOOL_ID, 'parse');
    }

    async function verifySignature() {
      if (!currentHeader || currentParts.length !== 3) return;
      const alg = String(currentHeader.alg || '').toUpperCase();
      if (alg === 'NONE') {
        verifyStatus.className = 'tool-status is-warn';
        verifyStatus.textContent = '该 Token 算法为 none（无签名），生产环境应拒绝接收。';
        verifyStatus.removeAttribute('hidden');
        return;
      }
      if (!['HS256', 'HS384', 'HS512'].includes(alg)) {
        verifyStatus.className = 'tool-status is-warn';
        verifyStatus.textContent = `当前算法为 ${alg}（非对称或未支持算法），本地验签面板目前仅支持 HS256 / HS384 / HS512。`;
        verifyStatus.removeAttribute('hidden');
        return;
      }
      const secret = secretInput.value;
      if (!secret) {
        verifyStatus.className = 'tool-status is-warn';
        verifyStatus.textContent = '请先输入 Secret 密钥。';
        verifyStatus.removeAttribute('hidden');
        return;
      }
      try {
        const keyBytes = secretB64.checked ? b64urlToBytes(secret) : enc.encode(secret);
        const expected = await hmacSignB64url(alg, keyBytes, `${currentParts[0]}.${currentParts[1]}`);
        if (constantTimeEqual(expected, currentParts[2])) {
          verifyStatus.className = 'tool-status is-ok';
          verifyStatus.textContent = `✓ 签名有效！使用该 Secret 与 ${alg} 计算的签名完全一致。`;
        } else {
          verifyStatus.className = 'tool-status is-err';
          verifyStatus.textContent = '✗ 签名无效，Secret 不匹配或 Token 内容已被篡改。';
        }
        verifyStatus.removeAttribute('hidden');
        T.track(TOOL_ID, 'verify');
      } catch (err) {
        verifyStatus.className = 'tool-status is-err';
        verifyStatus.textContent = `验签失败：${err.message}`;
        verifyStatus.removeAttribute('hidden');
      }
    }

    inputEl.addEventListener('input', parseJwt);
    document.getElementById('jwt-verify-btn').addEventListener('click', verifySignature);

    document.getElementById('jwt-sample').addEventListener('click', async () => {
      const now = Math.floor(Date.now() / 1000);
      const header = { alg: 'HS256', typ: 'JWT' };
      const payload = {
        sub: 'kaxifa',
        name: '移动城堡示例用户',
        iss: 'https://kaxifa.eu.org/',
        role: 'developer',
        iat: now,
        exp: now + 7200
      };
      const hB64 = bytesToB64url(enc.encode(JSON.stringify(header)));
      const pB64 = bytesToB64url(enc.encode(JSON.stringify(payload)));
      const secret = 'castle-demo-secret';
      try {
        const sig = await hmacSignB64url('HS256', enc.encode(secret), `${hB64}.${pB64}`);
        inputEl.value = `${hB64}.${pB64}.${sig}`;
        secretInput.value = secret;
        secretB64.checked = false;
        parseJwt();
      } catch {
        inputEl.value = `${hB64}.${pB64}.demo-signature`;
        secretInput.value = secret;
        parseJwt();
      }
    });

    document.getElementById('jwt-clear').addEventListener('click', () => {
      inputEl.value = '';
      secretInput.value = '';
      parseJwt();
    });

    document.getElementById('jwt-copy-header').addEventListener('click', e => {
      T.copy(currentHeader ? JSON.stringify(currentHeader, null, 2) : '', e.currentTarget);
    });
    document.getElementById('jwt-copy-payload').addEventListener('click', e => {
      T.copy(currentPayload ? JSON.stringify(currentPayload, null, 2) : '', e.currentTarget);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
