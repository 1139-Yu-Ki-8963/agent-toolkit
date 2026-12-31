#!/usr/bin/env node
// 目的: チェックのスキルの HTML のレポートに置く「直す指摘を選ぶ」画面の部品。指摘の配列と、一覧の場所、一覧の版、言い方の設定を受け取り、HTML、CSS、画面のプログラムの文字列を返す。画面は、開いた直後は何も選ばれていない状態とし、チェックした指摘だけを直す文を作ってコピーする。ファイルは保存も書き換えもしない。正本は shared-scripts/finding-selection/ に置き、スキルは写しを持つ
// 引数: なし(部品。実行しない)
// 読むもの: ../assets/ui/copy.js(文のコピーの振る舞い。画面のプログラムの先頭に入れる)
// 書くもの: なし
// 終了コード: なし
'use strict';
require('./スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { 参照化 } = require('./shared/決まった値.mjs');
const COPY_JS = require('node:fs').readFileSync(require('node:path').join(__dirname, '../assets/ui/copy.js'), 'utf8');

// 文の中で理由が指示と読み違えられないように、改行を空白に、丸括弧を「」に替える。画面のプログラムにもこの関数の本文を埋め込む
function cleanReason(reason) {
  return String(reason == null ? '' : reason).replace(/\s*[\r\n]+\s*/g, ' ').replace(/[(（]/g, '「').replace(/[)）]/g, '」').trim();
}

// 画面の選び方(state)からチャットに貼る文を作る。作れないときは理由(blocked)を返す。画面のプログラムにもこの関数の本文を埋め込む
// config: { listPlace, version(64 桁か先頭 12 桁以上), kind: 'design' | 'breaks', fixCount(breaks の「直すところ」の件数) , items: [{ number, options: 数, needsValue, locked, manual }] }
// state: { checked: {番号: true}, plan: {番号: 案の番号}, value: {番号: 値の文字}, skip: {番号: 理由の文字} }
function buildRequestText(config, state) {
  const noun = config.kind === 'breaks' ? '崩れ' : '指摘';
  const choice = config.kind === 'breaks' ? '候補' : '案';
  const open = config.items.filter((e) => !e.locked);
  const checked = open.filter((e) => !e.manual && state.checked[e.number]).map((e) => e.number);
  const skipped = open.filter((e) => Object.prototype.hasOwnProperty.call(state.skip, e.number)).map((e) => e.number);
  const count = { checked: checked.length, skipped: skipped.length, left: open.length - checked.length - skipped.length };
  if (checked.length === 0 && skipped.length === 0) return { text: '', blocked: '直す' + noun + 'にチェックを入れてください', count };
  const head = [config.listPlace + ' の' + noun + 'を直して。', '一覧の版: ' + String(config.version).slice(0, 12)];
  const plain = [];
  const lines = [];
  let blocked = '';
  for (const e of open) {
    const n = e.number;
    if (e.manual || !state.checked[n]) continue;
    let own = false;
    if (e.options > 0) {
      const k = state.plan[n];
      if (!k) { blocked = n + ' の' + choice + 'を選んでください'; continue; }
      // 調べ直しの一覧は番号が「直すところの件数 + 決めてほしいことの番号」にならないので、fixCount が null のときは一覧の番号で書く
      if (config.kind === 'breaks' && config.fixCount !== null) lines.push('決めてほしいこと ' + (n - config.fixCount) + ' は候補 ' + k + '。');
      else lines.push(n + ' は' + choice + ' ' + k + '。');
      own = true;
    }
    if (e.needsValue) {
      const v = String(state.value[n] == null ? '' : state.value[n]).trim();
      // 値は、先頭が 0 でない数字だけの 1 以上の整数とする
      if (!/^[1-9]\d*$/.test(v)) { blocked = n + ' の値を 1 以上の整数で入れてください'; continue; }
      lines.push(n + ' は ' + v + ' で直して。');
      own = true;
    }
    if (!own) plain.push(n);
  }
  for (const n of skipped) {
    const reason = cleanReason(state.skip[n]);
    if (!reason) blocked = n + ' の「今後も直さない」の理由を書いてください';
    else lines.push(n + ' は直さない(' + reason + ')。');
  }
  const body = plain.length ? [plain.join('、') + ' を直して。'] : [];
  return { text: blocked ? '' : head.concat(body, lines).join('\n'), blocked, count };
}

// 画面のプログラム。cfg は render が埋め込む
function pageScript(config) {
  const state = { checked: {}, plan: {}, value: {}, skip: {} };
  const root = document.getElementById('fs-root');
  const out = document.getElementById('fs-text');
  const copy = document.getElementById('fs-copy');
  const msg = document.getElementById('fs-msg');
  const each = (selector, fn) => Array.prototype.forEach.call(root.querySelectorAll(selector), fn);
  function update() {
    each('[data-fs-item]', (card) => {
      const n = card.getAttribute('data-fs-item');
      const extra = card.querySelector('[data-fs-extra]');
      if (extra) extra.hidden = !state.checked[n];
      const reason = card.querySelector('[data-fs-reason-box]');
      if (reason) reason.hidden = !Object.prototype.hasOwnProperty.call(state.skip, n);
    });
    const r = buildRequestText(config, state);
    out.value = r.text;
    copy.disabled = !r.text;
    document.getElementById('fs-count').textContent = '選んだ' + (config.kind === 'breaks' ? '崩れ' : '指摘') + ': ' + r.count.checked + ' 件 / 今後も直さない: ' + r.count.skipped + ' 件 / 残る' + (config.kind === 'breaks' ? '崩れ' : '指摘') + ': ' + r.count.left + ' 件';
    document.getElementById('fs-why').textContent = r.blocked;
    msg.textContent = '';
  }
  function set(card, checked, skip) {
    const n = card.getAttribute('data-fs-item');
    const box = card.querySelector('[data-fs-check]');
    const no = card.querySelector('[data-fs-skip]');
    if (!no) return;
    if (box) box.checked = checked; else checked = false;
    no.checked = skip;
    if (checked) state.checked[n] = true; else delete state.checked[n];
    if (skip) state.skip[n] = card.querySelector('[data-fs-reason]').value; else delete state.skip[n];
  }
  root.addEventListener('change', (e) => {
    const card = e.target.closest('[data-fs-item]');
    if (card && e.target.hasAttribute('data-fs-check')) set(card, e.target.checked, false);
    else if (card && e.target.hasAttribute('data-fs-skip')) set(card, false, e.target.checked);
    else if (card && e.target.hasAttribute('data-fs-plan')) state.plan[card.getAttribute('data-fs-item')] = Number(e.target.value);
    else return;
    update();
  });
  root.addEventListener('input', (e) => {
    const card = e.target.closest('[data-fs-item]');
    if (!card) return;
    const n = card.getAttribute('data-fs-item');
    if (e.target.hasAttribute('data-fs-value')) state.value[n] = e.target.value;
    else if (e.target.hasAttribute('data-fs-reason')) state.skip[n] = e.target.value;
    else return;
    update();
  });
  document.getElementById('fs-all').addEventListener('click', () => { each('[data-fs-item]', (c) => set(c, true, false)); update(); });
  document.getElementById('fs-none').addEventListener('click', () => { each('[data-fs-item]', (c) => set(c, false, false)); update(); });
  copy.addEventListener('click', () => {
    window.SO.copy(out.value).then((ok) => {
      if (ok) { msg.textContent = 'コピーしました。チャットに貼ってください。'; return; }
      out.focus(); out.select();
      msg.textContent = '自動でコピーできません。上の欄の文を選んだ状態にしました。コピーして(Mac は ⌘C、Windows は Ctrl+C)、チャットに貼ってください。';
    });
  });
  // 再読み込みで前の入力が残るブラウザでも、0 件を選んだ状態から始める
  each('[data-fs-item]', (card) => {
    set(card, false, false);
    const picked = card.querySelector('[data-fs-plan][data-fs-default]');
    if (picked) { picked.checked = true; state.plan[card.getAttribute('data-fs-item')] = Number(picked.value); }
  });
  update();
}

const CSS = `
.fs-bar{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);margin:0 0 var(--so-space-md)}
.fs-root button{min-height:44px;padding:0 var(--so-space-md);font:inherit;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-th);color:var(--so-fg);cursor:pointer}
.fs-root button:disabled{cursor:not-allowed;color:var(--so-sub)}
.fs-card{border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);padding:var(--so-space-md);margin:0 0 var(--so-space-md);overflow-wrap:anywhere}
.fs-pick{display:flex;align-items:center;gap:var(--so-space-sm);min-height:44px;font-weight:var(--so-weight-h3)}
.fs-pick input,.fs-no input{flex:none;width:20px;height:20px}
.fs-meta{color:var(--so-sub)}
.fs-picture{margin:var(--so-space-xs) 0;max-width:100%;overflow:auto}
.fs-picture img{max-width:100%;height:auto}
.fs-picture pre,.fs-card pre{white-space:pre-wrap}
.fs-no{display:flex;align-items:center;gap:var(--so-space-sm);min-height:44px;color:var(--so-sub)}
.fs-extra label,.fs-card summary{display:flex;align-items:center;gap:var(--so-space-sm);min-height:44px}
.fs-root input[type=text],.fs-root textarea{box-sizing:border-box;width:100%;max-width:100%;min-height:44px;padding:var(--so-space-xs) var(--so-space-sm);font:inherit;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-th);color:var(--so-fg)}
.fs-why{color:var(--so-fix)}
`;

function card(e, choice) {
  const meta = [e.weight, e.where].filter(Boolean).map(参照化).join(' / ');
  const head = `<div class="fs-meta">${meta}</div>${e.picture ? `<div class="fs-picture">${e.picture}</div>` : ''}${e.detail ? `<details><summary>詳しい説明を見る</summary>${e.detail}</details>` : ''}`;
  if (e.locked) return `<div class="fs-card" data-fs-locked="${e.number}"><div class="fs-pick">${e.number}. ${参照化(e.title)}</div>${head}<p class="fs-meta">選べない理由: ${参照化(e.locked)}</p></div>`;
  const plans = (e.options || []).map((o) => `<label><input type="radio" name="fs-plan-${e.number}" value="${o.n}" data-fs-plan${o.n === e.recommended ? ' data-fs-default' : ''}> ${choice} ${o.n}: ${参照化(o.label)}${o.n === e.recommended ? '(勧める)' : ''}</label>`).join('');
  const value = e.needsValue && !e.manual ? `<label>値(1 以上の整数) <input type="text" inputmode="numeric" data-fs-value></label>` : '';
  return `<div class="fs-card" data-fs-item="${e.number}">
${e.manual ? `<div class="fs-pick">${e.number}. ${参照化(e.title)}</div>` : `<label class="fs-pick"><input type="checkbox" data-fs-check autocomplete="off"> ${e.number}. ${参照化(e.title)}</label>`}
${head}${e.manual ? `\n<p class="fs-meta">直す対象に選べない理由: ${参照化(e.manual)}</p>` : ''}
${plans || value ? `<div class="fs-extra" data-fs-extra hidden>${plans}${value}</div>` : ''}
<label class="fs-no"><input type="checkbox" data-fs-skip autocomplete="off"> 今後も直さない</label>
<div data-fs-reason-box hidden><label>直さない理由(必須)<input type="text" data-fs-reason></label></div>
</div>`;
}

// items: [{ number, title, weight, where, picture(HTML), detail(HTML), options: [{n, label}], recommended, needsValue, locked(何も選べない理由の文), manual(チェックはできず「今後も直さない」だけ選べる理由の文) }]
// picture と detail は呼ぶ側がエスケープ済みの HTML を渡す。案が 1 つだけの指摘は options を渡さない
function render({ items, listPlace, version, kind = 'design', fixCount = 0 }) {
  const html = `<div class="fs-root" id="fs-root">
<div class="fs-bar"><button type="button" id="fs-all">すべて選ぶ</button><button type="button" id="fs-none">すべて外す</button></div>
${items.map((e) => card(e, kind === 'breaks' ? '候補' : '案')).join('\n')}
<p id="fs-count" aria-live="polite"></p>
<label for="fs-text">コピーされる文</label>
<textarea id="fs-text" readonly rows="6"></textarea>
<p class="fs-why" id="fs-why" aria-live="polite"></p>
<button type="button" id="fs-copy" disabled>チャットに貼る文をコピー</button>
<p id="fs-msg" role="status"></p>
</div>`;
  const config = {
    listPlace, version, kind, fixCount,
    items: items.map((e) => ({ number: e.number, options: (e.options || []).length, needsValue: Boolean(e.needsValue), locked: Boolean(e.locked), manual: Boolean(e.manual) })),
  };
  // JSON の中の「</script>」で画面のプログラムが途中で終わらないようにするため
  const data = JSON.stringify(config).replace(/</g, '\\u003c');
  const js = `${COPY_JS}(function () {\n${cleanReason.toString()}\n${buildRequestText.toString()}\n(${pageScript.toString()})(${data});\n})();`;
  return { html, css: CSS, js };
}

module.exports = { render, buildRequestText, cleanReason };
