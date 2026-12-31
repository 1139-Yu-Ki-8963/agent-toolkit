#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json(形は ../共通/references/DESIGN.mdの決定の記録.schema.json)の、組み立てたデータを JSON の全文にする部品と、全文の項目どうしの食い違いの一覧を 決まり/まとめ.sql/決定の記録の食い違い.sql から読む部品と、部品の規則の文と画面に出た見た目の規則の文を作る部品。形(欄の抜け、型、選択肢、番号の書式)は、形のファイルが確かめるので、ここでは確かめない。write-decisions.mjs、make-sample.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: ../共通/scripts/決まり/まとめ.sql/決定の記録の食い違い.sql(記録は、引数で渡した文字列だけを読む)
// 書くもの: なし
// 終了コード: なし
import スキル from '../../共通/scripts/スキル.js';
import { fileURLToPath } from 'node:url';
import { evidenceJson, parseBuildName } from './read-decisions.mjs';
import { addRecordIds } from '../../共通/scripts/record-ids.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';

// 規則を置く 8 個の節と、規則の見出しの番号の頭の語(リファレンス 決定の記録の形.md の章「規則と出典の項目」)。
export const SECTION_PREFIX = { Colors: 'Colors', Typography: 'Typography', Layout: 'Layout', 'Elevation & Depth': 'Elevation', Shapes: 'Shapes', Motion: 'Motion', Components: 'Components', Accessibility: 'Accessibility' };
export const PREFIXES = Object.values(SECTION_PREFIX);
// 決定の記録のトップレベルの項目の名前の並び(11 個)。
export const KEYS = ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '雛形', '規則の番号の最大'];
// 画面で測った見た目を使うと選んだ記録だけが、この 12 個目の項目を、最後に持つ。
export const LOOK_KEY = '画面に出た部品の見た目';
// 見た目の 10 の欄の名前。
export const LOOK_FIELDS = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];
// 入れ子の組(例: colors.light.primary)の葉も、同じ形で名前にする。
export const TOKEN_NAME = /^(?:(?:colors|rounded|spacing)(?:\.[A-Za-z0-9_-]+)+|(?:typography|components)(?:\.[A-Za-z0-9_-]+){2,})$/;

// 逆引用符で囲んだ文字列(コードの塊)の書き方。作りの文字が逆引用符を持つときは、持つ並びより 1 つ長い逆引用符で囲み、前後が逆引用符のときは空白を 1 つ追加する。
export function codeSpan(s) {
  // 中身にある逆引用符の並びより長い並びで囲むため、続いた逆引用符を数える
  const runs = String(s).match(/`+/g) ?? [];
  const fence = '`'.repeat(runs.length ? Math.max(...runs.map((r) => r.length)) + 1 : 1);
  // 逆引用符で始まるか終わる中身は、囲みの記号とくっつかないように空白を入れる
  const pad = /^`|`$/.test(s) ? ' ' : '';
  return `${fence}${pad}${s}${pad}${fence}`;
}

// ルールの文書の先頭の front matter の、トークンの葉(colors、typography、rounded、spacing、components の下)を、名前と値と行で出す。字下げで入れ子を決める。
export function frontTokensOf(text) {
  // 先頭の BOM を除き、改行が CRLF でも LF でも同じ行に分ける
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  if ((lines[0] ?? '').trim() !== '---') return [];
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  const out = [];
  const stack = [];
  for (const [i, line] of lines.slice(1, end < 0 ? 1 : end).entries()) {
    // 字下げ、名前(引用符つきも含む)、値の 3 つに分ける
    const m = line.match(/^( *)("[^"]*"|'[^']*'|[^\s:#-][^:]*):(?:\s+(.*))?$/);
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    // 名前を囲む引用符を除く
    stack.push({ indent, key: m[2].replace(/^["']|["']$/g, '').trim() });
    let v = (m[3] ?? '').trim();
    // 引用符で囲んだ値は、囲みの中だけを取る
    const q = v.match(/^"([^"]*)"|^'([^']*)'/);
    // 引用符のない値は、「#」で始まる注記を除く
    v = q ? (q[1] ?? q[2]) : v.replace(/\s+#.*$/, '');
    const name = stack.map((x) => x.key).join('.');
    // DESIGN.md のトークンの 5 つの組の名前だけを取り、ほかの front matter の行を飛ばす
    if (v !== '' && /^(?:colors|typography|rounded|spacing|components)\./.test(name)) out.push({ name, value: v, line: line.trim(), number: i + 2 });
  }
  return out;
}

// 1 行に書く値にするため、改行とその前後の空白を 1 つの空白にする
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const pad2 = (n) => String(n).padStart(2, '0');
const ruleId = (r) => `${r.prefix}-${pad2(r.number)}`;

// 作り 1 つの、タグと種類の属性とクラス(構造を持たない作りは、名前から読む)。
const shapeOf = (b) => (b.tag === undefined ? parseBuildName(b.build) : { tag: b.tag, attr: b.attr ?? null, classes: b.classes ?? [] });

// 部品の決定 1 件の規則の文。共通のクラスがあるときは、そのクラスを持つ要素だけを対象にし、ないときは、作りを並べて対象にする。使う作りは、使わない作りと、別のまとまりに移った作り(moved)を除く。規則の文は、人が読む通し番号(まとまりの番号)を使わず、決定の番号は、規則の出典の文 componentSource が持つ。
export function componentRule(d) {
  const used = d.builds.filter((b) => b.kind !== '使わない' && !b.moved);
  const classesOf = (b) => shapeOf(b).classes;
  const common = classesOf(used[0]).filter((c) => used.every((b) => classesOf(b).includes(c)));
  const text = common.length > 0
    ? `${d.tag} の部品のうち、クラス ${common.map(codeSpan).join('、')} をすべて持つ要素は、${used.map((b) => `${codeSpan(b.build)}(${b.kind})`).join('、')} のどれかの作りにする`
    : `${d.tag} の部品は、対象を ${used.map((b) => codeSpan(b.build)).join('、')} に当たる要素だけとし、そのどれかの作りにする`;
  const { tag, attr, classes } = shapeOf(used[0]);
  const open = (extra) => `<${tag}${attr === null ? '' : ` type="${attr}"`}${classes.length ? ` class="${classes.join(' ')}"` : ''}${extra}>`;
  return { text, pass: codeSpan(open('')), fail: codeSpan(open(' style="color:red"')) };
}

// 画面に出た見た目の決定 1 件の規則の文。見た目の 10 の欄の値を、規則の文に書く。
export function lookRule(d) {
  const values = LOOK_FIELDS.map((k) => `${k} ${codeSpan(d.look[k])}`).join('、');
  const { tag, attr, classes } = shapeOf({ build: d.build, tag: d.tag, attr: d.attr, classes: d.classes });
  const open = (extra) => `<${tag}${attr === null ? '' : ` type="${attr}"`}${classes.length ? ` class="${classes.join(' ')}"` : ''}${extra}>`;
  return { text: `${d.use}の部品 ${codeSpan(d.build)} は、画面で測った見た目(${values})にする`, pass: codeSpan(open('')), fail: codeSpan(open(' style="background-color:red"')) };
}
// 画面に出た見た目の規則の出典の文。先頭の決定の番号(D<番号>)は、前の DESIGN.md の規則と今の決定を結び付ける。
export const lookSource = (d) => `${d.id}: ${d.use}の画面に出た見た目`;

// 部品の規則の出典の文。先頭の決定の番号(D<番号>)は、前の DESIGN.md の部品の規則と今の部品の決定を結び付ける。
export const componentSource = (d) => `${d.id}: ${d.tag} の部品`;

const ref = (r) => ({ '文書の id': r.source, ファイル: r.file || null, 行: r.line ?? null, 文: oneLine(r.text ?? r.quote) });
const sentenceRef = (r) => ({ '文書の id': r.source, ファイル: r.file || null, 行: r.line ?? null, 文: oneLine(r.quote) });

// 規則 1 件の JSON の組。引数の rule は、{prefix, number, text, source, file, line, quote, weight, place, pass, fail, tokens, origin, rejected}。
export function ruleJson(r) {
  return {
    頭の語: r.prefix,
    番号: r.number,
    見出し: ruleId(r),
    規則の文: oneLine(r.text),
    決まりの対象: oneLine(r.target),
    出典: sentenceRef(r),
    重さ: r.weight,
    確かめる場所: r.place,
    合格の例: oneLine(r.pass),
    違反の例: oneLine(r.fail),
    例文の出どころ: r.exampleOrigin ?? '実行者が書いた',
    トークン: r.tokens,
    番号の由来: r.origin,
    採らなかった決まり: (r.rejected ?? []).map((x) => ({ ...sentenceRef(x), 採らなかった理由: oneLine(x.reason) })),
  };
}

// データから、決定の記録の JSON の全文(字下げは空白 2 つ、末尾は改行 1 つ、決まった 11 個の項目と、あるときだけ「画面に出た部品の見た目」)を作る。データの値と部品は、前の決定を含む全件とする。
export function renderRecord(data) {
  const p = data.project;
  const e = data.existing;
  const out = {
    値: data.values.map((d) => ({ 決定の番号: d.id, 値の使いみち: d.role, トークンの名前: d.token, 値: d.value, 値の内容の番号: d.valueNumber, 根拠: evidenceJson(d.evidence), 使われた回数: d.count, 決めた日: d.date })),
    部品: data.parts.map((d) => ({
      決定の番号: d.id,
      タグ: d.tag,
      まとまりの内容の番号: d.groupNumber,
      作り: d.builds.map((b) => {
        const s = shapeOf(b);
        return { 作りの名前: b.build, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: b.kind, 別のまとまりに移った: Boolean(b.moved), 部品の内容の番号: b.number };
      }),
      根拠: evidenceJson(d.evidence),
      決めた日: d.date,
    })),
    プロジェクト: { name: oneLine(p.name), description: oneLine(p.description), 'Overview の文': p.overview.map(ref) },
    出典: data.sources.map((s) => ({ '文書の id': s.id, 題名: oneLine(s.title), 場所: oneLine(s.location), version: oneLine(s.version), 状態: s.state })),
  };
  out['既にある DESIGN.md'] = {
    形: e.form,
    出典: e.sources.map((s) => ({ '文書の id': s.id, 題名: oneLine(s.title), 場所: oneLine(s.location), version: oneLine(s.version) })),
    規則の最大の番号: Object.fromEntries(PREFIXES.map((x) => [x, e.max[x] ?? 0])),
    sha256: e.sha256 ?? 'なし',
  };
  out['ルールの文書のトークン'] = data.tokens.map((t) => ({ トークンの名前: t.name, 値: t.value, 出典: ref(t) }));
  out['規則'] = data.rules.map(ruleJson);
  out['消す規則'] = data.removed;
  out['入れなかった決まり'] = data.excluded.map((x) => ({ ...sentenceRef(x), 入れなかった理由: oneLine(x.reason) }));
  out['雛形'] = data.template ? { 状態: data.template.state, '文書の id': data.template.source, 場所: data.template.location, version: data.template.version } : null;
  out['規則の番号の最大'] = Object.fromEntries(PREFIXES.map((x) => [x, data.max[x] ?? 0]));
  if ((data.looks ?? []).length > 0) out[LOOK_KEY] = data.looks.map((d) => ({ 決定の番号: d.id, 使いみち: d.use, 標準のタグ: d.std, タグ: d.tag, クラス: d.classes, 種類の属性: d.attr ?? null, 作りの名前: d.build, 見た目の番号: d.number, 見た目: Object.fromEntries(LOOK_FIELDS.map((k) => [k, d.look[k]])), 回数: d.count, 画面のパス: d.screens, 決めているcss: d.css.map((c) => ({ ファイル: c.file, 種類: c.kind })), 決めた日: d.date }));
  return `${JSON.stringify(addRecordIds(out), null, 2)}\n`;
}

// 記録の全文の、項目どうしの食い違いの一覧。0 件なら、DESIGN.md を AI の判断なしに作れる。
export const recordProblems = (text) => judgeSync({ rules: fileURLToPath(new URL('../../共通/scripts/決まり/まとめ.sql/決定の記録の食い違い.sql', import.meta.url)), inputs: { 記録の字: { 値: text } } }).出す物.食い違い;
