#!/usr/bin/env node
// 崩れのレポートの中身の JSON 1 本から、見つかった崩れごとに見本と最悪の画面写真を埋め込んだ、1 ファイルで完結する HTML の崩れのレポートを書く。
// 使い方: node render-report.js <崩れのレポートの中身の JSON のパス> <書き出す HTML のパス>
// 終了コード: 0 は正常(標準出力に「書いた:」で始まる 1 行)、2 は呼び出しの誤り(引数の数の誤りと、JSON か画面写真を読めないか形が違うか HTML を書けないこと。標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');

const CONDITIONS = ['実際の幅', '320px', '最大の幅', '拡大 200%', 'ダークモード'];
const SEVERITIES = { '表示が壊れる': 'sev1', '見た目が崩れる': 'sev2', '壊れる手前': 'sev3' };
const HOWS = { '画面で見た': 'seen', 'CSS から推し量った': 'guess' };
const NO_PHOTO = '撮れなかった(CSS から推し量った)';
const STYLE = 'body{margin:0;background:#F4F4F1;color:#17191C;font-family:"Hiragino Sans","Yu Gothic UI","Noto Sans JP",system-ui,sans-serif;font-size:15px;line-height:1.7}*{box-sizing:border-box}a{color:#1F3A8A}main{max-width:1120px;margin:0 auto;padding:32px 16px 64px;display:flex;flex-direction:column;gap:24px}.box{background:#FFF;border:1px solid #E1E3E7;border-radius:12px;padding:clamp(16px,4vw,28px);display:flex;flex-direction:column;gap:14px;min-width:0}h1{margin:0;font-size:26px;line-height:1.4}h2{margin:8px 0 0;font-size:20px}.box>h2{margin:0}h3{margin:0;font-size:18px}.sub,.lbl,.note{color:#3D434D}.sub{font-size:13px;font-weight:500}.lbl{font-size:12px;font-weight:700}.note{font-size:15px;font-weight:500}.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:14px 24px}.grid>div{display:flex;flex-direction:column;gap:2px;min-width:0}.wrap,dd,li{overflow-wrap:anywhere}.head .grid{padding-top:16px;border-top:1px solid #E8EAED}nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px}nav a{display:flex;flex-direction:column;gap:2px;min-height:44px;padding:16px 20px;border-radius:12px;background:#FFF;border:1px solid #E1E3E7;color:#17191C;text-decoration:none}nav a.dark{background:#17191C;color:#FFF;border-color:#17191C}nav b{font-size:32px;line-height:1.2;font-variant-numeric:tabular-nums}nav small{font-size:15px;font-weight:500}.tbl{overflow-x:auto}.rows{display:flex;flex-direction:column;border-top:1px solid #D5D8DD}.row{display:grid;gap:12px;align-items:center;padding:10px 14px;border-bottom:1px solid #E8EAED}.row.th{background:#F4F5F7;font-size:13px;font-weight:700;color:#3D434D;border-bottom-color:#D5D8DD}.c3 .rows{min-width:300px}.c3 .row{grid-template-columns:minmax(0,1fr) 64px 150px}.c3 .num{text-align:right;font-weight:700;font-variant-numeric:tabular-nums}.c2 .rows{min-width:260px}.c2 .row{grid-template-columns:120px minmax(0,1fr);align-items:start}.tag{display:inline-flex;width:fit-content;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#ECEEF1;color:#3D434D}.sev1{background:#F7DDE3;color:#8E1F3A}.sev2{background:#FFF1DE;color:#7A3E00}.seen{background:#E3F3EA;color:#155C39}.cond{font-weight:500}.top{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.no{font-weight:700;color:#3D434D;font-variant-numeric:tabular-nums}figure{margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}img{display:block;width:100%;height:auto;border:1px solid #D5D8DD;border-radius:8px;background:#F4F5F7}.worst img{border:2px solid #8E1F3A}figcaption{display:flex;align-items:center;gap:8px;font-size:13px;color:#3D434D}figcaption b{padding:1px 8px;border-radius:6px;background:#E3F3EA;color:#155C39}.worst figcaption b{background:#F7DDE3;color:#8E1F3A}.none{border:2px dashed #C9CDD3;border-radius:8px;padding:18px 20px;display:flex;flex-direction:column;gap:6px;background:#FAFAF8}dl{margin:0;padding-top:16px;border-top:1px solid #E8EAED}dd{margin:0}dt.fix{color:#1F3A8A}ul.vals{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px}ul.vals li{max-width:100%;padding:2px 10px;border:1px solid #D5D8DD;border-radius:6px;background:#F9F9F7;font-size:13px}.pick{display:flex;flex-direction:column;gap:4px;padding:14px 16px;border-radius:8px;background:#EEF2FB}.pick .lbl{color:#1F3A8A}';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const str = v => typeof v === 'string' && v.trim() !== '';
const values = v => Array.isArray(v) && v.length > 0 && v.every(str);
function need(ok, msg) { if (!ok) throw new Error(msg); }

function check(d) {
  need(d && str(d.title) && str(d.target) && str(d.switchPlace), 'title、target、switchPlace のどれかがない');
  need(Array.isArray(d.conditions) && d.conditions.map(c => c && c.name).join('|') === CONDITIONS.join('|'), 'conditions が 5 つの条件をこの順に持たない: ' + CONDITIONS.join('、'));
  d.conditions.forEach(c => need(Number.isInteger(c.count) && c.count >= 0 && Object.hasOwn(HOWS, c.how), '条件「' + c.name + '」の count か how の形が違う'));
  need(Array.isArray(d.breaks) && Array.isArray(d.decisions) && Array.isArray(d.unbroken), 'breaks、decisions、unbroken のどれかが配列でない');
  d.breaks.forEach((b, i) => {
    need(b && Object.hasOwn(SEVERITIES, b.severity) && str(b.item) && values(b.worstValues) && str(b.happens) && str(b.fix) && str(b.where) && str(b.condition), '見つかった崩れ ' + (i + 1) + ' の項目が足りないか形が違う');
    need(b.photos === null ? str(b.howToSee) : Boolean(b.photos && str(b.photos.sample) && str(b.photos.worst)), '見つかった崩れ ' + (i + 1) + ' の photos か howToSee の形が違う');
  });
  d.decisions.forEach((u, i) => need(u && str(u.item) && values(u.worstValues) && str(u.candidates) && str(u.recommend), 'ユーザーが決めること ' + (i + 1) + ' の項目が足りない'));
  d.unbroken.forEach((v, i) => need(v && str(v.item) && str(v.value), '崩れなかった値 ' + (i + 1) + ' の item か value がない'));
}

const field = (name, value, dtCls = '', ddCls = '') => '<div><dt class="lbl' + (dtCls ? ' ' + dtCls : '') + '">' + esc(name) + '</dt><dd' + (ddCls ? ' class="' + ddCls + '"' : '') + '>' + esc(value) + '</dd></div>';
const photo = (p, side, cond, read) => '<figure class="' + side.cls + '"><img alt="' + esc(side.name + '(' + cond + ')の画面写真') + '" src="data:image/png;base64,' + read(p).toString('base64') + '"><figcaption><b>' + side.name + '</b>' + esc(cond) + '</figcaption></figure>';
const pics = (b, read) => (b.photos ? '<div class="grid">' + photo(b.photos.sample, { name: '見本', cls: 'sample' }, b.condition, read) + photo(b.photos.worst, { name: '最悪', cls: 'worst' }, b.condition, read) + '</div>'
  : '<div class="none"><b>' + NO_PHOTO + '</b><span class="lbl">目で確かめる方法</span><span class="wrap">' + esc(b.howToSee) + '</span></div>');
const count = n => '<b>' + n + ' <small>件</small></b>';
const part = (id, title, note, body) => '<section id="' + id + '"' + (id === 'ok' ? ' class="box c2"' : '') + '><h2>' + esc(title) + ' <span class="note">' + esc(note) + '</span></h2>' + (body || '<p>なし</p>') + '</section>';
const splitPick = r => { const i = r.indexOf('。'); return i < 0 ? [r, ''] : [r.slice(0, i + 1), r.slice(i + 1)]; };

function render(d, read) {
  check(d);
  const breaks = d.breaks.map((b, i) => '<article class="box"><div class="top"><span class="no">' + (i + 1) + '</span><span class="tag ' + SEVERITIES[b.severity] + '">' + esc(b.severity) + '</span><h3>' + esc(b.item) + '</h3><span class="tag cond">' + esc(b.condition) + '</span></div>' + pics(b, read)
    + '<dl class="grid">' + field('最悪の値', b.worstValues.join('、')) + field('起きること', b.happens + (b.photos ? '' : '(CSS から推し量った)')) + field('直し方', b.fix, 'fix') + field('直す場所のファイルと行', b.where, '', 'mono') + '</dl></article>').join('');
  const decisions = d.decisions.map((u, i) => { const [pick, why] = splitPick(u.recommend); return '<article class="box"><div class="top"><span class="no">' + (i + 1) + '</span><h3>' + esc(u.item) + '</h3></div>'
    + '<div><span class="lbl">当てた最悪の値</span><ul class="vals">' + u.worstValues.map(v => '<li>' + esc(v) + '</li>').join('') + '</ul></div><div><span class="lbl">候補</span><p class="wrap" style="margin:0">' + esc(u.candidates) + '</p></div>'
    + '<div class="pick"><span class="lbl">AI の勧めと理由</span><span class="wrap"><b>' + esc(pick) + '</b>' + esc(why) + '</span></div></article>'; }).join('');
  const unbroken = d.unbroken.length ? '<div class="tbl"><div class="rows"><div class="row th"><span>項目</span><span>当てた最悪の値</span></div>' + d.unbroken.map(v => '<div class="row"><span class="cond">' + esc(v.item) + '</span><span class="wrap">' + esc(v.value) + '</span></div>').join('') + '</div></div>' : '';
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(d.title) + '</title><style>' + STYLE + '</style></head><body><main>'
    + '<header class="box head"><div><span class="sub">最悪のデータでの画面の崩れの確かめ</span><h1>' + esc(d.title) + '</h1></div><div class="grid"><div><span class="lbl">対象</span><span class="mono wrap">' + esc(d.target) + '</span></div><div><span class="lbl">切り替えのある場所</span><span class="mono wrap">' + esc(d.switchPlace) + '</span></div></div></header>'
    + '<nav aria-label="レポートの中の場所"><a class="dark" href="#found"><span class="sub" style="color:inherit">見つかった崩れ</span>' + count(d.breaks.length) + '</a><a href="#decide"><span class="sub">ユーザーが決めること</span>' + count(d.decisions.length) + '</a><a href="#ok"><span class="sub">崩れなかった値</span>' + count(d.unbroken.length) + '</a></nav>'
    + '<section class="box c3"><h2>条件ごとの崩れの数</h2><div class="tbl"><div class="rows"><div class="row th"><span>条件</span><span class="num">崩れ</span><span>確かめ方</span></div>' + d.conditions.map(c => '<div class="row"><span class="cond">' + esc(c.name) + '</span><span class="num">' + c.count + ' 件</span><span class="tag ' + HOWS[c.how] + '">' + esc(c.how) + '</span></div>').join('') + '</div></div></section>'
    + part('found', '見つかった崩れ', d.breaks.length + ' 件(重い順)', breaks) + part('decide', 'ユーザーが決めること', d.decisions.length + ' 件', decisions) + part('ok', '崩れなかった値', d.unbroken.length + ' 件', unbroken) + '</main></body></html>\n';
}

function main(argv) {
  if (argv.length !== 2) { process.stderr.write('使い方: node render-report.js <崩れのレポートの中身の JSON のパス> <書き出す HTML のパス>\n'); return 2; }
  try {
    const d = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    fs.writeFileSync(argv[1], render(d, p => fs.readFileSync(p)));
    process.stdout.write('書いた: ' + argv[1] + '(見つかった崩れ ' + d.breaks.length + ' 件、ユーザーが決めること ' + d.decisions.length + ' 件、崩れなかった値 ' + d.unbroken.length + ' 件)\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { check, render };
