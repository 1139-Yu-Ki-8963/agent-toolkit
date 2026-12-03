#!/usr/bin/env node
// list-headings.js のテスト。フォルダの一覧(除くフォルダ、秘密の情報のファイル、先頭の 3 ファイルの見出し、100 行ごとの分け方)と、資料の一覧(資料の置き場の外を読まないこと、名指しの指定、別、読めるか、行の数、最初の見出し、概要、NFD の名前で機能の名前を持つか)と、別の機能の文書を機械的に除くこと(「共通」を持つ見出しと名指しで指定した文書は除かない)と、除いた資料.json と、残した件数と除いた件数の標準出力と、引数の誤りを確かめる。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'list-headings.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'list-headings-test-'));
const repo = path.join(tmp, 'repo');
const out = path.join(tmp, 'out');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const node = (args) => spawnSync(process.execPath, [script].concat(args), { encoding: 'utf8' });
const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true }); fs.writeFileSync(path.join(repo, file), text); };

try {
  fs.mkdirSync(out);
  put('設計書/基本設計/会員登録画面.md', '# 会員登録画面 基本設計\n\n会員を登録する画面の決まり。\n| 項目 | 必須 |\n|---|---|\n| 氏名 | はい |\n');
  put('設計書/基本設計/商品検索画面.md', '# 商品検索画面 基本設計\n商品を探す画面。\n');
  put('設計書/基本設計/画面遷移.png', 'png');
  put('設計書/基本設計/' + '会員登録_入力.xlsx'.normalize('NFD'), 'xlsx');
  put('設計書/基本設計/.env.local', 'SECRET=1\n');
  put('設計書/詳細設計/会員登録処理.md', '# 会員登録処理\n- 登録の手順\n');
  put('設計書/詳細設計/在庫照会処理.md', '# 在庫照会処理\n在庫を照会する。\n');
  put('設計書/基本設計/画面共通処理.md', '# 画面共通処理\nすべての画面の決まり。\n');
  put('設計書/議事録/2026-11-20.md', '# 議事録\n');
  put('.git/HEAD', 'ref');
  put('node_modules/x/README.md', '# x\n');
  put('外/関係ない.md', '# 関係ない\n');
  for (let i = 0; i < 150; i += 1) put('大量/文書' + String(i).padStart(3, '0') + '.md', '# 文書 ' + i + '\n');

  const folders = node(['--folders', '--repo', repo, '--out-dir', out]);
  check(folders.status === 0, 'フォルダの一覧の呼び出しの終了コードが 0 でない(' + folders.stderr + ')');
  const list = fs.existsSync(path.join(out, 'フォルダの一覧-001.md')) ? fs.readFileSync(path.join(out, 'フォルダの一覧-001.md'), 'utf8') : '';
  check(list.startsWith('| フォルダ | 文書の数 | 先頭の 3 ファイルの最初の見出し |'), 'フォルダの一覧が決めた列を持たない');
  check(list.includes('| 設計書/基本設計 | 3 | 会員登録画面.md: 会員登録画面 基本設計 / 商品検索画面.md: 商品検索画面 基本設計 / 画面共通処理.md: 画面共通処理 |'), 'フォルダの一覧の行が、文書の数と、名前の順の先頭のファイルの最初の見出しを持たない');
  check(list.includes('| 大量 | 150 | 文書000.md: 文書 0 / 文書001.md: 文書 1 / 文書002.md: 文書 2 |'), '文書の多いフォルダの行が、先頭の 3 ファイルだけを持たない');
  check(!list.includes('node_modules') && !list.includes('.git'), '除くフォルダが一覧に出ている');

  fs.writeFileSync(path.join(tmp, '形のファイル.md'), '# 形のファイル\n\n## 置き場の決め方\n\n依頼で指定した資料\n\n## 資料の置き場\n\n| フォルダかファイル | 別 | 根拠のファイル |\n|---|---|---|\n| 設計書/基本設計 | 基本設計 | 依頼の文 |\n| 設計書/詳細設計/会員登録処理.md | 詳細設計 | 依頼の文 |\n| 設計書/詳細設計/在庫照会処理.md | 詳細設計 | 依頼の文 |\n\n## 決定の記録の置き場\n\nなし\n');
  const files = node(['--files', '--repo', repo, '--form', path.join(tmp, '形のファイル.md'), '--feature', '会員登録', '--out-dir', out]);
  check(files.status === 0, '資料の一覧の呼び出しの終了コードが 0 でない(' + files.stderr + ')');
  const entries = files.status === 0 ? JSON.parse(fs.readFileSync(path.join(out, '資料の一覧.json'), 'utf8')) : [];
  const byFile = new Map(entries.map((entry) => [entry.file.normalize('NFC'), entry]));
  check(entries.length === 7, '資料の一覧が、資料の置き場の中の秘密の情報でないファイルの 7 件でない(' + entries.map((entry) => entry.file).join('、') + ')');
  check(!entries.some((entry) => /議事録|外\/|大量|\.env/.test(entry.file)), '資料の置き場の外のファイルか、秘密の情報のファイルが一覧に入っている');
  const screen = byFile.get('設計書/基本設計/会員登録画面.md') || {};
  check(screen.side === '基本設計' && screen.readable === true && screen.named === false && screen.lines === 6 && screen.heading === '会員登録画面 基本設計' && screen.summary === '会員を登録する画面の決まり。' && screen.feature === true, '基本設計の文書の別、読めるか、名指し、行の数、最初の見出し、概要、機能の名前を持つかが合わない(' + JSON.stringify(screen) + ')');
  const other = byFile.get('設計書/基本設計/商品検索画面.md') || {};
  check(other.feature === false && other.heading === '商品検索画面 基本設計' && other.excluded === '別の機能の文書', '最初の見出しが別の機能の文書の形で機能の名前を持たない文書が、別の機能の文書として除かれない');
  check((byFile.get('設計書/基本設計/画面共通処理.md') || {}).excluded === '', '最初の見出しが「共通」を持つ文書が除かれている');
  check((byFile.get('設計書/詳細設計/在庫照会処理.md') || {}).excluded === '', '名指しで指定した別の機能の文書が除かれている');
  check(JSON.stringify(JSON.parse(fs.readFileSync(path.join(out, '除いた資料.json'), 'utf8'))) === JSON.stringify([{ file: '設計書/基本設計/商品検索画面.md', lines: 2, reason: '別の機能の文書' }]), '除いた資料.json が、除いた資料のパスと行の数と理由を持たない');
  check(files.stdout.includes('資料 7 件、一覧に残した資料 6 件、除いた資料 1 件(別の機能の文書 1 件)'), '標準出力が、残した件数と除いた件数と理由ごとの件数を持たない(' + files.stdout + ')');
  const sheet = byFile.get('設計書/基本設計/会員登録_入力.xlsx') || {};
  check(sheet.readable === false && sheet.lines === null && sheet.feature === true, 'NFD の名前の読めない資料が、読めないで機能の名前を持つとされない');
  const detailed = byFile.get('設計書/詳細設計/会員登録処理.md') || {};
  check(detailed.side === '詳細設計' && detailed.named === true && detailed.summary === '- 登録の手順', '名指しで指定したファイルが、名指しの指定とされないか、概要が合わない');
  const table = fs.readFileSync(path.join(out, '資料の一覧-001.md'), 'utf8');
  check(table.startsWith('| パス | 別 | 読めるか | 名指しの指定 | 行の数 | 最初の見出し | 概要 | 機能の名前を持つか |') && !table.includes('商品検索画面') && table.includes('| 設計書/詳細設計/会員登録処理.md | 詳細設計 | 読める | はい | 2 | 会員登録処理 | - 登録の手順 | はい |'), '資料の一覧のファイルの列か行が合わない');

  fs.writeFileSync(path.join(tmp, '大量の形.md'), '## 資料の置き場\n\n| フォルダかファイル | 別 | 根拠のファイル |\n|---|---|---|\n| 大量 | 基本設計 | 大量/文書000.md の 文書 0 |\n');
  const many = node(['--files', '--repo', repo, '--form', path.join(tmp, '大量の形.md'), '--feature', '会員登録', '--out-dir', out]);
  check(many.status === 0 && fs.existsSync(path.join(out, '資料の一覧-002.md')) && fs.readFileSync(path.join(out, '資料の一覧-002.md'), 'utf8').split('\n').filter((line) => line.startsWith('| 大量/')).length === 50, '150 件の資料の一覧が、100 行ごとのファイルに分かれない(' + many.stderr + ')');

  check(node([]).status === 2, '引数がないときの終了コードが 2 でない');
  check(node(['--files', '--repo', repo, '--out-dir', out]).status === 2, '--files で --form がないときの終了コードが 2 でない');
  fs.writeFileSync(path.join(tmp, 'ない置き場.md'), '## 資料の置き場\n\n| フォルダかファイル | 別 | 根拠のファイル |\n|---|---|---|\n| 設計書/ない | 基本設計 | 依頼の文 |\n');
  check(node(['--files', '--repo', repo, '--form', path.join(tmp, 'ない置き場.md'), '--feature', '会員登録', '--out-dir', out]).status === 2, 'ない置き場のときの終了コードが 2 でない');
  fs.writeFileSync(path.join(tmp, '誤った別.md'), '## 資料の置き場\n\n| フォルダかファイル | 別 | 根拠のファイル |\n|---|---|---|\n| 設計書/基本設計 | 画面 | 依頼の文 |\n');
  check(node(['--files', '--repo', repo, '--form', path.join(tmp, '誤った別.md'), '--feature', '会員登録', '--out-dir', out]).status === 2, '置き場の別が決めた値でないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('list-headings.js のテスト: すべて合格\n');
