#!/usr/bin/env node
// 目的: step 3-2 で、実行者が決めた部品の候補の JSON が、形のファイルに合い、引用がそのファイルのその行にあるかを確かめ、名前の根拠の引用から部品の作りの名前を作り、collect-inventory.mjs が集めた部品と重なる候補(同じファイルの同じ行、または同じ作りの名前)などを外し、残った候補に識別と、並びの順の番号を付けて書き、10 件ずつの組の質問の文を作る
// 引数: "<部品の候補の JSON のパス>" "<プロジェクトのフォルダ>" "<結果のフォルダ>"
// 読むもの: <部品の候補の JSON のパス>、<結果のフォルダ>/画面の見た目の現状調査結果.json(読む直前に、形のファイルで確かめる)、その調べた範囲のファイル、references/部品の候補.schema.json と部品の候補.つながり.json と確かめた部品の候補.schema.json と確かめた部品の候補.つながり.json、references/画面の見た目の現状調査結果.schema.json(inventory-file.mjs 経由)
// 書くもの: <部品の候補の JSON のパス> と同じフォルダの 確かめた部品の候補.json({"候補": [{"識別", "番号", "名前", "ファイル", "行", "引用", "部品と見た理由"}], "外した候補": [{"名前", "理由"}]}。書いた直後に、形のファイルで確かめる)。標準出力に {"確かめに合った候補の件数", "外した候補の件数", "聞く候補の件数", "聞く候補の番号", "質問の文の一覧"(組、質問の文、答えの文のパス)} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確かめた(外した候補があってもよい)。1 は候補の JSON が形のファイルかつながりの一覧に合わないか、名前の根拠から名前を作れない(直して、もう一度実行する)。2 は呼び出しの誤りか、「決まらない」が 1 件以上あるか、読むファイルを読めないか、画面の見た目の現状調査結果.json が形に合わないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePartName } from './group-parts.mjs';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';
import { INVENTORY_NAME, InventoryError, readInventory } from './inventory-file.mjs';
import { AROUND } from './find-candidate-places.mjs';
import { askOutput, CANNOT_CHECK, candidateId, CHECKED_LINKS, CHECKED_SCHEMA, questionsOf } from './choice-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
export const CANDIDATE_SCHEMA = path.join(REF, '部品の候補.schema.json');
export const CANDIDATE_LINKS = path.join(REF, '部品の候補.つながり.json');

// クラスの書かれた順だけが違う部品を同じ部品とするため、名前の順に並べる。
const keyOf = (p) => JSON.stringify([p.タグ, p.種類の属性 ?? null, [...p.クラス].sort()]);

// 名前の根拠の引用から、部品の作りの名前「タグ[type=値].クラス.クラス」を作る。1 つに決まらないときは { 誤り } を返す。
export function nameFrom(quotes) {
  const text = quotes.join('\n');
  // 文字の連結と埋め込みは、実行のときに値が変わり、名前が文字だけでは決まらないので、名前を作らない。
  if (/["'`]\s*\+|\+\s*["'`]|\$\{/.test(text)) return { 誤り: '引用が、文字の連結か埋め込みを持つ' };
  // タグは、createElement と h の最初の引数の文字と、文字列の中の開きタグから取る。
  const tags = [...new Set([...text.matchAll(/(?:createElement|\bh)\(\s*["'`]([A-Za-z][\w:-]*)["'`]|<([A-Za-z][\w:-]*)/g)].map((m) => m[1] ?? m[2]))];
  if (tags.length !== 1) return { 誤り: `引用にタグを決める文が 1 つでない(${tags.length} 種類)` };
  // type 属性の値は、属性、プロパティへの代入、setAttribute の 3 つの書き方から取る。
  const types = [...new Set([...text.matchAll(/(?:\btype["']?\s*[=:]\s*|setAttribute\(\s*["']type["']\s*,\s*)["'`]([^"'`\s\]]+)["'`]/g)].map((m) => m[1]))];
  if (types.length > 1) return { 誤り: '引用に type 属性の値が 2 種類以上ある' };
  // クラスは、class と className への代入、setAttribute、classList.add の引数の、決まった文字から取る。
  const lists = [...text.matchAll(/(?:\bclass(?:Name)?["']?\s*[=:]\s*|setAttribute\(\s*["']class["']\s*,\s*)(["'`])([^"'`]*)\1/g)].map((m) => m[2]);
  // classList.add は引数を 2 つ以上取れるので、括弧の中の引用符の中の文字を 1 つずつ取る。
  for (const m of text.matchAll(/classList\.add\(([^)]*)\)/g)) lists.push(...[...m[1].matchAll(/["'`]([^"'`]*)["'`]/g)].map((x) => x[1]));
  // 1 つの文字列が 2 つ以上のクラスを持つので、空白で分ける。
  const classes = [...new Set(lists.flatMap((s) => s.split(/\s+/)).filter(Boolean))];
  const name = `${tags[0]}${types.length ? `[type=${types[0]}]` : ''}${classes.map((c) => `.${c}`).join('')}`;
  return parsePartName(name) ? { 名前: name } : { 誤り: `引用から作った名前 ${name} が、「タグ[type=値].クラス.クラス」の形でない` };
}

// 候補ごとに、ファイルと候補の行が合う名前の根拠を集め、候補の行の前後 10 行にあるかを確かめ、名前を付ける。引用がその行にあることは、つながりの一覧で確かめ済みとする。外れの行の一覧も返す。
export function nameCandidates(candidates, evidenceList) {
  const bad = [];
  evidenceList.forEach((e, k) => {
    if (!candidates.some((c) => c.ファイル === e.ファイル && c.行 === e.候補の行)) bad.push(`/名前の根拠/${k}/候補の行: ${e.ファイル}:${e.候補の行} の候補がない。直し方: 候補の欄「ファイル」と「行」と同じ値にする`);
    else if (Math.abs(e.行 - e.候補の行) > AROUND) bad.push(`/名前の根拠/${k}/行: ${e.行} が、候補の行 ${e.候補の行} の前後 ${AROUND} 行にない。直し方: 前後 ${AROUND} 行の中の文にする`);
  });
  const named = candidates.map((c, i) => {
    const got = nameFrom(evidenceList.filter((e) => e.ファイル === c.ファイル && e.候補の行 === c.行).map((e) => e.引用));
    if (got.誤り) bad.push(`/候補/${i} の名前の根拠: ${got.誤り}。直し方: タグ、type 属性、クラスを決める文だけを写す。決まった文字で書いた文がないときは、この箇所を候補から外す`);
    return { 名前: got.名前, ...c };
  });
  return { named, bad };
}

// 候補を、残す候補と外す候補に分ける。形とつながり(引用が行にあること)は、呼ぶ前に確かめ済みとする。
export function screen(data, inv) {
  const listed = new Set(inv.調べた範囲.ファイル.map((f) => f.パス));
  const taken = new Set(inv.部品.flatMap((p) => p.出現.map((o) => `${o.ファイル}:${o.行}`)));
  const takenKeys = new Set(inv.部品.map(keyOf));
  const kept = [];
  const dropped = [];
  for (const c of data.候補) {
    const drop = (reason) => dropped.push({ 名前: c.名前, 理由: reason });
    if (!listed.has(c.ファイル)) { drop('ファイルが調べた範囲にない'); continue; }
    const parsed = parsePartName(c.名前);
    if (taken.has(`${c.ファイル}:${c.行}`)) { drop('collect-inventory.mjs が集めた部品と同じ場所'); continue; }
    if (takenKeys.has(keyOf(parsed))) { drop('collect-inventory.mjs が集めた部品と同じ作りの名前'); continue; }
    if (kept.some((k) => k.ファイル === c.ファイル && k.行 === c.行)) { drop('同じ場所の候補が前にある'); continue; }
    kept.push({ 識別: candidateId(c), 番号: kept.length + 1, ...c });
  }
  return { 候補: kept, 外した候補: dropped };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 3 || argv.some((a) => !a)) return stop(2, 'check-component-candidates.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-component-candidates.mjs" "<部品の候補の JSON のパス>" "<プロジェクトのフォルダ>" "<結果のフォルダ>" の形で、もう一度実行する。');
  const fix = 'リファレンスの「結果の形」の章のとおりに、候補の JSON を直してから、同じコマンドをもう一度実行する。';
  const shape = checkShape(CANDIDATE_SCHEMA, argv[0]);
  if (shape.code === 2) return stop(2, `部品の候補の JSON の形を確かめられない(${shape.lines.join('、')})。`, CANNOT_CHECK);
  if (shape.code === 1) return stop(1, `部品の候補の JSON の形が違う(${shape.lines.slice(0, 20).join('、')})。`, fix);
  const links = checkLinks(CANDIDATE_LINKS, argv[0], argv[1]);
  if (links.code === 2) return stop(2, `つながりを確かめられない(${links.lines.join('、')})。`, CANNOT_CHECK);
  if (links.code === 1) return stop(1, `部品の候補の引用が、そのファイルのその行にない(${links.lines.slice(0, 20).join('、')})。`, fix);
  const inventory = path.join(argv[2], INVENTORY_NAME);
  let data;
  let inv;
  try {
    data = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    inv = readInventory(inventory);
  } catch (e) {
    if (e instanceof InventoryError) return stop(2, e.reason, e.next);
    return stop(2, `候補の JSON か画面の見た目の現状調査結果.json を読めない(${String(e.message).split('\n')[0]})。`, '部品の候補の JSON を決まった形で書き直してから、もう一度実行する。');
  }
  try {
    if (data.決まらない.length > 0) return stop(2, `部品かが決まらない箇所がある(${data.決まらない.map((u) => `${u.ファイル}:${u.行} ${u.理由}`).join('、')})。`, `挙がった箇所を部品とするかを決めて、「${data.決まらない[0].ファイル}:${data.決まらない[0].行} は部品とする」か「部品としない」のように、すべての箇所の答えを依頼の文に書いて、もう一度依頼する。`);
    const { named, bad } = nameCandidates(data.候補, data.名前の根拠);
    if (bad.length > 0) return stop(1, `名前の根拠が合わない(${bad.slice(0, 20).join('、')})。`, fix);
    const result = screen({ 候補: named }, inv);
    const out = path.join(path.dirname(argv[0]), '確かめた部品の候補.json');
    fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
    const after = checkShape(CHECKED_SCHEMA, out);
    if (after.code !== 0) return stop(2, `書いた確かめた部品の候補.json が形のファイルに合うと確かめられない(${after.lines.slice(0, 3).join('、')})。`, after.code === 2 ? CANNOT_CHECK : '外れの行が挙げる欄の値を、部品の候補の JSON で直してから、もう一度実行する。');
    const quoted = checkLinks(CHECKED_LINKS, out, argv[1]);
    if (quoted.code !== 0) return stop(2, `書いた確かめた部品の候補.json の引用が、プロジェクトのファイルのその行にあると確かめられない(${quoted.lines.slice(0, 3).join('、')})。`, quoted.code === 2 ? CANNOT_CHECK : '調べている間にファイルを変えていないかを確かめてから、もう一度実行する。');
    process.stdout.write(JSON.stringify({ 確かめに合った候補の件数: result.候補.length, 外した候補の件数: result.外した候補.length, ...askOutput(result.候補, questionsOf(result.候補, out, argv[2])) }) + '\n');
    return 0;
  } catch (e) {
    return stop(2, `check-component-candidates.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダとプロジェクトの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
