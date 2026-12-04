#!/usr/bin/env node
// タスクと状態の JSON から、見出しと 3 列の表と閉じたものの 1 行の Markdown を作る(step 7-1)。
// 使い方: build-task-table.js <タスクと状態の JSON のパス>
// 終了コード: 0 は作れた、1 は JSON を読めないか形が違う、2 は引数の数の誤り。
'use strict';
const fs = require('fs');

const ORDER = ['検証中', '作成待ち/直し待ち', '途中', '継続'];
const ICONS = { '検証中': '🧪', '作成待ち/直し待ち': '🛠️', '途中': '🔄', '継続': '📅' };

function fail(message) {
  process.stderr.write('失敗: ' + message + '\n');
  process.exit(1);
}

function checkTask(t, i) {
  const at = 'tasks[' + i + ']';
  if (!t || typeof t !== 'object' || Array.isArray(t)) fail(at + ' がオブジェクトでない');
  if (typeof t.task !== 'string' || t.task === '') fail(at + '.task が空でない文字列でない');
  if (typeof t.next !== 'string') fail(at + '.next が文字列でない');
  if (typeof t.waitingForUser !== 'boolean') fail(at + '.waitingForUser が true か false でない');
  if (typeof t.unreadable !== 'boolean') fail(at + '.unreadable が true か false でない');
  if (t.state !== null && !ORDER.includes(t.state)) fail(at + '.state が決まった値でない');
  if (t.unreadable && t.state !== null) fail(at + ' は unreadable が true なのに state が null でない');
  if (t.state === null && !t.waitingForUser && !t.unreadable) fail(at + ' は state が null なのに waitingForUser も unreadable も false');
}

function group(t) {
  if (t.unreadable) return 0;
  if (t.waitingForUser) return 1;
  return 2 + ORDER.indexOf(t.state);
}

function rank(t) {
  return t.state === null ? -1 : ORDER.indexOf(t.state);
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function label(t) {
  if (t.unreadable) return '記録を読めなかった';
  if (t.state === null) return '⏳ ユーザー確認待ち';
  const text = ICONS[t.state] + ' ' + t.state;
  return t.waitingForUser ? text + '(⏳ ユーザー確認待ち)' : text;
}

function oneLine(text) {
  return String(text).replace(/\r\n|\r|\n/g, ' ');
}

function cell(text) {
  return oneLine(text).replace(/\|/g, '\\|');
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    process.stderr.write('使い方: build-task-table.js <タスクと状態の JSON のパス>\n');
    process.exit(2);
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  } catch (err) {
    fail('JSON を読めない(' + args[0] + ')');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('JSON がオブジェクトでない');
  if (!Array.isArray(data.tasks) || !Array.isArray(data.closed)) fail('tasks と closed の配列がない');
  data.tasks.forEach(checkTask);
  data.closed.forEach((c, i) => {
    if (typeof c !== 'string') fail('closed[' + i + '] が文字列でない');
  });
  const rows = data.tasks.slice().sort((a, b) =>
    group(a) - group(b) || rank(a) - rank(b) || compareText(a.task, b.task) || compareText(a.next, b.next));
  const lines = ['## タスクの一覧', '', '| 状態 | タスク | 次にやること |', '|---|---|---|'];
  for (const t of rows) lines.push('| ' + cell(label(t)) + ' | ' + cell(t.task) + ' | ' + cell(t.next) + ' |');
  const closed = data.closed.length > 0 ? data.closed.map(oneLine).join('、') : 'なし';
  lines.push('', '閉じたもの(アーカイブ済み):' + closed);
  process.stdout.write(lines.join('\n') + '\n');
}

main();
