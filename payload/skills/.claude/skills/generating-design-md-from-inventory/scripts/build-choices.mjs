#!/usr/bin/env node
// 目的: step 5-1 で、棚卸し、ルールの文書の決まりの取り出しの結果、既にある DESIGN.md と決定の記録から、決定の候補.json と、人が値の正本、部品の作り、文の振り分けを選んで保存する 1 ファイルの HTML(決定の選択.html)を結果のフォルダに書く
// 引数: "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<結果のフォルダ>"
// 読むもの: find-inventory.mjs が決める棚卸し.json、<プロジェクトのフォルダ>/DESIGN.md と DESIGN.mdの決定の記録.md(あるときだけ)、<一時フォルダのパス>/rules-<番号>.json と rule-<番号>.json
// 書くもの: <結果のフォルダ>/決定の候補.json、決定の選択.html。結果のフォルダの前の回の 決定の選択.json は、候補が変わると版が合わなくなるので残したままにする。標準出力に JSON の 1 行(値、部品のまとまり、文、保留の件数)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は棚卸しを読めない(find-inventory.mjs と同じ理由)。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findInventory, InputStop } from './find-inventory.mjs';
import { buildCandidates, canonical, fnv, sha12, tokenOf, CANDIDATES_NAME, CLASSES, GROUPS, HTML_NAME, KINDS, RECORD_NAME, SELECTION_NAME } from './choices.mjs';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const place = (p) => (p ? `<code>${esc(p.file)}:${esc(p.line)}</code> <code>${esc(p.quote.slice(0, 200))}</code>` : '出現なし');
const radios = (name, options, checked, off = []) => options.map((o) => `<label><input type="radio" name="${esc(name)}" value="${esc(o)}"${o === checked ? ' checked' : ''}${off.includes(o) ? ' disabled' : ''}>${esc(o)}</label>`).join(' ');

// ブラウザで、画面の入力から選択の中身を集め、版と確かめの印を付けて保存する。
const CLIENT = `
function collect() {
  var out = { '版': VERSION, '値': {}, '部品': {}, '文': {} };
  document.querySelectorAll('[data-value]').forEach(function (li) {
    if (!li.querySelector('input[type=checkbox]').checked) return;
    out['値'][li.getAttribute('data-value')] = { name: li.querySelector('input[data-f=name]').value.trim(), role: li.querySelector('input[data-f=role]').value.trim() };
  });
  document.querySelectorAll('[data-part]').forEach(function (li) {
    var g = li.getAttribute('data-part');
    out['部品'][g] = out['部品'][g] || {};
    out['部品'][g][li.getAttribute('data-variant')] = li.querySelector('input:checked').value;
  });
  document.querySelectorAll('[data-sentence]').forEach(function (li) {
    out['文'][li.getAttribute('data-sentence')] = li.querySelector('input:checked').value;
  });
  out['確かめの印'] = fnv(canonical(out));
  return out;
}
function msg(t) { document.getElementById('msg').textContent = t; }
function download(text) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = FILE;
  document.body.appendChild(a); a.click(); a.remove();
  msg(FILE + ' をダウンロードした。この HTML と同じフォルダに、名前を変えずに置いてください。');
}
document.getElementById('save').addEventListener('click', function () {
  var text = JSON.stringify(collect(), null, 2);
  if (window.showSaveFilePicker) {
    window.showSaveFilePicker({ suggestedName: FILE, types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] })
      .then(function (h) { return h.createWritable().then(function (w) { return w.write(text).then(function () { return w.close(); }); }); })
      .then(function () { msg('保存した。会話に戻って「保存した」と答えてください。'); })
      .catch(function (e) { if (e && e.name === 'AbortError') msg('保存をやめた。'); else download(text); });
  } else download(text);
});
`;

export function renderHtml(c, version) {
  const values = Object.keys(GROUPS).map((group) => {
    const rows = c.values.filter((v) => v.group === group);
    if (rows.length === 0) return '';
    return `<h3>${esc(group)}</h3><ul>${rows.map((v) => {
      const band = group === '色' ? `<span class="band" style="background:${esc(v.value.replace(/[;"'<>{}\\]/g, ''))}"></span>` : '';
      return `<li data-value="${esc(v.key)}">${band}<label><input type="checkbox"${v.adopt ? ' checked' : ''}>正本にする</label> <code>${esc(v.value)}</code> ${v.count} 回 ${esc(v.property)}<br>${place(v.place)}<br>トークンの名前 <code>${esc(tokenOf(group, '…'))}</code> の「…」: <input type="text" data-f="name" value="${esc(v.name)}"> 役割: <input type="text" data-f="role" value="${esc(v.role)}"><br>名前の出どころ: ${esc(v.from)}</li>`;
    }).join('')}</ul>`;
  }).join('');
  const parts = c.parts.map((g) => `<h3>${esc(g.id)} ${esc(g.tag)}(${g.count} 回)</h3><p>勧める区分の出どころ: ${esc(g.from)}</p><ul>${g.variants.map((v) => `<li data-part="${esc(g.id)}" data-variant="${esc(v.id)}"><code>${esc(v.build)}</code> ${v.count} 回、${v.files} ファイル<br>${place(v.place)}<br>${radios(`p-${g.id}-${v.id}`, KINDS, g.kinds[v.id])}</li>`).join('')}</ul>`).join('');
  const sentences = c.sentences.map((s) => `<li data-sentence="${esc(s.key)}"><code>${esc(s.file)}:${esc(s.line)}</code>${s.strong ? ' (強さの語あり)' : ''}<br>${esc(s.text)}<br>${radios(`s-${s.key}`, CLASSES, s.kind, s.strong ? ['決まりでない'] : [])}</li>`).join('');
  const kept = [...c.kept.values, ...c.kept.parts];
  const holds = c.holds.map((h) => `<li>${esc(h.kind)}: ${esc(h.what)}(<code>${esc(h.file)}:${esc(h.line)}</code>)理由: ${esc(h.why)} / 人が渡すもの: ${esc(h.give)}</li>`).join('');
  const script = `var VERSION = ${JSON.stringify(version)};\nvar FILE = ${JSON.stringify(SELECTION_NAME)};\n${canonical.toString()}\n${fnv.toString()}\n${CLIENT}`;
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>値の正本と部品の作りと文の振り分けを選ぶ</title>
<style>
:root{--bg:#fff;--fg:#1a1a1c;--line:#d0d0d6}
@media (prefers-color-scheme:dark){:root{--bg:#1a1a1c;--fg:#f0f0f2;--line:#44444c}}
body{margin:0;padding:16px;background:var(--bg);color:var(--fg);font:15px/1.7 system-ui,sans-serif}
ul{list-style:none;padding:0}li{margin:8px 0;padding:8px;border:1px solid var(--line);border-radius:6px;overflow-wrap:anywhere}
.band{display:inline-block;width:40px;height:16px;border:1px solid var(--line);margin-right:8px;vertical-align:middle}
#bar{position:sticky;bottom:0;background:var(--bg);border-top:1px solid var(--line);padding:8px 0}
</style></head><body>
<h1>値の正本と部品の作りと文の振り分けを選ぶ</h1>
<p>選んでから「選んだ結果を保存」を押してください。保存したファイル「${SELECTION_NAME}」は、この HTML と同じフォルダに、名前を変えずに置きます。</p>
<nav><a href="#values">値の正本</a> / <a href="#parts">部品の作り</a> / <a href="#sentences">文の振り分け</a> / <a href="#holds">保留</a></nav>
<h2 id="values">値の正本</h2>${values || '<p>値は 0 件です。</p>'}
<h2 id="parts">部品の作り</h2>${parts || '<p>部品は 0 件です。</p>'}
<h2 id="sentences">文の振り分け</h2><ul>${sentences || '<li>文は 0 件です。</li>'}</ul>
<h2 id="holds">保留(選びの対象外)</h2><ul>${holds || '<li>なし</li>'}</ul>
<h2>今の棚卸しに値や作りがないため、そのまま残す決定</h2><ul>${kept.map((k) => `<li>${esc(k)}</li>`).join('') || '<li>なし</li>'}</ul>
<div id="bar"><button id="save" type="button">選んだ結果を保存</button> <span id="msg"></span></div>
<script>${script}</script>
</body></html>
`;
}

export function build(project, tmp, result) {
  const { inventory } = findInventory(project);
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  const c = buildCandidates({ inventory, designText: read(path.join(project, 'DESIGN.md')), recordText: read(path.join(project, RECORD_NAME)), tmp });
  const json = JSON.stringify(c, null, 2) + '\n';
  fs.writeFileSync(path.join(result, CANDIDATES_NAME), json);
  fs.writeFileSync(path.join(result, HTML_NAME), renderHtml(c, sha12(json)));
  return { 値: c.values.length, 部品のまとまり: c.parts.length, 文: c.sentences.length, 保留: c.holds.length };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 3 || argv.some((a) => !a)) return stop(2, 'build-choices.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-choices.mjs" "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    process.stdout.write(JSON.stringify(build(path.resolve(argv[0]), argv[1], argv[2])) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof InputStop) return stop(1, e.reason, e.next);
    return stop(2, `build-choices.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダと結果のフォルダとプロジェクトのファイルを読み書きできるかを確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
