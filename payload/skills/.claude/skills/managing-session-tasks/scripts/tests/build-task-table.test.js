#!/usr/bin/env node
// build-task-table.js のテスト。架空のタスクの JSON を渡し、表と終了コードを確かめる。
// 使い方: build-task-table.test.js(引数なし)。終了コード: 0 はすべて合格、1 は失敗あり。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'build-task-table.js');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'build-task-table-test-'));
let failures = 0;

const TASKS = [
  { task: '会員登録の skill', state: '検証中', waitingForUser: true, unreadable: false, next: 'ユーザーが、確かめ方の 2 つの案から 1 つを選ぶ。' },
  { task: '請求書の skill', state: '作成待ち/直し待ち', waitingForUser: false, unreadable: false, next: 'AI が、作るプロンプトを流す。' },
  { task: '在庫の skill', state: '検証中', waitingForUser: false, unreadable: false, next: 'AI が、検証で外れた 2 点を直して流し直す。' },
  { task: '週報', state: '継続', waitingForUser: false, unreadable: false, next: 'ユーザーが、毎週の終わりに書く。' },
  { task: '出張の申請の skill', state: null, waitingForUser: false, unreadable: true, next: 'ユーザーが、このタスクの今の状況を教える。' },
];

const EXPECTED = [
  '## タスクの一覧',
  '',
  '| 状態 | タスク | 次にやること |',
  '|---|---|---|',
  '| 記録を読めなかった | 出張の申請の skill | ユーザーが、このタスクの今の状況を教える。 |',
  '| 🧪 検証中(⏳ ユーザー確認待ち) | 会員登録の skill | ユーザーが、確かめ方の 2 つの案から 1 つを選ぶ。 |',
  '| 🧪 検証中 | 在庫の skill | AI が、検証で外れた 2 点を直して流し直す。 |',
  '| 🛠️ 作成待ち/直し待ち | 請求書の skill | AI が、作るプロンプトを流す。 |',
  '| 📅 継続 | 週報 | ユーザーが、毎週の終わりに書く。 |',
  '',
  '閉じたもの(アーカイブ済み):経費の skill',
  '',
].join('\n');

function writeJson(name, value) {
  const file = path.join(base, name);
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  return file;
}

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

function check(title, ok, detail) {
  if (ok) {
    process.stdout.write('合格: ' + title + '\n');
  } else {
    failures++;
    process.stdout.write('失敗: ' + title + '(' + detail + ')\n');
  }
}

try {
  const first = run([writeJson('first.json', { tasks: TASKS, closed: ['経費の skill'] })]);
  check('架空のタスクの JSON の終了コードが 0', first.status === 0, 'status=' + first.status + ' ' + first.stderr);
  check('架空のタスクの表が期待と一字一句同じ', first.stdout === EXPECTED, JSON.stringify(first.stdout));

  const reversed = TASKS.slice().reverse();
  const second = run([writeJson('second.json', { tasks: reversed, closed: ['経費の skill'] })]);
  check('順を入れ替えた JSON の表が 1 回目と同じ', second.status === 0 && second.stdout === first.stdout, JSON.stringify(second.stdout));

  const waiting = run([writeJson('waiting.json', {
    tasks: [
      { task: '週報', state: '継続', waitingForUser: false, unreadable: false, next: 'ユーザーが書く。' },
      { task: '備品の skill', state: '途中', waitingForUser: false, unreadable: false, next: 'AI が続きを書く。' },
      { task: '会員登録の skill', state: null, waitingForUser: true, unreadable: false, next: 'ユーザーが案を選ぶ。' },
    ],
    closed: [],
  })]);
  const waitingRows = waiting.stdout.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| 状態'));
  check('state が null のユーザー確認待ちが先頭で、途中が継続の前',
    waitingRows.length === 3 && waitingRows[0].startsWith('| ⏳ ユーザー確認待ち |') && waitingRows[1].startsWith('| 🔄 途中 |') && waitingRows[2].startsWith('| 📅 継続 |'),
    JSON.stringify(waitingRows));

  const empty = run([writeJson('empty.json', { tasks: [], closed: [] })]);
  const emptyExpected = '## タスクの一覧\n\n| 状態 | タスク | 次にやること |\n|---|---|---|\n\n閉じたもの(アーカイブ済み):なし\n';
  check('タスクが 0 件の表が見出しの行と区切りの行だけ', empty.status === 0 && empty.stdout === emptyExpected, JSON.stringify(empty.stdout));

  const pipe = run([writeJson('pipe.json', {
    tasks: [{ task: '週報 | 月報', state: '継続', waitingForUser: false, unreadable: false, next: '1 行目\n2 行目' }],
    closed: [],
  })]);
  check('| を含むセルと改行を含むセルが崩れない',
    pipe.status === 0 && pipe.stdout.includes('| 📅 継続 | 週報 \\| 月報 | 1 行目 2 行目 |'), JSON.stringify(pipe.stdout));

  const shapes = [
    ['tasks がない JSON', { closed: [] }],
    ['state が決まった値でない JSON', { tasks: [{ task: '週報', state: '完了', waitingForUser: false, unreadable: false, next: 'x' }], closed: [] }],
    ['unreadable が true で state がある JSON', { tasks: [{ task: '週報', state: '継続', waitingForUser: false, unreadable: true, next: 'x' }], closed: [] }],
    ['state が null で印のない JSON', { tasks: [{ task: '週報', state: null, waitingForUser: false, unreadable: false, next: 'x' }], closed: [] }],
    ['JSON として読めないファイル', '{ これは JSON でない'],
  ];
  shapes.forEach(([title, value], i) => {
    const result = run([writeJson('bad-' + i + '.json', value)]);
    check(title + 'で終了コードが 1', result.status === 1 && result.stderr.startsWith('失敗: '), 'status=' + result.status);
  });

  check('引数が 0 個で終了コードが 2', run([]).status === 2, 'status');
  check('引数が 2 個で終了コードが 2', run(['a.json', 'b.json']).status === 2, 'status');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}

process.exit(failures === 0 ? 0 : 1);
