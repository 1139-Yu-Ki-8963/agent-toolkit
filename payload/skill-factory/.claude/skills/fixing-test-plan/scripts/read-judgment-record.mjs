#!/usr/bin/env node
// 目的: 直すケースの番号を読点で区切った整数の一覧にし、testing-skill-with-template のリファレンス「テストの実行の仕方」の章「判定の記録の雛形」で判定の記録の章と表の列を確かめてから、判定の記録の章「対象」の 2 つの行と、章「ケースごとの判定」の直すケースの行を取り出し、テスト計画書のパスを決める
// 引数: "<一時フォルダのパス>" "<判定の記録のパス>" "<直すケースの番号>" "<テスト計画書のパス>"(依頼にないときは「ユーザーのチャット入力にない」)
// 読むもの: <判定の記録のパス>、<このスキルのフォルダ>/../testing-skill-with-template/references/テストの実行の仕方.md。書いた直後の確かめのための references/読んだ判定の記録.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: <一時フォルダのパス>/読んだ判定の記録.json。標準出力に JSON(欄「テスト計画書のパス」「テスト計画書の絶対パス」「テスト対象のスキルのフォルダの絶対パス」「読むファイルの一覧」)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は取り出した。1 は中止(番号の形が違う、雛形か判定の記録を読めない、要る行と列がない、直すケースの行がない、書いた JSON が形に合わない)。2 は引数の誤りか、形の確かめを実行できない(Ajv 一式がない)
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, writeJson, joinList, resolvePath, dirOf, splitChapters, readTable, cells } from './lib-plan.mjs';

const [tmp, recordPath, numbersText, planArg] = process.argv.slice(2);
if (!tmp || !recordPath || numbersText === undefined || planArg === undefined) {
  usage('node scripts/read-judgment-record.mjs "<一時フォルダのパス>" "<判定の記録のパス>" "<直すケースの番号>" "<テスト計画書のパス>"');
}
const NOT_GIVEN = 'ユーザーのチャット入力にない';

// 直すケースの番号は、読点で区切った 1 つ以上の整数の並び。同じ番号は 1 つにする。
// 「3,5」のような別の区切りを 1 つの番号と取り違えないように、区切ったあとの全体が数字だけかを見る
const parts = numbersText.split('、').map((s) => s.trim());
if (parts.length === 0 || parts.some((s) => !/^\d+$/.test(s))) {
  stop(`直すケースの番号 ${numbersText} が、読点で区切った整数の並びでない。`, '直すケースの番号を、読点で区切った整数の並びに直してから、もう一度実行する。');
}
const numbers = [...new Set(parts.map((s) => String(Number(s))))];

// 判定の記録の章と表の列は、testing-skill-with-template のリファレンスの章「判定の記録の雛形」で読む。
// このスキルのフォルダは、実行者が渡したこのスクリプトのパス(シンボリックリンクを解かない)の 2 つ上とする。テストのときだけ、環境変数で差し替える
const skillDir = process.env.FIXING_TEST_PLAN_SKILL_DIR || path.resolve(path.dirname(path.resolve(process.argv[1])), '..');
const tplPath = path.join(skillDir, '..', 'testing-skill-with-template', 'references', 'テストの実行の仕方.md');
const tplShown = '../testing-skill-with-template/references/テストの実行の仕方.md';
let tpl;
try { tpl = fs.readFileSync(tplPath, 'utf8'); } catch { stop(`${tplShown} を読めない。`, `スキルのフォルダに ${tplShown} があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。`); }
const NEED_COLS = ['ケースの番号', '実施したか', '合否', '根拠か未実施の理由'];
const NEED_LINES = ['- テスト計画書のパス:', '- テスト対象のスキルのフォルダ:'];
{
  const tl = tpl.split('\n');
  const ch = splitChapters(tl).chapters.find((c) => c.title === '判定の記録の雛形');
  const body = ch ? tl.slice(ch.start + 1, ch.end) : [];
  // 雛形はコードブロックの中にあるので、ここではコードブロックの中の行も読む
  const head = body.findIndex((l) => l.trim() === '## ケースごとの判定');
  const header = head < 0 ? [] : cells((body.slice(head + 1).find((l) => l.trim().startsWith('|')) ?? '').trim());
  const okCols = NEED_COLS.every((c) => header.includes(c));
  const okLines = NEED_LINES.every((p) => body.some((l) => l.startsWith(p)));
  if (!ch || !okCols || !okLines) {
    stop(`${tplShown} の「判定の記録の雛形」の章が、このスキルが読む行(${NEED_LINES.join('、')})と、章「ケースごとの判定」の列(${NEED_COLS.join('、')})を持たない。`, 'testing-skill-with-template のリファレンス「テストの実行の仕方」の章「判定の記録の雛形」を確かめてから、もう一度実行する。');
  }
}

let text;
try { text = fs.readFileSync(resolvePath(recordPath), 'utf8'); } catch { stop(`${recordPath} を読めない。`, '判定の記録のパスを確かめてから、もう一度実行する。'); }
const lines = text.split('\n');
const { marked, chapters } = splitChapters(lines);
const chapter = (t) => chapters.find((c) => c.title === t);
const lineValue = (ch, prefix) => {
  if (!ch) return '';
  for (let i = ch.start + 1; i < ch.end; i++) if (!marked[i].inCode && lines[i].startsWith(prefix)) return lines[i].slice(prefix.length).trim();
  return '';
};
const target = chapter('対象');
const planInRecord = lineValue(target, NEED_LINES[0]);
const skillInRecord = lineValue(target, NEED_LINES[1]);
const judgeCh = chapter('ケースごとの判定');
if (!skillInRecord || (planArg === NOT_GIVEN && !planInRecord) || !judgeCh) {
  stop(`${recordPath} が、章「対象」の「- テスト計画書のパス:」と「- テスト対象のスキルのフォルダ:」の行の値か、章「ケースごとの判定」を持たない。`, 'testing-skill-with-template が書いた判定の記録のパスを確かめてから、もう一度実行する。');
}
const { header: judgeHeader, rows } = readTable(marked, judgeCh);
const lackCols = NEED_COLS.filter((c) => !judgeHeader.includes(c));
if (lackCols.length > 0) {
  stop(`${recordPath} の、章「ケースごとの判定」の表に、列 ${joinList(lackCols)} がない。`, 'testing-skill-with-template が書いた判定の記録のパスを確かめてから、もう一度実行する。');
}
const missing = numbers.filter((n) => !rows.some((r) => r['ケースの番号'] === n));
if (missing.length > 0) {
  stop(`ケース ${joinList(missing)} が、判定の記録のケースごとの判定の表にない。`, '直すケースの番号を、判定の記録の表にある番号に直してから、もう一度実行する。');
}

// テスト計画書のパスは、依頼にあればその値、なければ判定の記録の「- テスト計画書のパス:」の行の値
const planPath = planArg === NOT_GIVEN ? planInRecord : planArg;
const recordDir = dirOf(recordPath);
const out = {
  判定の記録のパス: recordPath,
  判定の記録があるフォルダ: recordDir,
  判定の記録があるフォルダの絶対パス: path.dirname(resolvePath(recordPath)),
  出力先のフォルダ: dirOf(recordDir),
  テスト計画書のパス: planPath,
  テスト計画書の絶対パス: resolvePath(planPath),
  テスト対象のスキルのフォルダ: skillInRecord,
  テスト対象のスキルのフォルダの絶対パス: resolvePath(skillInRecord),
  直すケースの番号: numbers,
  ケースごとの判定: numbers.map((n) => {
    const r = rows.find((x) => x['ケースの番号'] === n);
    return { ケースの番号: n, 実施したか: r['実施したか'], 合否: r['合否'], 根拠か未実施の理由: r['根拠か未実施の理由'] };
  }),
};
// step 2-7 で実行者が読むファイル。スキルの文書のうち後ろの 2 つは、持たないスキルがあるので、あるときだけ入れる
const doc = (f) => path.join(out.テスト対象のスキルのフォルダの絶対パス, f);
const toRead = [out.テスト計画書の絶対パス, doc('SKILL.md'), doc('references/全スキル共通の決まり.md'), ...['assets/合格の条件.md', 'assets/手順の進め方/流れ.md'].map(doc).filter((f) => fs.existsSync(f))];
try { writeJson(tmp, FILES.record, out); } catch { stop(`${tmp} に書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。'); }
process.stdout.write(JSON.stringify({ テスト計画書のパス: planPath, テスト計画書の絶対パス: out.テスト計画書の絶対パス, テスト対象のスキルのフォルダの絶対パス: out.テスト対象のスキルのフォルダの絶対パス, 読むファイルの一覧: toRead }) + '\n');
