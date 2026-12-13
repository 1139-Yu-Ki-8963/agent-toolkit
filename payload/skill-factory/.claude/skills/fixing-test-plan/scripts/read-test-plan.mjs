#!/usr/bin/env node
// 目的: テスト計画書を全文読み、コードブロックの外の「## 」の行で章に区切って、章「テストケースの一覧」の直すケースの行の値、章「前提の状況として置くファイルとコマンド」の見出しごとの名前と全文とその見出しを前提の状況に持つケースの番号、章「シナリオテストの表」の行の「シナリオの番号」「含むケース」「実行の回数」を取り出し、要る章と直すケースの行がないときに中止する
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだ判定の記録.json と、その欄「テスト計画書の絶対パス」のテスト計画書
// 書くもの: <一時フォルダのパス>/読んだテスト計画書.md(読んだ全文の写し)と <一時フォルダのパス>/読んだテスト計画書.json。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は取り出した。1 は中止(読めない、要る章がない、直すケースの行がない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, writeJson, joinList, splitChapters, readTable } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('引数が足りない。node scripts/read-test-plan.mjs "<一時フォルダのパス>" の形で実行してください。');
const record = readJson(tmp, FILES.record);
const planPath = record['テスト計画書のパス'];

let text;
try { text = fs.readFileSync(record['テスト計画書の絶対パス'], 'utf8'); } catch { stop(`${planPath} を読めない。`, 'テスト計画書のパスを確かめてから、もう一度実行する。'); }
const lines = text.split('\n');
const { marked, chapters } = splitChapters(lines);
const chapter = (t) => chapters.find((c) => c.title === t);

const NEEDED = ['テストケースの一覧', '前提の状況として置くファイルとコマンド'];
const missingCh = NEEDED.filter((t) => !chapter(t));
if (missingCh.length > 0) stop(`${planPath} に、章 ${joinList(missingCh)} がない。`, 'designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。');

const { rows } = readTable(marked, chapter('テストケースの一覧'));
const numbers = record['直すケースの番号'];
const missing = numbers.filter((n) => !rows.some((r) => r['番号'] === n));
if (missing.length > 0) stop(`ケース ${joinList(missing)} が、テスト計画書のテストケースの表にない。`, '直すケースの番号とテスト計画書のパスを確かめてから、もう一度実行する。');

const COLS = ['番号', '確かめ方', '対象の番号', '前提の状況', '依頼の文', '回答', '実行の回数', '期待する結果', '期待の根拠', '判定'];
const setupCh = chapter('前提の状況として置くファイルとコマンド');
const heads = splitChapters(lines, '### ', setupCh.start + 1, setupCh.end).chapters;
const scenarioCh = chapter('シナリオテストの表');
const out = {
  テスト計画書のパス: planPath,
  直すケース: numbers.map((n) => {
    const r = rows.find((x) => x['番号'] === n);
    return Object.fromEntries(COLS.map((c) => [c, r[c] ?? '']));
  }),
  前提の状況: heads.map((h) => ({
    名前: h.title,
    全文: lines.slice(h.start, h.end).join('\n').replace(/\n+$/, ''),
    ケース: rows.filter((r) => r['前提の状況'] === h.title).map((r) => r['番号']),
  })),
  シナリオテストの表: scenarioCh
    ? readTable(marked, scenarioCh).rows.map((r) => ({ シナリオの番号: r['シナリオの番号'], 含むケース: r['含むケース'], 実行の回数: r['実行の回数'] }))
    : 'なし',
};
try {
  fs.writeFileSync(path.join(tmp, FILES.original), text);
  writeJson(tmp, FILES.plan, out);
} catch { stop(`${tmp} に書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。'); }
