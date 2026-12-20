#!/usr/bin/env node
// 目的: 比べた結果から、前の写真と今の写真と差の画像を埋め込んだ 1 ファイルの HTML の報告(--kind result)か、書く基準の画像を見せる見るだけの HTML(--kind preview)を書く
// 引数: --kind result か preview、--tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/result/結果.json と、その写真と差の画像、<一時フォルダ>/plan.json、<アプリのリポジトリ>/e2e/ の基準の画像、preview のときは <一時フォルダ>/baseline-set.json、assets/skill-output.css、assets/skill-output-theme.js
// 書くもの: result は <一時フォルダ>/result/見た目の差のレポート.html。preview は <一時フォルダ>/baseline-preview.html
// 終了コード: 0 は書いた。2 は引数の誤りか、読むファイルがない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILL_DIR, STATUS, die, readChecked } from './vrt-lib.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dataUrl = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
// 状態ごとの見た目の分類。差のある状態は赤、基準を比べられない状態は黄、同じは緑にする。
const TAG = { [STATUS.same]: 'so-tag-ok', [STATUS.diff]: 'so-tag-fix', [STATUS.size]: 'so-tag-fix' };

// 共通の CSS と、明るい表示と暗い表示の切り替えのボタンの JS を写した assets のファイルを読み、HTML の全体を組む。
function page(title, body) {
  const css = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'skill-output.css'), 'utf8');
  const theme = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'skill-output-theme.js'), 'utf8');
  const own = '.wrap{max-width:1100px;margin:0 auto;padding:var(--so-space-3xl) var(--so-space-lg)}.cards{display:grid;gap:var(--so-space-lg)}.shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:var(--so-space-md)}.shots figure{margin:0}.shots img{max-width:100%;height:auto;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface)}.shots figcaption{font-size:var(--so-text-caption);color:var(--so-sub)}.so-table{width:100%}';
  return `<!doctype html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${esc(title)}</title>\n<style>\n${css}\n${own}\n</style>\n<script>\n${theme}\n</script>\n</head>\n<body>\n<main class="wrap">\n${body}\n</main>\n</body>\n</html>\n`;
}

const label = (i) => `${i.url}(幅 ${i.width}px、${i.scheme === 'dark' ? '暗い配色' : '明るい配色'})`;

// 比べた結果の HTML。read は、画像のパスから data URL を返す関数。
export function renderResult(result, read) {
  const s = result.summary;
  const rows = result.items.map((i) => `<tr><td>${esc(i.number)}</td><td>${esc(i.url)}</td><td>${i.width}px</td><td>${esc(i.scheme)}</td><td><span class="so-tag ${TAG[i.status] || 'so-tag-warn'}">${esc(i.status)}</span></td><td>${i.diffPixels}(${(i.diffRatio * 100).toFixed(2)}%)</td><td>${esc(i.note)}</td></tr>`).join('\n');
  const cards = result.items.filter((i) => i.status === STATUS.diff || i.status === STATUS.size).map((i) => {
    const fig = (cap, src) => (src ? `<figure><img alt="${esc(cap)}" src="${read(src)}"><figcaption>${esc(cap)}</figcaption></figure>` : '');
    const box = i.box ? `<p class="so-sub">違う画素を囲む箱: x ${i.box.x}、y ${i.box.y}、幅 ${i.box.width}、高さ ${i.box.height}</p>` : '';
    return `<section class="so-card" id="${esc(i.number)}">\n<h3>${esc(i.number)} ${esc(label(i))}</h3>\n<p>${esc(i.note)}</p>\n${box}\n<div class="shots">\n${fig('前の写真(基準の画像)', i.baselineFile && { kind: 'baseline', file: i.baselineFile })}\n${fig('今の写真', i.currentFile && { kind: 'result', file: i.currentFile })}\n${fig('差の画像(違う画素が赤)', i.diffFile && { kind: 'result', file: i.diffFile })}\n</div>\n</section>`;
  }).join('\n');
  const env = result.environment;
  const body = [
    '<h1>見た目の差のレポート</h1>',
    `<p class="so-sub">動作: ${esc(result.mode)}。環境: ${esc(env.platform)}、ブラウザ ${esc(env.browserVersion)}、画素比 ${env.devicePixelRatio}、${esc(env.locale)}、${esc(env.timezone)}</p>`,
    `<p><span class="so-tag so-tag-ok">同じ ${s.same} 件</span> <span class="so-tag so-tag-fix">差あり ${s.diff} 件</span> <span class="so-tag so-tag-warn">そのほか ${s.other} 件</span></p>`,
    '<h2>画面ごとの状態</h2>',
    `<div class="so-card"><table class="so-table"><thead><tr><th>番号</th><th>画面</th><th>幅</th><th>配色</th><th>状態</th><th>違う画素</th><th>備考</th></tr></thead><tbody>\n${rows}\n</tbody></table></div>`,
    cards ? `<h2>差のある画面</h2>\n<div class="cards">\n${cards}\n</div>` : '<h2>差のある画面</h2>\n<p>差のある画面はない。</p>',
  ].join('\n');
  return page('見た目の差のレポート', body);
}

// 書く基準の画像を見せる、見るだけの HTML。
export function renderPreview(set, read, result = { items: [] }) {
  const rows = set.files.map((f) => {
    // 基準の画像を作り直すときは、前の基準の画像と差の画像も並べる。
    const it = result.items.find((i) => i.id === f.id) || {};
    const extra = [it.baselineFile && { kind: 'baseline', file: it.baselineFile, cap: '前の基準の画像' }, it.diffFile && { kind: 'result', file: it.diffFile, cap: '差の画像(違う画素が赤)' }].filter(Boolean).map((e) => `<figure><img alt="${e.cap}" src="${read(e)}"><figcaption>${e.cap}</figcaption></figure>`).join('');
    return `<section class="so-card">\n<h3>${esc(label(f))} <span class="so-tag ${f.change === '同じ' ? 'so-tag-ok' : 'so-tag-warn'}">${esc(f.change)}</span></h3>\n<p class="so-sub">書く先: ${esc(f.to)}、${f.imageWidth}x${f.imageHeight}${f.truncated ? '(ページが上限の高さを超えるので、先頭だけ)' : ''}</p>\n<div class="shots"><figure><img alt="書く写真" src="${read({ kind: 'result', file: f.from })}"><figcaption>書く写真</figcaption></figure>${extra}</div>\n</section>`;
  }).join('\n');
  const body = `<h1>基準の画像の確認</h1>\n<p>動作: 基準の画像を${esc(set.action)}。写真の集まりの識別: <span class="so-code">${esc(set.setId)}</span></p>\n<p class="so-sub">このページは見るだけで、承認はチャットで答える。</p>\n<div class="cards">\n${rows}\n</div>`;
  return page('基準の画像の確認', body);
}

function main(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const kind = get('--kind');
  const tmp = get('--tmp');
  if (!tmp || !['result', 'preview'].includes(kind)) die(2, '引数が足りない', 'node render-report.mjs --kind result か preview --tmp "<一時フォルダ>" の形で実行する');
  const resultFile = path.join(tmp, 'result', '結果.json');
  const planFile = path.join(tmp, 'plan.json');
  if (!fs.existsSync(resultFile) || !fs.existsSync(planFile)) die(2, `${resultFile} か ${planFile} がない`, '写真を撮って比べる手順を先に行ってから、もう一度実行する');
  const plan = readChecked('撮影の計画', planFile);
  const read = ({ kind: k, file }) => dataUrl(k === 'baseline' ? path.join(plan.e2eDir, file) : path.join(tmp, 'result', file));
  if (kind === 'result') {
    fs.writeFileSync(path.join(tmp, 'result', '見た目の差のレポート.html'), renderResult(readChecked('比べた結果', resultFile), read));
  } else {
    const setFile = path.join(tmp, 'baseline-set.json');
    if (!fs.existsSync(setFile)) die(2, `${setFile} がない`, '書く基準の一覧を決める手順を先に行ってから、もう一度実行する');
    fs.writeFileSync(path.join(tmp, 'baseline-preview.html'), renderPreview(readChecked('書く基準の一覧', setFile), read, readChecked('比べた結果', resultFile)));
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
