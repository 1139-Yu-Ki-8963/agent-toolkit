#!/usr/bin/env node
// 目的: スキルのスクリプトのテストが使う部品。前の回の spec.db(generating-specification-ledger が書いた形: 文書の記載に仕様の番号を振り、番号でつなぎ、作業の途中の表を外したもの)を、ledger-db.mjs と parse-sources.mjs の関数で作る関数と、スクリプトを子のプロセスで流す関数と、検査の全場合を持たない「疎通の抜けも承認のずれもない」小さい見本を書く関数を持つ
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: ../ のスクリプト、ledger-fixture.mjs、呼び出し側が渡したフォルダの下の docs/、src/、tests/ のファイルと spec.db
// 書くもの: 呼び出し側が渡したフォルダの下の見本のファイルと spec.db
// 終了コード: 0 は正常
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAYERS, addEntryVersion, addRun, createLedger, featureId, insertSpec, nextSpecNo, openLedger, readReadingConfig } from '../../../共通/scripts/台帳の部品.mjs';
import { 直接か } from '../../../共通/scripts/shared/動作を選ぶ.mjs';
import { parseSources } from '../../../共通/scripts/台帳の部品.mjs';
import { linkByNumber } from '../仕様台帳の検査.mjs';
import { put } from './ledger-fixture.mjs';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NOW = '2026-01-01T00:00:00.000Z';
// このプロセスで前の回の spec.db を作るときの日時も、決まった値にする
process.env.SPEC_LEDGER_NOW ||= NOW;
// スクリプトを子のプロセスとして流す。日時は決まった値にする。大きい見本の出力も途中で切れないように、受け取る上限を 256 MB にする
// 仕様台帳の検査.mjs の動作は、もとの名前(<動作>.mjs)で呼べる
export const ACTIONS = ['check-inputs', 'read-current-entries', 'check-layers', 'write-results'];
export function runScript(name, args = [], env = {}) {
  const action = ACTIONS.find((a) => name === `${a}.mjs`);
  return spawnSync(process.execPath, [...(action ? [path.join(SCRIPTS, '仕様台帳の検査.mjs'), action] : [path.join(SCRIPTS, name)]), ...args], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, SPEC_LEDGER_NOW: NOW, ...env } });
}
export const inputArgs = (root) => ['--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests')];

// root の docs/、src/、tests/ を読んで、<specDir>/spec.db を作る(前の回に当たる)。作る spec.db は、generating-specification-ledger の最後と同じに、entry_now と proposal_group を持たない
export function buildBaseline(root, specDir) {
  fs.mkdirSync(specDir, { recursive: true });
  const reading = readReadingConfig(null);
  const db = createLedger(path.join(specDir, 'spec.db'));
  const runId = addRun(db, JSON.stringify(reading));
  parseSources(db, { docsDir: path.join(root, 'docs'), codeDir: path.join(root, 'src'), testsDir: path.join(root, 'tests'), reading });
  for (const layer of LAYERS) {
    // 毎回同じ仕様の番号を振るために、読み取った順に並べる
    for (const e of db.prepare('SELECT entry_id, doc, line, heading, feature_name, text, fp, doc_no FROM entry_now WHERE layer = ? ORDER BY entry_id').all(layer)) {
      const no = nextSpecNo(db, layer);
      const row = { doc_no: e.doc_no, feature: layer === '要件' ? featureId(db, e.feature_name) : null, doc: e.doc, line: e.line, heading: e.heading, text: e.text, fp: e.fp };
      insertSpec(db, layer, no, row, runId);
      addEntryVersion(db, runId, no, row);
      db.prepare('UPDATE entry_now SET spec_no = ? WHERE entry_id = ?').run(no, e.entry_id);
    }
  }
  linkByNumber(db, reading.文書の番号の形);
  db.exec('DROP TABLE entry_now');
  db.exec('DROP TABLE proposal_group');
  db.close();
  return path.join(specDir, 'spec.db');
}
// つながりの組を、人が承認したつながりにする(承認したときの指紋は、今の指紋のまま)。組は、要件と基本設計のつながり(要件の番号、基本設計の番号)か、詳細設計とコードのつながり(詳細設計の番号)で指す
export function approveLink(specDb, table, ...keys) {
  const db = openLedger(specDb);
  const id = Number(db.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash, subject) VALUES('つながり', '鈴木', '2026-12-01', '承認する', 'h', ?)").run(table).lastInsertRowid);
  let n;
  if (table === 'req_basic_link') n = db.prepare("UPDATE req_basic_link SET origin = '承認', approval_id = ? WHERE req = ? AND bd = ?").run(id, keys[0], keys[1]).changes;
  else if (table === 'detail_code_link') n = db.prepare("UPDATE detail_code_link SET origin = '承認', approval_id = ? WHERE dd = ?").run(id, keys[0]).changes;
  else throw new Error(`承認にできないつながりの表 ${table}。直し方: approveLink の 2 つ目の引数を、req_basic_link か detail_code_link にする`);
  db.close();
  return Number(n);
}
// 検査の流れ(入力の確認、読み直し、決める、書く、確かめる)を順に流し、各 step の結果を返す。途中で止まったときは、その step までの結果を返す
export function reconcile(root, specDir, { overwrite = true, env = {} } = {}) {
  const out = {};
  const steps = [
    ['check-inputs.mjs', [specDir, ...inputArgs(root)]],
    ['read-current-entries.mjs', [specDir, ...inputArgs(root), '--overwrite']],
    ['check-layers.mjs', [specDir]],
    ['write-results.mjs', [specDir, ...(overwrite ? ['--overwrite'] : [])]],
    ['write-results.mjs --verify', ['--verify', specDir, ...inputArgs(root)]],
  ];
  for (const [name, args] of steps) {
    const r = runScript(name.split(' ')[0], args, env);
    out[name] = r;
    if (![0, 3].includes(r.status)) break;
  }
  return out;
}
// 疎通の抜けも承認のずれもない小さい見本。番号は REQ-0001、BD-0001、DD-00001
export function writeCleanProject(root) {
  put(root, 'docs/要件/a.md', ['# 機能 A', '', '## 要件', '', '| 番号 | 要件 |', '|---|---|', '| R-01 | 会員は本を借りられる |', ''].join('\n'));
  put(root, 'docs/基本設計/a.md', ['# 機能 A の基本設計', '', '## 設計', '', '| 番号 | 設計 |', '|---|---|', '| B-01 | 受付画面で貸出を受け付ける。根拠: R-01 |', ''].join('\n'));
  put(root, 'docs/詳細設計/a.md', ['# 機能 A の詳細設計', '', '## 処理', '', '| 番号 | 処理 |', '|---|---|', '| P-01 | 会員証から会員を引く。根拠: B-01 |', ''].join('\n'));
  put(root, 'src/a.ts', ['// @impl DD-00001', 'export function lookup(card: string): string {', '  return card;', '}', ''].join('\n'));
  put(root, 'tests/unit/a.test.ts', ["test('[DD-00001] 会員を引ける', () => {", '  lookup("x");', '});', ''].join('\n'));
  put(root, 'tests/integration/a.test.ts', ["test('[BD-0001] 受付で貸出できる', () => {", '  run();', '});', ''].join('\n'));
  put(root, 'tests/e2e/a.spec.ts', ["test('[REQ-0001] 会員が本を借りられる', () => {", '  run();', '});', ''].join('\n'));
}
if (直接か(import.meta.url)) process.exit(0);
