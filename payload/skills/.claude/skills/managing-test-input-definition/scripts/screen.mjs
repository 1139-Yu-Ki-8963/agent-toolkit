#!/usr/bin/env node
// 目的: 入力の定義を確かめ、直しの文を作る画面の HTML を、外のファイルを読まない 1 ファイルとして組み立てる
// 引数: なし(ほかのスクリプトが import する)
// 読むもの: assets/skill-output.css、assets/skill-output-theme.js
// 書くもの: なし
// 終了コード: なし
import fs from 'node:fs';
import { F, HOW } from './field-names.mjs';

const asset = (name) => fs.readFileSync(new URL(`../assets/${name}`, import.meta.url), 'utf8');

// script の中に埋め込むので、閉じタグになる「<」と、改行と扱われる U+2028、U+2029 を置き換える
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
// HTML の文と属性の区切りになる文字を置き換える
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 並びだけを持つ。色、文字の大きさ、余白、角は、共通の CSS の変数を使う
const CSS = `
body{max-width:60rem;margin:0 auto;padding:var(--so-space-md) var(--so-space-md) var(--so-space-3xl);background:var(--so-bg);color:var(--so-fg);font-family:var(--so-font);font-size:var(--so-text-body);line-height:var(--so-leading-body);overflow-wrap:anywhere}
h1{font-size:var(--so-text-h1)}h2{font-size:var(--so-text-h2);margin-top:var(--so-space-2xl);border-bottom:1px solid var(--so-line)}
.card{border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-sm);margin:var(--so-space-xs) 0;background:var(--so-surface)}
.sub{color:var(--so-sub);font-size:var(--so-text-caption)}
ul{padding-left:var(--so-space-lg)}
input,select,button,textarea{font:inherit;min-height:44px;padding:var(--so-space-2xs) var(--so-space-xs);margin:var(--so-space-2xs);max-width:100%;box-sizing:border-box;background:var(--so-bg);color:var(--so-fg);border:1px solid var(--so-line);border-radius:var(--so-radius-sm)}
textarea{width:100%;min-height:9rem;font-family:var(--so-mono)}
#output{background:var(--so-surface);border-radius:var(--so-radius-md);padding:var(--so-space-sm);margin-top:var(--so-space-2xl)}
`;

// 画面で動くスクリプト。定義の中身は textContent と value だけに入れる
function client(data) {
  const { F, HOW, def, voc, samples, name } = data;
  const fixes = [];
  const el = (tag, props, ...children) => {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  };
  const byId = (id) => document.getElementById(id);
  const select = (label, options, value) => {
    const s = el('select', { ariaLabel: label }, ...options.map((o) => el('option', { value: o[0], textContent: o[1] })));
    if (value !== undefined) s.value = value;
    return s;
  };
  const input = (placeholder, value) => el('input', { placeholder, ariaLabel: placeholder, value: value || '' });
  const button = (text, onclick) => el('button', { type: 'button', textContent: text, onclick });
  const render = () => {
    byId('count').textContent = '選んだ直し: ' + fixes.length + ' 件';
    byId('list').replaceChildren(...fixes.map((f, i) => el('li', {}, Object.values(f).join(' / ') + ' ', button('取り消す', () => { fixes.splice(i, 1); render(); }))));
    byId('sentence').value = fixes.length ? name + ' を、次のとおりに直して。直し: ' + JSON.stringify(fixes) : '';
  };
  const add = (fix) => { fixes.push(fix); render(); };
  const kinds = voc['資料の種類'].map((k) => [k, k]);
  for (const phase of voc['工程']) {
    const root = byId('phase-' + phase);
    const rows = (def[F.mapping] || {})[phase] || [];
    for (const item of voc['求める情報'][phase]) {
      const row = rows.filter((r) => r['情報'] === item['名前']);
      const docs = row.flatMap((r) => r['資料']);
      const note = row.map((r) => r['備考'] || '').join('');
      const base = { '工程': phase, '情報': item['名前'] };
      const kind = select('資料の種類', kinds);
      const path = input('パス(資料のフォルダから)');
      const heading = input('見出し(任意)');
      const memo = input('備考', note);
      root.append(el('div', { className: 'card' },
        el('strong', { textContent: item['表示の名前'] }),
        el('div', { className: 'sub', textContent: item['名前'] + ': ' + voc['使いみちの文'].find((u) => u['番号'] === item['使いみちの番号'])['文'] }),
        docs.length ? el('ul', {}, ...docs.map((d) => el('li', {}, d['種類'] + ': ' + d['パス'] + (d['見出し'] ? ' # ' + d['見出し'] : '') + ' ',
          button('この資料を消す', () => add(Object.assign({ '直し': '資料を消す' }, base, { '種類': d['種類'], 'パス': d['パス'] }, d['見出し'] ? { '見出し': d['見出し'] } : {}))))))
          : el('div', { textContent: '当てた資料: なし' }),
        el('div', {}, kind, path, heading, button('資料を足す', () => {
          if (!path.value) return path.focus();
          add(Object.assign({ '直し': '資料を足す' }, base, { '種類': kind.value, 'パス': path.value }, heading.value ? { '見出し': heading.value } : {}));
        })),
        el('div', {}, memo, button('備考を書く', () => add(Object.assign({ '直し': '備考を書く' }, base, { '備考': memo.value }))))));
    }
    const rules = byId('rules-' + phase);
    const current = (def[F.rules] || {})[phase] || [];
    if (!voc['決めごと'][phase].length) rules.append(el('p', { textContent: '言葉の一覧に、この工程の決めごとは無い。' }));
    for (const rule of voc['決めごと'][phase]) {
      const now = current.find((r) => r['決めごと'] === rule['名前']);
      const values = rule['選べる値'].map((v) => [v, v === rule['既定'] ? v + '(既定)' : v]);
      if (!rule['選べる値'].includes(rule['既定'])) values.unshift(['', '既定' + (rule['既定'] ? ': ' + rule['既定'] : '')]);
      const value = select(rule['名前'], values, now ? now['値'] : rule['選べる値'].includes(rule['既定']) ? rule['既定'] : '');
      const reason = input('根拠(任意)', now && now['根拠']);
      rules.append(el('div', { className: 'card' }, el('strong', { textContent: rule['名前'] }), el('div', {}, value, reason,
        button('決めを替える', () => add(Object.assign({ '直し': '決めを替える', '工程': phase, '決めごと': rule['名前'], '決め': value.value }, reason.value ? { '根拠': reason.value } : {}))))));
    }
  }
  byId('chat').append(...(def[F.chat] || []).map((c) => el('li', { textContent: c['情報'] + (c['必須'] ? '(必須)' : '(任意)') + (voc.examples[c['情報']] ? ' 例: ' + voc.examples[c['情報']] : '') })));
  byId('samples').append(...samples.map((s) => el('li', { textContent: s })));
  const folders = def[F.folders] || {};
  for (const [k] of kinds) {
    const dir = input('資料のフォルダ', folders[k]);
    byId('folders').append(el('div', { className: 'card' }, el('strong', { textContent: k }),
      el('div', {}, dir,
        button('フォルダを書く', () => { if (!dir.value) return dir.focus(); add({ '直し': 'フォルダを書く', '種類': k, 'フォルダ': dir.value }); }),
        k in folders ? button('種類を消す', () => add({ '直し': '種類を消す', '種類': k })) : null)));
  }
  byId('values').append(...(def[F.values] || []).map((v) => el('li', {}, v['値'] + ': ' + v['決まり方'] + ' ', button('この値を消す', () => add({ '直し': 'パスの中の値を消す', '値': v['値'] })))));
  const newName = input('{名前}');
  const how = select('決まり方', HOW.map((h) => [h, h]));
  byId('add-value').append(newName, how, button('パスの中の値を足す', () => { if (!newName.value) return newName.focus(); add({ '直し': 'パスの中の値を足す', '値': newName.value, '決まり方': how.value }); }));
  byId('copy').onclick = () => {
    const area = byId('sentence');
    if (!area.value) { byId('copied').textContent = '直しを 1 件以上選んでください'; return; }
    const manual = () => {
      area.focus();
      area.select();
      byId('copied').textContent = document.execCommand('copy') ? 'コピーしました' : '選んだ文を、手でコピーしてください';
    };
    if (navigator.clipboard) navigator.clipboard.writeText(area.value).then(() => { byId('copied').textContent = 'コピーしました'; }, manual);
    else manual();
  };
  render();
}

// samples は、チャットに入力する文の例。同じ文を 2 つの JSON に持たないように、言葉の一覧に入れず、呼ぶ側が assets/表示の名前.json から渡す
export function renderScreen(def, voc, samples, fileName) {
  const examples = Object.fromEntries(voc['チャットで渡す情報'].map((c) => [c['情報'], c['例']]));
  const data = { F, HOW, def, voc: { ...voc, examples }, samples, name: fileName };
  const phases = voc['工程'].map((p) => `<h2>${esc(p)}テストが求める情報と、当てた資料</h2>\n<div id="phase-${esc(p)}"></div>\n<h2>${esc(p)}テストの決めごと</h2>\n<div id="rules-${esc(p)}"></div>`).join('\n');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>入力の定義を確かめる ${esc(fileName)}</title>
<style>${asset('skill-output.css')}${CSS}</style>
<script>
${asset('skill-output-theme.js')}</script>
</head>
<body>
<h1>入力の定義を確かめる: ${esc(fileName)}</h1>
<p>この画面は、定義を書き換えません。直しを選んで、できた文をコピーし、チャットに貼ってください。</p>
${phases}
<h2>チャットで渡す情報</h2>
<ul id="chat"></ul>
<p class="sub">チャットに入力する文の例</p>
<ul id="samples"></ul>
<h2>資料のフォルダ</h2>
<p class="sub">相対パスは、入力の定義のファイルがあるフォルダから数える。絶対パスは、そのまま使う。</p>
<div id="folders"></div>
<h2>パスの中の値</h2>
<ul id="values"></ul>
<div id="add-value"></div>
<div id="output">
<strong id="count" aria-live="polite"></strong>
<ul id="list"></ul>
<textarea id="sentence" readonly aria-label="直しの文"></textarea>
<button type="button" id="copy">コピーする</button> <span id="copied" aria-live="polite"></span>
</div>
<script>
(${client.toString()})(${json(data)});
</script>
</body>
</html>
`;
}
