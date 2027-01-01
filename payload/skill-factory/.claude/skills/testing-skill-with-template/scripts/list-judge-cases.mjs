#!/usr/bin/env node
// 目的: 判定が「AI が読んで判定する」で確かめ方が「スキルを流して確かめる」のケースと実行の組を、判定者への指示文の空欄に書き込む 1 組 1 行の形で並べる。
// 引数: "<テスト計画書のパス>" "<実行日時のフォルダ>" ["<シナリオの番号>-<何回目か> を読点で区切った一覧"(省くとすべての組)]
// 読むもの: <テスト計画書のパス>、<実行日時のフォルダ> の直下の *-実行の記録.md
// 書くもの: なし(1 組 1 行を標準出力に出す。組が 0 件なら何も出さない)
// 終了コード: 0 は正常。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [planPath, runDir, only] = process.argv.slice(2);
if (!planPath || !runDir || !fs.existsSync(planPath) || !fs.existsSync(runDir)) {
  console.error('引数が足りないか、パスがない。node scripts/list-judge-cases.mjs "<テスト計画書のパス>" "<実行日時のフォルダ>" ["<組の一覧>"] の形で、あるパスを渡して実行してください。');
  process.exit(2);
}
// 3 体目の判定者には、2 体の判定が割れた組だけを渡す。組は「<ケースの番号>:<シナリオの番号>-<何回目か>」で指す
const wanted = only ? new Set(only.split(/[、,]/).map((s) => s.trim()).filter(Boolean)) : null;

// 表の見出しの行の列の名前から、行ごとの { 列の名前: 値 } を作る。見出しの行は、最初の列の名前で探す
function readTable(lines, firstColumn) {
  const start = lines.findIndex((l) => l.startsWith(`| ${firstColumn} |`));
  if (start < 0) return [];
  const names = lines[start].split('|').slice(1, -1).map((c) => c.trim());
  const rows = [];
  for (let i = start + 2; i < lines.length && lines[i].startsWith('|'); i++) {
    const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
    rows.push(Object.fromEntries(names.map((n, j) => [n, cells[j] ?? ''])));
  }
  return rows;
}

const lines = fs.readFileSync(planPath, 'utf8').split(/\r?\n/);
const cases = new Map(readTable(lines, '番号').map((r) => [r['番号'], r]));
const scenarios = new Map(readTable(lines, 'シナリオの番号').map((r) => [r['シナリオの番号'], r]));

const out = [];
for (const name of fs.readdirSync(runDir)) {
  const m = name.match(/^(.+)-(\d+)-実行の記録\.md$/);
  if (!m) continue;
  const [, scenario, nth] = m;
  const record = fs.readFileSync(path.join(runDir, name), 'utf8');
  // 実行役が上限を超えて止まった実行は、判定しない(未実施として扱う)
  const stop = record.match(/^## 中止した step\n+([^\n]*)/m);
  if (stop && stop[1].startsWith('上限を超えた')) continue;
  const row = scenarios.get(scenario);
  if (!row) continue;
  for (const id of row['含むケース'].split(/[、,\s]+/).filter(Boolean)) {
    const c = cases.get(id);
    if (!c || c['判定'] !== 'AI が読んで判定する' || c['確かめ方'] !== 'スキルを流して確かめる') continue;
    if (wanted && !wanted.has(`${id}:${scenario}-${nth}`)) continue;
    out.push({ id, scenario, nth: Number(nth), line: `ケースの番号: ${id}、シナリオの番号: ${scenario}、何回目か: ${nth}、期待する結果: ${c['期待する結果']}、期待の根拠: ${c['期待の根拠']}、実行の記録: ${name}、実行のフォルダ: ${scenario}/` });
  }
}
// ケースの番号の小さい順、同じケースの中はシナリオの番号と何回目かの順に並べる
const num = (s) => (/^\d+$/.test(s) ? Number(s) : Infinity);
out.sort((a, b) => num(a.id) - num(b.id) || a.id.localeCompare(b.id) || a.scenario.localeCompare(b.scenario, 'ja', { numeric: true }) || a.nth - b.nth);
for (const o of out) console.log(o.line);
process.exit(0);
