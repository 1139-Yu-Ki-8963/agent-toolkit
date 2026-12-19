#!/usr/bin/env node
// 目的: step 3-6 で、確かめた部品の候補が 11 件以上のときに、人が入れる候補を選んで保存する 1 ファイルの HTML(部品の候補の選択.html)を結果のフォルダに書く。HTML は、確かめた部品の候補.json の版(バイトの sha256)と、今ある承認を持ち、保存する 部品の候補の選択.json に、今ある承認のあとへ新しい承認を追記する
// 引数: "<確かめた部品の候補.json のパス>" "<結果のフォルダ>"
// 読むもの: <確かめた部品の候補.json のパス>、<結果のフォルダ>/部品の候補の選択.json(あるときだけ)、スキルのフォルダの assets/skill-output.css(出力の <style> の先頭に入れる)
// 書くもの: <結果のフォルダ>/部品の候補の選択.html。標準出力に {"候補の件数", "一覧の版"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChoiceError, readChecked, SELECTION_NAME, SELECTION_SCHEMA, CHECKED_NAME } from './choice-lib.mjs';
import { run as checkShape } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_OUTPUT_CSS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
const SKILL_OUTPUT_THEME_JS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
export const HTML_NAME = '部品の候補の選択.html';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// script の中に JSON を置くとき、script を閉じる文字の並びと改行の文字を、文字の記号にする。
const embed = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');

// ブラウザで、選んだ候補から承認を作り、今ある承認のあとに追記して保存する。
const CLIENT = `
function msg(t) { document.getElementById('msg').textContent = t; }
function today() {
  var d = new Date();
  var p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function collect() {
  var chosen = [];
  document.querySelectorAll('input[data-number]').forEach(function (i) {
    if (i.checked) chosen.push({ '番号': Number(i.getAttribute('data-number')), '名前': i.getAttribute('data-name') });
  });
  var next = { '一覧': LIST, '一覧の版': VERSION, '承認した日': today(), '入れる': chosen };
  return { '承認': PREVIOUS.concat([next]) };
}
function download(text) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = FILE;
  document.body.appendChild(a); a.click(); a.remove();
  msg(FILE + ' をダウンロードした。この HTML と同じフォルダに、名前を変えずに置いてください。');
}
document.getElementById('all').addEventListener('click', function () { document.querySelectorAll('input[data-number]').forEach(function (i) { i.checked = true; }); });
document.getElementById('none').addEventListener('click', function () { document.querySelectorAll('input[data-number]').forEach(function (i) { i.checked = false; }); });
document.getElementById('save').addEventListener('click', function () {
  var text = JSON.stringify(collect(), null, 2) + '\\n';
  if (window.showSaveFilePicker) {
    window.showSaveFilePicker({ suggestedName: FILE, types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] })
      .then(function (h) { return h.createWritable().then(function (w) { return w.write(text).then(function () { return w.close(); }); }); })
      .then(function () { msg('保存した。会話に戻って「保存した」と答えてください。'); })
      .catch(function (e) { if (e && e.name === 'AbortError') msg('保存をやめた。'); else download(text); });
  } else download(text);
});
`;

export function renderHtml(list, version, previous) {
  const items = list.map((c) => `<li><label><input type="checkbox" data-number="${c.番号}" data-name="${esc(c.名前)}" checked> <b>候補 ${c.番号}: <code>${esc(c.名前)}</code></b></label><br>場所: <code>${esc(c.ファイル)}:${c.行}</code><br>引用: <code>${esc(c.引用.slice(0, 300))}</code><br>部品と見た理由: ${esc(c.部品と見た理由)}</li>`).join('');
  const script = `var VERSION = ${embed(version)};\nvar LIST = ${embed(CHECKED_NAME)};\nvar FILE = ${embed(SELECTION_NAME)};\nvar PREVIOUS = ${embed(previous)};\n${CLIENT}`;
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>部品の候補を選ぶ</title>
<style>
${SKILL_OUTPUT_CSS}
/* このスキルが持つ CSS は並びだけ。色、文字の大きさ、角、余白は var(--so-…) */
body{padding:var(--so-space-lg);max-width:960px;margin:0 auto}
ul{list-style:none;padding:0}
li{margin:var(--so-space-sm) 0;padding:var(--so-space-sm);border:1px solid var(--so-line);overflow-wrap:anywhere}
label{display:inline-block;min-height:44px}
#bar{position:sticky;bottom:0;background:var(--so-surface);border-top:1px solid var(--so-line);padding:var(--so-space-sm) 0}
</style>
<script>${SKILL_OUTPUT_THEME_JS}</script></head><body>
<h1>部品の候補を選ぶ</h1>
<p>画面の見た目の現状調査結果に部品として入れる候補に印を付け、「選んだ結果を保存」を押してください。保存したファイル「${esc(SELECTION_NAME)}」は、この HTML と同じフォルダに、名前を変えずに置きます。候補は ${list.length} 件です(すべてに印が付いています)。</p>
<p><button class="so-btn" id="all" type="button">すべてに印を付ける</button> <button class="so-btn" id="none" type="button">すべての印を外す</button></p>
<ul>${items}</ul>
<div id="bar"><button class="so-btn-primary" id="save" type="button">選んだ結果を保存</button> <span id="msg"></span></div>
<script>${script}</script>
</body></html>
`;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'build-candidate-choices.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-candidate-choices.mjs" "<確かめた部品の候補.json のパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    const checked = readChecked(argv[0]);
    const file = path.join(argv[1], SELECTION_NAME);
    let previous = [];
    if (fs.existsSync(file)) {
      const r = checkShape(SELECTION_SCHEMA, file);
      if (r.code !== 0) return stop(2, `今ある ${file} が形のファイルに合わない(${r.lines.slice(0, 3).join('、')})。`, `${file} を消すか直してから、もう一度実行する。`);
      previous = JSON.parse(fs.readFileSync(file, 'utf8')).承認;
    }
    fs.writeFileSync(path.join(argv[1], HTML_NAME), renderHtml(checked.list, checked.version, previous));
    process.stdout.write(JSON.stringify({ 候補の件数: checked.list.length, 一覧の版: checked.version }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    return stop(2, `build-candidate-choices.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
