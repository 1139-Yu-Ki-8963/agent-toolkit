#!/usr/bin/env node
// 目的: step 3-9 で、画面の見た目の現状調査結果.json が、形のファイルとつながりの一覧に合い(共通の確かめのスクリプトで確かめる)、そのほかに、ファイルごとの sha256、値と部品と保留の引用が行にあること、id と内容の番号が重ならず中身と合うこと、回数が出現の件数と合うこと、総数、組とまとまりが部品の id を指すこと、出どころと部品と見た理由の対応が合うかと、値の使いみちごとの見つかり方が計算し直した結果と合うかを確かめる。確かめた部品の候補が 11 件以上のときは、部品の候補の選択.html が、候補から作り直した HTML と同じかも確かめる
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" ["<確かめた部品の候補.json のパス>"]
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json、画面の見た目の現状調査結果.json が挙げるファイル、references/画面の見た目の現状調査結果.schema.json とつながり.json、<確かめた部品の候補.json のパス> と references/確かめた部品の候補.schema.json と確かめた部品の候補.つながり.json、assets/値の使いみちの表.json と references/値の使いみちの表.schema.json(usage-table.mjs 経由)、assets/部品の候補の選択の雛形.html と assets/skill-output.css と assets/skill-output-theme.js(build-candidate-choices.mjs 経由)、<結果のフォルダ>/部品の候補の選択.html(候補が 11 件以上のときだけ)
// 書くもの: なし(合わないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合う。1 は合わない。2 は呼び出しの誤りか、読むファイルを読めないか、確かめた部品の候補.json か設定の JSON が形に合わない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES } from './classify-values.mjs';
import { addContentIds, groupId, partId, valueId, VERSION } from './content-id.mjs';
import { INVENTORY_NAME, InventoryError, inventoryLinks, readInventory } from './inventory-file.mjs';
import { renderHtml } from './build-candidate-choices.mjs';
import { ChoiceError, GROUP_SIZE, HTML_NAME, readChecked } from './choice-lib.mjs';
import { buildFindings, FINDINGS_KEY } from './usage-table.mjs';
import { AssetError } from './read-asset.mjs';

// 形とつながりの一覧では書けない確かめ。形(欄、型、id と内容の番号の書式)は、形のファイルが確かめる。
export function problems(project, inv) {
  const out = [];
  const range = inv.調べた範囲;
  for (const f of range.ファイル) {
    const full = path.join(project, f.パス);
    if (!fs.existsSync(full)) { out.push(`ファイル ${f.パス} がない`); continue; }
    if (crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex') !== f.sha256) out.push(`ファイル ${f.パス} の sha256 が違う`);
  }
  const listed = new Set(range.ファイル.map((f) => f.パス));
  // 引用の文が行にあることは、つながりの一覧で確かめる。
  const inRange = (o, where) => { if (!listed.has(o.ファイル)) out.push(`${where} のファイル ${o.ファイル} が調べた範囲にない`); };
  const seen = new Map();
  const unique = (kind, value, where) => {
    const key = `${kind}\n${value}`;
    if (seen.has(key)) out.push(`${where} の ${kind} ${value} が、${seen.get(key)} と重なる`);
    else seen.set(key, where);
  };
  for (const c of CATEGORIES) {
    for (const e of inv.値[c]) {
      const where = `値の ${c} の ${e.値}`;
      unique('id', e.id, where);
      unique('内容の番号', e.内容の番号, where);
      if (e.内容の番号 !== valueId(c, e.値)) out.push(`${where} の内容の番号が、分類と値から作った番号と違う`);
      if (e.回数 !== e.出現.length) out.push(`${where} の回数が出現の件数と違う`);
      for (const o of e.出現) inRange(o, where);
    }
  }
  const ids = new Set();
  const contentOf = new Map();
  for (const p of inv.部品) {
    const where = `部品 ${p.id}`;
    unique('id', p.id, where);
    unique('内容の番号', p.内容の番号, where);
    ids.add(p.id);
    contentOf.set(p.id, p.内容の番号);
    if (p.内容の番号 !== partId(p)) out.push(`${where} の内容の番号が、タグと種類の属性とクラスから作った番号と違う`);
    if ((p.出どころ === '実行者が見つけ人が認めた') !== (p.部品と見た理由 !== undefined)) out.push(`${where} の部品と見た理由が、出どころと合わない(実行者が見つけ人が認めた部品だけが持つ)`);
    if (p.回数 !== p.出現.length) out.push(`${where} の回数が出現の件数と違う`);
    for (const o of p.出現) inRange(o, where);
  }
  const members = [];
  for (const g of inv.部品のまとまり) {
    const where = `部品のまとまり ${g.id}`;
    unique('id', g.id, where);
    unique('内容の番号', g.内容の番号, where);
    if (g.変種.every((m) => ids.has(m)) && g.内容の番号 !== groupId(g.変種.map((m) => contentOf.get(m)))) out.push(`${where} の内容の番号が、変種の部品の内容の番号から作った番号と違う`);
    members.push(...g.変種);
  }
  if (members.length !== ids.size || members.some((m) => !ids.has(m))) out.push('部品のまとまりの変種が、部品の id と 1 回ずつ対応しない');
  for (const p of inv.組) {
    if (!p.部品.every((x) => ids.has(x))) out.push(`組 ${p.id} の部品の id がない`);
  }
  for (const h of inv.保留) if (h.行 >= 1) inRange(h, `保留 ${h.何が}`);
  // 調べた範囲のファイル、組、CSS の変数、外の読み込み、文書の候補、保留の番号は、付け直した番号と比べる。
  if (inv.部品のまとまり.every((g) => g.変種.every((m) => ids.has(m)))) {
    const want = addContentIds(structuredClone(inv));
    const lists = [['調べた範囲のファイル', range.ファイル, want.調べた範囲.ファイル], ['組', inv.組, want.組], ['CSS変数', inv.CSS変数, want.CSS変数], ['外部の読み込み', inv.外部.読み込み, want.外部.読み込み], ['文書の候補', inv.文書の候補, want.文書の候補], ['保留', inv.保留, want.保留]];
    for (const [name, got, right] of lists) got.forEach((x, i) => { if (x.id !== right[i].id || x.内容の番号 !== right[i].内容の番号) out.push(`${name} の ${i + 1} 件目の id か内容の番号が、中身から作った番号 ${right[i].id}、${right[i].内容の番号} と違う`); });
  }
  if (range.内容の番号の作り方 !== VERSION) out.push(`内容の番号の作り方が ${VERSION} でない`);
  if (range.部品の総数 !== inv.部品.length) out.push('部品の総数が部品の件数と違う');
  if (range.文書の候補の総数 !== inv.文書の候補.length) out.push('文書の候補の総数が文書の候補の件数と違う');
  if (JSON.stringify(inv[FINDINGS_KEY]) !== JSON.stringify(buildFindings(inv))) out.push(`${FINDINGS_KEY}が、値と部品から値の使いみちの表で計算し直した結果と違う`);
  return out;
}

// 形、つながり、そのほかの確かめの全件を返す。形が外れたときは、形の外れだけを返す。
export function checkAll(project, resultsDir) {
  const file = path.join(resultsDir, INVENTORY_NAME);
  let inv;
  try { inv = readInventory(file); } catch (e) {
    if (!(e instanceof InventoryError)) throw e;
    return { code: e.kind === 'read' ? 2 : 1, lines: e.lines, next: e.kind === 'old' ? e.next : undefined };
  }
  const links = inventoryLinks(file, project);
  if (links.code === 2) return { code: 2, lines: links.lines };
  const own = [...links.lines, ...problems(project, inv)];
  return { code: own.length ? 1 : 0, lines: own };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 2 || argv.length > 3 || argv.some((a) => !a)) return stop(2, 'check-inventory.mjs の引数が 2 つか 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-inventory.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<確かめた部品の候補.json のパス>" の形で、もう一度実行する。');
  try {
    const r = checkAll(path.resolve(argv[0]), argv[1]);
    if (r.code === 2) return stop(2, `画面の見た目の現状調査結果.json を確かめられない(${r.lines.slice(0, 3).join('、')})。`, '結果のフォルダの 画面の見た目の現状調査結果.json と前提ツール Ajv を確かめてから、もう一度依頼する。');
    if (r.next) return stop(1, r.lines[0], r.next);
    if (r.code === 1) return stop(1, `画面の見た目の現状調査結果.json が形かプロジェクトの中身と合わない(${r.lines.slice(0, 5).join('、')}${r.lines.length > 5 ? `ほか ${r.lines.length - 5} 件` : ''})。`, '調べている間にファイルを変えていないかを確かめてから、もう一度依頼する。');
    if (argv[2]) {
      const { list } = readChecked(argv[2], path.resolve(argv[0]));
      const html = path.join(argv[1], HTML_NAME);
      if (list.length > GROUP_SIZE && (!fs.existsSync(html) || fs.readFileSync(html, 'utf8') !== renderHtml(list))) return stop(1, `${HTML_NAME} がないか、部品の候補から作った HTML と違う。`, '結果のフォルダに書けるかを確かめてから、もう一度依頼する。');
    }
    console.log('画面の見た目の現状調査結果.json は形とプロジェクトの中身に合う');
    return 0;
  } catch (e) {
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    if (e instanceof AssetError) return stop(2, e.reason, e.next);
    return stop(2, `check-inventory.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの 画面の見た目の現状調査結果.json を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
