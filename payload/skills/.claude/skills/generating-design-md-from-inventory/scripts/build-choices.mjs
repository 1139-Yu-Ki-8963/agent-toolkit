#!/usr/bin/env node
// 目的: step 5-1 で、画面の見た目の現状調査結果、ルールの文書の決まりの取り出しの結果、既にある DESIGN.md と決定の記録から、決定の候補.json と、人が値の正本、部品の作り、文の振り分けを選んで保存する 1 ファイルの HTML(決定の選択.html)を結果のフォルダに書く
// 引数: "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<結果のフォルダ>"
// 読むもの: find-inventory.mjs が決める画面の見た目の現状調査結果.json、<プロジェクトのフォルダ>/DESIGN.md と DESIGN.mdの決定の記録.md(あるときだけ)、<一時フォルダのパス>/rules-<番号>.json と rule-<番号>.json、スキルのフォルダの assets/skill-output.css(出力の <style> の先頭に入れる)
// 書くもの: <結果のフォルダ>/決定の候補.json、決定の選択.html。結果のフォルダの前の回の 決定の選択.json は、候補が変わると版が合わなくなるので残したままにする。標準出力に JSON の 1 行(値、部品のまとまり、文、保留の件数)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は画面の見た目の現状調査結果を読めない(find-inventory.mjs と同じ理由)。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findInventory, InputStop } from './find-inventory.mjs';
import { buildCandidates, canonical, fnv, sha12, CANDIDATES_NAME, CLASSES, HTML_NAME, KINDS, RECORD_NAME, SELECTION_NAME } from './choices.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_OUTPUT_CSS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
// 共通の見た目の部品のクラスを、選択肢のカード(li)、コード、メニュー、保存ボタンに当てる
const skin = (html) => html
  .replace(/<li( |>)/g, '<li class="so-card"$1')
  .replace(/<code>/g, '<code class="so-code">')
  .replace('<nav>', '<nav class="so-nav">')
  .replace('<button id="save"', '<button class="so-btn-primary" id="save"');

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const place = (p) => (p ? `<code>${esc(p.file)}:${esc(p.line)}</code> <code>${esc(p.quote.slice(0, 200))}</code>` : '出現なし');
const radios = (name, options, checked, off = []) => options.map((o) => `<label><input type="radio" name="${esc(name)}" value="${esc(o)}"${o === checked ? ' checked' : ''}${off.includes(o) ? ' disabled' : ''}>${esc(o)}</label>`).join(' ');

// ブラウザで、画面の入力から選択の中身を集め、版と確かめの印を付けて保存する。
const CLIENT = `
function collect() {
  var out = { '版': VERSION, '値': {}, '部品': {}, '文': {} };
  document.querySelectorAll('[data-choice]').forEach(function (li) {
    var v = li.querySelector('input:checked').value;
    if (v !== '保留') out['値'][li.getAttribute('data-choice')] = v;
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
  var need = [];
  document.querySelectorAll('[data-need-base]').forEach(function (sec) {
    var checked = Array.prototype.map.call(sec.querySelectorAll('input:checked'), function (i) { return i.value; });
    if (checked.some(function (k) { return k !== '使わない'; }) && checked.indexOf('基本') < 0) need.push(sec.getAttribute('data-need-base'));
  });
  if (need.length) { msg('前の基本が別のまとまりに移った ' + need.join('、') + ' の基本の作りを選んでください。'); return; }
  var text = JSON.stringify(collect(), null, 2);
  if (window.showSaveFilePicker) {
    window.showSaveFilePicker({ suggestedName: FILE, types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] })
      .then(function (h) { return h.createWritable().then(function (w) { return w.write(text).then(function () { return w.close(); }); }); })
      .then(function () { msg('保存した。会話に戻って「保存した」と答えてください。'); })
      .catch(function (e) { if (e && e.name === 'AbortError') msg('保存をやめた。'); else download(text); });
  } else download(text);
});
`;

// 部品の作りの初めの選択の決まり。画面に 1 行で出す。
const PART_DEFAULT = '初めの選択: 前の決定の記録にある作りは、どのまとまりに移っても、前の区分(基本、変種、画面専用、使わない)にする。前の記録にない作りだけ、回数が最も多い作りを基本(同じならクラスの少ない作り、次に作りの文字の順で先の作り)、ほかは変種にする。';
const band = (kind, value) => (kind === '色' ? `<span class="band" style="background:${esc(value.replace(/[;"'<>{}\\]/g, ''))}"></span>` : '');

// 値の役か段の 1 件。候補と、保留の選びを並べる。
function choiceItem(v) {
  const radio = (id) => `<input type="radio" name="v-${esc(v.key)}" value="${esc(id)}"${(v.initial ?? '保留') === id ? ' checked' : ''}>`;
  const rows = v.candidates.map((x) => {
    const tokens = x.tokens.map((t) => `${band(v.kind, t.value)}<code>${esc(t.token)}</code> <code>${esc(t.value)}</code> ${x.hits === undefined ? '' : `当たった回数 ${x.hits}、`}全体の回数 ${t.count}<br>根拠: ${place(t.place)}`).join('<br>');
    return `<li><label>${radio(x.id)}${v.recommended === x.id ? '<b>推奨</b>' : '推奨でない'}</label><br>${tokens}</li>`;
  }).join('');
  const none = v.candidates.length === 0 ? '<p>候補はありません。</p>' : '';
  const prior = v.prior.length ? `<p>前の決定(値が候補になく、保留にしたときは残します): ${esc(v.prior.join('、'))}</p>` : '';
  return `<li data-choice="${esc(v.key)}"><b>${esc(v.description)}</b> <code>${esc(v.key)}</code>${none}${prior}<ul>${rows}<li><label>${radio('保留')}保留</label></li></ul></li>`;
}

export function renderHtml(c, version) {
  const values = c.values.map(choiceItem).join('');
  const parts = c.parts.map((g) => `<div${g.note ? ` data-need-base="${esc(g.id)}"` : ''}><h3>${esc(g.id)} ${esc(g.tag)}(${g.count} 回)</h3><p>勧める区分の出どころ: ${esc(g.from)}</p>${g.note ? `<p><b>${esc(g.note)}</b>。このまとまりの基本の作りを選んでください(すべて使わないにしてもよい)。</p>` : ''}<ul>${g.variants.map((v) => `<li data-part="${esc(g.id)}" data-variant="${esc(v.id)}"><code>${esc(v.build)}</code> ${v.count} 回、${v.files} ファイル<br>${place(v.place)}<br>${radios(`p-${g.id}-${v.id}`, KINDS, g.kinds[v.id])}</li>`).join('')}</ul></div>`).join('');
  const sentences = c.sentences.map((s) => `<li data-sentence="${esc(s.key)}"><code>${esc(s.file)}:${esc(s.line)}</code>${s.strong ? ' (強さの語あり)' : ''}<br>${esc(s.quote)}<br>${radios(`s-${s.key}`, CLASSES, s.kind, s.strong ? ['決まりでない'] : [])}</li>`).join('');
  const kept = [...c.kept.values, ...c.kept.parts];
  const dropped = (c.drop.length ? `<p>作りが 1 つのまとまりに移ったため、DESIGN.md の部品の規則を作らない決定(前の区分は決定の記録に残す): ${esc(c.drop.map((d) => `${d.id}(${d.group})`).join('、'))}</p>` : '') + (c.notices ?? []).map((n) => `<p><b>${esc(n)}</b></p>`).join('');
  const holds = c.holds.map((h) => `<li>${esc(h.kind)}: ${esc(h.what)}(<code>${esc(h.file)}:${esc(h.line)}</code>)理由: ${esc(h.why)} / 人が渡すもの: ${esc(h.give)}</li>`).join('');
  const script = `var VERSION = ${JSON.stringify(version)};\nvar FILE = ${JSON.stringify(SELECTION_NAME)};\n${canonical.toString()}\n${fnv.toString()}\n${CLIENT}`;
  return skin(`<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>値の正本と部品の作りと文の振り分けを選ぶ</title>
<style>
${SKILL_OUTPUT_CSS}
/* このスキルが持つ CSS は並びだけ。色、文字の大きさ、角、余白は var(--so-…) */
body{padding:var(--so-space-lg);max-width:960px;margin:0 auto}
ul{list-style:none;padding:0}
li{margin:var(--so-space-sm) 0;overflow-wrap:anywhere}
nav{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);margin:var(--so-space-md) 0}
nav a{display:inline-flex;align-items:center;min-height:44px}
.band{display:inline-block;width:40px;height:16px;border:1px solid var(--so-line);margin-right:var(--so-space-sm);vertical-align:middle}
#bar{position:sticky;bottom:0;background:var(--so-bg);border-top:1px solid var(--so-line);padding:var(--so-space-sm) 0}
label{display:inline-block;min-height:44px;line-height:44px;margin-right:var(--so-space-lg)}
</style></head><body>
<h1>値の正本と部品の作りと文の振り分けを選ぶ</h1>
<p>選んでから「選んだ結果を保存」を押してください。保存したファイル「${SELECTION_NAME}」は、この HTML と同じフォルダに、名前を変えずに置きます。</p>
<nav><a href="#values">値の正本</a> / <a href="#parts">部品の作り</a> / <a href="#sentences">文の振り分け</a> / <a href="#holds">保留</a></nav>
<h2 id="values">値の正本</h2><ul>${values}</ul>
<h2 id="parts">部品の作り</h2><p>${PART_DEFAULT}</p>${dropped}${parts || '<p>作りが 2 つ以上ある部品は 0 件です。</p>'}
<h2 id="sentences">文の振り分け</h2><ul>${sentences || '<li>文は 0 件です。</li>'}</ul>
<h2 id="holds">保留(選びの対象外)</h2><ul>${holds || '<li>なし</li>'}</ul>
<h2>今の候補にないため、そのまま残す決定</h2><ul>${kept.map((k) => `<li>${esc(k)}</li>`).join('') || '<li>なし</li>'}</ul>
<div id="bar"><button id="save" type="button">選んだ結果を保存</button> <span id="msg"></span></div>
<script>${script}</script>
</body></html>
`);
}

export function build(project, tmp, result) {
  const { inventory } = findInventory(project);
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  const c = buildCandidates({ inventory, designText: read(path.join(project, 'DESIGN.md')), recordText: read(path.join(project, RECORD_NAME)), tmp });
  const json = JSON.stringify(c, null, 2) + '\n';
  fs.writeFileSync(path.join(result, CANDIDATES_NAME), json);
  fs.writeFileSync(path.join(result, HTML_NAME), renderHtml(c, sha12(json)));
  return { 値: c.values.filter((v) => v.candidates.length > 0).length, 部品のまとまり: c.parts.length, 文: c.sentences.length, 保留: c.holds.length };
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
