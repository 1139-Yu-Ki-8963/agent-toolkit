#!/usr/bin/env node
// 目的: step 2-2、step 4-1、step 4-2、step 4-3、step 4-4 の find-inputs.mjs、build-design-md.mjs、run-checks.mjs、fix-draft.mjs が、DESIGN.mdの決定の記録.json と画面の見た目の現状調査結果.json を読む直前に、共通の確かめのスクリプト check-shape.mjs と check-links.mjs で、形(形のファイル)とつながり(番号が指す先にあること、引用がそのファイルのその行にあること)を確かめる部品。共通のスクリプトが確かめられない 3 つ(決定の記録の項目の並び、部品の作りの部品の内容の番号、決定の記録の根拠の引用)は、この部品が確かめる。内容の番号の作り方(画面の見た目の現状調査結果の番号とつながりの決まり.md の章「内容の番号の作り方」)も持つ
// 引数: なし(部品。実行しない)
// 読むもの: スキルの references/ の形のファイルとつながりの一覧、プロジェクトの DESIGN.mdの決定の記録.json と最も新しい画面の見た目の現状調査結果.json と、その引用が指す画面のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(決定の記録のつながりを確かめる間だけ作り、確かめたあとに消す)
// 終了コード: なし(外れは、verifyInputs が 1 件 1 行の一覧で返す)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';
import { checkLinks } from './check-links.mjs';
import { migrateRecord } from './read-decisions.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
export const RECORD_NAME = 'DESIGN.mdの決定の記録.json';
export const INVENTORY_NAME = '画面の見た目の現状調査結果.json';
const FILES = {
  recordShape: path.join(REF, 'DESIGN.mdの決定の記録.schema.json'),
  recordLinks: path.join(REF, 'DESIGN.mdの決定の記録.つながり.json'),
  inventoryShape: path.join(REF, '画面の見た目の現状調査結果.schema.json'),
  inventoryLinks: path.join(REF, '画面の見た目の現状調査結果.つながり.json'),
};

// 内容の番号。材料は NFC にそろえて前後の空白を除き、改行でつなぎ、SHA-256 の先頭 16 桁に接頭辞を付ける。
const nfc = (s) => String(s).normalize('NFC').trim();
const numberOf = (prefix, materials) => `${prefix}-${crypto.createHash('sha256').update(materials.map(nfc).join('\n'), 'utf8').digest('hex').slice(0, 16)}`;
export const partNumber = ({ tag, attr, classes }) => numberOf('p', [tag, attr ?? '', [...new Set((classes ?? []).map(nfc))].sort().join(' ')]);
export const valueNumber = (category, value) => numberOf('v', [category, value]);
export const groupNumber = (partNumbers) => numberOf('g', [...partNumbers].sort());

export const REINVENTORY = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直し、generating-design-decision-record で決め直してから、もう一度依頼する。';
export const DECIDE_FIRST = 'generating-design-decision-record を先に流して、決定の記録を作ってから、もう一度依頼する。';
const slash = (p) => p.split(path.sep).join('/');

// 最も新しい画面の見た目の現状調査結果.json の場所。結果のフォルダの名前を逆順に並べた先頭とする。なければ null。
export function latestInventory(project) {
  const dir = path.join(project, 'design-inventory-results');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse() : [];
  if (names.length === 0) return { dir: null, file: null, reason: `画面の見た目の現状調査結果のフォルダ ${dir.split(path.sep).join('/')} の下にフォルダがない。` };
  const file = path.join(dir, names[0], INVENTORY_NAME);
  if (!fs.existsSync(file)) return { dir: path.join(dir, names[0]), file: null, reason: `最も新しい画面の見た目の現状調査結果のフォルダ ${path.join(dir, names[0]).split(path.sep).join('/')} に ${INVENTORY_NAME} がない。` };
  return { dir: path.join(dir, names[0]), file, reason: null };
}

// プロジェクトの入力を確かめ、止めるときは { reason, next }、通るときは null を返す。決定の記録がないとき、画面の見た目の現状調査結果がないとき、形かつながりが外れたときに止める。
export function inputStop(project, phase = 'all') {
  const recordPath = path.join(project, RECORD_NAME);
  if (!fs.existsSync(recordPath)) return { reason: `決定の記録 ${slash(recordPath)} がない。`, next: DECIDE_FIRST };
  const latest = latestInventory(project);
  if (latest.file === null) return { reason: latest.reason, next: REINVENTORY };
  const bad = verifyInputs(project, recordPath, latest, phase);
  if (bad.record.length > 0) return { reason: `決定の記録 ${slash(recordPath)} が、決めた形と合わない(${bad.record.slice(0, 3).join('。')})。`, next: DECIDE_FIRST };
  if (bad.inventory.length > 0) return { reason: `決定の記録か画面の見た目の現状調査結果.json が、${phase === 'shape' ? '形' : 'つながりか形'}と合わない(${bad.inventory.slice(0, 3).join('。')})。`, next: REINVENTORY };
  return null;
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const normSpace = (s) => String(s).replace(/\s+/g, ' ').trim();

// 決定の記録のつながりの一覧は、値の先の欄を「/値/*/内容の番号」と書く。画面の見た目の現状調査結果の値は、分類をキーとする組(配列でない)なので、共通のスクリプトの「*」が配列として読めない。そこで、値のすべての分類を 1 つの配列にした写しを一時フォルダに置き、その写しを先のファイルとして確かめる。
function checkRecordLinks(record, inv, links) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-inputs-'));
  try {
    fs.writeFileSync(path.join(tmp, INVENTORY_NAME), JSON.stringify({ 値: Object.values(inv['値'] ?? {}).flat(), 部品のまとまり: inv['部品のまとまり'] ?? [] }));
    return checkLinks(links, record, tmp);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 決定の記録の根拠({ファイル、行、引用}。null は飛ばす)の引用が、プロジェクトのそのファイルのその行にあるか。
function evidenceProblems(record, project) {
  const out = [];
  const check = (where, e) => {
    if (e === null || e === undefined) return;
    const full = path.resolve(project, e['ファイル']);
    let lines;
    try { lines = fs.readFileSync(full, 'utf8').split(/\r?\n/); } catch { out.push(`${where}/ファイル: ファイル ${e['ファイル']} がない。直し方: 決定の記録を決め直す`); return; }
    if (e['行'] > lines.length) out.push(`${where}/行: ${e['ファイル']} は ${lines.length} 行で、${e['行']} 行がない。直し方: 決定の記録を決め直す`);
    else if (!normSpace(lines[e['行'] - 1]).includes(normSpace(e['引用']))) out.push(`${where}/引用: ${e['ファイル']} の ${e['行']} 行に引用がない。直し方: 決定の記録を決め直す`);
  };
  (record['値'] ?? []).forEach((d, i) => check(`/値/${i}/根拠`, d['根拠']));
  (record['部品'] ?? []).forEach((d, i) => check(`/部品/${i}/根拠`, d['根拠']));
  return out;
}

// 部品の作りの部品の内容の番号が、タグ、種類の属性、クラスから作る番号と同じで、画面の見た目の現状調査結果の部品にあるか。
function buildProblems(record, inventory) {
  const out = { record: [], inventory: [] };
  const known = new Set((inventory['部品'] ?? []).map((c) => c['内容の番号']));
  (record['部品'] ?? []).forEach((d, i) => (d['作り'] ?? []).forEach((b, j) => {
    const at = `/部品/${i}/作り/${j}/部品の内容の番号`;
    const want = partNumber({ tag: b['タグ'], attr: b['種類の属性'], classes: b['クラス'] });
    if (b['部品の内容の番号'] !== want) out.record.push(`${at}: 値 ${b['部品の内容の番号']} が、作りのタグと種類の属性とクラスから作る番号 ${want} と違う。直し方: 決定の記録を決め直す`);
    else if (!known.has(want)) out.inventory.push(`${at}: 値 ${want} が ${INVENTORY_NAME} の /部品/*/内容の番号 にない。直し方: 画面の見た目の現状調査を流し直し、決定の記録を決め直す`);
  }));
  return out;
}

// 決定の記録を、形のファイルで確かめる。前の版の記録の欄「役割」は、「値の使いみち」に読み替えた写しを一時フォルダに書いて確かめ、確かめたあとに消す。JSON として読めない記録は、そのまま確かめる。
function recordShapeOf(recordPath) {
  const json = readJson(recordPath);
  if (json === null) return runShape(FILES.recordShape, recordPath);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-inputs-record-'));
  try {
    const copy = path.join(tmp, path.basename(recordPath));
    fs.writeFileSync(copy, JSON.stringify(migrateRecord(json)));
    return runShape(FILES.recordShape, copy);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// プロジェクトの決定の記録と画面の見た目の現状調査結果を、形とつながりで確かめる。戻り値は { record: [...], inventory: [...] }(決定の記録そのものの外れと、画面の見た目の現状調査結果の外れ。決定の記録が画面の見た目の現状調査結果を指す外れは、inventory に入れる)。0 件なら、どちらも空の配列。
// phase は、'shape'(形だけ)、'links'(形を通したものだけ、つながりと 3 つの確かめ)、'all'(両方)のどれか。つながりの確かめは、形が合わないファイルを読まない。
export function verifyInputs(project, recordPath, inventory, phase = 'all') {
  const out = { record: [], inventory: [] };
  const shape = (schema, file) => runShape(schema, file);
  const recordShape = recordShapeOf(recordPath);
  const invShape = shape(FILES.inventoryShape, inventory.file);
  if (phase !== 'links') {
    out.record.push(...recordShape.lines.map((l) => `決定の記録 ${l}`));
    out.inventory.push(...invShape.lines.map((l) => `画面の見た目の現状調査結果 ${l}`));
  }
  if (phase === 'shape') return out;
  const record = recordShape.code === 0 ? migrateRecord(readJson(recordPath)) : null;
  const inv = invShape.code === 0 ? readJson(inventory.file) : null;
  if (record) {
    const want = readJson(FILES.recordShape)?.required ?? [];
    // 画面で測った見た目を使うと選んだ記録だけが、required の項目の後ろに、項目「画面に出た部品の見た目」を持つ。
    const order = Object.keys(record).join('|');
    if (order !== want.join('|') && order !== [...want, '画面に出た部品の見た目'].join('|')) out.record.push(`決定の記録 /: 項目の並びが形のファイルの required の順(${want.join('、')}。画面で測った見た目を使うときだけ、最後に 画面に出た部品の見た目)と違う。直し方: 項目を並べ直す`);
    out.record.push(...evidenceProblems(record, project).map((l) => `決定の記録 ${l}`));
  }
  if (inv) out.inventory.push(...checkLinks(readJson(FILES.inventoryLinks), inv, project).map((l) => `画面の見た目の現状調査結果 ${l}`));
  if (record && inv) {
    out.inventory.push(...checkRecordLinks(record, inv, readJson(FILES.recordLinks)).map((l) => `決定の記録 ${l}`));
    const b = buildProblems(record, inv);
    out.record.push(...b.record.map((l) => `決定の記録 ${l}`));
    out.inventory.push(...b.inventory.map((l) => `決定の記録 ${l}`));
  }
  return out;
}
