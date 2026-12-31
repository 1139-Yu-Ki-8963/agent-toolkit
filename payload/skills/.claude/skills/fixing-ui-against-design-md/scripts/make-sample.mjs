#!/usr/bin/env node
// 目的: テストの架空の入力で apply-fixes.js と 直しを書く.mjs を流し、直した画面のファイル、直した行の記録、直さないと決めた箇所の一覧、直しの報告の見本を書く(見本を作るコマンド)
// 引数: "<見本のフォルダ>"
// 読むもの: なし(apply-fixes.js と 直しを書く.mjs を子のプロセスで実行する)
// 書くもの: <見本のフォルダ>/src/pages/login.css、<見本のフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json、<見本のフォルダ>/ui-check-results/直した行.json、<見本のフォルダ>/直しの報告.txt。環境変数 TMPDIR の下の一時フォルダ(直しの組の json と直しの案の JSON を置き、終わる前に消す)
// 終了コード: 0 は書いた。1 は apply-fixes.js か 直しを書く.mjs が失敗した。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileQuote } from '../../共通/scripts/fingerprint.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2];
if (!out || process.argv.length !== 3) {
  console.error(止まる文('make-sample.mjs の引数が、見本のフォルダ 1 つでない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。'));
  process.exit(2);
}
// 架空のプロジェクトの画面のファイル。指摘 1 と 2 を直し、指摘 4 を直さないと決めた形にする。
const css = ['.login {', '  color: #999999;', '  border-radius: 2px;', '}', '.login input:focus {', '  outline: none;', '  box-shadow: 0 0 0 2px #1A1A1C;', '}', ''].join('\n');
const screen = path.join(out, 'src', 'pages', 'login.css');
const results = path.join(out, 'ui-check-results');
// 見本の中に出す架空のパス。見本のフォルダのパスを出すと、流すたびに中身が変わる
const PROJECT = '/work/my-app';
const FOLDER = '/work/ui-check-results/my-app/2026-12-17-1030';
const fail = (name, code) => {
  console.error(止まる文(`見本を ${name} で作れない(終了コード ${code})。`, `${name} のテストを実行して確かめてから、もう一度実行する。`));
  process.exitCode = 1;
};
fs.mkdirSync(path.dirname(screen), { recursive: true });
fs.writeFileSync(screen, css);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-ui-sample-'));
try {
  const edits = path.join(tmp, '直しの組-1.json');
  fs.writeFileSync(edits, JSON.stringify([
    { numbers: [1], kind: 'replace', quote: 'color: #999999;', occurrence: 1, before: 'color: #999999;', after: 'color: #1A1A1C;' },
    { numbers: [2], kind: 'replace', quote: 'border-radius: 2px;', occurrence: 1, before: 'border-radius: 2px;', after: 'border-radius: 8px;' },
  ]));
  const r = spawnSync(process.execPath, [path.join(HERE, '../../共通/scripts/apply-fixes.js'), screen, edits, '--write'], { encoding: 'utf8' });
  if (r.status !== 0) fail('apply-fixes.js', r.status);
  else {
    // 直した行は、apply-fixes.js が返す、直した後の中身での行の番号とする(どの直しも 1 行)
    const [first, second] = JSON.parse(r.stdout.trim().split('\n').at(-1)).edits.map((e) => e.line_after);
    const file = 'src/pages/login.css';
    fs.mkdirSync(results, { recursive: true });
    // 形は、直しを書く.mjs が書く 直した行.json と同じにする(直しを書く.mjs は前提ツールの Ajv を使うので、ここでは流さない)
    fs.writeFileSync(path.join(results, '直した行.json'), JSON.stringify({ target: `${FOLDER}/指摘の一覧.json`, fixed_numbers: [1, 2], files: [{ path: `${PROJECT}/${file}`, file, lines: second === first + 1 ? [[first, second]] : [[first, first], [second, second]] }] }, null, 2) + '\n');
    fs.writeFileSync(path.join(tmp, '直しの案.json'), JSON.stringify({
      folder: FOLDER, project: PROJECT, unresolved: [], skip: [4], no_recommended: [],
      files: [{ path: `${PROJECT}/${file}`, file, guessed: false, status: '書く', edits, fixes: [{ number: 1, line: first, change: '文字の色を #1A1A1C にした' }, { number: 2, line: second, change: '角の丸みを 8px にした' }] }],
    }));
    const report = spawnSync(process.execPath, [path.join(HERE, '../../共通/scripts/直しを書く.mjs'), '指摘', '報告', tmp, '--checks', JSON.stringify([{ command: 'npm run build', code: 0 }])], { encoding: 'utf8' });
    if (report.status !== 0) fail('直しを書く.mjs', report.status);
    else fs.writeFileSync(path.join(out, '直しの報告.txt'), report.stdout);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (process.exitCode) process.exit();
const list = path.join(results, '直さないと決めた箇所の一覧.json');
// 指紋は、指摘の一覧の指紋と同じ作り方(fingerprint.mjs の fileQuote)で作る。決めた日は、見本が流すたびに同じ中身になるよう、決まった日付にする
fs.writeFileSync(list, JSON.stringify({
  記録: [{ 指摘の番号: 4, ファイル: 'src/pages/login.css', 行: 6, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '独自のフォーカスの表示を box-shadow で持つため', 指紋: fileQuote('src/pages/login.css', 'outline: none;'), 決めた日: '2026-12-17' }],
  場所の決まらない記録: [],
}, null, 2) + '\n');
process.exit(0);
