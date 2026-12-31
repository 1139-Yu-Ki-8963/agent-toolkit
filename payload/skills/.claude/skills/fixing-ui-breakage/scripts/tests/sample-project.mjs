#!/usr/bin/env node
// 目的: 崩れの指摘の一覧と画面のファイルを持つ架空のプロジェクトを作り、直しのスクリプトを順に流す、テストの部品
// 引数: なし(import して使う)
// 読むもの: 1 つ上のフォルダのスクリプト(run が子のプロセスで実行する)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(close が消す)
// 終了コード: 該当なし(import して使う部品)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HTML = ['<style>', '.name { width: 120px; overflow: hidden; }', '.role { height: 26px; }', '</style>', '<script src="worst-case-switch.js"></script>', ''].join('\n');
const print = (n) => String(n).repeat(32);

// 直すところ 2 件(1 は .name、2 は .role)と、決めてほしいこと 1 件(番号 3)を持つ一覧
function list() {
  const fix = (number, kind, title, startLine, text) => ({
    ruleId: kind, level: 'error', message: { text: title }, partialFingerprints: { 'uiBreakage/v1': print(number) },
    locations: [{ physicalLocation: { artifactLocation: { uri: 'src/list.html' }, region: { startLine, snippet: { text } } }, message: { text: '' } }],
    properties: { number, 呼び名: `直すところ ${number}`, decision_needed: false, 重さ: '使う人が困る', 要素: 'li', 条件: [], 状態: [], 入れた値: [], 実際の表示: '後ろが切れる', after_look: '全文が出る', 直し方: '折り返す', 候補: '', 勧め: '' },
  });
  const decide = { ruleId: '値がないときの文字', level: 'note', message: { text: '役職がないと「null」と出る' }, partialFingerprints: { 'uiBreakage/v1': print(3) }, locations: [], properties: { number: 3, 呼び名: '決めてほしいこと 1', decision_needed: true, 重さ: '決める', 要素: 'li', 条件: [], 状態: [], 入れた値: [], 実際の表示: '「null」と出る', after_look: '役職の行が出ない', 直し方: '', 候補: '省く、「未登録」', 勧め: '省く。' } };
  return { version: '2.1.0', runs: [{ tool: { driver: { name: 'checking-ui-breakage', rules: [] } }, results: [fix(1, '切れる', '会員の名前が切れる', 1, '.name { width: 120px; overflow: hidden; }'), fix(2, '重なる', '役職が隣と重なる', 3, '.role { height: 26px; }'), decide], properties: { 部品の名前: '会員の一覧', レポートの置き場: 'e2e/reports', 組み込み: [{ パス: 'src/list.html', 種類: '書き換え', 断片: [{ 前: '', 後: '<script src="worst-case-switch.js"></script>' }] }, { パス: 'src/worst-case-switch.js', 種類: '追加', sha256: 'x' }] } }] };
}

export function project({ design = null, reply }) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-ui-breakage-test-')));
  const app = path.join(root, 'app'), tmp = path.join(root, 'tmp');
  const put = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };
  const listPath = path.join(app, 'e2e', 'reports', '会員の一覧.崩れの指摘の一覧.json');
  put(path.join(app, 'src', 'list.html'), HTML);
  put(path.join(app, 'src', 'worst-case-switch.js'), '// 切り替え\n');
  put(listPath, list());
  if (design) put(path.join(app, 'DESIGN.md'), design);
  put(path.join(tmp, '返事.txt'), reply);
  const run = (name, ...args) => spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8' });
  return {
    app, tmp, listPath, put, run,
    page: path.join(app, 'src', 'list.html'),
    json: (name) => JSON.parse(fs.readFileSync(path.join(tmp, `${name}.json`), 'utf8')),
    select: (...more) => run('../../共通/scripts/shared/e2eを動かす.mjs', 'select-breaks', listPath, tmp, ...more),
    form: (v) => put(path.join(tmp, '直しの記入.json'), v),
    close: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}
export const NAME_FIX = { file: 'src/list.html', before: '.name { width: 120px; overflow: hidden; }', occurrence: 1, after: '.name { width: 120px; overflow-wrap: anywhere; }' };
export const ROLE_FIX = { file: 'src/list.html', before: 'height: 26px;', occurrence: 1, after: 'min-height: 26px;' };
export const row = (number, change, changes, result = 'DESIGN.md がない', quote = '') => ({ number, change, changes, design: { result, quote, reason: '決まりを読んで決めた' } });
