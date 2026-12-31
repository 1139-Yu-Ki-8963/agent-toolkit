#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果.json から、人が読む報告の HTML を、外のファイルを読まない 1 ファイルとして結果のフォルダに書く。調べた範囲の章のすぐ後ろに、補った版の画面で測った章と、値の使いみちごとの見つかり方の章を置く
// 引数: "<結果のフォルダ>"
// 読むもの: 決まり/まとめ.sql/雛形の値の確かめ.sql、<結果のフォルダ>/画面の見た目の現状調査結果.json(読む直前に、references/画面の見た目の現状調査結果.schema.json で確かめる。inventory-file.mjs 経由)と、補った版のときは <結果のフォルダ>/画面の写真/ の写真、スキルのフォルダの assets/画面の見た目の現状調査結果の雛形.html(出力の決まった形)と assets/skill-output.css(出力の <style> の先頭に入れる)と assets/skill-output-theme.js(出力の <head> の中に入れる)
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.html。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読むファイルを読めないか形に合わないか、書けない
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES } from './classify-values.mjs';
import { INVENTORY_NAME, InventoryError, readInventory } from './inventory-file.mjs';
import { judgeSync } from './shared/確かめる.mjs';
import { DECIDED, FINDINGS_KEY, UNDECIDED } from './usage-table.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';
import { 参照化 } from './shared/決まった値.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(スキル.dir(), 'assets');
const TEMPLATE_NAME = '画面の見た目の現状調査結果の雛形.html';

export const HTML_NAME = '画面の見た目の現状調査結果.html';
// 引用の中の記号が、HTML の要素や属性として働かないようにする。
export const esc = (s) => 参照化(String(s));

const places = (list) => `${list.length} 件<details class="more"><summary>詳しい記録</summary>${list.slice(0, 3).map((o) => `<code class="so-code">${esc(o.ファイル)}:${esc(o.行)}</code>`).join(' ')}${list.length > 3 ? ` ほか ${list.length - 3} 件` : ''}</details>`;
// フォルダ付きの場所は、本文に出さず、「詳しい記録」の折りたたみの中に出す
const record = (v) => `<details class="more"><summary>詳しい記録</summary><code class="so-code">${esc(v)}</code></details>`;
// 画面で測った値の場所の文(補った版の値だけが持つ)
const measuredNote = (e) => ((e.画面で測った ?? []).length ? `<details class="more"><summary>画面で測った ${e.画面で測った.reduce((n, m) => n + m.当たった要素の数, 0)} 要素</summary>${e.画面で測った.map((m) => `<code class="so-code">${esc(m.画面のパス)} ${esc(m.タグ)}${m.クラス.map((c) => `.${esc(c)}`).join('')} ${esc(m.プロパティ)} ${esc(m.種類)} ${esc(m.ファイル)}</code>`).join(' ')}</details>` : '');
const table = (heads, rows) => (rows.length ? `<div class="wide"><table class="so-table"><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>なし</p>');
// style 属性に色でない文字を入れないため、色の書き方の値だけに色の見本を出す。
const swatch = (v) => (/^(#[0-9a-f]{6}([0-9a-f]{2})?|[a-z]+|(rgba?|hsla?|oklch|oklab|lab|lch|hwb)\([\d\s.,%/a-z-]*\))$/i.test(v) ? `<span class="swatch" style="background-color:${esc(v)}"></span>` : '');

// 値の使いみちごとの見つかり方の章の中身。「決まっていない」ものを上にまとめて黄色の印を付け、「決まっている」ものは下に、緑の印と、いちばん多い値と場所の数だけを 1 行で出す。
function findingsBody(list) {
  const name = (f) => `${esc(f.値の使いみち.説明)} <code class="so-code">${esc(f.値の使いみち.トークンの名前)}</code>`;
  // 見つかった値には寸法や書体も入るので、色の書き出しの値だけに色の見本を出す。
  const found = (f) => (f.見つかった値.length === 0 ? 'なし' : `<ul>${f.見つかった値.map((v) => `<li>${/^#|^rgb|^hsl/i.test(v.値) ? swatch(v.値) : ''}<code class="so-code">${esc(v.値)}</code> ${v.場所の数} か所(${esc([...new Set(v.場所.map((o) => o.セレクタ))].join('、'))})<details class="more"><summary>詳しい記録</summary>${v.場所.map((o) => `<code class="so-code">${esc(o.ファイル)}:${esc(o.行)}</code>`).join(' ')}</details></li>`).join('')}</ul>`);
  const parts = (f) => (f.関係する部品.length === 0 ? 'なし' : `<ul>${f.関係する部品.map((r) => `<li><code class="so-code">${esc(r.部品)}</code> ${r.回数} か所${r.定義がリポジトリにないクラス.length ? ` <span class="so-tag so-tag-warn">定義がリポジトリにない</span> <code class="so-code">${esc(r.定義がリポジトリにないクラス.join(' '))}</code>` : ''}</li>`).join('')}</ul>`);
  const undecided = list.filter((f) => f.判定 === UNDECIDED);
  const measured = list.filter((f) => f.判定 !== UNDECIDED && f.判定 !== DECIDED);
  const decided = list.filter((f) => f.判定 === DECIDED);
  const top = (f) => f.見つかった値[0];
  return `<h3>案件の中で決まっていない(${undecided.length} 件)</h3>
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

// 雛形の {{名前}} を values の値に置き換える。値の中に {{…}} の文字があっても置き換えないように、雛形を 1 回だけ読んで、すべての名前を同時に置き換える。
// 値がない名前で止めるかと止める文は、決まり/まとめ.sql/雛形の値の確かめ.sql が決める
export const fillTemplate = (template, values) => {
  const slot = /\{\{([^{}]+)\}\}/g;
  const names = [];
  template.replace(slot, (_all, name) => { names.push(name); return ''; });
  const [p] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/雛形の値の確かめ.sql'), inputs: { 雛形: { 中身: names.map((name) => name in values) } } }).問題;
  if (p) throw new Error(p.理由.replace('{名前}', () => names[Number(p.場所)]));
  return template.replace(slot, (_all, name) => values[name]);
};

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
  const rangeSection = section('調べた範囲', `<dl><dt>プロジェクトのフォルダ</dt><dd>${esc(range.プロジェクトのフォルダ)}</dd><dt>開始日時</dt><dd>${esc(range.開始日時)}</dd><dt>画面のファイルの数</dt><dd>${range.画面のファイルの数}</dd><dt>部品の総数</dt><dd>${range.部品の総数}</dd><dt>文書の候補の総数</dt><dd>${range.文書の候補の総数}</dd><dt>外したフォルダ</dt><dd>${esc(range.外したフォルダ.join('、') || 'なし')}</dd><dt>画面のファイルだけ外したフォルダ</dt><dd>${esc(range.画面のファイルだけ外したフォルダ.join('、') || 'なし')}</dd></dl>`);
  const measuredSections = inv.画面の測定 ? measuredBody(inv.画面の測定, base).map(([t, b]) => section(t, b)) : [];
  const sections = [
    ...CATEGORIES.map((c) => section(`値: ${c}(${inv.値[c].length} 種類)`, table(['id', '値', '書き方', '回数', '使う場所'], inv.値[c].map((e) => [e.id, `${c === '色' ? swatch(e.値) : ''}<code class="so-code">${esc(e.値)}</code>`, esc(e.書き方), e.回数, places(e.出現) + measuredNote(e)])))),
    section(`CSS の変数(${inv.CSS変数.length} 件)`, table(['名前', '値', '使った回数', '定義する場所'], inv.CSS変数.map((v) => [`<code class="so-code">${esc(v.名前)}</code>`, `<code class="so-code">${esc(v.値)}</code>`, v.使った回数, places([v])]))),
    section(`部品の仕組みのタグ(${tagRows.size} 種類)`, mechanismBody),
    section(`部品(${inv.部品.length} 種類)`, table(['id', 'タグ', '種類の属性', 'クラス', '回数', '出どころ', '使う場所'], inv.部品.map((p) => [p.id, esc(p.タグ), esc(p.種類の属性 ?? 'なし'), `<code class="so-code">${esc(p.クラス.join(' ') || 'なし')}</code>`, p.回数, esc(p.出どころ) + (p.部品と見た理由 ? `(${esc(p.部品と見た理由)})` : ''), places(p.出現)]))),
    section('部品のまとまり', table(['id', 'タグ', '回数', '変種'], inv.部品のまとまり.map((g) => [g.id, esc(g.タグ), g.回数, esc(g.変種.join('、'))]))),
    section('クラスが重なる部品の組', table(['id', '部品', '重なるクラス', '同じ部品の変種か', '理由'], inv.組.map((p) => [p.id, esc(p.部品.join('、')), esc(p.重なり.join(' ')), esc(p.答え), esc(p.理由)]))),
    section('クラス', table(['クラス', '回数', 'ファイルの数', 'リポジトリの css の定義'], Object.entries(inv.クラス).map(([n, c]) => [`<code class="so-code">${esc(n)}</code>`, c.回数, c.ファイルの数, c.定義がある ? 'あり' : 'なし']))),
    section('外の読み込み', table(['種類', '先', 'リポジトリの中', '読み込む場所'], inv.外部.読み込み.map((l) => [esc(l.種類), record(l.先), l.リポジトリの中 ? 'はい' : 'いいえ', places([l])]))),
    // 表の幅を抑えるため、フォルダの部分を除いた名前を出し、全体のパスは詳しい記録に入れる。
    section('文書の候補', table(['パス', '行数', '一致した語'], inv.文書の候補.map((d) => [`${esc(String(d.パス).replace(/^.*\//, ''))}${record(d.パス)}`, d.行数, esc(d.一致した語.join('、'))]))),
    section(`保留(${inv.保留.length} 件)`, table(['種類', '何が', '回数', 'なぜ', '人が渡すもの', '最初の場所'], inv.保留.map((h) => [esc(h.種類), `<code class="so-code">${esc(h.何が)}</code>`, h.回数, esc(h.なぜ), esc(h.人が渡すもの), places([h])]))),
  ];
  return fillTemplate(fs.readFileSync(スキル.part(path.join(ASSETS, TEMPLATE_NAME)), 'utf8'), {
    '共通の CSS': fs.readFileSync(スキル.part(path.join(ASSETS, 'skill-output.css')), 'utf8'),
    '切り替えのボタンの JS': fs.readFileSync(スキル.part(path.join(ASSETS, 'skill-output-theme.js')), 'utf8'),
    調べた範囲の章: rangeSection,
    画面の測定の章: measuredSections.map((s) => `${s}\n`).join(''),
    値の使いみちごとの見つかり方: findingsBody(inv[FINDINGS_KEY]),
    値と部品の章: sections.join('\n'),
  });
}

function main(argv) {
  const stop = (reason, next, code = 2) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop('build-report.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/build-report.mjs" "<結果のフォルダ>" --スキル "<SKILL.md があるフォルダ>" の形で、もう一度実行する。');
  const file = path.join(argv[0], INVENTORY_NAME);
  try {
    const inv = readInventory(file);
    const out = path.join(argv[0], HTML_NAME);
    fs.writeFileSync(out, buildHtml(inv, argv[0]));
    console.log(`書いた: ${out}`);
    return 0;
  } catch (e) {
    if (e instanceof InventoryError) return stop(e.reason, e.next, e.終了);
    return stop(`build-report.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの 画面の見た目の現状調査結果.json と権限を確かめてから、もう一度依頼する。');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
