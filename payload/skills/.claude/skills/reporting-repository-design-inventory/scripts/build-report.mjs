#!/usr/bin/env node
// 目的: 報告の HTML として、画面の見た目の現状調査結果.json から、(調べた範囲の章のすぐ後ろに、補った版の画面で測った章と、値の使いみちごとの見つかり方の章を置く)人が読む報告の HTML を、外のファイルを読まない 1 ファイルとして結果のフォルダに書く
// 引数: "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json(読む直前に形のファイルで確かめる)と、補った版のときは <結果のフォルダ>/画面の写真/ の写真、スキルのフォルダの assets/skill-output.css(出力の <style> の先頭に入れる)
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.html。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES } from './classify-values.mjs';
import { run as checkShape } from './check-shape.mjs';
import { DECIDED, FINDINGS_KEY, UNDECIDED } from './usage-table.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_OUTPUT_CSS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
const SKILL_OUTPUT_THEME_JS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');

const INVENTORY_SCHEMA = path.join(HERE, '..', 'references', '画面の見た目の現状調査結果.schema.json');
export const HTML_NAME = '画面の見た目の現状調査結果.html';
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const places = (list) => `${list.length} 件<details class="more"><summary>詳しい記録</summary>${list.slice(0, 3).map((o) => `<code class="so-code">${esc(o.ファイル)}:${esc(o.行)}</code>`).join(' ')}${list.length > 3 ? ` ほか ${list.length - 3} 件` : ''}</details>`;
// フォルダ付きの場所は、本文に出さず、「詳しい記録」の折りたたみの中に出す
const record = (v) => `<details class="more"><summary>詳しい記録</summary><code class="so-code">${esc(v)}</code></details>`;
// 画面で測った値の場所の文(補った版の値だけが持つ)
const measuredNote = (e) => ((e.画面で測った ?? []).length ? `<details class="more"><summary>画面で測った ${e.画面で測った.reduce((n, m) => n + m.当たった要素の数, 0)} 要素</summary>${e.画面で測った.map((m) => `<code class="so-code">${esc(m.画面のパス)} ${esc(m.タグ)}${m.クラス.map((c) => `.${esc(c)}`).join('')} ${esc(m.プロパティ)} ${esc(m.種類)} ${esc(m.ファイル)}</code>`).join(' ')}</details>` : '');
const table = (heads, rows) => (rows.length ? `<div class="wide"><table class="so-table"><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>なし</p>');
const swatch = (v) => (/^(#[0-9a-f]{6}([0-9a-f]{2})?|[a-z]+|(rgba?|hsla?|oklch|oklab|lab|lch|hwb)\([\d\s.,%/a-z-]*\))$/i.test(v) ? `<span class="swatch" style="background-color:${esc(v)}"></span>` : '');

// 値の使いみちごとの見つかり方の章の中身。「決まっていない」ものを上にまとめて黄色の印を付け、「決まっている」ものは下に、緑の印と、いちばん多い値と場所の数だけを 1 行で出す。
function findingsBody(list) {
  const name = (f) => `${esc(f.値の使いみち.説明)} <code class="so-code">${esc(f.値の使いみち.トークンの名前)}</code>`;
  const found = (f) => (f.見つかった値.length === 0 ? 'なし' : `<ul>${f.見つかった値.map((v) => `<li>${/^#|^rgb|^hsl/i.test(v.値) ? swatch(v.値) : ''}<code class="so-code">${esc(v.値)}</code> ${v.場所の数} か所(${esc([...new Set(v.場所.map((o) => o.セレクタ))].join('、'))})<details class="more"><summary>詳しい記録</summary>${v.場所.map((o) => `<code class="so-code">${esc(o.ファイル)}:${esc(o.行)}</code>`).join(' ')}</details></li>`).join('')}</ul>`);
  const parts = (f) => (f.関係する部品.length === 0 ? 'なし' : `<ul>${f.関係する部品.map((r) => `<li><code class="so-code">${esc(r.部品)}</code> ${r.回数} か所${r.定義がリポジトリにないクラス.length ? ` <span class="so-tag so-tag-warn">定義がリポジトリにない</span> <code class="so-code">${esc(r.定義がリポジトリにないクラス.join(' '))}</code>` : ''}</li>`).join('')}</ul>`);
  const undecided = list.filter((f) => f.判定 === UNDECIDED);
  const measured = list.filter((f) => f.判定 !== UNDECIDED && f.判定 !== DECIDED);
  const decided = list.filter((f) => f.判定 === DECIDED);
  const top = (f) => f.見つかった値[0];
  return `<p>値の使いみち(DESIGN.md のトークンごとの、値を何に使うか)ごとに、案件の中でその使いみちの値が決まっているかを出す。その使いみちらしい使われ方をしている場所が 2 か所以上の値があり、その数が 2 番目の値より多いときに「決まっている」とする。</p>
<h3>案件の中で決まっていない(${undecided.length} 件)</h3>
${undecided.map((f) => `<div class="usage"><h4>${name(f)} <span class="so-tag so-tag-warn">${UNDECIDED}</span></h4><dl><dt>見つかった値</dt><dd>${found(f)}</dd><dt>関係する部品</dt><dd>${parts(f)}</dd><dt>見立て</dt><dd>${esc(f.見立て ?? 'なし')}</dd><dt>人にしてほしいこと</dt><dd>${esc(f.人にしてほしいこと ?? 'なし')}</dd></dl></div>`).join('') || '<p>なし</p>'}
${measured.length ? `<h3>画面で測って決まった(${measured.length} 件)</h3>
${measured.map((f) => `<div class="usage"><h4>${name(f)} <span class="so-tag so-tag-ok">${esc(f.判定)}</span></h4><dl><dt>見つかった値</dt><dd>${found(f)}</dd><dt>関係する部品</dt><dd>${parts(f)}</dd></dl></div>`).join('')}` : ''}
<h3>案件の中で決まっている(${decided.length} 件)</h3>
${decided.length ? `<ul class="decided">${decided.map((f) => `<li>${name(f)} <span class="so-tag so-tag-ok">${DECIDED}</span> いちばん多い値 <code class="so-code">${esc(top(f).値)}</code> ${top(f).場所の数} か所</li>`).join('')}</ul>` : '<p>なし</p>'}`;
}

// 画面を開いて測った補った版(欄「画面の測定」)の章。写真は、結果のフォルダの下のファイルを data URI にして HTML の中に入れる(外のファイルを読まない)
function measuredBody(m, base) {
  const photo = (rel) => {
    const f = base ? path.join(base, rel) : null;
    return f && fs.existsSync(f) ? `<img class="shot" alt="${esc(rel)}" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">` : '<p>写真のファイルがない</p>';
  };
  const screens = m.測った画面.map((s) => `<div class="usage"><h4><code class="so-code">${esc(s.画面のパス)}</code></h4><dl><dt>開いた利用者</dt><dd>${esc(s.利用者.名前)}(権限のグループ ${esc(s.利用者.権限のグループ ?? '決まらない')})${s.利用者.根拠 ? ` ${record(`${s.利用者.根拠.ファイル}:${s.利用者.根拠.行} ${s.利用者.根拠.引用}`)}` : ''}</dd><dt>測った要素の数</dt><dd>${s.測った要素の数}(幅 ${s.幅}、高さ ${s.高さ})</dd><dt>写真</dt><dd>${photo(s.写真)}</dd></dl></div>`).join('') || '<p>なし</p>';
  const missed = table(['画面のパス', '理由', '試した利用者'], m.測れなかった画面.map((x) => [`<code class="so-code">${esc(x.画面のパス)}</code>`, esc(x.理由), esc(x.試した利用者.join('、'))]));
  const parts = m.画面に出た部品.map((p) => `<h4>${esc(p.使いみち)}(${esc(p.標準のタグ)})</h4>${table(['タグとクラス', '見た目', '回数', '画面のパス', '決めている css'], p.見た目の種類.map((v) => [`<code class="so-code">${esc(v.タグ)}${v.クラス.map((c) => `.${esc(c)}`).join('')}</code>`, esc(Object.entries(v.見た目).map(([k, x]) => `${k}: ${x}`).join(' / ')), v.回数, esc(v.画面のパス.join('、')), esc(v.決めているcss.map((c) => `${c.種類} ${c.ファイル}`).join('、') || 'なし')]))}`).join('');
  return [['画面を開いて測った画面', screens], ['測れなかった画面', missed], ['画面に出た部品', parts || '<p>なし</p>']];
}

export function buildHtml(inv, base = null) {
  const range = inv.調べた範囲;
  const section = (title, body) => `<section class="so-card"><h2>${title}</h2>${body}</section>`;
  // 部品の仕組みのタグは、部品のうち 仕組みのタグ が真のものを、タグごとに数える。
  const tagRows = new Map();
  for (const p of inv.部品.filter((x) => x.仕組みのタグ)) {
    const r = tagRows.get(p.タグ) ?? { 回数: 0, 出現: [] };
    r.回数 += p.回数;
    r.出現.push(...p.出現);
    tagRows.set(p.タグ, r);
  }
  const mechanismBody = table(['タグ', '回数', '使う場所'], [...tagRows].map(([t, r]) => [`<code class="so-code">${esc(t)}</code>`, r.回数, places(r.出現)]));
  const sections = [
    section('調べた範囲', `<dl><dt>プロジェクトのフォルダ</dt><dd>${esc(range.プロジェクトのフォルダ)}</dd><dt>開始日時</dt><dd>${esc(range.開始日時)}</dd><dt>画面のファイルの数</dt><dd>${range.画面のファイルの数}</dd><dt>部品の総数</dt><dd>${range.部品の総数}</dd><dt>文書の候補の総数</dt><dd>${range.文書の候補の総数}</dd><dt>外したフォルダ</dt><dd>${esc(range.外したフォルダ.join('、') || 'なし')}</dd><dt>画面のファイルだけ外したフォルダ</dt><dd>${esc(range.画面のファイルだけ外したフォルダ.join('、') || 'なし')}</dd></dl>`),
    ...(inv.画面の測定 ? measuredBody(inv.画面の測定, base).map(([t, b]) => section(t, b)) : []),
    section(FINDINGS_KEY, findingsBody(inv[FINDINGS_KEY])),
    ...CATEGORIES.map((c) => section(`値: ${c}(${inv.値[c].length} 種類)`, table(['id', '値', '書き方', '回数', '使う場所'], inv.値[c].map((e) => [e.id, `${c === '色' ? swatch(e.値) : ''}<code class="so-code">${esc(e.値)}</code>`, esc(e.書き方), e.回数, places(e.出現) + measuredNote(e)])))),
    section(`CSS の変数(${inv.CSS変数.length} 件)`, table(['名前', '値', '使った回数', '定義する場所'], inv.CSS変数.map((v) => [`<code class="so-code">${esc(v.名前)}</code>`, `<code class="so-code">${esc(v.値)}</code>`, v.使った回数, places([v])]))),
    section(`部品の仕組みのタグ(${tagRows.size} 種類)`, mechanismBody),
    section(`部品(${inv.部品.length} 種類)`, table(['id', 'タグ', '種類の属性', 'クラス', '回数', '出どころ', '使う場所'], inv.部品.map((p) => [p.id, esc(p.タグ), esc(p.種類の属性 ?? 'なし'), `<code class="so-code">${esc(p.クラス.join(' ') || 'なし')}</code>`, p.回数, esc(p.出どころ) + (p.部品と見た理由 ? `(${esc(p.部品と見た理由)})` : ''), places(p.出現)]))),
    section('部品のまとまり', table(['id', 'タグ', '回数', '変種'], inv.部品のまとまり.map((g) => [g.id, esc(g.タグ), g.回数, esc(g.変種.join('、'))]))),
    section('クラスが重なる部品の組', table(['id', '部品', '重なるクラス', '同じ部品の変種か', '理由'], inv.組.map((p) => [p.id, esc(p.部品.join('、')), esc(p.重なり.join(' ')), esc(p.答え), esc(p.理由)]))),
    section('クラス', table(['クラス', '回数', 'ファイルの数', 'リポジトリの css の定義'], Object.entries(inv.クラス).map(([n, c]) => [`<code class="so-code">${esc(n)}</code>`, c.回数, c.ファイルの数, c.定義がある ? 'あり' : 'なし']))),
    section('外の読み込み', table(['種類', '先', 'リポジトリの中', '読み込む場所'], inv.外部.読み込み.map((l) => [esc(l.種類), record(l.先), l.リポジトリの中 ? 'はい' : 'いいえ', places([l])]))),
    section('文書の候補', table(['パス', '行数', '一致した語'], inv.文書の候補.map((d) => [`${esc(String(d.パス).replace(/^.*\//, ''))}${record(d.パス)}`, d.行数, esc(d.一致した語.join('、'))]))),
    section(`保留(${inv.保留.length} 件)`, table(['種類', '何が', '回数', 'なぜ', '人が渡すもの', '最初の場所'], inv.保留.map((h) => [esc(h.種類), `<code class="so-code">${esc(h.何が)}</code>`, h.回数, esc(h.なぜ), esc(h.人が渡すもの), places([h])]))),
  ];
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>画面の見た目の現状調査結果</title>
<style>
${SKILL_OUTPUT_CSS}
/* このスキルが持つ CSS は並びだけ。色、文字の大きさ、角、余白は var(--so-…) */
body{padding:var(--so-space-lg);max-width:1100px;margin:0 auto}
.wide{overflow-x:auto}
.so-table{width:100%}
.so-table th,.so-table td{vertical-align:top}
.so-card{margin-bottom:var(--so-space-lg)}
.more{margin-top:var(--so-space-xs)}
.swatch{display:inline-block;width:14px;height:14px;margin-right:var(--so-space-sm);border:1px solid var(--so-line);vertical-align:middle}
.warning{border:1px solid var(--so-line);padding:var(--so-space-sm)}
.usage{border-top:1px solid var(--so-line-row);padding-top:var(--so-space-md);margin-top:var(--so-space-md)}
.usage h4{margin:0 0 var(--so-space-sm)}
.decided{padding-left:var(--so-space-lg)}
.shot{max-width:100%;border:1px solid var(--so-line)}
dt{font-weight:var(--so-weight-h3)}
dd{margin:0 0 var(--so-space-sm)}
</style>
<script>${SKILL_OUTPUT_THEME_JS}</script></head><body>
<header class="so-card">
<h1>画面の見た目の現状調査結果</h1>
<p>画面のファイルを読んで、今使われている見た目の値と部品を、場所と回数付きで洗い出し、決まらないものを人に見せて、画面の見た目の現状調査結果を出力する。</p>
<p>画面の見た目の現状調査結果は、今どうなっているかの事実で、正しいかどうかは問わない。どうあるべきか(決まり)は、決めるスキル(generating-design-decision-record)で人が決める。</p>
<p>普通の HTML のタグとクラスで書かれた部品は、クラスの種類でおよそ 8 割を拾う。回数は、ずれることがある。HTML と SVG の標準のタグにないタグは、すべて部品の仕組みのタグとして拾い、そのほかの部品は、実行者が画面のファイルを読んで探した候補のうち、人が認めたものだけを入れる。</p>
</header>
${sections.join('\n')}
</body></html>
`;
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length !== 1 || !argv[0]) return stop('build-report.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-report.mjs" "<結果のフォルダ>" の形で、もう一度実行する。');
  const file = path.join(argv[0], '画面の見た目の現状調査結果.json');
  const shape = checkShape(INVENTORY_SCHEMA, file);
  if (shape.code !== 0) return stop(`${file} が形のファイルに合わない(${shape.lines.slice(0, 3).join('、')})。`, 'step 3-1 を行い直してから、もう一度実行する。');
  try {
    const inv = JSON.parse(fs.readFileSync(file, 'utf8'));
    const out = path.join(argv[0], HTML_NAME);
    fs.writeFileSync(out, buildHtml(inv, argv[0]));
    console.log(`書いた: ${out}`);
    return 0;
  } catch (e) {
    return stop(`build-report.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの 画面の見た目の現状調査結果.json と権限を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
