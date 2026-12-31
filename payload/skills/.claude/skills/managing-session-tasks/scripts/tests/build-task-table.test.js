#!/usr/bin/env node
// 目的: build-task-table.js が、架空のタスクの JSON から、決めた表と終了コードを出すかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は失敗あり
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'build-task-table-test-'));
let failures = 0;

const CATEGORIES = ['skill の作成・改善', '調査', '定常業務'];
const SKILL = CATEGORIES[0];
const WAITING = [{ session: '会員登録の skill の検証', question: '確かめ方の 2 つの案のどちらにするか', action: '案を 1 つ選ぶ' }];
const TASKS = [
  { category: SKILL, target: '会員登録の skill', task: '検証する', state: '検証中', waitingForUser: true, unreadable: false, priority: false, progress: { percent: 50, stage: 'PoC 検証' }, lastActivityAt: '2026-01-05T10:00:00Z', next: 'ユーザーが、確かめ方の 2 つの案から 1 つを選ぶ。' },
  { category: SKILL, target: '会員登録の skill', task: '直す', state: '作成待ち/直し待ち', waitingForUser: false, unreadable: false, priority: false, progress: { percent: 50, stage: 'PoC 検証' }, lastActivityAt: '2026-01-04T10:00:00Z', next: 'AI が、直すプロンプトを流す。' },
  { category: SKILL, target: '請求書の skill', task: '作る', state: 'レビュー待ち', waitingForUser: false, unreadable: false, priority: false, progress: { percent: 60, stage: 'PoC 合格' }, lastActivityAt: '2026-01-03T10:00:00Z', next: 'ユーザーが、出力の HTML を見て直す点があるかを言う。' },
  { category: SKILL, target: '在庫の skill', task: '直す', state: '途中', waitingForUser: false, unreadable: false, priority: true, progress: { percent: 40, stage: '作成' }, lastActivityAt: '2026-01-01T10:00:00Z', next: 'AI が、直した skill を流して確かめる。' },
  { category: SKILL, target: '出張の申請の skill', task: '作る', state: null, waitingForUser: false, unreadable: true, priority: false, progress: null, lastActivityAt: '2026-01-02T10:00:00Z', next: 'ユーザーが、このタスクの今の状況を教える。' },
  { category: '調査', target: '帳票の書式', task: '調べる', state: '途中', waitingForUser: false, unreadable: false, priority: false, progress: { percent: 45, stage: '調査中' }, lastActivityAt: '2026-01-02T10:00:00Z', next: 'AI が、残りの書式を調べる。' },
  { category: '調査', target: '取引先の一覧', task: '調べる', state: '途中', waitingForUser: false, unreadable: false, priority: false, progress: { percent: 70, stage: '調査中' }, lastActivityAt: '2026-01-07T10:00:00Z', next: 'AI が、残りの 3 社を調べて結論を書く。' },
  { category: '定常業務', target: '週報', task: '書く', state: '継続', waitingForUser: false, unreadable: false, priority: false, progress: null, lastActivityAt: '2026-01-06T10:00:00Z', next: 'ユーザーが、毎週の終わりに書く。' },
];

const HEADER = ['| 状態 | 進捗 | 対象 | タスク | 次にやること |', '|---|---|---|---|---|'];
const EXPECTED = [
  '## タスクの一覧',
  '',
  '🙋💬 返信待ち:',
  '- 会員登録の skill の検証: 確かめ方の 2 つの案のどちらにするか(ユーザーがすること: 案を 1 つ選ぶ)',
  '',
  '### skill の作成・改善',
  '',
  ...HEADER,
  '| ⭐ 最優先 🔄 途中 | ■■■■□□□□□□ 40%(作成) | 在庫の skill | 直す | AI が、直した skill を流して確かめる。 |',
  '| 記録を読めなかった | — | 出張の申請の skill | 作る | ユーザーが、このタスクの今の状況を教える。 |',
  '| 🧪 検証中(🙋💬 返信待ち) | ■■■■■□□□□□ 50%(PoC 検証) | 会員登録の skill | 検証する | ユーザーが、確かめ方の 2 つの案から 1 つを選ぶ。 |',
  '| 🛠️ 作成待ち/直し待ち | ■■■■■□□□□□ 50%(PoC 検証) | 会員登録の skill | 直す | AI が、直すプロンプトを流す。 |',
  '| 🙋👀 レビュー待ち | ■■■■■■□□□□ 60%(PoC 合格) | 請求書の skill | 作る | ユーザーが、出力の HTML を見て直す点があるかを言う。 |',
  '',
  '### 調査',
  '',
  ...HEADER,
  '| 🔄 途中 | ■■■■■■■□□□ 70%(調査中) | 取引先の一覧 | 調べる | AI が、残りの 3 社を調べて結論を書く。 |',
  '| 🔄 途中 | ■■■■■□□□□□ 45%(調査中) | 帳票の書式 | 調べる | AI が、残りの書式を調べる。 |',
  '',
  '### 定常業務',
  '',
  ...HEADER,
  '| 📅 継続 | — | 週報 | 書く | ユーザーが、毎週の終わりに書く。 |',
  '',
  '閉じたタスク(アーカイブ済み):経費の skill',
  '',
].join('\n');

function writeJson(name, value) {
  const file = path.join(base, name);
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  return file;
}

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, '決まり/build-task-table.sql', ...args.map((a, i) => (i ? a : 'タスク=' + a))], { encoding: 'utf8' });
}

function check(title, ok, detail) {
  if (ok) {
    process.stdout.write('合格: ' + title + '\n');
  } else {
    failures++;
    process.stdout.write('失敗: ' + title + '(' + detail + ')\n');
  }
}

function withTask(change) {
  return { categories: CATEGORIES, waiting: [], tasks: [Object.assign({}, TASKS[7], change)], closed: [] };
}

try {
  const first = run([writeJson('first.json', { categories: CATEGORIES, waiting: WAITING, tasks: TASKS, closed: ['経費の skill'] })]);
  check('架空のタスクの JSON の終了コードが 0', first.status === 0, 'status=' + first.status + ' ' + first.stderr);
  check('架空のタスクの表が期待と一字一句同じ', first.stdout === EXPECTED, JSON.stringify(first.stdout));

  const reversed = TASKS.slice().reverse();
  const second = run([writeJson('second.json', { categories: CATEGORIES, waiting: WAITING, tasks: reversed, closed: ['経費の skill'] })]);
  check('順を入れ替えた JSON の表が 1 回目と同じ', second.status === 0 && second.stdout === first.stdout, JSON.stringify(second.stdout));

  const empty = run([writeJson('empty.json', { categories: CATEGORIES, waiting: [], tasks: [], closed: [] })]);
  const emptyExpected = '## タスクの一覧\n\n🙋💬 返信待ち:なし\n\n閉じたタスク(アーカイブ済み):なし\n';
  check('タスクが 0 件で返信待ちが 0 件の出力が、見出しと「なし」の 2 行だけ', empty.status === 0 && empty.stdout === emptyExpected, JSON.stringify(empty.stdout));

  const pipe = run([writeJson('pipe.json', withTask({ target: '週報 | 月報', next: '1 行目\n2 行目' }))]);
  check('| を含むセルと改行を含むセルが崩れない',
    pipe.status === 0 && pipe.stdout.includes('| 📅 継続 | — | 週報 \\| 月報 | 書く | 1 行目 2 行目 |'), JSON.stringify(pipe.stdout));

  const shapes = [
    ['categories がない JSON', { waiting: [], tasks: [], closed: [] }],
    ['category が categories にない JSON', withTask({ category: '家事' })],
    ['state が決まった値でない JSON', withTask({ state: '完了' })],
    ['unreadable が true で state がある JSON', withTask({ unreadable: true })],
    ['state が null で印のない JSON', withTask({ state: null })],
    ['priority がない JSON', withTask({ priority: undefined })],
    ['progress.percent が 100 を超える JSON', withTask({ progress: { percent: 120, stage: '完了' } })],
    ['waiting の action がない JSON', { categories: CATEGORIES, waiting: [{ session: '週報', question: 'x' }], tasks: [], closed: [] }],
    ['JSON として読めないファイル', '{ これは JSON でない'],
  ];
  shapes.forEach(([title, value], i) => {
    const result = run([writeJson('bad-' + i + '.json', value)]);
    check(title + 'で終了コードが 1', result.status === 1 && result.stderr.startsWith('理由: '), 'status=' + result.status);
  });

  check('引数が 0 個で終了コードが 2', run([]).status === 2, 'status');
  check('引数が 2 個で終了コードが 2', run(['a.json', 'b.json']).status === 2, 'status');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}

process.exit(failures === 0 ? 0 : 1);
