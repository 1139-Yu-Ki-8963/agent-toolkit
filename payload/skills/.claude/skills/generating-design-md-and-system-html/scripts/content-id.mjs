#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果の項目(調べた範囲のファイル、部品、部品のまとまり、値、組、CSS の変数、外の読み込み、文書の候補、保留、値の使いみちごとの見つかり方、引用、画面の測定)に、中身から作る番号(欄 内容の番号)と、人が読む通し番号(欄 id)を付ける部品。作り方は、content-id.mjs の頭の注釈「番号の決まり」が決める。reporting-repository-design-inventory、generating-design-decision-record、generating-design-md-and-system-html、reporting-measured-screen-appearance が、1 字も違わない写しで持つ
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
//
// 番号の決まり
// 補った版は、画面を開いて測った値を追加した画面の見た目の現状調査結果.json を指す。配列の項目は、1 件ごとに次の 2 つの番号を持つ。
// - 欄 id: 人が読む通し番号。英字 1 字と 3 桁以上の数字の形とし、同じファイルの中で、1 件が 1 つの id を持つ。画面のファイルが変わると並びが変わるので、同じファイルの中で指すときだけに使う。
// - 欄 内容の番号: 中身から作る番号。同じ画面のファイルから作り直すと、同じ番号になる。別のファイルの項目が指すときと、前の回の項目と突き合わせるときは、この番号を使う。
//
// 項目ごとの、id の形、内容の番号の接頭辞、内容の番号の材料
// - 部品: C001、p-、タグ、種類の属性(null は空の文字列)、クラス(重複を除き、昇順に半角空白でつなぐ)
// - 部品のまとまり: G001、g-、変種の部品の内容の番号(昇順)
// - 値: V001、v-、分類(欄 値の下のキー)、値
// - 調べた範囲のファイル: F001、f-、パス
// - 組: P001、k-、2 つの部品の内容の番号(昇順)
// - CSS変数: D001、d-、名前、値、ファイル、セレクタ
// - 外部の読み込み: L001、l-、種類、先、ファイル
// - 文書の候補: W001、w-、パス
// - 保留: H001、h-、種類、何が
// - 値の使いみちごとの見つかり方: U001、u-、値の使いみちのトークンの名前
// - 引用の一覧: Q001、q-、ファイル、引用
// - 測った画面(補った版だけ): S001、s-、画面のパス
// - 測れなかった画面(補った版だけ): N001、n-、画面のパス
// - 画面に出た部品(補った版だけ): O001、o-、使いみち
// - 画面に出た部品の見た目の種類(補った版だけ): K001(すべての使いみちを通した通し番号)、m-、使いみち、タグ(小文字)、種類の属性(ないときは null)、クラスの配列(ファイルに書いた順)、見た目の 10 の欄の値(LOOK_FIELDS の順)
//
// 材料のそろえ方
// - 材料の文字列は、Unicode の NFC に正規化し、前後の空白を除き、改行の 1 文字 \n でつなぐ。見た目の種類の材料だけは、正規化をせずに、空白を入れない JSON の配列にする。
// - 番号は、材料を UTF-8 の文字列にした SHA-256 の 16 進数(小文字)の先頭 16 桁に、接頭辞を付けた文字列とする。
// - 昇順は、JavaScript の既定の Array.prototype.sort() の順(UTF-16 の文字の並びの順)とする。
// - 部品、部品のまとまり、値、見た目の種類のほかの項目で、同じ配列に材料が同じ項目が 2 件以上あるときは、2 件目から、材料の末尾に、何件目かの数を \n でつなぐ。
//
// 例(架空)
// - タグ button、種類の属性 null、クラス btn-small と btn の部品は、材料が「button」、空の行、「btn btn-small」の 3 行で、p-65c61d77ec7a436d になる。
// - タグ input、種類の属性 checkbox、クラス agree の部品は、p-5c96c61053e4550f になる。
// - 変種が上の 2 つの部品のまとまりは、g-11aec519909906d5 になる。まとまりの番号は、変種が増減すると変わるので、前の回との突き合わせには、変種の部品の内容の番号を使う。
// - 分類 色、値 #1a5fb4 の値は、v-ad423486ec66a976 になる。
import crypto from 'node:crypto';

// 作り方の版。作り方を変えるときは、版を新しい名前に変え、形のファイル、頭の注釈「番号の決まり」、写しを持つ 4 つのスキルのスクリプトを同時に直す。
export const VERSION = 'inventoryContent/v1';

// 材料の文字列は、NFC に正規化し、前後の空白を除く。
const norm = (s) => String(s).normalize('NFC').trim();
// 番号は、材料の UTF-8 の SHA-256(16 進数、小文字)の先頭 16 桁に、接頭辞を付けた文字列。
const make = (prefix, material) => prefix + crypto.createHash('sha256').update(material, 'utf8').digest('hex').slice(0, 16);

// 部品の内容の番号。材料は、タグ、種類の属性(null は空)、クラス(重複を除き、昇順に半角空白でつなぐ)を、改行でつないだ文字列。
export function partId({ タグ, 種類の属性, クラス }) {
  // クラスを書いた順が違うだけの部品を、同じ番号にするため、昇順に並べる。
  const classes = [...new Set((クラス ?? []).map(norm))].sort().join(' ');
  return make('p-', [norm(タグ), 種類の属性 === null || 種類の属性 === undefined ? '' : norm(種類の属性), classes].join('\n'));
}

// 部品のまとまりの内容の番号。材料は、変種の部品の内容の番号を、昇順に改行でつないだ文字列(変種の並びが違うだけのまとまりを、同じ番号にする)。
export const groupId = (memberIds) => make('g-', [...memberIds].sort().join('\n'));

// 値の内容の番号。材料は、分類と値を改行でつないだ文字列。
export const valueId = (category, value) => make('v-', `${norm(category)}\n${norm(value)}`);

// 欄 id の次に欄 内容の番号を置いた要素にする。もとの要素が内容の番号を持つときは、置き換える。
const withId = (item, id) => {
  const { id: keep, 内容の番号: _old, ...rest } = item;
  return { id: keep, 内容の番号: id, ...rest };
};

// 並びの順の通し番号(<文字>001 から)と、内容の番号を付けた配列を返す。材料が同じ項目が 2 件以上あるときは、2 件目から、何件目かを材料の末尾に付けて、番号を分ける。
export function numbered(list, letter, prefix, materialsOf) {
  const seen = new Map();
  return list.map((item, i) => {
    const material = materialsOf(item).map(norm).join('\n');
    const nth = (seen.get(material) ?? 0) + 1;
    seen.set(material, nth);
    return withId({ ...item, id: `${letter}${String(i + 1).padStart(3, '0')}` }, make(prefix, nth === 1 ? material : `${material}\n${nth}`));
  });
}

export const numberFindings = (list) => numbered(list, 'U', 'u-', (f) => [f.値の使いみち.トークンの名前]);
export const numberQuotes = (list) => numbered(list, 'Q', 'q-', (q) => [q.ファイル, q.引用]);

// 見た目の 10 の欄の名前。見た目の種類の内容の番号の材料の順でもある。
export const LOOK_FIELDS = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];
// 見た目の種類の内容の番号。使いみち、タグ、種類の属性、クラス、見た目の 10 の欄から作るので、測った見た目が変わらなければ変わらない。
export const lookId = (use, kind) => make('m-', JSON.stringify([use, String(kind.タグ).toLowerCase(), kind.種類の属性 ?? null, kind.クラス ?? [], ...LOOK_FIELDS.map((k) => kind.見た目?.[k] ?? '')]));

// 画面に出た部品に、使いみちの番号と、使いみちを通した見た目の種類の番号を付ける。
function numberLooks(uses) {
  let at = 0;
  return numbered(uses, 'O', 'o-', (u) => [u.使いみち]).map((u) => ({ ...u, 見た目の種類: u.見た目の種類.map((k) => withId({ ...k, id: `K${String(++at).padStart(3, '0')}` }, lookId(u.使いみち, k))) }));
}

// 画面の測定(補った版だけが持つ欄)の配列に、番号を付けた写しを返す。
export const numberMeasure = (m) => ({
  ...m,
  測った画面: numbered(m.測った画面, 'S', 's-', (s) => [s.画面のパス]),
  測れなかった画面: numbered(m.測れなかった画面, 'N', 'n-', (s) => [s.画面のパス]),
  画面に出た部品: numberLooks(m.画面に出た部品),
});

// 画面の見た目の現状調査結果の inv に、引用のほかの番号を付け、調べた範囲に作り方の版を付ける。何度呼んでも同じ結果になる。引用の番号は、書く直前に inventory-file.mjs が付ける。
export function addContentIds(inv) {
  const range = {};
  for (const [k, v] of Object.entries(inv.調べた範囲)) {
    if (k === '内容の番号の作り方') continue;
    range[k] = v;
    if (k === '開始日時') range.内容の番号の作り方 = VERSION;
  }
  if (!('内容の番号の作り方' in range)) range.内容の番号の作り方 = VERSION;
  range.ファイル = numbered(range.ファイル, 'F', 'f-', (f) => [f.パス]);
  inv.調べた範囲 = range;
  const byId = new Map();
  inv.部品 = inv.部品.map((p) => {
    const q = withId(p, partId(p));
    byId.set(q.id, q.内容の番号);
    return q;
  });
  for (const c of Object.keys(inv.値)) inv.値[c] = inv.値[c].map((e) => withId(e, valueId(c, e.値)));
  inv.部品のまとまり = inv.部品のまとまり.map((g) => withId(g, groupId(g.変種.map((x) => byId.get(x)))));
  // 組の 2 つの部品の順が違うだけの組を、同じ番号にするため、昇順に並べる。
  inv.組 = numbered(inv.組, 'P', 'k-', (p) => p.部品.map((x) => byId.get(x)).sort());
  inv.CSS変数 = numbered(inv.CSS変数, 'D', 'd-', (v) => [v.名前, v.値, v.ファイル, v.セレクタ]);
  inv.外部.読み込み = numbered(inv.外部.読み込み, 'L', 'l-', (l) => [l.種類, l.先, l.ファイル]);
  inv.文書の候補 = numbered(inv.文書の候補, 'W', 'w-', (d) => [d.パス]);
  inv.保留 = numbered(inv.保留, 'H', 'h-', (h) => [h.種類, h.何が]);
  if (inv.値の使いみちごとの見つかり方) inv.値の使いみちごとの見つかり方 = numberFindings(inv.値の使いみちごとの見つかり方);
  if (inv.画面の測定) inv.画面の測定 = numberMeasure(inv.画面の測定);
  return inv;
}
