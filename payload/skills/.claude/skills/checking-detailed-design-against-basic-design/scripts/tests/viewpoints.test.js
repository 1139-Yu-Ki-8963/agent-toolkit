#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/観点と観点表.sql が、架空の資料から決めた出力と終了コードを出し、合わない入力を見つけるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', '../../共通/scripts/shared', '確かめる.mjs');
const rules = path.join(__dirname, '..', '決まり/まとめ.sql/観点と観点表.sql');
const table = path.join(__dirname, '..', '..', 'references', '観点表.md');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-viewpoints-test-'));
const json = path.join(tmp, '観点と資料の場所.json');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const node = (args) => spawnSync(process.execPath, args, { encoding: 'utf8' });
const run = (value) => {
  fs.writeFileSync(json, typeof value === 'string' ? value : JSON.stringify(value));
  return node([script, rules, 'table:=' + table, 'json:=' + json]);
};

function fromTable() {
  const rows = [];
  let inside = false;
  for (const line of fs.readFileSync(table, 'utf8').split(/\r?\n/)) {
    if (/^## /.test(line)) { inside = line.trim() === '## 観点表'; continue; }
    if (!inside || !line.startsWith('| ') || line.startsWith('| 領域 |')) continue;
    const cells = line.slice(1, -1).split('|').map((cell) => cell.trim());
    rows.push({ id: String(rows.length + 1), area: cells[0], deliverable: cells[1], element: cells[2], target: cells[3], scope: '対象', scopeReason: '', basic: [], detailed: [] });
  }
  return rows;
}

try {
  const good = fromTable();
  check(good.length === 237, '観点表の行が 237 件でない(' + good.length + ' 件)');

  const ok = run(good);
  check(ok.status === 0, '観点表のとおりの JSON の終了コードが 0 でない(' + ok.status + ' ' + ok.stdout + ok.stderr + ')');

  const fewer = run(good.slice(0, -1));
  check(fewer.status === 1 && fewer.stdout.includes('件数'), '1 件少ない JSON が件数の指摘にならない(' + fewer.status + ')');

  const more = run(good.concat([good[0]]));
  check(more.status === 1 && more.stdout.includes('件数'), '1 件多い JSON が件数の指摘にならない(' + more.status + ')');

  const area = good.map((row) => Object.assign({}, row));
  area[3].area = '帳票';
  const areaResult = run(area);
  check(areaResult.status === 1 && areaResult.stdout.includes('4 件目の領域'), '領域を変えた JSON が指摘にならない(' + areaResult.status + ')');

  const deliverable = good.map((row) => Object.assign({}, row));
  deliverable[10].deliverable = '画面一覧';
  const deliverableResult = run(deliverable);
  check(deliverableResult.status === 1 && deliverableResult.stdout.includes('11 件目の工程成果物'), '工程成果物を変えた JSON が指摘にならない(' + deliverableResult.status + ')');

  const element = good.map((row) => Object.assign({}, row));
  element[2].element = '概要の説明: システム化業務の処理内容の短い説明';
  const elementResult = run(element);
  check(elementResult.status === 1 && elementResult.stdout.includes('3 件目の構成要素の名前'), '構成要素の名前を変えた JSON が指摘にならない(' + elementResult.status + ')');

  const nameOnly = good.map((row) => Object.assign({}, row, { element: row.element.split(': ')[0] }));
  check(run(nameOnly).status === 0, '構成要素の名前だけの element が合わないとされた');

  const swapped = good.map((row) => Object.assign({}, row));
  [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  check(run(swapped).status === 1, '順を入れ替えた JSON が指摘にならない');

  check(run('{"a":1}').status === 2, '配列でない JSON の終了コードが 2 でない');
  check(run('JSON でない').status === 2, 'JSON でない文字の終了コードが 2 でない');
  check(node([script, rules, 'table:=' + table]).status === 2, 'json の値がない呼び出しの終了コードが 2 でない');
  check(node([script, rules, 'table:=' + path.join(tmp, 'ない.md'), 'json:=' + json]).status === 2, 'ない観点表の終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length > 0) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('check-viewpoints.test.js: すべて合格\n');
