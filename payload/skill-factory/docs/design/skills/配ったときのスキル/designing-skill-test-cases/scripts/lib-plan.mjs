#!/usr/bin/env node
// 目的: このスキルのスクリプトが共通に使う部品として、閉じた選択肢の値の一覧、一時フォルダの結果のファイルの名前、JSON の読み方、Markdown の表の読み方を持つ
// 引数: なし(ほかのスクリプトが import する)
// 読むもの: なし(import したスクリプトが渡したパスのファイル)
// 書くもの: なし
// 終了コード: なし(直接は実行しない)
import fs from 'node:fs';
import path from 'node:path';

// 対象の種類と対象の番号の形。リファレンス「テスト計画書の書き方」の章「SKILL.md からのテストの対象の取り方」の表の列「対象の番号の形」を、番号が数字の形にしたもの
export const KINDS = {
  入力: /^IN-\d+$/,
  出力: /^OUT-\d+$/,
  'phase の合格の条件': /^P\d+-\d+$/,
  分岐: /^BR-\d+-\d+-\d+$/,
  選択肢: /^UC-\d+-\d+-\d+$/,
  'phase の入力': /^PI-\d+-\d+$/,
  渡す値: /^VAL-\d+$/,
  中止: /^AB-\d+-\d+-\d+$/,
  やり直し: /^RT-\d+-\d+$/,
  前提ツール: /^TL-\d+$/,
  スクリプト: /^SC-\d+$/,
  判定の基準の条件: /^CR-\d+$/,
};
// 対象 1 つにつき作るケースの数の表の行。規約集 skill-template-rule の表の列「数える単位」の 11 行と、リファレンスの章「対象 1 つにつき作るケースの数の表に追加する行」の 1 行を、この順に並べたもの
export const ROWS = [
  '突き合わせのスクリプト 1 本',
  'スクリプト 1 本',
  'phase 1 と最後の phase を除く phase 1 つ',
  '開始時の入力の表の項目 1 つ',
  '件数を持つ受け渡す値 1 つ',
  '分岐かユーザー確認の行き先 1 つ',
  '中止の理由 1 つ',
  'やり直し 1 つ',
  '開始から最終出力まで通る道 1 本',
  '2 回流して同じになる最終出力',
  '過去の判定の記録の、不合格か判定できないの行 1 つ',
  '見出し「判定の基準」の章の条件 1 つ',
];
export const SCRIPT_ROWS = ['突き合わせのスクリプト 1 本', 'スクリプト 1 本'];
export const FIRST_ROW = '開始から最終出力まで通る道 1 本';
export const TECHS = ['同値分割', '境界値分析', 'デシジョンテーブル', 'ペアワイズ', '状態遷移', 'ユースケース', '命令網羅', '分岐網羅', '条件網羅', '経路網羅', 'エラー推測'];
export const CATS = ['入力', '出力', '状態', '外部依存', '異常の扱い', '並行と時間', '環境'];
export const CASE_KINDS = ['正常', '異常', '境界', '冪等性', '再現性', '信頼性', 'セキュリティ', '保守性'];
export const METHODS = ['スクリプトで確かめる', 'スキルを流して確かめる'];
export const JUDGES = ['値を比べる', 'AI が読んで判定する'];
export const STATES = ['ない', '読めない', 'ある'];
export const CHAPTERS = ['対象と環境', 'テストの対象の一覧', 'テスト観点の一覧', '使わなかった技法と理由', 'テストケースの一覧', '前提の状況として置くファイルとコマンド', '網羅の証明', '合否と中断の基準', 'テストの成果物'];
export const CASE_COLUMNS = ['番号', '観点の番号', '確かめ方', '種別', '対象の番号', '前提の状況', '依頼の文', '回答', '実行の回数', '期待する結果', '期待の根拠', '判定', 'phase'];

// 一時フォルダの中の結果のファイルの名前
export const FILES = {
  rules: 'テストの規約の有無.json',
  requirements: '操作を決める要件定義書の値.json',
  targets: 'テストの対象の一覧.json',
  cases: 'ケースと求める件数の一覧.json',
  table: 'テストケースの表.json',
  views: 'テスト観点の一覧の元.json',
  plan: '計画の項目.json',
  coverage: '網羅の証明.json',
  draft: 'テスト計画書の下書き.md',
};

export class Stop extends Error {
  constructor(reason, todo) { super(reason); this.reason = reason; this.todo = todo; }
}
export const readJson = (file) => {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { throw new Stop(`${file} を読めない。`, '前の step をもう一度実行して、このファイルを書いてから、もう一度実行する。'); }
  try { return JSON.parse(text); } catch (e) { throw new Stop(`${file} が JSON として読めない(${e.message})。`, '前の step をもう一度実行して、このファイルを JSON の形で書き直してから、もう一度実行する。'); }
};
export const sibling = (file, name) => path.join(path.dirname(file), name);
export const stopAndExit = (e) => {
  if (!(e instanceof Stop)) throw e;
  console.error(`理由: ${e.reason}`);
  console.error(`ユーザーが次にすること: ${e.todo}`);
  process.exit(1);
};

// コードブロック(3 つ以上の逆引用符の行で開き、同じ数以上の逆引用符の行で閉じる)の中の行を空の行にした行の一覧を返す。テスト計画書の章「前提の状況として置くファイルとコマンド」は、置くファイルの中身(見出しや表を持つ SKILL.md の写し)をコードブロックに持つので、見出しと表と結論の行は、コードブロックの外だけから読む
export const visibleLines = (text) => {
  let fence = 0;
  return text.split(/\r?\n/).map((l) => {
    const m = l.trim().match(/^(`{3,})/);
    if (fence === 0 && m) { fence = m[1].length; return ''; }
    if (fence > 0) { if (m && m[1].length >= fence && l.trim() === m[1]) fence = 0; return ''; }
    return l;
  });
};
// 章「## <名前>」の中の、コードブロックの外の行を返す。章がないときは null
export const chapterLines = (text, chapter) => {
  const lines = visibleLines(text);
  const start = lines.findIndex((l) => l.trim() === `## ${chapter}`);
  if (start < 0) return null;
  const out = [];
  for (let i = start + 1; i < lines.length && !/^## /.test(lines[i]); i++) out.push(lines[i]);
  return out;
};
// ケースの表の行は、1 つの値か、2 つ以上の行に数えるケースの値の配列
export const rowsOf = (c) => (Array.isArray(c?.['表の行']) ? c['表の行'] : [c?.['表の行']]);
// 対象の番号は、1 つの値か配列
export const idsOf = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

// 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切る
export const cells = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
const isRule = (c) => c.length > 0 && c.every((x) => /^:?-+:?$/.test(x));
// 章「## <名前>」の中の最初の表の、見出しの行と、データの行のセルの一覧を返す。表がないときは null
export const tableIn = (text, chapter) => {
  const lines = chapterLines(text, chapter);
  if (!lines) return null;
  let header = null;
  const rows = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith('|')) { if (header) break; continue; }
    const c = cells(t);
    if (!header) { header = c; continue; }
    if (isRule(c)) continue;
    rows.push(c);
  }
  return header ? { header, rows } : null;
};
