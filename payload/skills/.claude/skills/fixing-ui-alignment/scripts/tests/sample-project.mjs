#!/usr/bin/env node
// 目的: checking-ui-alignment が出した一覧の見本と画面のファイルを持つ架空のプロジェクトを作り、直しのスクリプトを順に流す、テストと見本の部品
// 引数: なし(import して project、CHANGES、row を使う)
// 読むもの: 同じフォルダの sample/project/ と、1 つ上のフォルダのスクリプト(run が子のプロセスで実行する)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(close が消す)
// 終了コード: なし(import して使う部品)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CSS = 'app/public/orders.css';

export function project({ reply, design = null, change = (list) => list }) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-ui-alignment-test-')));
  const app = path.join(root, 'app'), tmp = path.join(root, 'tmp');
  fs.cpSync(path.join(HERE, 'sample', 'project'), app, { recursive: true });
  fs.mkdirSync(tmp);
  const put = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };
  const listPath = path.join(app, 'e2e', 'reports', 'orders.整列の指摘の一覧.json');
  const list = JSON.parse(fs.readFileSync(listPath, 'utf8'));
  put(listPath, change(list));
  if (design) put(path.join(app, 'DESIGN.md'), design);
  put(path.join(tmp, '返事.txt'), reply);
  const run = (name, ...args) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...args], { encoding: 'utf8' });
  return {
    app, tmp, listPath, put, run, css: path.join(app, CSS),
    skipFile: path.join(app, 'ui-check-results', '直さないと決めたずれの一覧.json'),
    prints: list.runs[0].results.map((r) => r.partialFingerprints['uiAlignment/v1']),
    json: (name) => JSON.parse(fs.readFileSync(path.join(tmp, `${name}.json`), 'utf8')),
    select: (...more) => run('../../共通/scripts/shared/e2eを動かす.mjs', 'select-misalignments', listPath, tmp, ...more),
    form: (v) => put(path.join(tmp, '直しの記入.json'), { undecided: [], ...v }),
    close: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

const edit = (before, after) => [{ file: CSS, before, occurrence: 1, after }];
export const CHANGES = {
  1: ['見出しの左の余白を 44px から 16px にした', edit('padding: 4px 44px;', 'padding: 4px 16px;')],
  2: ['件数の右の余白を消した', edit('  margin-right: 6px;\n', '')],
  3: ['top の指定を消した', edit('  top: 5px;\n', '')],
  4: ['左の余白を消した', edit('  margin-left: 3px;\n', '')],
  5: ['左右の余白の変数を 16px から 12px にした', edit('--pad: 16px;', '--pad: 12px;')],
};
export const row = (number, result = 'DESIGN.md がない', quote = '') => ({ number, change: CHANGES[number][0], changes: CHANGES[number][1], design: { result, quote, reason: '決まりを読んで決めた' } });
