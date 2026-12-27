#!/usr/bin/env node
// 目的: 整列の指摘の一覧と写真から、直すずれを選ぶ画面、参考、確かめていない状態を持つ、1 つのファイルで開ける HTML を組み立てる部品
// 引数: なし(import して renderReport、readPhotos を使う)
// 読むもの: assets/skill-output.css、assets/skill-output-theme.js、引数で渡した写真のファイル
// 書くもの: なし
// 終了コード: なし(import して使う部品)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import selection from './selection-screen.js';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
// 画面の文字を、HTML のタグや属性として働かせないため、4 つの記号を文字の表し方に置き換える
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const STATES = ['なくなった', '変わらない', '変わった', '新しく出た'];
// 調べ直しの状態ごとの件数。測れなかった指摘は、前の状態のまま「変わらない」に数え、その内数を添える
export function stateCounts(results) {
  const lost = results.filter((r) => r.properties.測れなかった).length;
  return STATES.map((s) => ({ 状態: s, 件数: results.filter((r) => r.properties.状態 === s).length, 添え書き: s === '変わらない' && lost > 0 ? `(うち測れなかった ${lost} 件)` : '' }));
}
export const stateOf = (p) => (p.測れなかった ? `${p.状態}。今回は測れなかった` : p.状態);

const LAYOUT = `
main{max-width:960px;margin:0 auto;padding:var(--so-space-2xl) var(--so-space-lg)}
main>section{margin:var(--so-space-3xl) 0}
.al-counts{display:flex;flex-wrap:wrap;gap:var(--so-space-md);margin:var(--so-space-md) 0;padding:0;list-style:none}
.al-photos{display:grid;gap:var(--so-space-md);margin:0}
.al-photos img{display:block;max-width:100%;height:auto}
li,p,dd{overflow-wrap:anywhere}
`;

// 番号ごとの写真を、HTML に埋め込む形で返す。widths は { 幅, 写真 } の一覧
export const readPhotos = (dir, widths) => widths.filter((w) => w.写真 && fs.existsSync(path.join(dir, w.写真))).map((w) => ({ 幅: w.幅, data: fs.readFileSync(path.join(dir, w.写真)).toString('base64') }));

const picture = (list) => (list.length === 0 ? '' : `<div class="al-photos">${list.map((p) => `<figure><figcaption class="so-sub">幅 ${p.幅}px。線は青(決めてほしい線の案は茶)、ずれた項目は赤い点線</figcaption><img alt="幅 ${p.幅}px の容器の写真" src="data:image/png;base64,${p.data}"></figure>`).join('')}</div>`);

function detail(r) {
  const at = r.locations[0].physicalLocation;
  const p = r.properties;
  const rows = [['測った値', p.実際の表示], ['直し方の案', p.直し方], ['直したあとの見た目', p.after_look], ['直す場所', at ? `${at.artifactLocation.uri}:${at.region.startLine}「${at.region.snippet.text.trim()}」` : '直すときに探す'], ['要素', p.要素]];
  if (p.開いた部品) rows.unshift(['開いた部品', p.開いた部品]);
  return `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
}

// skipped は 指紋 → 直さない理由。選んだ線の指摘は、案を選び直さずに直せるので、案を出さない
function itemOf(r, photos, skipped) {
  const p = r.properties;
  const kept = skipped.get(r.partialFingerprints['uiAlignment/v1']);
  const where = [r.locations[0].physicalLocation ? `${r.locations[0].physicalLocation.artifactLocation.uri}:${r.locations[0].physicalLocation.region.startLine}` : '', p.状態 ? `状態: ${stateOf(p)}` : ''].filter(Boolean).join(' / ');
  const plans = p.decision_needed && p.選んだ案 === null ? p.候補.map((label, i) => ({ n: i + 1, label })) : [];
  return { number: p.number, title: `${p.呼び名}${p.px === null ? '' : ` ${Math.abs(p.px)}px`}`, weight: `重さ: ${p.重さ}`, where, picture: picture(photos.get(p.number) ?? []), detail: detail(r), options: plans, recommended: p.勧め, ...(kept ? { locked: `直さないと決めたずれ(${kept})` } : {}), ...(p.直せない理由 ? { manual: p.直せない理由 } : {}) };
}

export function countsOf(results, notes) {
  return { ずれ: results.filter((r) => r.ruleId === 'ずれ').length, 決めてほしい線: results.filter((r) => r.ruleId === '決めてほしい線').length, 参考: notes.length };
}

export function renderReport({ list, version, listPlace, photos = new Map(), skipped = new Map(), stale = [] }) {
  const { results, properties: props } = list.runs[0];
  const again = props.回 > 0;
  const read = (name) => fs.readFileSync(path.join(ASSETS, name), 'utf8');
  const title = `${again ? `整列の調べ直しの結果(${props.回} 回目)` : '整列のレポート'}: ${props.画面のパス}`;
  const counts = again ? stateCounts(results).map((x) => [x.状態, x.件数, x.添え書き]) : Object.entries(countsOf(results, props.参考)).map(([k, v]) => [k, v, '']);
  // 直っていて、選ぶ必要のないずれは、選ぶ画面から除く
  const open = results.filter((r) => r.properties.状態 !== 'なくなった');
  const screen = selection.render({ items: open.map((r) => itemOf(r, photos, skipped)), listPlace, version, kind: 'design' });
  const lines = (rows, none) => (rows.length === 0 ? `<p>${none}</p>` : `<ul>${rows.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
  const gone = results.filter((r) => r.properties.状態 === 'なくなった').map((r) => `${r.properties.number}. ${r.properties.呼び名}`);
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
${read('skill-output.css')}${LAYOUT}${screen.css}</style>
<script>
${/* JS の中の「</script」で、HTML の script が途中で閉じるのを防ぐ */ read('skill-output-theme.js').replace(/<\/script/gi, '<\\/script')}</script>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
<p class="so-sub">利用者: ${esc(props.利用者)}。幅: ${props.幅の一覧.map((w) => `${w}px`).join('、')}。2px 以上をずれ、1px を超えて 2px 未満を参考とする。</p>
<ul class="al-counts">${counts.map(([k, v, more]) => `<li><span class="so-tag${v === 0 ? '' : k === 'なくなった' ? ' so-tag-ok' : ['ずれ', '変わらない', '新しく出た'].includes(k) ? ' so-tag-fix' : ' so-tag-warn'}">${k} ${v} 件${more}</span></li>`).join('')}</ul>
<section id="select">
<h2>直すずれを選ぶ</h2>
${open.length === 0 ? `<p>${again ? '残ったずれはありません。' : '基準の線から 2px 以上離れた項目は、見つかりませんでした。'}</p>` : `<p>直すずれにチェックを入れ、下の「チャットに貼る文をコピー」で作った文を、チャットに貼ってください。</p>\n${screen.html}`}
</section>
${again ? `<section id="gone">\n<h2>なくなったずれ</h2>\n${lines(gone, 'なし')}\n</section>\n` : ''}<section id="notes">
<h2>参考(1px を超えて 2px 未満)</h2>
${lines(props.参考.map((x) => `${x.呼び名}: ${x.実際の表示}`), 'なし')}
</section>
<section id="unseen">
<h2>確かめていない状態</h2>
${lines(props.確かめていない, 'なし')}
</section>${stale.length === 0 ? '' : `
<section id="stale">
<h2>消した「直さない」の記録</h2>
<p>今回の計測で見つからなくなったので、直さないと決めたずれの一覧から消しました。</p>
${lines(stale.map((x) => `${x.呼び名}: ${x.理由}(決めた日: ${x.決めた日})`), 'なし')}
</section>`}
</main>
${open.length === 0 ? '' : `<script>\n${screen.js}\n</script>\n`}</body>
</html>
`;
}
