#!/usr/bin/env node
// 目的: step 3-2、3-4、3-7、3-8、3-9 が使う部品として、部品の候補の選択.json(承認の記録)を、候補 1 件ごとの中身のハッシュに結び付けて書き、読む。承認がまだない候補か、承認のあとに中身が変わった候補だけの、10 件ずつの組の質問の文を作り、ユーザーの答えの文から候補の番号を読む
// 引数: なし(部品。実行しない)
// 読むもの: 引数で渡した 確かめた部品の候補.json と、その候補が挙げるプロジェクトのファイル、結果のフォルダの 画面の見た目の現状調査結果.json(関数 projectOf。読む直前に、形のファイルで確かめる)、組ごとの答えの文のファイル、結果のフォルダの 部品の候補の選択.json、references/確かめた部品の候補.schema.json と確かめた部品の候補.つながり.json と部品の候補の選択.schema.json と部品の候補の選択.つながり.json
// 書くもの: 結果のフォルダの 部品の候補の選択.json(関数 appendApproval が追記する)
// 終了コード: なし(読めないときと形に合わないときは、ChoiceError を投げる)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { checkLinks, run as runLinks } from './check-links.mjs';
import { INVENTORY_NAME, InventoryError, readInventory } from './inventory-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
export const SELECTION_NAME = '部品の候補の選択.json';
export const CHECKED_NAME = '確かめた部品の候補.json';
export const SELECTION_SCHEMA = path.join(REF, '部品の候補の選択.schema.json');
export const SELECTION_LINKS = path.join(REF, '部品の候補の選択.つながり.json');
export const CHECKED_SCHEMA = path.join(REF, '確かめた部品の候補.schema.json');
export const CHECKED_LINKS = path.join(REF, '確かめた部品の候補.つながり.json');

// 共通の確かめのスクリプトが終了コード 2(確かめるファイルか Ajv 一式を読めない)を返したときの、次にすること。
export const CANNOT_CHECK = '挙がったファイルを読めるかを確かめ、Ajv 一式を読めないときは、スキルの前提ツールのインストールを行ってから、もう一度実行する。';

export class ChoiceError extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}

const sha = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

// 候補 1 件の中身のハッシュ(16 進数 64 桁)。ユーザーが見て答えた、名前、場所、引用、理由から作る。
export const contentHash = (c) => sha([c.名前, c.ファイル, c.行, c.引用, c.部品と見た理由].join('\n'));

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// 結果のフォルダの画面の見た目の現状調査結果.json が持つ、プロジェクトのフォルダのパス。
export function projectOf(resultsDir) {
  try { return readInventory(path.join(resultsDir, INVENTORY_NAME)).調べた範囲.プロジェクトのフォルダ; } catch (e) {
    if (e instanceof InventoryError) throw new ChoiceError(2, e.reason, e.next);
    throw e;
  }
}

// 確かめた部品の候補.json を、形のファイルと、候補の引用が project のファイルのその行にあるかで確かめて読む。
export function readChecked(checkedPath, project) {
  try { fs.accessSync(checkedPath, fs.constants.R_OK); } catch (e) { throw new ChoiceError(2, `${checkedPath} を読めない(${e.code ?? e.message})。`, 'step 3-2 を行って、確かめた部品の候補.json を作ってから、もう一度実行する。'); }
  const r = checkShape(CHECKED_SCHEMA, checkedPath);
  if (r.code !== 0) throw new ChoiceError(2, `${checkedPath} が形のファイルに${r.code === 2 ? '合うと確かめられない' : '合わない'}(${r.lines.slice(0, 3).join('、')})。`, r.code === 2 ? CANNOT_CHECK : 'step 3-2 を行い直してから、もう一度実行する。');
  const links = runLinks(CHECKED_LINKS, checkedPath, project);
  if (links.code !== 0) throw new ChoiceError(2, `${checkedPath} の候補の引用が、プロジェクトのファイルのその行に${links.code === 2 ? 'あると確かめられない' : 'ない'}(${links.lines.slice(0, 3).join('、')})。`, links.code === 2 ? CANNOT_CHECK : '調べている間にファイルを変えていないかを確かめてから、もう一度依頼する。');
  return { list: JSON.parse(fs.readFileSync(checkedPath, 'utf8')).候補, path: checkedPath };
}

// 候補の識別は、ファイル、行、引用、名前から作る。同じ候補なら、作り直しても同じ値になる。
export const candidateId = (c) => `c-${sha([c.ファイル, c.行, c.引用, c.名前].join('\n')).slice(0, 16)}`;

// チャットの 1 回の質問で聞く候補の数の上限。
export const GROUP_SIZE = 10;

// 候補が 11 件以上のときに build-candidate-choices.mjs が書く HTML の名前。
export const HTML_NAME = '部品の候補の選択.html';

// 組の答えの文のファイルのパス。確かめた部品の候補.json と同じ一時フォルダに置く。
// Windows でもパスの区切りを「/」にそろえるため、OS の区切りを置き換える。
export const answerPath = (checkedPath, group) => path.join(path.dirname(path.resolve(checkedPath)), `候補への答え-${group}.txt`).split(path.sep).join('/');

// 聞く候補 list を番号の順に 10 件ずつの組に分け、組ごとの、質問の文と、答えの文のファイルのパスを作る。
// total は、確かめた部品の候補の全件の数。11 件以上のときは、最初の組の質問の文に、部品の候補の選択の HTML のパスを入れる。
export function questionsOf(list, checkedPath, resultsDir, total = list.length) {
  const out = [];
  for (let i = 0; i < list.length; i += GROUP_SIZE) {
    const part = list.slice(i, i + GROUP_SIZE);
    const group = i / GROUP_SIZE + 1;
    const range = part.length === list.length ? '' : `(全 ${list.length} 件のうち、${part[0].番号} から ${part.at(-1).番号})`;
    out.push({
      組: group,
      質問の文: [
        `画面の見た目の現状調査結果に部品として入れる候補の番号を答えてください${range}。`,
        // Windows でもパスの区切りを「/」にそろえるため、OS の区切りを置き換える。
        ...(total > GROUP_SIZE && group === 1 ? [`候補の場所と引用を見る HTML: ${path.join(path.resolve(resultsDir), HTML_NAME).split(path.sep).join('/')}`] : []),
        ...part.map((c) => `候補 ${c.番号}: ${c.名前}(${c.ファイル}:${c.行})。部品と見た理由: ${c.部品と見た理由}`),
        '入れる候補の番号を「1,3」のように書いてください。',
        '上の候補をすべて入れるときは「すべて」、1 件も入れないときは「1 件も入れない」と書いてください。',
      ].join('\n'),
      答えの文のパス: answerPath(checkedPath, group),
    });
  }
  return out;
}

// ユーザーの答えの文から、その組の候補の番号 allowed のうち、入れる候補の番号を読む。読めないときは null。
export function parseAnswer(answer, allowed) {
  // 全角の数字や読点で書いた答えも番号として読むため、NFKC で半角にそろえる。
  const text = String(answer).normalize('NFKC');
  // 除く番号の書き方と、番号の範囲の書き方は、番号の並びとして読むと別の候補になるので、読めない答えにする。
  if (/以外|除/.test(text) || /\d\s*[-~〜–―]\s*\d/.test(text)) return null;
  // 「1 件も入れない」の 1 と「0 件」の 0 を候補の番号にしないため、先に除く。
  const rest = text.replace(/1\s*件も|(?<!\d)0\s*件/g, '');
  // 入れない意味の語に番号が付く答え(「3 は入れない」)は、残りを入れるかが決まらないので、読めない答えにする。
  if (rest !== text || /入れない|入れません|なし/.test(rest)) return /\d/.test(rest) ? null : [];
  // 「すべて」の意味の語は、その組の候補の全件とする。
  if (/すべて|全部|全件|全て/.test(text)) return [...allowed];
  // 答えの中の数を番号として読み、承認の記録に書く順を決めるため、小さい順に並べる。
  const nums = [...new Set((text.match(/\d+/g) ?? []).map(Number))].sort((a, b) => a - b);
  if (nums.length === 0 || nums.some((n) => !allowed.includes(n))) return null;
  return nums;
}

// 組ごとの答えの文のファイルを読み、聞いた候補 asked、入れる候補の番号 numbers、番号を読めない組の質問 unread を返す。すべての候補に使える承認があるときは、答え直しとみなして、すべての候補の答えを読む。
export function readAnswers(checked, resultsDir) {
  const { pending } = approvalState(resultsDir, checked);
  const asked = pending.length > 0 ? pending : checked.list;
  const numbers = [];
  const unread = [];
  for (const q of questionsOf(asked, checked.path, resultsDir, checked.list.length)) {
    const allowed = asked.slice((q.組 - 1) * GROUP_SIZE, q.組 * GROUP_SIZE).map((c) => c.番号);
    const got = fs.existsSync(q.答えの文のパス) ? parseAnswer(fs.readFileSync(q.答えの文のパス, 'utf8'), allowed) : null;
    if (got === null) unread.push(q); else numbers.push(...got);
  }
  return { asked, numbers, unread };
}

// 質問の step へ進むスクリプトの標準出力の欄。聞く候補の件数、番号、組ごとの質問を持つ。
// 聞く候補の件数で、次に聞く形が分かれる。4 件までは選択肢の質問(終了コード 1)、5 件からは番号付きの一覧(終了コード 5)で聞く。
export const askCode = (asked) => (asked.length <= 4 ? 1 : 5);

export const askOutput = (asked, questions) => ({ 聞く候補の件数: asked.length, 聞く候補の番号: asked.map((c) => c.番号), 質問の文の一覧: questions });

// 今ある 部品の候補の選択.json を、形のファイルで確かめてから読む。ないときは null。
function readSelection(file) {
  if (!fs.existsSync(file)) return null;
  const r = checkShape(SELECTION_SCHEMA, file);
  if (r.code !== 0) throw new ChoiceError(2, `${file} が形のファイルに${r.code === 2 ? '合うと確かめられない' : '合わない'}(${r.lines.slice(0, 3).join('、')})。`, r.code === 2 ? CANNOT_CHECK : `${file} を別の場所に移してから、もう一度実行する。`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 承認の答えが指す候補の識別が、確かめた部品の候補.json にあるかを、つながりの一覧で確かめる。
function checkAnswerLinks(answers, checked, file) {
  const bad = checkLinks(JSON.parse(fs.readFileSync(SELECTION_LINKS, 'utf8')), { 候補への答え: answers }, path.dirname(checked.path));
  if (bad.length) throw new ChoiceError(2, `承認が指す候補の識別が、${CHECKED_NAME} にない(${bad.slice(0, 3).join('、')})。`, `${file} を別の場所に移してから、もう一度実行する。`);
}

// 聞いた候補 asked の 1 件ごとの答え(numbers にある番号は「入れる」、ほかは「入れない」)を 1 つの承認にし、結果のフォルダの 部品の候補の選択.json に追記する(今ある承認は消さない)。形に合わないときは、元のファイルに戻して止める。
export function appendApproval(resultsDir, checked, asked, numbers, date = today()) {
  const file = path.join(resultsDir, SELECTION_NAME);
  const data = readSelection(file) ?? { 承認: [] };
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const answers = asked.map((c) => ({ 識別: c.識別, 名前: c.名前, 中身のハッシュ: contentHash(c), 答え: numbers.includes(c.番号) ? '入れる' : '入れない' }));
  checkAnswerLinks(answers, checked, file);
  const number = `A${String(data.承認.length + 1).padStart(3, '0')}`;
  const id = sha([number, date, ...answers.map((a) => `${a.識別} ${a.中身のハッシュ} ${a.答え}`)].join('\n')).slice(0, 16);
  data.承認.push({ 識別: `a-${id}`, 番号: number, 一覧: CHECKED_NAME, 承認した日: date, 候補への答え: answers });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  const r = checkShape(SELECTION_SCHEMA, file);
  if (r.code !== 0) {
    if (before === null) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, before);
    throw new ChoiceError(2, `書いた承認が形のファイルに${r.code === 2 ? '合うと確かめられない' : '合わない'}(${r.lines.slice(0, 3).join('、')})。`, r.code === 2 ? CANNOT_CHECK : 'step 3-2 を行い直してから、もう一度実行する。');
  }
}

// 候補ごとに、識別と中身のハッシュが今の候補と合う最後の答えを使い、入れる候補の番号 chosen と、使える答えがない候補 pending(聞き直す分)を返す。
export function approvalState(resultsDir, checked) {
  const file = path.join(resultsDir, SELECTION_NAME);
  const answers = (readSelection(file)?.承認 ?? []).flatMap((a) => a.候補への答え);
  const chosen = [];
  const pending = [];
  const used = [];
  for (const c of checked.list) {
    const hit = answers.filter((a) => a.識別 === c.識別 && a.中身のハッシュ === contentHash(c)).at(-1);
    if (!hit) { pending.push(c); continue; }
    used.push(hit);
    if (hit.答え === '入れる') chosen.push(c.番号);
  }
  checkAnswerLinks(used, checked, file);
  return { chosen, pending };
}
