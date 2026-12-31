#!/usr/bin/env node
// 目的: step 5-1 で、画面の見た目の現状調査結果、ルールの文書の決まりの取り出しの結果、既にある決定の記録から、決定の候補.json と 画面の見た目の現状調査結果の場所.json(どちらも一時フォルダに書く)と、人が値の正本、部品の作り(画面の測定を持つ結果では、部品の使いみちごとの画面に出た見た目も)、文の振り分けを選び、決まりの対象が分からない文に決まりの対象を書き入れて、チャットに貼る文を作る 1 ファイルの HTML(決定の選択.html。結果のフォルダに書く。ファイルを保存も書き換えもしない)を作る
// 引数: "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<結果のフォルダ>"
// 読むもの: 決まり/find-inventory.sql が決める画面の見た目の現状調査結果.json、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json(あるときだけ。読む直前に形のファイルで確かめる)、<一時フォルダのパス>/振り分け-<番号>.json と 食い違い.json、前の 決定の選択.json(結果のフォルダか、その隣と <プロジェクトのフォルダ>/design-decision-results/ の下の最も新しいもの)、スキルのフォルダの ../共通/assets/skill-output.css(出力の <style> の先頭に入れる)、../共通/assets/skill-output-theme.js、../共通/assets/値の使いみちの表.json(usage-table.mjs 経由)、references/ の 画面の見た目の現状調査結果.schema.json と 画面の見た目の現状調査結果.つながり.json と DESIGN.mdの決定の記録.schema.json と 決定の選択.schema.json と 決定の候補.schema.json と 文の振り分け.schema.json と 食い違い.schema.json と 前の例文.schema.json と 画面の見た目の現状調査結果の場所.schema.json と ルールの文書の出典.schema.json(read-decisions.mjs 経由)、assets/例文の作り方の表.json と <一時フォルダのパス>/source-<番号>.json(rule-examples.mjs 経由)
// 書くもの: <一時フォルダのパス>/決定の候補.json と 画面の見た目の現状調査結果の場所.json と 前の例文.json(前の決定の記録で実行者が書いた例文。なければ空)、<結果のフォルダ>/決定の選択.html。標準出力に JSON の 1 行(値、部品のまとまり、文、保留の件数)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は画面の見た目の現状調査結果を読めない(決まり/find-inventory.sql と同じ理由)。2 は呼び出しの誤りか、読めないか書けない
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 参照化 as esc } from '../../共通/scripts/shared/決まった値.mjs';
import { migrateRecord, migrateSelection, shapeLinesMigrated, writePlace, writeTemp } from './read-decisions.mjs';
import { carriedFrom, writeCarried } from './rule-examples.mjs';
import { LOOK_FIELDS } from './screen-values.mjs';
import { ANSWER_HEAD, ANSWER_TAIL, answerText, baseOf } from './choice-answer.mjs';
import { applyPrevious, buildCandidates, canonical, fnv, sha64, CANDIDATES_NAME, CHOICE, HTML_NAME, KINDS, RECORD_NAME, SELECTION_NAME, UNDECIDED } from './choices.mjs';
import { AssetError } from '../../共通/scripts/read-asset.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
class InputStop extends Error {
  constructor(reason, next) { super(reason); this.reason = reason; this.next = next; }
}
const SKILL_OUTPUT_CSS = fs.readFileSync(スキル.part(path.join(HERE, '..', 'assets', 'skill-output.css')), 'utf8');
const SKILL_OUTPUT_THEME_JS = fs.readFileSync(スキル.part(path.join(HERE, '..', 'assets', 'skill-output-theme.js')), 'utf8');
// 共通の見た目の部品のクラスを、選択肢のカード(li)、コード、メニュー、文を作るボタンに当てる
const skin = (html) => html
  // class が 2 つになると後ろが捨てられるので、既にある class には加え合わせる。
  .replace(/<li(?: class="([^"]*)")?( |>)/g, (m, own, end) => `<li class="so-card${own ? ` ${own}` : ''}"${end}`)
  // コードの文字の札すべてに、共通の見た目のクラスを付ける
  .replace(/<code>/g, '<code class="so-code">')
  .replace('<nav>', '<nav class="so-nav">')
  .replace('<button id="make"', '<button class="so-btn-primary" id="make"');

// HTML の札と属性の区切りに読まれる 4 字を、文字の参照に替える
const where = (file, line) => `<details class="more"><summary>詳しい記録</summary><code>${esc(file)}:${esc(line)}</code></details>`;
const place = (p) => (p ? `${where(p.file, p.line)} <code>${esc(p.quote.slice(0, 200))}</code>` : '出現なし');
const radios = (name, options, checked, off = []) => options.map((o) => `<label><input type="radio" name="${esc(name)}" value="${esc(o)}"${o === checked ? ' checked' : ''}${off.includes(o) ? ' disabled' : ''}>${esc(o)}</label>`).join(' ');

// ブラウザで、画面の入力から選択の中身を集め、版と確かめの印を付けて、チャットに貼る文(答えの文)を作る。答えの文は、choice-answer.mjs が読む。
const CLIENT = `
function collect() {
  var out = { '版': VERSION, '値': [], '部品': [], '文': {}, '食い違い': {}, '決まりの対象': {} };
  document.querySelectorAll('[data-choice]').forEach(function (li) {
    var input = li.querySelector('input:checked');
    // 値の選びは、選んだ候補の値の内容の番号(v- で始まる)で持つ。段の値の使いみちは、選んだ値の件数だけ件を持つ。保留は件を持たない。
    if (input.value !== '保留') input.value.split('+').forEach(function (n) { out['値'].push({ '値の使いみちのキー': li.getAttribute('data-choice'), '値の内容の番号': n }); });
  });
  document.querySelectorAll('[data-part]').forEach(function (li) {
    out['部品'].push({ 'まとまりの内容の番号': li.getAttribute('data-part'), '部品の内容の番号': li.getAttribute('data-variant'), '区分': li.querySelector('input:checked').value });
  });
  // 画面に出た見た目は、画面の測定を持つ結果から作った選択だけが持つ。選んだ見た目の番号(m- で始まる)か、使わない(null)を、使いみちごとに 1 件持つ。
  var looks = document.querySelectorAll('[data-look]');
  if (looks && looks.length) {
    out['画面に出た見た目'] = [];
    looks.forEach(function (li) {
      var v = li.querySelector('input:checked').value;
      out['画面に出た見た目'].push({ '使いみち': li.getAttribute('data-look'), '見た目の番号': v === '使わない' ? null : v });
    });
  }
  document.querySelectorAll('[data-sentence]').forEach(function (li) {
    out['文'][li.getAttribute('data-sentence')] = li.querySelector('select').value;
    var box = li.querySelector('input[type=text]');
    // 決定の記録の 1 行に書けるように、改行と続く空白を 1 つの空白にする。決まりの対象が分からない文だけが入力欄を持つ。書き入れなかった文は、空のまま決定の記録に書く。
    if (box && box.value.replace(/\\s+/g, ' ').trim()) out['決まりの対象'][li.getAttribute('data-sentence')] = box.value.replace(/\\s+/g, ' ').trim();
  });
  document.querySelectorAll('[data-conflict]').forEach(function (li) {
    var input = li.querySelector('input:checked');
    if (input) out['食い違い'][li.getAttribute('data-conflict')] = input.value;
  });
  out['確かめの印'] = fnv(canonical(out));
  return out;
}
// 食い違う組は、どちらを採るかを選び、採る文が規則(ほかの組で外した文を除く)でないと文を作らない。
function conflictProblem(out) {
  var lost = {};
  var list = Array.prototype.slice.call(document.querySelectorAll('[data-conflict]'));
  list.forEach(function (li) {
    var v = out['食い違い'][li.getAttribute('data-conflict')];
    li.querySelectorAll('input').forEach(function (i) { if (v && i.value !== v) lost[i.value] = true; });
  });
  for (var n = 0; n < list.length; n++) {
    var id = list[n].getAttribute('data-conflict');
    var v = out['食い違い'][id];
    if (!v) return '食い違う組 ' + id + ' で、どちらの文を採るかを選んでください。';
    if (!lost[v] && String(out['文'][v]).indexOf('規則: ') !== 0) return '食い違う組 ' + id + ' で採る文の振り分けを、規則にしてください。';
  }
  return '';
}
function msg(t) { document.getElementById('msg').textContent = t; }
document.getElementById('make').addEventListener('click', function () {
  var area = document.getElementById('answer');
  var out = collect();
  area.value = '';
  var byGroup = {};
  out['部品'].forEach(function (e) { (byGroup[e['まとまりの内容の番号']] = byGroup[e['まとまりの内容の番号']] || []).push(e['区分']); });
  var need = Object.keys(byGroup).filter(function (g) {
    var kinds = byGroup[g];
    return kinds.some(function (k) { return k !== '使わない'; }) && kinds.indexOf('基本') < 0;
  });
  if (need.length) { msg('まとまり ' + need.join('、') + ' の基本の作りを選んでください(すべて使わないにしてもよい。前の基本が別のまとまりに移ったときも選ぶ)。'); return; }
  var why = conflictProblem(out);
  if (why) { msg(why); return; }
  area.value = answerText(out, BASE, HEAD, TAIL);
  var done = function () { msg('コピーしました。会話に戻って、そのまま貼ってください。'); };
  // クリップボードに書けないブラウザでは、文を選んだ状態にして、古いコピーの命令を使う。
  var manual = function () { area.focus(); area.select(); if (document.execCommand('copy')) done(); else msg('下の欄の文を選んでコピーし、会話に貼ってください。'); };
  if (navigator.clipboard) navigator.clipboard.writeText(area.value).then(done, manual); else manual();
});
`;

// 部品の作りの初めの選択の決まり。画面に 1 行で出す。
const PART_DEFAULT = '初めの選択: 前の決定の記録にある作り(部品の内容の番号が同じ作り)は、どのまとまりに移っても、前の区分(基本、変種、画面専用、使わない)にする。前の記録にない作りだけ、回数が最も多い作りを基本(同じならクラスの少ない作り、次に作りの文字の順で先の作り)、ほかは変種にする。';
// 画面に出た見た目の初めの選択の決まり。画面に 1 行で出す。
const LOOK_DEFAULT = '初めの選択: 部品の使いみちごとに、回数がいちばん多い見た目(同じなら、調査の結果の先の見た目)。前の決定の記録の見た目が今の候補にあるときは、その見た目。使うときは、見た目を選び、使わないときは「使わない」を選ぶ。';
// 値が style の外の指定に広がらないように、区切りの記号を除く
const band = (kind, value) => (kind === '色' ? `<span class="band" style="background:${esc(value.replace(/[;"'<>{}\\]/g, ''))}"></span>` : '');

// 値の使いみちか段の 1 件。候補と、保留の選びを並べる。推奨がある使いみちは、推奨の候補にだけ「推奨」の印を付ける。推奨がない使いみちは、候補ごとの印を出さず、見出しの横に印「推奨なし」を 1 回だけ出し、その下に理由を 1 行で出す。
function choiceItem(v) {
  const radio = (id, label = '') => `<input type="radio" name="v-${esc(v.key)}" value="${esc(id)}"${label ? ` aria-label="${esc(label)}"` : ''}${(v.initial ?? '保留') === id ? ' checked' : ''}>`;
  const rows = v.candidates.map((x) => {
    const tokens = x.tokens.map((t) => `${band(v.kind, t.value)}<code>${esc(t.token)}</code> <code>${esc(t.value)}</code> 値の内容の番号 ${esc(t.valueNumber)}、${x.hits === undefined ? '' : `当たった回数 ${x.hits}、`}全体の回数 ${t.count}<br>根拠: ${place(t.place)}`).join('<br>');
    const sources = x.sources?.length ? `<br>出どころ: ${esc(x.sources.join('、'))}` : '';
    return `<li><label>${radio(x.id, `${v.description}の候補 ${x.tokens.map((t) => t.value).join(' ')}`)}${v.recommended === x.id ? '<b class="so-tag so-tag-ok">推奨</b>' : ''}</label>${sources}<br>${tokens}</li>`;
  }).join('');
  const none = v.candidates.length === 0 ? '<p>候補はありません。</p>' : '';
  const noRecommend = v.recommended ? '' : ` <b class="so-tag so-tag-warn">推奨なし</b>`;
  const reason = v.recommended || !v.reason ? '' : `<p class="reason">理由: ${esc(v.reason)}</p>`;
  const prior = v.prior.length ? `<p>前の決定(値の内容の番号が候補にないときは、保留にし、決定の記録から外します): ${esc(v.prior.join('、'))}</p>` : '';
  return `<li data-choice="${esc(v.key)}"><b>${esc(v.description)}</b> <code>${esc(v.key)}</code>${noRecommend}${reason}${none}${prior}<ul>${rows}<li><label>${radio('保留')}保留</label></li></ul></li>`;
}

// 文 1 件。振り分けは選択の数が多いので、一覧から選ぶ。強さの語を持つ文は、決まりでないを選べない。表で決まらなかった文は色を付ける。
function sentenceItem(s) {
  const now = s.initial ?? s.kind;
  const options = [...CHOICE].map(([name, x]) => `<option value="${esc(name)}"${name === now ? ' selected' : ''}${s.strong && x.kind === '決まりでない' ? ' disabled' : ''}>${esc(name)}</option>`).join('');
  const open = s.kind === UNDECIDED;
  const target = s.target
    ? `<br>決まりの対象: ${esc(s.target)}`
    : `<br><b>決まりの対象が分からない</b> <input type="text" aria-label="${esc(s.key)} の決まりの対象" value="${esc(s.initialTarget ?? '')}" placeholder="どの画面のどの部分についての決まりかを書く(規則にするときだけ使う)">`;
  return `<li${open ? ' class="undecided"' : ''} data-sentence="${esc(s.key)}">${where(s.file, s.line)}${s.strong ? ' (強さの語あり)' : ''}${open ? ' <b>表で決まらない</b>' : ''}<br>${esc(s.quote)}${target}<br><select aria-label="${esc(s.key)} の振り分け">${options}</select></li>`;
}

// 部品の使いみち 1 件の「画面に出た見た目」。画面に出た見た目の種類(回数の多い順)と、使わないを並べる。初めの選択は、回数がいちばん多い見た目。
function lookItem(l) {
  const radio = (id, label) => `<input type="radio" name="look-${esc(l.use)}" value="${esc(id)}" aria-label="${esc(label)}"${(l.initial ?? '使わない') === id ? ' checked' : ''}>`;
  const rows = l.options.map((o) => `<li><label>${radio(o.id, `${l.use}の見た目 ${o.build}`)}<code>${esc(o.build)}</code> ${o.count} 回、画面 ${esc(o.screens.join('、'))}</label><br>${LOOK_FIELDS.map((f) => `${esc(f)} <code>${esc(o.look[f])}</code>`).join('、')}<br>値を決めている css: ${esc(o.css.map((c) => `${c.file}(${c.kind})`).join('、') || 'なし')}</li>`).join('');
  return `<li data-look="${esc(l.use)}"><b>${esc(l.use)}</b> <code>${esc(l.std)}</code>(勧める見た目の出どころ: ${esc(l.from)})<ul>${rows}<li><label>${radio('使わない', `${l.use}の画面で測った見た目を使わない`)}使わない</label></li></ul></li>`;
}

// 食い違う組 1 件。どちらの文を採るかを選ぶ。
function conflictItem(c, pair) {
  const rows = pair.keys.map((key) => {
    const s = c.sentences.find((x) => x.key === key);
    return `<label><input type="radio" name="c-${esc(pair.id)}" value="${esc(key)}"${pair.initial === key ? ' checked' : ''}>${esc(s.quote)}(${where(s.file, s.line)})を採る</label>`;
  }).join('<br>');
  return `<li class="undecided" data-conflict="${esc(pair.id)}"><b>組 ${esc(pair.id)}</b>: ${esc(pair.why)}<br>${rows}</li>`;
}

// base は、決定の候補の初めの案。前の選択を引き継ぐ前の案を渡す(答えの文を読む側が、決定の候補から同じ案を作るため)。
export function renderHtml(c, version, base = baseOf(c)) {
  const values = c.values.map(choiceItem).join('');
  const parts = c.parts.map((g) => `<div${g.note ? ` data-need-base="${esc(g.id)}"` : ''}><h3>${esc(g.tag)}(${g.count} 回)<br><code>${esc(g.id)}</code></h3><p>勧める区分の出どころ: ${esc(g.from)}</p>${g.note ? `<p><b>${esc(g.note)}</b>。このまとまりの基本の作りを選んでください(すべて使わないにしてもよい)。</p>` : ''}<ul>${g.variants.map((v) => `<li data-part="${esc(g.id)}" data-variant="${esc(v.id)}"><code>${esc(v.build)}</code> ${v.count} 回、${v.files} ファイル<br>${place(v.place)}<br>${radios(`p-${g.id}-${v.id}`, KINDS, g.kinds[v.id])}</li>`).join('')}</ul></div>`).join('');
  const looks = (c.looks ?? []).map(lookItem).join('');
  // 表で決まらない文を先に並べて、人が最初に見るようにする
  const sentences = [...c.sentences].sort((a, b) => (b.kind === UNDECIDED) - (a.kind === UNDECIDED)).map(sentenceItem).join('');
  const kept = [...c.kept.values, ...c.kept.parts];
  const dropped = (c.drop.length ? `<p>作りが 1 つのまとまりに移ったため、DESIGN.md の部品の規則を作らない決定(前の区分は決定の記録に残す): ${esc(c.drop.map((d) => `${d.id}`).join('、'))}</p>` : '') + (c.notices ?? []).map((n) => `<p><b>${esc(n)}</b></p>`).join('');
  const holds = c.holds.map((h) => `<li>${esc(h.kind)}: ${esc(h.what)}(${where(h.file, h.line)})理由: ${esc(h.why)} / 人が渡すもの: ${esc(h.give)}</li>`).join('');
  // 値の中の「<」が、script の終わりの札として読まれないように、文字の番号の形にする
  const script = `var VERSION = ${JSON.stringify(version)};\nvar BASE = ${JSON.stringify(base).replace(/</g, '\\u003c')};\nvar HEAD = ${JSON.stringify(ANSWER_HEAD)};\nvar TAIL = ${JSON.stringify(ANSWER_TAIL)};\n${canonical.toString()}\n${fnv.toString()}\n${answerText.toString()}\n${CLIENT}`;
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
.so-card .so-card.undecided{background:var(--so-warn-bg);padding:var(--so-space-md)}
body>.so-card,body>section{margin-bottom:var(--so-space-lg)}
.more>summary{cursor:pointer;font-size:var(--so-text-caption)}
.reason{margin:var(--so-space-xs) 0;color:var(--so-sub)}
input[type=text]{min-height:44px;width:100%;font:inherit;background:var(--so-th);color:var(--so-fg)}
select{min-height:44px;max-width:100%;font:inherit;background:var(--so-th);color:var(--so-fg)}
textarea{width:100%;font:inherit;background:var(--so-th);color:var(--so-fg)}
#bar{position:sticky;bottom:0;background:var(--so-surface);border-top:1px solid var(--so-line);padding:var(--so-space-sm) var(--so-space-lg)}
label{display:inline-flex;align-items:center;min-height:44px;margin-right:var(--so-space-lg)}
</style>
<script>${SKILL_OUTPUT_THEME_JS}</script></head><body>
<section class="so-card"><h1>値の正本と部品の作りと文の振り分けを選ぶ</h1>
<p>選んでから、いちばん下の「チャットに貼る文を作ってコピーする」を押し、できた文を会話に貼ってください。この画面は、ファイルを保存も書き換えもしません。文には、初めの案から変えたところだけが入ります。</p>
<p>表の案は 8 割ほどが合う見込みで、残りを人が選び直す。</p>
<nav>${c.conflicts?.length ? '<a href="#conflicts">食い違う組</a> / ' : ''}<a href="#values">値の正本</a> /<a href="#parts">部品の作り</a> / <a href="#sentences">文の振り分け</a> / <a href="#holds">保留</a></nav></section>
${c.conflicts?.length ? `<section class="so-card"><h2 id="conflicts">食い違う組(どちらを採るかを選ぶまで文を作れない)</h2><ul>${c.conflicts.map((p) => conflictItem(c, p)).join('')}</ul></section>` : ''}
<section class="so-card"><h2 id="values">値の正本</h2><ul>${values}</ul></section>
<section class="so-card"><h2 id="parts">部品の作り</h2><p>${PART_DEFAULT}</p>${dropped}${parts || '<p>作りが 2 つ以上ある部品は 0 件です。</p>'}${c.looks ? `<h3 id="looks">画面に出た見た目</h3><p>${LOOK_DEFAULT}</p><ul>${looks}</ul>` : ''}</section>
<section class="so-card"><h2 id="sentences">文の振り分け</h2><ul>${sentences || '<li>文は 0 件です。</li>'}</ul></section>
<section class="so-card"><h2 id="holds">保留(選びの対象外)</h2><ul>${holds || '<li>なし</li>'}</ul></section>
<section class="so-card"><h2>今の候補にないため、そのまま残す決定</h2><ul>${kept.map((k) => `<li>${esc(k)}</li>`).join('') || '<li>なし</li>'}</ul></section>
<section class="so-card"><h2 id="paste">チャットに貼る文</h2><textarea id="answer" readonly rows="6" aria-label="チャットに貼る文"></textarea></section>
<div id="bar"><button id="make" type="button">チャットに貼る文を作ってコピーする</button> <span id="msg" aria-live="polite"></span></div>
<script>${script}</script>
</body></html>
`);
}

// 前の決定の選択。この実行の結果のフォルダになければ、隣の結果のフォルダと既定の置き場の、名前が最も新しいものを読む。
export function previousSelection(project, result) {
  // 形のファイルに合う選択だけを、初めの選択にする。
  const parse = (dir) => { const file = path.join(dir, SELECTION_NAME); try { return screenCheck({ 前の選択: { 中身: { 行: shapeLinesMigrated('決定の選択', file, migrateSelection) } } }).前を使う ? migrateSelection(JSON.parse(fs.readFileSync(file, 'utf8'))) : null; } catch { return null; } };
  const under = (dir) => { try { return fs.readdirSync(dir).map((name) => path.join(dir, name)); } catch { return []; } };
  // 無関係なフォルダを読まないように、ほかのフォルダは、名前が開始日時の形のものだけにする。
  const others = [...new Set([...under(path.dirname(path.resolve(result))), ...under(path.join(project, 'design-decision-results'))])].filter((d) => /^\d{4}-\d{2}-\d{2}-\d{4}/.test(path.basename(d))).sort((a, b) => (path.basename(a) < path.basename(b) ? 1 : -1));
  for (const dir of [result, ...others]) { const s = parse(dir); if (s) return s; }
  return null;
}

// 止まる文と、書いた画面の確かめは、決まり 決まり/選ぶ画面の確かめ.sql が決める
const screenCheck = (inputs) => judgeSync({ rules: path.join(HERE, '決まり/選ぶ画面の確かめ.sql'), inputs }).出す物;

export function build(project, tmp, result) {
  const { 問題: [p], 出す物: { 調査: inventory, 所: paths } } = judgeSync({ rules: path.join(HERE, '決まり/find-inventory.sql'), inputs: { スキルのフォルダ: { 値: path.join(HERE, '..') }, プロジェクト: { 値: project } } });
  if (p) throw new InputStop(p.理由, p.直し方);
  const recordFile = path.join(project, RECORD_NAME);
  // 前の決定の記録は、読む直前に、形のファイルで確かめる。
  const bad = fs.existsSync(recordFile) ? shapeLinesMigrated('DESIGN.mdの決定の記録', recordFile, migrateRecord) : [];
  const { 記録の止め: halt } = screenCheck({ 記録: { 中身: { 記録: recordFile, 行: bad } } });
  if (halt) throw new InputStop(halt.理由, halt.直し方);
  const base = buildCandidates({ inventory, recordText: fs.existsSync(recordFile) ? fs.readFileSync(recordFile, 'utf8') : null, tmp });
  writePlace(tmp, paths['フォルダ']);
  const json = JSON.stringify(base, null, 2) + '\n';
  // 版は、前の選択を引き継ぐ前の決定の候補のバイトの sha256 とする。引き継ぎは、画面の初めの選択だけを変える。
  const version = sha64(json);
  writeTemp('決定の候補', path.join(tmp, CANDIDATES_NAME), base);
  // 前の決定の記録で、実行者が書いた例文は、同じ文の規則に引き継ぐので、一時フォルダに写す。
  writeCarried(tmp, fs.existsSync(recordFile) ? carriedFrom(fs.readFileSync(recordFile, 'utf8')) : []);
  const first = baseOf(base);
  const c = applyPrevious(JSON.parse(json), previousSelection(project, result), version);
  // 前の画面と同じ中身のときは、書き換えない
  const html = renderHtml(c, version, first);
  const page = path.join(result, HTML_NAME);
  if (!fs.existsSync(page) || fs.readFileSync(page, 'utf8') !== html) fs.writeFileSync(page, html);
  // 書いたあとの確かめ: 書く先に、中身のあるファイルがある。
  if (!screenCheck({ 画面: { 値: path.join(result, HTML_NAME) } }).画面がある) throw new Error(`${path.join(result, HTML_NAME)} がない`);
  return { 値: c.values.filter((v) => v.candidates.length > 0).length, 部品のまとまり: c.parts.length, ...(c.looks ? { 画面に出た見た目: c.looks.length } : {}), 文: c.sentences.length, 保留: c.holds.length };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  if (argv.length !== 3 || argv.some((a) => !a)) return stop(2, 'build-choices.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-choices.mjs" "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    process.stdout.write(JSON.stringify(build(path.resolve(argv[0]), argv[1], argv[2])) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof InputStop) return stop(1, e.reason, e.next);
    if (e instanceof AssetError) return stop(2, e.reason, e.next);
    return stop(2, `build-choices.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダと結果のフォルダとプロジェクトのファイルを読み書きできるかを確かめてから、もう一度実行する。');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
