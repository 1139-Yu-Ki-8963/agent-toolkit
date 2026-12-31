#!/usr/bin/env node
// 目的: 架空の貸出の基本設計、詳細設計、決定の記録と、判定の結果で、結果の HTML の定義(assets/突き合わせの結果.json)を流し、突き合わせ結果の HTML の見本を書く。日時と乱数を持たないので、流すたびに同じ中身になる
// 引数: "<見本のフォルダ>"
// 読むもの: 同じフォルダの shared/HTMLを作る.mjs と 決まり/まとめ.sql/render-html.sql と、定義が読む assets/
// 書くもの: <見本のフォルダ>/突き合わせ結果.html。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は見本を作るスクリプトが失敗した。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error(止まる文('見本のフォルダを 1 つだけ渡していない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。'));
  process.exit(2);
}
const BASIC = 'docs/貸出の基本設計.md';
const DETAILED = 'docs/貸出の詳細設計.md';
const DECISION = 'docs/貸出の決定の記録.md';
const FLOW = 'docs/貸出の画面遷移.png';
const files = {
  [BASIC]: ['# 貸出の基本設計', '', '## 入力項目', '', '- 利用者番号は必須とする。', '- 貸出冊数は 1 冊から 5 冊までとする。', '- 備考は 200 字までとする。', '', '## 処理', '', '- 返却が 7 日以上遅れた利用者は、新しい貸出を止める。', '- 貸出の登録後に、返却の期限を画面に出す。', '', '## 画面の流れ', '', '- 貸出の登録が終わると、完了の画面へ進む。'],
  [DETAILED]: ['# 貸出の詳細設計', '', '## 入力チェック', '', '- 利用者番号は必須。', '- 貸出冊数は 1 冊から 10 冊まで受け付ける。', '- 備考は 100 字まで受け付ける。', '', '## 処理', '', '- 貸出の登録後に、受付の控えを印刷する。', '- 大きく遅れた利用者は、貸出を止める。'],
  [DECISION]: ['# 貸出の決定の記録', '', '- 備考は 100 字までに変えると決めた。'],
};
const line = (file, text) => files[file].indexOf(text) + 1;
const refs = (file, heading, readable = true) => [{ file, heading, readable }];
const viewpoints = [
  { id: 'v1', area: '画面', deliverable: '画面レイアウト', element: '入力制約: 入力できる値の決まり', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: refs(BASIC, '入力項目'), detailed: refs(DETAILED, '入力チェック') },
  { id: 'v2', area: '画面', deliverable: '処理の定義', element: '処理の条件: 処理を行う条件', target: '業務の処理', scope: '対象', scopeReason: '', basic: refs(BASIC, '処理'), detailed: refs(DETAILED, '処理') },
  { id: 'v3', area: '画面', deliverable: '画面遷移', element: '遷移: 画面の移り方', target: '画面の遷移の制御', scope: '対象', scopeReason: '', basic: refs(BASIC, '画面の流れ'), detailed: refs(FLOW, '', false) },
];
// 記載ごとの、観点、原文、判定、重さ、理由、詳細設計の原文、決定の記録の原文
const specs = [
  ['v1', '- 利用者番号は必須とする。', '一致', 'なし', '詳細設計に、利用者番号の同じ必須の決まりがある。', '- 利用者番号は必須。'],
  ['v1', '- 貸出冊数は 1 冊から 5 冊までとする。', '不一致', '重大', '貸出冊数の上限が、基本設計は 5 冊で、詳細設計は 10 冊。', '- 貸出冊数は 1 冊から 10 冊まで受け付ける。'],
  ['v1', '- 備考は 200 字までとする。', '不一致', '軽', '備考の上限が、基本設計は 200 字で、詳細設計は 100 字。', '- 備考は 100 字まで受け付ける。', '- 備考は 100 字までに変えると決めた。'],
  ['v2', '- 返却が 7 日以上遅れた利用者は、新しい貸出を止める。', '不一致', '中', '貸出を止める日数が、詳細設計では「大きく遅れた」になっている。', '- 大きく遅れた利用者は、貸出を止める。'],
  ['v2', '- 貸出の登録後に、返却の期限を画面に出す。', '不一致', '中', '詳細設計に、返却の期限の表示がない。'],
  ['v3', '- 貸出の登録が終わると、完了の画面へ進む。', '判定できない', 'なし', '詳細設計の画面遷移の資料が画像で、読めない。'],
];
const items = specs.map(([viewpoint, text], i) => ({ id: `r${i + 1}`, viewpoint, viewpoints: [viewpoint], file: BASIC, start: line(BASIC, text), end: line(BASIC, text), phrase: text, state: '切り出せた', reason: '', text }));
const verdicts = specs.map(([, , verdict, severity, reason], i) => ({ id: `r${i + 1}`, verdict, severity, reason }));
const quote = (owner, kind, file, text) => ({ id: `${owner}/${kind}/1`, owner, kind, file, start: line(file, text), end: line(file, text), phrase: text });
const PRINT = '- 貸出の登録後に、受付の控えを印刷する。';
const quotes = [
  ...specs.flatMap(([, , , , , detailed, decision], i) => [...(detailed ? [quote(`r${i + 1}`, '詳細設計', DETAILED, detailed)] : []), ...(decision ? [quote(`r${i + 1}`, '決定の記録', DECISION, decision)] : [])]),
  quote('x1', '基本設計に無い仕様', DETAILED, PRINT),
  { id: `${FLOW}/読めない資料`, owner: FLOW, kind: '読めない資料', file: FLOW, side: '詳細設計' },
];
const extras = [{ id: 'x1', viewpoint: 'v2', viewpoints: ['v2'], searched: '基本設計の「処理」の見出しを探したが、受付の控えの記載はない。' }];

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
try {
  for (const [file, body] of Object.entries(files)) {
    fs.mkdirSync(path.join(tmp, 'repo', path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'repo', file), `${body.join('\n')}\n`);
  }
  for (const [name, value] of [['観点と資料の場所', viewpoints], ['記載の一覧', items], ['判定の結果', verdicts], ['基本設計に無い仕様', extras], ['引用の場所', quotes]]) fs.writeFileSync(path.join(tmp, `${name}.json`), JSON.stringify(value));
  const html = path.join(path.resolve(out), '突き合わせ結果.html');
  fs.mkdirSync(path.resolve(out), { recursive: true });
  // 調べたリポジトリの欄に、実行のたびに変わる一時フォルダのパスを出さないように、架空のリポジトリの中で実行する
  const inputs = [['観点', '観点と資料の場所'], ['判定', '判定の結果'], ['余分', '基本設計に無い仕様'], ['引用', '引用の場所']].map(([key, name]) => `${key}=${path.join(tmp, `${name}.json`)}`);
  const r = spawnSync(process.execPath, [path.join(here, '../../共通/scripts/shared', 'HTMLを作る.mjs'), path.join(here, '..', 'assets', '突き合わせの結果.json'), path.join(tmp, '記載の一覧.json'), html, '--yes', ...inputs, 'repo:=.', 'feature:=貸出', 'request:=貸出の基本設計と詳細設計を突き合わせて。', 'started:=2026-01-15-1000'], { cwd: path.join(tmp, 'repo'), encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(止まる文(`結果の HTML が見本の入力で失敗した(${(r.stderr || r.stdout).trim()})。`, 'scripts/tests/render-html.test.js を流して直してから、もう一度実行する。'));
    process.exitCode = 1;
  } else console.log(`書いた: ${html}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
