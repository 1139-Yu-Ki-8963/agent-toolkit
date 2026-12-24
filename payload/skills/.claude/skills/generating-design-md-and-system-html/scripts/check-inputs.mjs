#!/usr/bin/env node
// 目的: find-inputs.mjs、build-design-md.mjs、run-checks.mjs、fix-draft.mjs が、DESIGN.mdの決定の記録.json と画面の見た目の現状調査結果.json を読む直前に、共通の確かめのスクリプト check-shape.mjs で形(形のファイル)を、check-links.mjs と部品 record-links.mjs でつながり(番号が指す先にあること、引用がそのファイルのその行にあること)を確かめる部品。決定の記録の項目の並びと、部品の作りと画面に出た見た目の番号がその中身から作る番号と同じかは、この部品が確かめる。内容の番号の作り方(content-id.mjs の頭の注釈「番号の決まり」)も持つ
// 引数: なし(部品。実行しない)
// 読むもの: スキルの references/ の形のファイルとつながりの一覧、プロジェクトの DESIGN.mdの決定の記録.json と最も新しい画面の見た目の現状調査結果.json と、その引用が指す画面のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(前の版の欄を読み替えた決定の記録の写しの形を確かめる間だけ作り、確かめたあとに消す)
// 終了コード: なし(外れは、verifyInputs が 1 件 1 行の一覧で返す)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';
import { recordLinkLines } from './record-links.mjs';
import { lookId } from './content-id.mjs';
import { INVENTORY_NAME, inventoryLinks, oldFormStop, referenceProblems } from './inventory-file.mjs';
import { migrateRecord } from './read-decisions.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
export const RECORD_NAME = 'DESIGN.mdの決定の記録.json';
export { INVENTORY_NAME };
const FILES = {
  recordShape: path.join(REF, 'DESIGN.mdの決定の記録.schema.json'),
  recordLinks: path.join(REF, 'DESIGN.mdの決定の記録.つながり.json'),
  inventoryShape: path.join(REF, '画面の見た目の現状調査結果.schema.json'),
};

// 内容の番号。材料は NFC にそろえて前後の空白を除き、改行でつなぎ、SHA-256 の先頭 16 桁に接頭辞を付ける。
const nfc = (s) => String(s).normalize('NFC').trim();
const numberOf = (prefix, materials) => `${prefix}-${crypto.createHash('sha256').update(materials.map(nfc).join('\n'), 'utf8').digest('hex').slice(0, 16)}`;
export const partNumber = ({ tag, attr, classes }) => numberOf('p', [tag, attr ?? '', [...new Set((classes ?? []).map(nfc))].sort().join(' ')]);
export const valueNumber = (category, value) => numberOf('v', [category, value]);
export const groupNumber = (partNumbers) => numberOf('g', [...partNumbers].sort());

export const REINVENTORY = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直し、generating-design-decision-record で決め直してから、もう一度依頼する。';
export const REMEASURE = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直し、reporting-measured-screen-appearance で画面を測り直し、generating-design-decision-record で決め直してから、もう一度依頼する。';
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
  const old = oldFormStop(latest.file);
  if (old) return old;
  const bad = verifyInputs(project, recordPath, latest, phase);
  if (bad.record.length > 0) return { reason: `決定の記録 ${slash(recordPath)} が、決めた形と合わない(${bad.record.slice(0, 3).join('。')})。`, next: DECIDE_FIRST };
  if (bad.inventory.length > 0) return { reason: `決定の記録か画面の見た目の現状調査結果.json が、${phase === 'shape' ? '形' : 'つながりか形'}と合わない(${bad.inventory.slice(0, 3).join('。')})。`, next: bad.inventory.some((l) => l.includes('見た目の番号')) ? REMEASURE : REINVENTORY };
  return null;
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// 決定の記録の、ほかのファイルを指す欄を、つながりの一覧の行のとおりに突き合わせる。根拠の引用の外れは決定の記録の外れ、番号の外れは画面の見た目の現状調査結果の外れとする。
function recordLinks(record, inventoryFile, project) {
  const list = readJson(FILES.recordLinks)['つながり'];
  const dir = path.dirname(inventoryFile);
  const of = (kind, redo) => recordLinkLines(list.filter((l) => l['種類'] === kind), record, dir, project).map((l) => `${l}。${redo}`);
  return { record: of('引用', '決定の記録を決め直す'), inventory: of('番号', '画面の見た目の現状調査を流し直し、決定の記録を決め直す') };
}

// 部品の作りの部品の内容の番号が、タグ、種類の属性、クラスから作る番号と同じか。
function buildProblems(record) {
  const out = [];
  (record['部品'] ?? []).forEach((d, i) => (d['作り'] ?? []).forEach((b, j) => {
    const at = `/部品/${i}/作り/${j}/部品の内容の番号`;
    const want = partNumber({ tag: b['タグ'], attr: b['種類の属性'], classes: b['クラス'] });
    if (b['部品の内容の番号'] !== want) out.push(`${at}: 値 ${b['部品の内容の番号']} が、作りのタグと種類の属性とクラスから作る番号 ${want} と違う。直し方: 決定の記録を決め直す`);
  }));
  return out;
}

// 画面で測った見た目の番号が、使いみち、タグ、種類の属性、クラス、見た目から作る番号と同じか。
function lookProblems(record) {
  const out = [];
  (record['画面に出た部品の見た目'] ?? []).forEach((d, i) => {
    const at = `/画面に出た部品の見た目/${i}/見た目の番号`;
    const want = lookId(d['使いみち'], d);
    if (d['見た目の番号'] !== want) out.push(`${at}: 値 ${d['見た目の番号']} が、使いみちとタグと種類の属性とクラスと見た目から作る番号 ${want} と違う。直し方: 決定の記録を決め直す`);
  });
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
// phase は、'shape'(形だけ)、'links'(形を通したものだけ、つながりと、項目の並びと、番号の作り方の確かめ)、'all'(両方)のどれか。つながりの確かめは、形が合わないファイルを読まない。
export function verifyInputs(project, recordPath, inventory, phase = 'all') {
  const out = { record: [], inventory: [] };
  const shape = (schema, file) => runShape(schema, file);
  const recordShape = recordShapeOf(recordPath);
  const invShape = shape(FILES.inventoryShape, inventory.file);
  if (phase !== 'links') {
    out.record.push(...recordShape.lines.map((l) => `決定の記録 ${l}`));
    out.inventory.push(...invShape.lines.map((l) => `画面の見た目の現状調査結果 ${l}`));
    if (invShape.code === 0) out.inventory.push(...referenceProblems(readJson(inventory.file)).map((l) => `画面の見た目の現状調査結果 ${l}`));
  }
  if (phase === 'shape') return out;
  const record = recordShape.code === 0 ? migrateRecord(readJson(recordPath)) : null;
  const inv = invShape.code === 0 ? readJson(inventory.file) : null;
  if (record) {
    const want = readJson(FILES.recordShape)?.required ?? [];
    // 画面で測った見た目を使うと選んだ記録だけが、required の項目の後ろに、項目「画面に出た部品の見た目」を持つ。
    const order = Object.keys(record).join('|');
    if (order !== want.join('|') && order !== [...want, '画面に出た部品の見た目'].join('|')) out.record.push(`決定の記録 /: 項目の並びが形のファイルの required の順(${want.join('、')}。画面で測った見た目を使うときだけ、最後に 画面に出た部品の見た目)と違う。直し方: 項目を並べ直す`);
    out.record.push(...[...buildProblems(record), ...lookProblems(record)].map((l) => `決定の記録 ${l}`));
  }
  if (inv) out.inventory.push(...inventoryLinks(inventory.file, project).lines.map((l) => `画面の見た目の現状調査結果 ${l}`));
  if (record && inv) {
    const links = recordLinks(record, inventory.file, project);
    out.record.push(...links.record.map((l) => `決定の記録 ${l}`));
    out.inventory.push(...links.inventory.map((l) => `決定の記録 ${l}`));
  }
  return out;
}
