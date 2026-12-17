#!/usr/bin/env node
// 目的: step 3-5、3-6、3-8、3-9 が使う部品として、部品の候補の選択.json(承認の記録)を、確かめた部品の候補.json の版(バイトの sha256)に結び付けて、書く、読む、ユーザーの答えの文から候補の番号を読む。write-choice.mjs と build-candidate-choices.mjs と read-choice.mjs と add-components.mjs が読み込む
// 引数: なし(import して使う)。直接実行すると、引数の 確かめた部品の候補.json の版を標準出力に出す
// 読むもの: 引数の 確かめた部品の候補.json、references/部品の候補の選択.schema.json と部品の候補の選択.つながり.json
// 書くもの: なし(import して使う関数 appendApproval が、結果のフォルダの 部品の候補の選択.json に書く)
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { checkLinks } from './check-links.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
export const SELECTION_NAME = '部品の候補の選択.json';
export const CHECKED_NAME = '確かめた部品の候補.json';
export const SELECTION_SCHEMA = path.join(REF, '部品の候補の選択.schema.json');
export const SELECTION_LINKS = path.join(REF, '部品の候補の選択.つながり.json');
export const CHECKED_SCHEMA = path.join(REF, '確かめた部品の候補.schema.json');

export class ChoiceError extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}

// 一覧の版は、一覧のバイトの sha256(16 進数 64 桁)。
export const listVersion = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// 確かめた部品の候補.json を、形のファイルで確かめて読む。
export function readChecked(checkedPath) {
  let buf;
  try { buf = fs.readFileSync(checkedPath); } catch (e) { throw new ChoiceError(2, `${checkedPath} を読めない(${e.code ?? e.message})。`, 'step 3-2 を行って、確かめた部品の候補.json を作ってから、もう一度実行する。'); }
  const r = checkShape(CHECKED_SCHEMA, checkedPath);
  if (r.code !== 0) throw new ChoiceError(2, `${checkedPath} が形のファイルに合わない(${r.lines.slice(0, 3).join('、')})。`, 'step 3-2 を行い直してから、もう一度実行する。');
  return { list: JSON.parse(buf.toString('utf8')).候補, version: listVersion(buf) };
}

// ユーザーの答えの文から、入れる候補の番号を読む。「入れない」と「すべて」の語を、数字より先に見る(「1 件も入れない」の 1 を番号にしないため)。読めないときは null。
export function parseAnswer(answer, count) {
  const text = String(answer).normalize('NFKC');
  if (/入れない|入れません|1\s*件も|(?<!\d)0\s*件|なし/.test(text)) return [];
  if (/すべて|全部|全件|全て/.test(text)) return Array.from({ length: count }, (_, i) => i + 1);
  const nums = [...new Set((text.match(/\d+/g) ?? []).map(Number))].sort((a, b) => a - b);
  if (nums.length === 0 || nums.some((n) => n < 1 || n > count)) return null;
  return nums;
}

const readSelectionFile = (file) => {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
};

// 承認を、結果のフォルダの 部品の候補の選択.json に追記する(今ある承認は消さない)。形に合わないときは、元のファイルに戻して止める。
export function appendApproval(resultsDir, checked, numbers, date = today()) {
  const file = path.join(resultsDir, SELECTION_NAME);
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  let data;
  try { data = before === null ? { 承認: [] } : JSON.parse(before); } catch (e) { throw new ChoiceError(2, `${file} を JSON として読めない。`, `${file} を消すか直してから、もう一度実行する。`); }
  if (!Array.isArray(data.承認)) throw new ChoiceError(2, `${file} に承認の配列がない。`, `${file} を消すか直してから、もう一度実行する。`);
  data.承認.push({ 一覧: CHECKED_NAME, 一覧の版: checked.version, 承認した日: date, 入れる: numbers.map((n) => ({ 番号: n, 名前: checked.list.find((c) => c.番号 === n).名前 })) });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  const r = checkShape(SELECTION_SCHEMA, file);
  if (r.code !== 0) {
    if (before === null) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, before);
    throw new ChoiceError(2, `書いた承認が形のファイルに合わない(${r.lines.slice(0, 3).join('、')})。`, 'もう一度実行する。');
  }
}

// 結果のフォルダの 部品の候補の選択.json を読み、一覧の版が今の確かめた部品の候補.json と合う最後の承認の、入れる候補の番号の配列を返す。
export function readApproval(resultsDir, checkedPath) {
  const checked = readChecked(checkedPath);
  const file = path.join(resultsDir, SELECTION_NAME);
  if (!fs.existsSync(file)) throw new ChoiceError(1, `${file} がない。`, '選択の画面で選んで保存し、同じフォルダに 部品の候補の選択.json を置いてから、もう一度確かめる。');
  const shape = checkShape(SELECTION_SCHEMA, file);
  if (shape.code !== 0) throw new ChoiceError(1, `${file} が形のファイルに合わない(${shape.lines.slice(0, 3).join('、')})。`, '選択の画面で選び直して保存し直してから、もう一度確かめる。');
  const approvals = JSON.parse(fs.readFileSync(file, 'utf8')).承認.filter((a) => a.一覧の版 === checked.version);
  if (approvals.length === 0) throw new ChoiceError(1, `${file} の承認の一覧の版が、今の ${CHECKED_NAME} の版 ${checked.version} と 1 件も合わない。`, '選択の画面を作り直し、選び直して保存し直してから、もう一度確かめる。');
  const last = approvals[approvals.length - 1];
  const links = JSON.parse(fs.readFileSync(SELECTION_LINKS, 'utf8'));
  const bad = checkLinks(links, { 入れる: last.入れる }, path.dirname(checkedPath));
  if (bad.length) throw new ChoiceError(1, `承認が指す候補の番号が、${CHECKED_NAME} にない(${bad.slice(0, 3).join('、')})。`, '選択の画面で選び直して保存し直してから、もう一度確かめる。');
  return last.入れる.map((x) => x.番号);
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) {
    process.stderr.write('理由: choice-lib.mjs の引数が 1 つでない。\nユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/choice-lib.mjs" "<確かめた部品の候補.json のパス>" の形で、もう一度実行する。\n');
    return 2;
  }
  try {
    process.stdout.write(`${listVersion(fs.readFileSync(argv[0]))}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`理由: ${argv[0]} を読めない(${e.code ?? e.message})。\nユーザーが次にすること: パスを確かめてから、もう一度実行する。\n`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
