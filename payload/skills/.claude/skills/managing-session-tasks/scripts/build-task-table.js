#!/usr/bin/env node
// 目的: タスクと状態の JSON から、見出しと返信待ちの行と、カテゴリごとの 5 列の表と、閉じたタスクの 1 行の Markdown を標準出力に出す。
// 引数: "<タスクと状態の JSON のパス>"
// 読むもの: <タスクと状態の JSON のパス>
// 書くもの: なし(標準出力に Markdown を出す)
// 終了コード: 0 は作れた。1 は JSON を読めないか形が違う。2 は引数の数の誤り
'use strict';
const fs = require('fs');

const ORDER = ['レビュー待ち', '検証中', '作成待ち/直し待ち', '途中', '継続'];
const ICONS = { 'レビュー待ち': '🙋👀', '検証中': '🧪', '作成待ち/直し待ち': '🛠️', '途中': '🔄', '継続': '📅' };

function fail(message) {
  process.stderr.write('失敗: ' + message + '\n');
  process.exit(1);
}

function isText(v) {
  return typeof v === 'string' && v !== '';
}

function checkTask(t, i, categories) {
  const at = 'tasks[' + i + ']';
  if (!t || typeof t !== 'object' || Array.isArray(t)) fail(at + ' がオブジェクトでない');
  if (!isText(t.category) || !categories.includes(t.category)) fail(at + '.category が categories にない');
  if (!isText(t.target)) fail(at + '.target が空でない文字列でない');
  if (!isText(t.task)) fail(at + '.task が空でない文字列でない');
  if (typeof t.next !== 'string') fail(at + '.next が文字列でない');
  if (typeof t.waitingForUser !== 'boolean') fail(at + '.waitingForUser が true か false でない');
  if (typeof t.unreadable !== 'boolean') fail(at + '.unreadable が true か false でない');
  if (typeof t.priority !== 'boolean') fail(at + '.priority が true か false でない');
  if (typeof t.lastActivityAt !== 'string') fail(at + '.lastActivityAt が文字列でない');
  if (t.state !== null && !ORDER.includes(t.state)) fail(at + '.state が決まった値でない');
  if (t.unreadable && t.state !== null) fail(at + ' は unreadable が true なのに state が null でない');
  if (t.state === null && !t.waitingForUser && !t.unreadable) fail(at + ' は state が null なのに waitingForUser も unreadable も false');
  const p = t.progress;
  if (p !== null) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) fail(at + '.progress がオブジェクトか null でない');
    if (!Number.isInteger(p.percent) || p.percent < 0 || p.percent > 100) fail(at + '.progress.percent が 0 から 100 の整数でない');
    if (!isText(p.stage)) fail(at + '.progress.stage が空でない文字列でない');
  }
}

function checkWaiting(w, i) {
  const at = 'waiting[' + i + ']';
  if (!w || typeof w !== 'object' || Array.isArray(w)) fail(at + ' がオブジェクトでない');
  if (!isText(w.session)) fail(at + '.session が空でない文字列でない');
  if (!isText(w.question)) fail(at + '.question が空でない文字列でない');
  if (!isText(w.action)) fail(at + '.action が空でない文字列でない');
}

function rank(t) {
  if (t.unreadable) return 0;
  if (t.waitingForUser) return 1;
  return 2 + ORDER.indexOf(t.state);
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareRows(a, b) {
  return rank(a) - rank(b) || compareText(b.lastActivityAt, a.lastActivityAt) || compareText(a.task, b.task) || compareText(a.next, b.next);
}

function sortCategory(tasks) {
  const byTarget = new Map();
  for (const t of tasks) {
    if (!byTarget.has(t.target)) byTarget.set(t.target, []);
    byTarget.get(t.target).push(t);
  }
  const groups = [...byTarget.values()].map((rows) => {
    rows.sort(compareRows);
    return { rows, priority: rows.some((t) => t.priority), first: rows[0] };
  });
  groups.sort((a, b) => Number(b.priority) - Number(a.priority) || compareRows(a.first, b.first) || compareText(a.first.target, b.first.target));
  return groups.flatMap((g) => g.rows);
}

function label(t) {
  let text;
  if (t.unreadable) text = '記録を読めなかった';
  else if (t.state === null) text = '🙋💬 返信待ち';
  else {
    text = ICONS[t.state] + ' ' + t.state;
    if (t.waitingForUser) text += '(🙋💬 返信待ち)';
  }
  return t.priority ? '⭐ 最優先 ' + text : text;
}

function progressText(p) {
  if (p === null) return '—';
  const filled = Math.round(p.percent / 10);
  return '■'.repeat(filled) + '□'.repeat(10 - filled) + ' ' + p.percent + '%(' + p.stage + ')';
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
  if (!Array.isArray(data.categories) || !Array.isArray(data.waiting) || !Array.isArray(data.tasks) || !Array.isArray(data.closed)) {
    fail('categories と waiting と tasks と closed の配列がない');
  }
  data.categories.forEach((c, i) => {
    if (!isText(c)) fail('categories[' + i + '] が空でない文字列でない');
  });
  data.waiting.forEach(checkWaiting);
  data.tasks.forEach((t, i) => checkTask(t, i, data.categories));
  data.closed.forEach((c, i) => {
    if (typeof c !== 'string') fail('closed[' + i + '] が文字列でない');
  });
  const lines = ['## タスクの一覧', ''];
  if (data.waiting.length === 0) {
    lines.push('🙋💬 返信待ち:なし');
  } else {
    lines.push('🙋💬 返信待ち:');
    for (const w of data.waiting) {
      lines.push('- ' + oneLine(w.session) + ': ' + oneLine(w.question) + '(ユーザーがすること: ' + oneLine(w.action) + ')');
    }
  }
  for (const category of data.categories) {
    const tasks = data.tasks.filter((t) => t.category === category);
    if (tasks.length === 0) continue;
    lines.push('', '### ' + oneLine(category), '', '| 状態 | 進捗 | 対象 | タスク | 次にやること |', '|---|---|---|---|---|');
    for (const t of sortCategory(tasks)) {
      lines.push('| ' + [label(t), progressText(t.progress), t.target, t.task, t.next].map(cell).join(' | ') + ' |');
    }
  }
  const closed = data.closed.length > 0 ? data.closed.map(oneLine).join('、') : 'なし';
  lines.push('', '閉じたタスク(アーカイブ済み):' + closed);
  process.stdout.write(lines.join('\n') + '\n');
}

main();
