#!/usr/bin/env node
// レポートの中身の JSON と写真の一覧の JSON を、中に持つ雛形に入れ、左に目次、右に目次で選んだ 1 つの画面を出し、画面写真を埋め込んだ 1 ファイルで完結する HTML の崩れのレポートを書く。
// 使い方: node render-report.js <レポートの中身の JSON のパス> <写真の一覧の JSON のパス> <書き出す HTML のパス>
// 終了コード: 0 は正常(標準出力に「書いた:」で始まる 1 行)、2 は呼び出しの誤り(引数の数の誤りと、JSON か画面写真を読めないか形が違うか HTML を書けないこと。標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');

const WEIGHT = { '使う人が困る': 'w1', '読みにくい': 'w2', '気になる': 'w3' };
const RESULT = { '直す': 'r-fix', '決める': 'r-decide', '問題なし': 'r-ok', '対象外': 'r-out', '別の観点に記載': 'r-out' };
const STYLE = '[hidden]{display:none!important}:root{--bg:#F3F5F8;--ink:#1B1F24;--line:#DDE1E7;--sub:#5A6472}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:"Hiragino Sans","Yu Gothic UI","Noto Sans JP",system-ui,sans-serif;font-size:15px;line-height:1.7}'
  + '.app{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:100vh}nav{background:#FFF;color:#1F2A37;border-right:1px solid #D5DAE1;padding:20px 0;position:sticky;top:0;height:100vh;overflow-y:auto}nav h1{font-size:15px;margin:0 20px 12px;line-height:1.5}nav p{margin:16px 20px 4px;font-size:12px;font-weight:700;color:#5A6472}'
  + 'nav button{display:flex;justify-content:space-between;gap:8px;width:100%;min-height:40px;padding:8px 20px;border:0;border-left:3px solid transparent;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}nav button:hover{background:#F3F5F8}nav button[aria-current="true"]{background:#E8F0FA;color:#173B6C;border-left-color:#1F4E8C;font-weight:700}'
  + 'main{padding:28px clamp(16px,4vw,40px) 64px;min-width:0}.view{display:flex;flex-direction:column;gap:20px;max-width:1080px}.view[hidden]{display:none}.box{background:#FFF;border:1px solid var(--line);border-radius:10px;padding:clamp(16px,3vw,24px);display:flex;flex-direction:column;gap:12px;min-width:0}h2{margin:0;font-size:22px;line-height:1.4}h3{margin:0;font-size:18px;line-height:1.5}h4{margin:0;font-size:13px;color:var(--sub)}p{margin:0}'
  + '.lead{font-size:18px;font-weight:700;line-height:1.6}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px}.stat{background:#FFF;border:1px solid var(--line);border-radius:10px;padding:14px 18px}.stat b{display:block;font-size:30px;line-height:1.2;font-variant-numeric:tabular-nums}.stat.on{background:#1F4E8C;border-color:#1F4E8C;color:#FFF}'
  + '.tbl{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:560px}th,td{padding:10px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;overflow-wrap:anywhere}th{font-size:13px;color:var(--sub);background:#F3F5F8}tr.go{cursor:pointer}tr.go:hover td{background:#E8F0FA}td.no{font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}'
  + '.tag{display:inline-block;padding:1px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap}.w1{background:#FBE1DC;color:#8C1D0A}.w2{background:#FDF1E3;color:#8A4B08}.w3{background:#EEF0F3;color:#3A424E}.decide{background:#E8F0FA;color:#1D4E9E}'
  + '.r-fix{color:#A3260F;font-weight:700}.r-ok{color:#17573A;font-weight:700}.r-decide{color:#1D4E9E;font-weight:700}.r-out{color:#5A6472;font-weight:700}nav .r{font-size:12px;white-space:nowrap}'
  + 'dl{margin:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 16px}dt{font-size:13px;font-weight:700;color:var(--sub)}dd{margin:0;overflow-wrap:anywhere}.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px}.want,.got{border-radius:8px;padding:12px 14px}.want{background:#F0F2F5}.got{background:#FBE1DC}'
  + '.pager{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.pager button{min-width:40px;min-height:40px;padding:4px 12px;border:1px solid var(--line);border-radius:8px;background:#FFF;color:var(--ink);font:inherit;cursor:pointer}.pager button[aria-current="true"]{background:#1F4E8C;border-color:#1F4E8C;color:#FFF;font-weight:700}.pager button:disabled{opacity:.4;cursor:default}'
  + 'figure{margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}figure img{display:block;max-width:100%;height:auto;border:1px solid var(--line);border-radius:6px;background:#FFF}figcaption{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:13px;color:var(--sub)}.d-sample{background:#EEF6F1;color:#17573A}.d-worst{background:#FDF1E3;color:#8A4B08}'
  + '.whole{align-self:flex-start;min-height:36px;padding:4px 14px;border:1px solid var(--line);border-radius:8px;background:#FFF;color:var(--ink);font:inherit;font-size:13px;cursor:pointer}.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px}ul.vals{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px}ul.vals li{max-width:100%;padding:2px 10px;border:1px solid var(--line);border-radius:6px;background:#F3F5F8;font-size:13px;overflow-wrap:anywhere}.ref{border:0;background:none;padding:0;color:#1F4E8C;font:inherit;text-decoration:underline;cursor:pointer}'
  + '@media (max-width:760px){.app{grid-template-columns:minmax(0,1fr)}nav{position:static;height:auto;border-right:0;border-bottom:1px solid #D5DAE1}dl{grid-template-columns:minmax(0,1fr)}}';
const SCRIPT = 'const views=[...document.querySelectorAll(".view")],links=[...document.querySelectorAll("nav button")];'
  + 'function show(id,no){views.forEach(v=>{v.hidden=v.id!==id});links.forEach(b=>b.setAttribute("aria-current",String(b.dataset.view===id)));if(no)pick(id,no);window.scrollTo(0,0)}'
  + 'function pick(id,no){const v=document.getElementById(id);v.querySelectorAll(".fix").forEach(c=>{c.hidden=c.dataset.no!==String(no)});v.querySelectorAll(".pager [data-no]").forEach(b=>b.setAttribute("aria-current",String(b.dataset.no===String(no))));const nos=[...v.querySelectorAll(".fix")].map(c=>c.dataset.no),i=nos.indexOf(String(no));const p=v.querySelector(".prev"),n=v.querySelector(".next");const pos=v.querySelector(".pos");if(pos)pos.textContent=(i+1)+" / "+nos.length+" 件目";if(p){p.disabled=i<=0;p.dataset.go=nos[i-1]||""}if(n){n.disabled=i>=nos.length-1;n.dataset.go=nos[i+1]||""}}'
  + 'document.addEventListener("click",e=>{const t=e.target.closest("[data-view],[data-no],[data-go],[data-fix],.whole");if(!t)return;'
  + 'if(t.classList.contains("whole")){const f=t.closest(".photos");const on=f.classList.toggle("full");f.querySelectorAll("img").forEach(i=>{i.src=on?i.dataset.full:i.dataset.crop});t.textContent=on?"切り出しに戻す":"画面の全体を見る";return}'
  + 'if(t.dataset.fix){const c=document.querySelector(\'.fix[data-no="\'+t.dataset.fix+\'"]\');if(c)show(c.closest(".view").id,t.dataset.fix);return}'
  + 'if(t.dataset.view){show(t.dataset.view);return}if(t.dataset.go){pick(t.closest(".view").id,t.dataset.go);return}if(t.dataset.no)pick(t.closest(".view").id,t.dataset.no)});'
  + 'document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("tr.go"))e.target.click()});'
  + 'document.querySelectorAll(".view").forEach(v=>{const c=v.querySelector(".fix");if(c)pick(v.id,c.dataset.no)});';
const USAGE = '使い方: node render-report.js <レポートの中身の JSON のパス> <写真の一覧の JSON のパス> <書き出す HTML のパス>\n';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const screenName = d => (typeof d.name === 'string' && d.name.trim() !== '' ? d.name : d.target);
const str = v => typeof v === 'string' && v.trim() !== '';
function need(ok, msg) { if (!ok) throw new Error(msg); }

function check(d, p) {
  need(d && str(d.target) && str(d.conclusion) && d.counts && Array.isArray(d.viewpoints) && Array.isArray(d.fixes) && Array.isArray(d.decisions) && Array.isArray(d.conditions), 'target、conclusion、counts、viewpoints、fixes、decisions、conditions のどれかがない');
  need(d.viewpoints.length === 12, 'viewpoints が 12 の観点を持たない');
  need(Boolean(p && p.overview && str(p.overview.sample) && str(p.overview.worst) && p.fixes), '写真の一覧が、まとめの 1 組か fixes を持たない');
  d.fixes.forEach(f => {
    const s0 = p.fixes[f.no];
    need(['title', 'expected', 'actual', 'fix', 'where'].every(k => str(f[k])) && (str(f.frameLabel) || noFrame(f, s0)) && Object.hasOwn(WEIGHT, f.weight), '直すところ ' + f.no + ' の文の欄が空か、重さが違う');
    const s = p.fixes[f.no];
    need(Boolean(s && ['sample', 'worst'].every(k => s[k] && str(s[k].full) && str(s[k].crop))), '直すところ ' + f.no + ' の写真が、ふだんのデータと点検用のデータの 1 組を持たない');
  });
  d.decisions.forEach(f => need(['title', 'expected', 'actual', 'candidates', 'recommend'].every(k => str(f[k])), '決めてほしいこと ' + f.no + ' の文の欄が空'));
}

// 赤い枠が 0 のとき(下書きの photo.frames が空か、描けなかったとき)は、frameLabel を持たなくてよい。
const noFrame = (f, s) => !(f.photo && Array.isArray(f.photo.frames) && f.photo.frames.length > 0) || (s && s.frames === 0);
const frameText = (f, s) => !(f.photo && Array.isArray(f.photo.frames) && f.photo.frames.length > 0) ? '赤い枠なし(画面の全体)' : s && s.frames === 0 ? '赤い枠なし(隠れて写らない所)' : f.frameLabel;
const resultText = r => (r.kind === '問題なし' || (r.kind === '対象外' && r.n === 0) ? r.kind : r.kind + ' ' + r.n);
const valueList = (vs, layout) => {
  if (layout) return 'なし(値によらない)';
  if (!vs.length) return 'なし';
  const own = vs.filter(v => !v.sameRow), row = vs.filter(v => v.sameRow), fmt = l => l.map(v => v.label + '(' + v.item + ')').join('、');
  return [own.length ? fmt(own) : '', row.length ? '同じ行に入れた値: ' + fmt(row) : ''].filter(Boolean).join('。');
};
const refs = s => esc(s).replace(/(直すところ|決めてほしいこと) (\d+)/g, (m, a, n) => (a === '直すところ' ? '<button class="ref" data-fix="' + n + '">' + m + '</button>' : m));

function render(d, p, read) {
  check(d, p);
  const img = (f, alt) => 'data:image/png;base64,' + read(f).toString('base64');
  const vpIndex = new Map(d.viewpoints.map((v, i) => [v.id, 'vp' + (i + 1)]));
  const figure = (side, ph, label, cond, tag) => '<figure><figcaption><span class="tag ' + (side === 'sample' ? 'd-sample">ふだんのデータ' : 'd-worst">' + esc(tag || '点検用のデータ')) + '</span>' + esc(cond) + '</figcaption><img alt="' + esc(label) + '" src="' + img(ph.crop) + '" data-crop="' + img(ph.crop) + '" data-full="' + img(ph.full) + '"></figure>';
  const fixCard = f => {
    const ph = p.fixes[f.no];
    return '<article class="box fix" data-no="' + f.no + '"><div class="pager-head" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><h4 style="font-size:15px;color:var(--ink)">直すところ ' + f.no + '</h4><span class="tag ' + WEIGHT[f.weight] + '">' + esc(f.weight) + '</span></div>'
      + '<h3>' + esc(f.title) + '</h3><div class="two"><div class="want"><h4>本来の表示</h4><p>' + refs(f.expected) + '</p></div><div class="got"><h4>実際の表示</h4><p>' + refs(f.actual) + '</p></div></div>'
      + '<dl><dt>入れた値(項目)</dt><dd>' + esc(valueList(f.values, f.viewpoint === '画面の条件')) + '</dd></dl>'
      + '<div class="photos" style="display:flex;flex-direction:column;gap:10px"><div class="two">' + figure('sample', ph.sample, '直すところ ' + f.no + ' のふだんのデータの画面写真', f.photo.conditionLabel) + figure('worst', ph.worst, '直すところ ' + f.no + ' の点検用のデータの画面写真', f.photo.conditionLabel, f.photo.stateLabel) + '</div><button class="whole" type="button">画面の全体を見る</button></div>'
      + '<dl><dt>赤い枠が囲んでいる所</dt><dd>' + esc(frameText(f, ph)) + '</dd><dt>直し方</dt><dd>' + refs(f.fix) + '</dd><dt>直す場所</dt><dd class="mono">' + esc(f.where) + '</dd></dl></article>';
  };
  const decisionCard = f => '<article class="box"><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><h4 style="font-size:15px;color:var(--ink)">決めてほしいこと ' + f.no + '</h4><span class="tag decide">決める</span></div><h3>' + esc(f.title) + '</h3>'
    + '<div class="two"><div class="want"><h4>本来の表示</h4><p>' + refs(f.expected) + '</p></div><div class="got"><h4>実際の表示</h4><p>' + refs(f.actual) + '</p></div></div>'
    + '<dl><dt>入れた値(項目)</dt><dd>' + esc(valueList(f.values, false)) + '</dd><dt>出る条件</dt><dd>' + esc(f.conditions.join('、')) + '</dd><dt>候補</dt><dd>' + refs(f.candidates) + '</dd><dt>勧めと理由</dt><dd>' + refs(f.recommend) + '</dd></dl></article>';
  const fixesOf = v => d.fixes.filter(f => f.viewpoint === v.id), decisionsOf = v => d.decisions.filter(f => f.viewpoint === v.id);
  const sorted = [...d.fixes].sort((a, b) => Object.keys(WEIGHT).indexOf(a.weight) - Object.keys(WEIGHT).indexOf(b.weight) || a.no - b.no);
  const summary = '<section class="view" id="summary"><p class="lead">' + esc(d.conclusion) + '</p>'
    + '<div class="stats"><div class="stat on">直すところ<b>' + d.counts.fixes + ' 件</b></div><div class="stat">決めてほしいこと<b>' + d.counts.decisions + ' 件</b></div><div class="stat">問題がなかった値<b>' + d.counts.okValues + ' 件</b></div></div>'
    + '<div class="box"><h3>点検した画面</h3><dl><dt>画面の名前</dt><dd>' + esc(screenName(d)) + '</dd>' + (d.target !== screenName(d) ? '<dt>' + esc(d.targetLabel || '場所') + '</dt><dd class="mono">' + esc(d.target) + '</dd>' : '') + '<dt>点検した範囲</dt><dd class="mono">' + esc(d.scope) + '</dd><dt>条件</dt><dd>' + esc(d.conditions.map(c => c.label).join('、')) + '</dd></dl></div>'
    + '<div class="box"><h3>直すところの一覧</h3>' + (sorted.length ? '<div class="tbl"><table><thead><tr><th>番号</th><th>困り方</th><th>起きることと困ること</th><th>出る条件</th><th>観点</th></tr></thead><tbody>' + sorted.map(f => '<tr class="go" data-fix="' + f.no + '" tabindex="0"><td class="no">' + f.no + '</td><td><span class="tag ' + WEIGHT[f.weight] + '">' + esc(f.weight) + '</span></td><td>' + esc(f.title) + '</td><td>' + esc(f.conditions.join('、')) + '</td><td>' + esc(f.viewpointLabel) + '</td></tr>').join('') + '</tbody></table></div>' : '<p>なし</p>') + '</div>'
    + '<div class="box"><h3>点検の観点と結果</h3><div class="tbl"><table><thead><tr><th>観点</th><th>問い</th><th>答え</th><th>結果</th></tr></thead><tbody>' + d.viewpoints.map(v => '<tr class="go" data-view="' + vpIndex.get(v.id) + '" tabindex="0"><td>' + esc(v.label) + '</td><td>' + esc(v.question) + '</td><td>' + esc(v.answer) + '</td><td class="' + RESULT[v.result.kind] + '">' + esc(resultText(v.result)) + '</td></tr>').join('') + '</tbody></table></div></div>'
    + '<div class="box"><h3>この点検でしたこと</h3><p>ふだんのデータは、画面がふだん読むデータです。点検用のデータは、観点ごとに決まった値を入れた ' + d.data.worstRows + ' 行のデータです。このほかに、0 件、1 件、1,000 件' + (d.data.stopRows ? 'と、値がない行 ' + d.data.stopRows + ' 行の処理が止まる値' : '') + 'の組を入れ、6 つの条件で、画面の要素ごとの位置と大きさを測りました。</p>'
    + '<div class="two"><figure><figcaption><span class="tag d-sample">ふだんのデータ</span>ふだんの幅</figcaption><img alt="ふだんのデータの画面写真" src="' + img(p.overview.sample) + '"></figure><figure><figcaption><span class="tag d-worst">点検用のデータ</span>ふだんの幅</figcaption><img alt="点検用のデータの画面写真" src="' + img(p.overview.worst) + '"></figure></div></div></section>';
  const views = d.viewpoints.map(v => {
    const fx = fixesOf(v), dc = decisionsOf(v);
    const vals = v.id === '画面の条件' ? '<p>なし(値によらない)</p>' : v.values.length || v.rejected.length ? '<ul class="vals">' + v.values.map(x => '<li>' + esc(x.label + '(' + x.item + ')') + '</li>').join('') + v.rejected.map(x => '<li>' + esc(x.label + '(' + x.item + ')、' + x.reason) + '</li>').join('') + '</ul>' : '<p>なし</p>';
    const pager = fx.length >= 2 ? '<p>この観点の直すところは ' + fx.length + ' 件です(まとめの一覧の ' + fx.map(f => f.no).join('、') + ' 番)。1 件ずつ出します。</p><div class="pager"><button class="prev" type="button">前へ</button>' + fx.map((f, i) => '<button type="button" aria-label="直すところ ' + f.no + '" data-no="' + f.no + '">' + (i + 1) + '</button>').join('') + '<button class="next" type="button">次へ</button><span class="pos">1 / ' + fx.length + ' 件目</span></div>' : '';
    return '<section class="view" id="' + vpIndex.get(v.id) + '" hidden><h2>' + esc(v.label) + '</h2><div class="box"><dl><dt>問い</dt><dd>' + esc(v.question) + '</dd><dt>答え</dt><dd><span class="' + RESULT[v.result.kind] + '">' + refs(v.answer) + '</span></dd><dt>入れた値</dt><dd>' + vals + '</dd></dl></div>' + pager + fx.map(fixCard).join('') + dc.map(decisionCard).join('') + '</section>';
  }).join('');
  const conds = '<section class="view" id="conds" hidden><h2>条件ごとの数</h2><div class="box"><div class="tbl"><table style="min-width:320px"><thead><tr><th>条件</th><th>直すところ</th></tr></thead><tbody>' + d.conditions.map(c => '<tr><td>' + esc(c.label) + '</td><td class="no">' + c.fixes + ' 件</td></tr>').join('') + '</tbody></table></div></div></section>';
  const nav = '<nav aria-label="目次"><h1>' + esc(screenName(d)) + ' の崩れのレポート</h1><button type="button" data-view="summary" aria-current="true">まとめ</button><p>観点ごと</p>'
    + d.viewpoints.map(v => '<button type="button" data-view="' + vpIndex.get(v.id) + '"><span>' + esc(v.label) + '</span><span class="r ' + RESULT[v.result.kind] + '">' + esc(resultText(v.result)) + '</span></button>').join('')
    + '<p>そのほか</p><button type="button" data-view="conds">条件ごとの数</button></nav>';
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>崩れのレポート</title><style>' + STYLE + '</style></head><body><div class="app">' + nav + '<main>' + summary + views + conds + '</main></div><script>' + SCRIPT + '</script></body></html>\n';
}

function main(argv) {
  if (argv.length !== 3) { process.stderr.write(USAGE); return 2; }
  try {
    const d = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    const p = JSON.parse(fs.readFileSync(argv[1], 'utf8'));
    fs.writeFileSync(argv[2], render(d, p, f => fs.readFileSync(f)));
    process.stdout.write('書いた: ' + argv[2] + '(直すところ ' + d.counts.fixes + ' 件、決めてほしいこと ' + d.counts.decisions + ' 件、問題がなかった値 ' + d.counts.okValues + ' 件)\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { check, render };
