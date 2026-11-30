#!/usr/bin/env node
// テストベースへの指摘(欠落、矛盾、曖昧)を、テストベースを書いた人が読む 1 ファイルの HTML に書く。
// 既にある HTML の指摘は残し、同じ工程の指摘だけを今回の指摘で入れ替える。表は、テストベースのパスの順、場所の最初の行の順に並べる。
// 使い方:
//   node render-test-base-findings-html.js <指摘の HTML のパス> <指摘の材料の JSON のパス>
//   node render-test-base-findings-html.js --list <指摘の HTML のパス>
// 終了コード: 0 は書けた(--list は読めた)、1 は読めないか形が違うか書けない(標準エラーに「失敗:」)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');

const STAGES = ['単体', '結合', '総合'];
const KINDS = ['欠落', '矛盾', '曖昧'];
const TEXT_KEYS = ['kind', 'place', 'problem', 'fix', 'ask', 'impact'];

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(1); }
function usage() {
  process.stderr.write('使い方: node render-test-base-findings-html.js <指摘の HTML のパス> <指摘の材料の JSON のパス>\n'
    + '       node render-test-base-findings-html.js --list <指摘の HTML のパス>\n');
  process.exit(2);
}

function readStore(htmlPath) {
  if (!fs.existsSync(htmlPath)) return { next: 1, bases: [], updated: {}, findings: [] };
  let html;
  try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail(htmlPath + ' を読めない(' + e.code + ')'); }
  const m = html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) fail(htmlPath + ' が、このスクリプトで書いた指摘の HTML でない(データの欄がない)');
  let store;
  try { store = JSON.parse(m[1]); } catch (e) { fail(htmlPath + ' のデータの欄を JSON として読めない'); }
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(store) || !Array.isArray(store.findings) || typeof store.next !== 'number' || !Array.isArray(store.bases) || !isObj(store.updated)
    || !store.findings.every(f => isObj(f) && isObj(f.impacts) && typeof f.n === 'number')) fail(htmlPath + ' のデータの欄の形が違う');
  return store;
}

function readInput(jsonPath) {
  let input;
  try { input = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を JSON として読めない(' + (e.code || e.message) + ')'); }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) fail(jsonPath + ' が JSON のオブジェクトでない');
  if (!STAGES.includes(input.stage)) fail(jsonPath + ' の stage が、単体、結合、総合のどれでもない');
  if (!Array.isArray(input.base) || !input.base.every(b => typeof b === 'string')) fail(jsonPath + ' の base が文字の配列でない');
  if (!Array.isArray(input.findings)) fail(jsonPath + ' の findings が配列でない');
  const keys = new Set();
  const sames = new Set();
  input.findings.forEach((f, i) => {
    const where = jsonPath + ' の findings の ' + (i + 1) + ' 件目';
    if (f === null || typeof f !== 'object' || Array.isArray(f)) fail(where + ' がオブジェクトでない');
    if (!f.key) fail(where + ' が key を持たない');
    if (f.same !== undefined && typeof f.same !== 'string') fail(where + '(' + f.key + ')の same が文字でない');
    if (f.same) {
      if (sames.has(f.same)) fail(where + '(' + f.key + ')の same「' + f.same + '」が、ほかの件と重なる(同じ指摘は 1 件に束ねる)');
      sames.add(f.same);
    }
    if (keys.has(f.key)) fail(where + ' の key「' + f.key + '」が重なる');
    keys.add(f.key);
    for (const k of TEXT_KEYS) if (typeof f[k] !== 'string' || !f[k].trim()) fail(where + '(' + f.key + ')が ' + k + ' を持たない');
    if (!KINDS.includes(f.kind)) fail(where + '(' + f.key + ')の kind が、欠落、矛盾、曖昧のどれでもない');
    if (typeof f.file !== 'string' || !input.base.includes(f.file)) fail(where + '(' + f.key + ')の file が、base にあるテストベースのパスでない');
    if (!Number.isInteger(f.line) || f.line < 1) fail(where + '(' + f.key + ')の line が、1 以上の整数でない');
  });
  return input;
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 影響の文の TC-番号を、その工程のテストケースの HTML のカードへのリンクにする
const caseLinks = (stage, s) => esc(s).replace(/TC-\d+/g, id => '<a class="mono" href="テストケース-' + stage + '.html#' + id.toLowerCase() + '">' + id + '</a>');

function render(store) {
  const data = JSON.stringify(store).replace(/</g, '\\u003c');
  const F = store.findings;
  const by = Object.fromEntries(STAGES.map(s => [s, F.filter(f => f.impacts[s])]));
  const kinds = k => F.filter(f => f.kind === k).length;
  const asks = [...new Set(F.map(f => f.ask))].map(a => '<tr><td>' + esc(a) + '</td><td class="mono">' + F.filter(f => f.ask === a).length + ' 件</td></tr>').join('');
  const summary = STAGES.map(s => `<div id="${s}" class="box col"><div class="row"><span class="lbl">${s}に影響のある指摘</span><a href="テストケース-${s}.html" class="small">${s}の仕様書へ</a></div>
<div class="num">${by[s].length} <small>件</small></div><div class="chips">${by[s].map(f => '<a class="chip" href="#' + esc(f.no) + '">' + esc(f.no) + '</a>').join('') || '<span class="sub">なし</span>'}</div></div>`).join('\n');
  const rows = F.map(f => `<tr id="${esc(f.no)}"><td class="mono">${esc(f.no)}</td><td><span class="kind k-${esc(f.kind)}">${esc(f.kind)}</span></td><td class="sub">${esc(f.place)}</td><td>${esc(f.problem)}</td><td>${esc(f.fix)}</td>
<td>${STAGES.filter(s => f.impacts[s]).map(s => '<div class="imp"><span class="stg">' + s + '</span> ' + caseLinks(s, f.impacts[s]) + '</div>').join('')}</td><td>${esc(f.ask)}</td></tr>`).join('\n');
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>テストベースへの指摘</title>
<style>
:root{--bg:#f5f6f8;--card:#fff;--fg:#1c2430;--muted:#566273;--line:#d9dee6;--head:#eef1f5;--accent:#2f5d8a;--hl:#fff8e6;--k1:#7a4f00;--k1-bg:#fbf0d9;--k2:#9c2a20;--k2-bg:#fbe4e2;--k3:#2f5d8a;--k3-bg:#e3ecf6}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#15181d;--card:#1d2127;--fg:#e4e7ec;--muted:#a3acb8;--line:#343a44;--head:#252a32;--accent:#8db4e2;--hl:#3a3018;--k1:#f0c46b;--k1-bg:#3a3018;--k2:#ff8a80;--k2-bg:#3d1c1a;--k3:#8db4e2;--k3-bg:#22324a;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#15181d;--card:#1d2127;--fg:#e4e7ec;--muted:#a3acb8;--line:#343a44;--head:#252a32;--accent:#8db4e2;--hl:#3a3018;--k1:#f0c46b;--k1-bg:#3a3018;--k2:#ff8a80;--k2-bg:#3d1c1a;--k3:#8db4e2;--k3-bg:#22324a;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.7 "Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,sans-serif}
a{color:var(--accent)}
.page{max-width:1180px;margin:0 auto;padding:24px max(16px,env(safe-area-inset-right,0px)) 64px max(16px,env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:24px}
.topnav{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between}
.topnav nav{display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card)}
.topnav a{padding:6px 16px;color:var(--muted);text-decoration:none}.topnav a.on{background:var(--accent);color:#fff;font-weight:500}
h1{margin:0;font-size:28px;line-height:1.3}
.sub{color:var(--muted);font-size:13.5px}.small{font-size:13px}.lbl{font-size:12px;color:var(--muted);letter-spacing:.04em}
.mono{font-family:ui-monospace,"SF Mono",Menlo,monospace;font-size:12px;white-space:nowrap}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.grid21{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:12px;font-size:14px}
.box{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 16px;min-width:0}.col{display:flex;flex-direction:column;gap:6px}.row{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.num{font-size:24px;font-weight:700;line-height:1.2}.num small{font-size:14px;font-weight:400;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:4px}.chip{font-family:ui-monospace,Menlo,monospace;font-size:12px;background:var(--head);border-radius:4px;padding:0 6px;text-decoration:none}
.box ul{margin:4px 0 0;padding-left:1.2em}.box table{width:100%;border-collapse:collapse;font-size:13px}.box table td{padding:2px 0}
.scroll{overflow-x:auto}
.mx{border-collapse:collapse;font-size:13.5px;background:var(--card);width:100%;min-width:1120px}
.mx th,.mx td{border:1px solid var(--line);padding:8px 10px;vertical-align:top;text-align:left}.mx thead th{background:var(--head);font-size:12px;font-weight:500;color:var(--muted)}
.kind{font-size:12px;font-weight:500;border-radius:4px;padding:1px 8px;white-space:nowrap}
.k-欠落{background:var(--k1-bg);color:var(--k1)}.k-矛盾{background:var(--k2-bg);color:var(--k2)}.k-曖昧{background:var(--k3-bg);color:var(--k3)}
.imp{margin-bottom:4px}.stg{font-size:11px;font-weight:500;color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:0 5px;margin-right:2px}
tr:target td{background:var(--hl)}
@media (max-width:760px){.grid3,.grid21{grid-template-columns:1fr}}
</style></head><body>
<div class="page">
<div class="topnav"><nav aria-label="工程">${STAGES.map(s => '<a href="テストケース-' + s + '.html">' + s + '</a>').join('')}</nav>
<nav aria-label="ページ"><a href="#" class="on">テストベースへの指摘</a><a href="テストケース-単体.html#coverage">網羅表</a><a href="テストケース-単体.html#spec">テスト仕様書</a></nav></div>
<div><h1>テストベースへの指摘</h1>
<p class="sub">確認する人が、テストベースをどこからどう直すかを決めるための一覧。このレポートは、出力先のフォルダ 1 つに 1 つで、そのフォルダに出したテストベース一式(${esc(store.bases.join('、') || 'なし')})を扱う。1 行が 1 件の指摘(場所 1 つと問題 1 つ)で、テストベースのファイルの順、行の順に並ぶので、上から順に直せる。工程をまたいで 1 つの一覧で、各行の「影響」に、どの工程のどのテストケースと仮に決めた点に効くかを書く。</p>
<p class="small"><b>テストベース</b>: テストのために集めた情報で、仕様書、画面定義書、要件定義書、API の仕様のような、文字で書かれたインプット資料。ソースコード、テストケース、テスト計画書は含まない。</p>
<p class="sub">更新した工程: ${esc(STAGES.filter(s => store.updated[s]).map(s => s + '(' + store.updated[s] + ')').join('、') || 'なし')}</p></div>
<div class="grid3">
${summary}
</div>
<div class="grid21">
<div class="box"><div class="lbl">直し方の選び方(確認する人)</div><ul>
<li>テストベースの誤りなら、「直し方の案」を見て、テストベースを直す。自分で直せないときは、「確かめる相手」に渡す。</li>
<li>指摘そのものが誤り(AI の作り方の誤り)なら、チャットで伝える。</li>
<li>今回は直さないと決めたものは、そのままにする。スキルは、この決定を記録しない。</li>
<li>直したら、スキルを流し直す。直った指摘は、次の回に、その工程の一覧から消える。</li></ul></div>
<div class="box"><div class="lbl">確かめる相手ごとの件数(全 ${F.length} 件。欠落 ${kinds('欠落')}、矛盾 ${kinds('矛盾')}、曖昧 ${kinds('曖昧')})</div><table><tbody>${asks || '<tr><td class="sub">なし</td></tr>'}</tbody></table></div>
</div>
<section class="scroll"><table class="mx"><thead><tr><th>番号</th><th>種類</th><th style="width:15%">場所</th><th style="width:20%">何が問題か</th><th style="width:18%">直し方の案</th><th style="width:27%">影響(工程ごと)</th><th>確かめる相手</th></tr></thead><tbody>
${rows || '<tr><td colspan="7" class="sub">指摘はありません</td></tr>'}
</tbody></table></section>
<p class="sub">欠落: テストベースに書かれていない。矛盾: 2 か所以上で値や決まりが食い違う。曖昧: 2 通り以上に読める。</p>
</div>
<script id="data" type="application/json">${data}</script>
</body></html>
`;
}

const args = process.argv.slice(2);
if (args[0] === '--list') {
  if (args.length !== 2) usage();
  const store = readStore(args[1]);
  process.stdout.write(JSON.stringify(store.findings.map(f => ({ no: f.no, kind: f.kind, place: f.place, problem: f.problem, stages: STAGES.filter(s => f.impacts[s]) })), null, 1) + '\n');
  process.exit(0);
}
if (args.length !== 2) usage();
const [out, inputPath] = args;
const store = readStore(out);
const input = readInput(inputPath);
const byNo = new Map(store.findings.map(f => [f.no, f]));
for (const f of input.findings) if (f.same && !byNo.has(f.same)) fail(inputPath + ' の ' + f.key + ' の same「' + f.same + '」が、' + out + ' にない');

// 同じ工程の前の影響を外し、どの工程の影響も持たなくなった指摘を消す(直ったか、今回は見つからなかった指摘)。
const before = new Set(store.findings.filter(f => f.impacts[input.stage]).map(f => f.no));
for (const f of store.findings) delete f.impacts[input.stage];
const numbers = {};
for (const f of input.findings) {
  let target = f.same ? byNo.get(f.same) : null;
  if (!target) {
    target = { n: store.next, no: '指摘-' + store.next, impacts: {} };
    store.next++;
    store.findings.push(target);
    byNo.set(target.no, target);
  }
  for (const k of ['kind', 'place', 'problem', 'fix', 'ask', 'file', 'line']) target[k] = f[k];
  target.impacts[input.stage] = target.impacts[input.stage] ? target.impacts[input.stage] + '。' + f.impact : f.impact;
  numbers[f.key] = target.no;
}
store.bases = [...new Set([...store.bases, ...input.base])];
const fileRank = f => { const i = store.bases.indexOf(f.file); return i < 0 ? Infinity : i; };
const lineOf = f => (Number.isInteger(f.line) ? f.line : Infinity);
store.findings = store.findings.filter(f => Object.keys(f.impacts).length > 0)
  .sort((a, b) => (fileRank(a) - fileRank(b)) || (lineOf(a) - lineOf(b)) || (a.n - b.n));
const now = new Date();
store.updated[input.stage] = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

try { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, render(store)); } catch (e) { fail(out + ' を書けない(' + e.code + ')'); }
const count = {};
for (const k of KINDS) count[k] = new Set(input.findings.filter(f => f.kind === k).map(f => numbers[f.key])).size;
// 前の回との差: この工程の影響を、前の回に持っていた指摘と、今回持つ指摘を比べる。
const after = new Set(Object.values(numbers));
const byNum = (a, b) => a.slice(3) - b.slice(3);
const diff = {
  removed: [...before].filter(n => !after.has(n)).sort(byNum),
  added: [...after].filter(n => !before.has(n)).sort(byNum),
  kept: [...after].filter(n => before.has(n)).sort(byNum),
};
process.stdout.write(JSON.stringify({ html: out, numbers, count, total: store.findings.length, diff }) + '\n');
