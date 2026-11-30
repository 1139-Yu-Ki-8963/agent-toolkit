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

function render(store) {
  const data = JSON.stringify(store).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>テストベースへの指摘</title>
<style>
:root{--bg:#fbfaf7;--fg:#1f2328;--muted:#5b6470;--card:#fff;--line:#d8dde3;--accent:#1f5fae;--accent-bg:#e8f0fb;--soft:#f3f4f6;--k1:#9a3412;--k1-bg:#fdeee4;--k2:#b42318;--k2-bg:#fdeceb;--k3:#7a5b00;--k3-bg:#fbf3d6}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#15171a;--fg:#e6e8eb;--muted:#a3abb5;--card:#1e2125;--line:#363b42;--accent:#7fb0ff;--accent-bg:#1c2a3d;--soft:#262a30;--k1:#ffb38a;--k1-bg:#3a2417;--k2:#ff8f86;--k2-bg:#3d1c1a;--k3:#f2d26b;--k3-bg:#36301a}}
:root[data-theme="dark"]{--bg:#15171a;--fg:#e6e8eb;--muted:#a3abb5;--card:#1e2125;--line:#363b42;--accent:#7fb0ff;--accent-bg:#1c2a3d;--soft:#262a30;--k1:#ffb38a;--k1-bg:#3a2417;--k2:#ff8f86;--k2-bg:#3d1c1a;--k3:#f2d26b;--k3-bg:#36301a}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.6 "Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,sans-serif}
header{padding:16px;border-bottom:1px solid var(--line)}
h1{font-size:1.3rem;margin:0 0 4px}.sub{color:var(--muted);margin:0}
.sum{display:flex;flex-wrap:wrap;gap:8px;padding:12px 16px 0}
.sum button{all:unset;cursor:pointer;border:1px solid var(--line);border-radius:8px;padding:6px 12px;background:var(--card)}
.sum button.on{border-color:var(--accent);background:var(--accent-bg)}
.sum b{font-size:1.2rem;margin-right:4px}
.bar{display:flex;flex-wrap:wrap;gap:8px 12px;padding:12px 16px;border-bottom:1px solid var(--line);align-items:end}
.bar label{display:flex;flex-direction:column;font-size:.8rem;color:var(--muted)}
.bar select,.bar input{font:inherit;color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:6px;padding:4px 6px;min-width:8em}
.bar .count{margin-left:auto;color:var(--muted)}
main{padding:12px 16px}
.tablewrap{overflow-x:auto}
table{border-collapse:collapse;width:100%;background:var(--card)}
th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
thead th{background:var(--soft);white-space:nowrap}
td.no{white-space:nowrap;font-weight:600}
td.w{min-width:16em}
.kind{display:inline-block;border-radius:4px;padding:0 6px;font-weight:600;white-space:nowrap}
.k-欠落{color:var(--k1);background:var(--k1-bg)}.k-矛盾{color:var(--k2);background:var(--k2-bg)}.k-曖昧{color:var(--k3);background:var(--k3-bg)}
ul.imp{margin:0;padding-left:1.1em}
.empty{color:var(--muted)}
.note{color:var(--muted);margin:16px 0 0}
@media (max-width:760px){main .tablewrap>table{min-width:900px}}
</style></head><body>
<header><h1>テストベースへの指摘</h1><p class="sub" id="sub"></p></header>
<div class="sum" id="sum"></div>
<div class="bar">
<label>確かめる相手<select id="f-ask"></select></label>
<span class="count" id="count"></span>
</div>
<main><div class="tablewrap"><table><thead><tr><th>番号</th><th>種類</th><th>場所</th><th>何が問題か</th><th>直し方の案</th><th>影響(工程ごと)</th><th>確かめる相手</th></tr></thead><tbody id="body"></tbody></table></div>
<p class="note">欠落: テストベースに書かれていない。矛盾: 2 か所以上で値や決まりが食い違う。曖昧: 2 通り以上に読める。表は、テストベースの上から順(ファイルの順、行の順)に並ぶ。括弧の中の仮-番号と TC-番号は、テストを行う人がテストケースの md で引くための番号。</p></main>
<script id="data" type="application/json">${data}</script>
<script>
const store=JSON.parse(document.getElementById('data').textContent);
const F=store.findings;
const KINDS=['欠落','矛盾','曖昧'],STAGES=['単体','結合','総合'];
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const stagesOf=f=>STAGES.filter(s=>f.impacts[s]);
const state={kind:'',ask:''};
document.getElementById('sub').textContent='テストベース: '+(store.bases.join('、')||'なし')+'。更新した工程: '+(STAGES.filter(s=>store.updated[s]).map(s=>s+'('+store.updated[s]+')').join('、')||'なし');
function fill(id,vals){const s=document.getElementById(id);s.innerHTML='<option value="">すべて</option>'+[...new Set(vals)].map(v=>'<option>'+esc(v)+'</option>').join('');}
fill('f-ask',F.map(f=>f.ask));
document.getElementById('f-ask').addEventListener('input',e=>{state.ask=e.target.value;render();});
function match(f){
 if(state.kind&&f.kind!==state.kind)return false;
 if(state.ask&&f.ask!==state.ask)return false;
 return true;}
function render(){
 document.getElementById('sum').innerHTML=KINDS.map(k=>'<button data-k="'+k+'" class="'+(state.kind===k?'on':'')+'"><b>'+F.filter(f=>f.kind===k).length+'</b>'+k+'</button>').join('');
 document.querySelectorAll('#sum button').forEach(b=>b.onclick=()=>{state.kind=state.kind===b.dataset.k?'':b.dataset.k;render();});
 const list=F.filter(match);
 let html='';
 for(const f of list){
  html+='<tr><td class="no">'+esc(f.no)+'</td><td><span class="kind k-'+esc(f.kind)+'">'+esc(f.kind)+'</span></td><td class="w">'+esc(f.place)+'</td><td class="w">'+esc(f.problem)+'</td><td class="w">'+esc(f.fix)+'</td><td class="w"><ul class="imp">'+stagesOf(f).map(s=>'<li>'+esc(s)+': '+esc(f.impacts[s])+'</li>').join('')+'</ul></td><td>'+esc(f.ask)+'</td></tr>';}
 document.getElementById('body').innerHTML=html||'<tr><td colspan="7" class="empty">'+(F.length?'条件に合う指摘はありません':'指摘はありません')+'</td></tr>';
 document.getElementById('count').textContent=list.length+' 件 / 全 '+F.length+' 件';}
render();
</script></body></html>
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
process.stdout.write(JSON.stringify({ html: out, numbers, count, total: store.findings.length }) + '\n');
