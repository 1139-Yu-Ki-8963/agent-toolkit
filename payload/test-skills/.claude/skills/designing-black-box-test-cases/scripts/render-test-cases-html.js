#!/usr/bin/env node
// テストケースの md(1 件以上)から、絞り込みと並べ替えのできる 1 ファイルの HTML を書く。
// 使い方: node render-test-cases-html.js <書く HTML のパス> <テストケースの md のパス> [<テストケースの md のパス> ...]
// 終了コード: 0 は書けた、1 は md を読めないか形が違うか書けない(標準エラーに「失敗:」)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');

const HEADER = ['ID', '機能', '観点', 'テスト条件(テスト対象 × テスト観点)', '前提', '入力', '手順', '期待結果', '使った技法', '優先度', '結果(合格、不合格、未実施)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const KEYS = ['id', 'feature', 'viewpoint', 'condition', 'premise', 'input', 'steps', 'expected', 'technique', 'priority', 'result', 'actual', 'date', 'tester', 'evidence'];

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(1); }

function splitRow(line) {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue; }
    if (t[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

function parseMd(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { fail(file + ' を読めない(' + e.code + ')'); }
  const lines = text.split(/\r?\n/);
  const titleLine = lines.find(l => /^# /.test(l));
  if (!titleLine) fail(file + ' が 1 行目の見出し「# <工程>のテストケース」を持たない');
  const title = titleLine.slice(2).trim();
  const stage = title.replace(/のテストケース$/, '');
  const meta = {};
  for (const l of lines) {
    const m = l.match(/^- (テストベース|テスト環境):\s*(.*)$/);
    if (m && !(m[1] in meta)) meta[m[1]] = m[2];
  }
  const sections = [];
  let current = { heading: null, tables: [], paras: [] };
  sections.push(current);
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^## /.test(l)) { current = { heading: l.slice(3).trim(), tables: [], paras: [] }; sections.push(current); i++; continue; }
    if (/^\|/.test(l) && i + 1 < lines.length && /^\|\s*-/.test(lines[i + 1])) {
      const head = splitRow(l);
      const rows = [];
      i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) { rows.push(splitRow(lines[i])); i++; }
      current.tables.push({ head, rows });
      continue;
    }
    if (current.heading && l.trim() && !/^# /.test(l)) current.paras.push(l.trim());
    i++;
  }
  const main = sections[0].tables[0];
  if (!main || main.head.join('|') !== HEADER.join('|')) fail(file + ' のテストケースの表の見出しの行が 15 列の決まった形でない');
  const cases = main.rows.map(r => {
    if (r.length !== HEADER.length) fail(file + ' の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、15 個でない');
    const o = { stage, file: path.basename(file) };
    KEYS.forEach((k, j) => { o[k] = r[j]; });
    return o;
  });
  return { file: path.basename(file), title, stage, base: meta['テストベース'] || '', env: meta['テスト環境'] || '', cases, sections: sections.slice(1) };
}

const args = process.argv.slice(2);
if (args.length < 2) { process.stderr.write('使い方: node render-test-cases-html.js <書く HTML のパス> <テストケースの md のパス> [...]\n'); process.exit(2); }
const out = args[0];
const docs = args.slice(1).map(parseMd);
const data = JSON.stringify(docs).replace(/</g, '\\u003c');
const pageTitle = docs.length === 1 ? docs[0].title : 'テストケースの一覧';

const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${pageTitle.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</title>
<style>
:root{--bg:#fbfaf7;--fg:#1f2328;--muted:#5b6470;--card:#fff;--line:#d8dde3;--accent:#1f5fae;--accent-bg:#e8f0fb;--soft:#f3f4f6;--sel:#fff3c4;--ok:#1a7f37;--ng:#cf222e}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#15171a;--fg:#e6e8eb;--muted:#a3abb5;--card:#1e2125;--line:#363b42;--accent:#7fb0ff;--accent-bg:#1c2a3d;--soft:#262a30;--sel:#4a3f12;--ok:#56d364;--ng:#ff7b72}}
:root[data-theme="dark"]{--bg:#15171a;--fg:#e6e8eb;--muted:#a3abb5;--card:#1e2125;--line:#363b42;--accent:#7fb0ff;--accent-bg:#1c2a3d;--soft:#262a30;--sel:#4a3f12;--ok:#56d364;--ng:#ff7b72}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.6 "Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,sans-serif}
header{padding:16px;border-bottom:1px solid var(--line)}
h1{font-size:1.3rem;margin:0 0 4px}.sub{color:var(--muted);margin:0}
.bar{display:flex;flex-wrap:wrap;gap:8px 12px;padding:12px 16px;border-bottom:1px solid var(--line);align-items:end}
.bar label{display:flex;flex-direction:column;font-size:.8rem;color:var(--muted)}
.bar select,.bar input{font:inherit;color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:6px;padding:4px 6px;min-width:8em}
.bar .count{margin-left:auto;color:var(--muted)}
.wrap{display:grid;grid-template-columns:240px 1fr;min-height:60vh}
nav{border-right:1px solid var(--line);padding:12px 8px;overflow:auto}
nav ul{list-style:none;margin:0;padding-left:12px}nav>ul{padding-left:0}
nav button{all:unset;cursor:pointer;display:flex;justify-content:space-between;gap:6px;width:100%;padding:2px 6px;border-radius:4px}
nav button:hover{background:var(--soft)}nav button.on{background:var(--accent-bg);color:var(--accent);font-weight:600}
nav .n{color:var(--muted);font-size:.8rem}
main{padding:12px 16px;overflow:auto}
.tablewrap{overflow-x:auto}
table{border-collapse:collapse;width:100%;background:var(--card)}
th,td{border:1px solid var(--line);padding:5px 8px;text-align:left;vertical-align:top}
thead th{background:var(--soft);cursor:pointer;white-space:nowrap;user-select:none}
thead th .s{color:var(--muted);font-size:.75rem}
tbody tr.case{cursor:pointer}tbody tr.case:hover{background:var(--soft)}tbody tr.case.on{background:var(--sel)}
tr.group td{background:var(--accent-bg);color:var(--accent);font-weight:600}
td.cond{max-width:28em}
.r-合格{color:var(--ok);font-weight:600}.r-不合格{color:var(--ng);font-weight:600}
#detail{margin-top:16px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
#detail[hidden]{display:none}
#detail dl{display:grid;grid-template-columns:9em 1fr;gap:6px 14px;margin:0}
#detail dt{color:var(--muted);font-weight:600}#detail dd{margin:0}
#detail ol{margin:0;padding-left:1.4em}
.empty{color:var(--muted)}
details.doc{margin-top:20px}details.doc summary{cursor:pointer;font-weight:600}
details.doc h3{font-size:1rem;margin:16px 0 6px}
@media (max-width:760px){main .tablewrap>table{min-width:760px}.wrap{grid-template-columns:1fr}nav{border-right:none;border-bottom:1px solid var(--line);max-height:30vh}#detail dl{grid-template-columns:1fr}}
</style></head><body>
<header><h1 id="title"></h1><p class="sub" id="sub"></p></header>
<div class="bar">
<label>工程<select id="f-stage"></select></label>
<label>観点(品質特性)<select id="f-quality"></select></label>
<label>優先度<select id="f-priority"></select></label>
<label>結果<select id="f-result"></select></label>
<label>まとめて見る<select id="f-group"><option value="">まとめない</option><option value="feature">機能</option><option value="viewpoint">観点</option><option value="stage">工程</option></select></label>
<label>文字で探す<input id="f-text" type="search" placeholder="ID、条件、手順など"></label>
<span class="count" id="count"></span>
</div>
<div class="wrap"><nav aria-label="機能のツリー" id="tree"></nav>
<main><div class="tablewrap"><table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table></div>
<section id="detail" hidden></section><div id="docs"></div></main></div>
<script id="data" type="application/json">${data}</script>
<script>
const docs=JSON.parse(document.getElementById('data').textContent);
const cases=docs.flatMap(d=>d.cases);
const LABELS={id:'ID',stage:'工程',feature:'機能',viewpoint:'観点',condition:'テスト条件(テスト対象 × テスト観点)',premise:'前提',input:'入力',steps:'手順',expected:'期待結果',technique:'使った技法',priority:'優先度',result:'結果(合格、不合格、未実施)',actual:'実際の結果',date:'実施日',tester:'実施者',evidence:'証跡と不具合の番号'};
const COLS=['id','stage','feature','viewpoint','condition','priority','result'];
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const quality=c=>(c.viewpoint||'').split('/')[0];
const resultOf=c=>c.result||'未記入';
const state={stage:'',quality:'',priority:'',result:'',group:'',text:'',feature:'',sort:'id',dir:1,sel:null};
document.getElementById('title').textContent=docs.length===1?docs[0].title:'テストケースの一覧';
document.getElementById('sub').textContent='テストベース: '+[...new Set(docs.map(d=>d.base))].join('、')+'。md: '+docs.map(d=>d.file).join('、');
function fill(id,vals){const s=document.getElementById(id);s.innerHTML='<option value="">すべて</option>'+[...new Set(vals)].filter(v=>v!=='').map(v=>'<option>'+esc(v)+'</option>').join('');}
fill('f-stage',cases.map(c=>c.stage));fill('f-quality',cases.map(quality));fill('f-priority',['高','中','低'].filter(p=>cases.some(c=>c.priority===p)));fill('f-result',cases.map(resultOf));
for(const [id,k] of [['f-stage','stage'],['f-quality','quality'],['f-priority','priority'],['f-result','result'],['f-group','group'],['f-text','text']]){document.getElementById(id).addEventListener('input',e=>{state[k]=e.target.value;render();});}
function match(c,skipFeature){
 if(state.stage&&c.stage!==state.stage)return false;
 if(state.quality&&quality(c)!==state.quality)return false;
 if(state.priority&&c.priority!==state.priority)return false;
 if(state.result&&resultOf(c)!==state.result)return false;
 if(!skipFeature&&state.feature&&!(c.feature===state.feature||c.feature.startsWith(state.feature+'/')))return false;
 if(state.text){const t=state.text.toLowerCase();if(!Object.values(c).some(v=>String(v).toLowerCase().includes(t)))return false;}
 return true;}
function renderTree(){
 const root={kids:{},n:0};
 for(const c of cases.filter(c=>match(c,true))){let node=root;root.n++;let p='';for(const part of (c.feature||'(機能なし)').split('/')){p=p?p+'/'+part:part;node.kids[part]=node.kids[part]||{kids:{},n:0,path:p};node=node.kids[part];node.n++;}}
 const li=(name,node)=>'<li><button data-f="'+esc(node.path)+'" class="'+(state.feature===node.path?'on':'')+'"><span>'+esc(name)+'</span><span class="n">'+node.n+'</span></button>'+(Object.keys(node.kids).length?'<ul>'+Object.entries(node.kids).map(([k,v])=>li(k,v)).join('')+'</ul>':'')+'</li>';
 document.getElementById('tree').innerHTML='<ul><li><button data-f="" class="'+(state.feature===''?'on':'')+'"><span>すべての機能</span><span class="n">'+root.n+'</span></button></li>'+Object.entries(root.kids).map(([k,v])=>li(k,v)).join('')+'</ul>';
 document.querySelectorAll('#tree button').forEach(b=>b.onclick=()=>{state.feature=b.dataset.f;render();});}
function render(){
 renderTree();
 document.getElementById('head').innerHTML=COLS.map(k=>'<th data-k="'+k+'">'+esc(LABELS[k])+' <span class="s">'+(state.sort===k?(state.dir>0?'▲':'▼'):'')+'</span></th>').join('');
 document.querySelectorAll('#head th').forEach(th=>th.onclick=()=>{const k=th.dataset.k;state.dir=state.sort===k?-state.dir:1;state.sort=k;render();});
 const list=cases.filter(c=>match(c,false)).sort((a,b)=>{const g=state.group;if(g){const x=String(a[g]).localeCompare(String(b[g]),'ja');if(x)return x;}const rank={'高':1,'中':2,'低':3};const y=state.sort==='priority'?(rank[a.priority]||9)-(rank[b.priority]||9):String(a[state.sort]).localeCompare(String(b[state.sort]),'ja',{numeric:true});return y*state.dir||a.stage.localeCompare(b.stage,'ja');});
 let html='',last=null;
 for(const c of list){const key=c.stage+'|'+c.id;if(state.group&&c[state.group]!==last){last=c[state.group];html+='<tr class="group"><td colspan="'+COLS.length+'">'+esc(LABELS[state.group])+': '+esc(last||'(なし)')+' ('+list.filter(x=>x[state.group]===last).length+' 件)</td></tr>';}
  html+='<tr class="case'+(state.sel===key?' on':'')+'" data-key="'+esc(key)+'">'+COLS.map(k=>'<td'+(k==='condition'?' class="cond"':'')+(k==='result'?' class="r-'+esc(resultOf(c))+'"':'')+'>'+esc(k==='result'?resultOf(c):c[k])+'</td>').join('')+'</tr>';}
 document.getElementById('body').innerHTML=html||'<tr><td colspan="'+COLS.length+'" class="empty">条件に合うテストケースはありません</td></tr>';
 document.getElementById('count').textContent=list.length+' 件 / 全 '+cases.length+' 件';
 document.querySelectorAll('tr.case').forEach(tr=>tr.onclick=()=>{state.sel=tr.dataset.key;render();showDetail();});}
function steps(s){const parts=String(s).split(/\\s(?=\\d+\\.\\s)/).map(x=>x.replace(/^\\d+\\.\\s*/,''));return parts.length>1?'<ol>'+parts.map(p=>'<li>'+esc(p)+'</li>').join('')+'</ol>':esc(s);}
function showDetail(){
 const c=cases.find(x=>x.stage+'|'+x.id===state.sel);const el=document.getElementById('detail');if(!c){el.hidden=true;return;}
 el.hidden=false;
 el.innerHTML='<h2 style="margin:0 0 10px;font-size:1.1rem">'+esc(c.stage)+' '+esc(c.id)+'</h2><dl>'+['feature','viewpoint','condition','premise','input','steps','expected','technique','priority','result','actual','date','tester','evidence'].map(k=>'<dt>'+esc(LABELS[k])+'</dt><dd>'+((k==='steps'||k==='expected')?steps(c[k]):(c[k]?esc(c[k]):'<span class="empty">空</span>'))+'</dd>').join('')+'</dl><p class="empty" style="margin:10px 0 0">md: '+esc(c.file)+'。仮-番号は、下の「'+esc(c.stage)+'」の節「仮に決めた点」にある。</p>';}
document.getElementById('docs').innerHTML=docs.map(d=>'<details class="doc"><summary>'+esc(d.stage)+'の節(テスト環境、仮に決めた点、足りない箇所、テストしない範囲、読んだ範囲)</summary><p>テスト環境: '+(d.env?esc(d.env):'<span class="empty">空</span>')+'</p>'+d.sections.map(s=>'<h3>'+esc(s.heading)+'</h3>'+s.paras.map(p=>'<p>'+esc(p)+'</p>').join('')+s.tables.map(t=>'<div class="tablewrap"><table><thead><tr>'+t.head.map(h=>'<th style="cursor:default">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+(t.rows.length?t.rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+t.head.length+'" class="empty">行なし</td></tr>')+'</tbody></table></div>').join('')).join('')+'</details>').join('');
render();
</script></body></html>
`;
try { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, html); } catch (e) { fail(out + ' を書けない(' + e.code + ')'); }
process.stdout.write('書いた: ' + out + '(テストケース ' + docs.reduce((n, d) => n + d.cases.length, 0) + ' 件)\n');
