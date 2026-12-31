#!/usr/bin/env node
// 目的: テストの架空の入力(DESIGN.md、レビュアー 2 人の返り値)で、merge-findings.js、compare-findings.mjs、references/まとめ.sql/一覧を書く.sql、references/まとめ.sql/案を並べる.sql、references/まとめ.sql/勧める案を足す.sql、scripts/決まり/一覧の画面.json、references/まとめ.sql/調べ終わりの文.sql を、本物の順に流し、指摘の一覧.json(SARIF 2.1.0)と指摘の一覧.html と調べ終わりの文の見本を書く(見本を作るコマンド)。同じ入力からは、いつも同じ中身を書く(一時フォルダのパスは、見本の中で /work/my-app と /work/ui-check-results/my-app/2026-12-04-1030 に置き換える)
// 引数: "<見本のフォルダ>"
// 読むもの: 同じフォルダのスクリプト
// 書くもの: <見本のフォルダ>/指摘の一覧.json、<見本のフォルダ>/指摘の一覧.html、<見本のフォルダ>/調べ終わりの文.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は見本を作るスクリプトが失敗した。2 は呼び出しの誤り
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { StopError, reportStop } from './json-files.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); process.exit(code); };
const [out, ...rest] = process.argv.slice(2);
if (!out || rest.length > 0) stop(2, '見本のフォルダを 1 つだけ渡していない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');

const DESIGN = [
  '---', 'version: alpha', 'name: my-app', 'colors:', '  text: "#1A1A1C"', '  background: "#FFFFFF"', '---', '',
  '# my-app のデザインの決まり', '', '## Overview', '', 'my-app の画面は、読みやすさを先にする。', '', '## Colors', '',
  '### Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする', '- 出典: S1 「本文の色の比」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `color: #1A1A1C;`', '- 違反の例: `color: #999999;`', '',
  '### Colors-02: 枠の線の色は、決めた色の名前で書く', '- 出典: S1 「枠の線の色」', '- 重さ: できれば直す', '- 確かめる場所: コード', '- 合格の例: `border-color: var(--line);`', '- 違反の例: `border-color: #dddddd;`', '',
  '## Typography', '', '## Layout', '', '### Layout-01: 名前の入力欄は、文字数の上限を持つ', '- 出典: S1 「名前の欄の上限」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `<input maxlength="40" />`', '- 違反の例: `<input />`', '', '## Elevation & Depth', '', '## Shapes', '', '## Motion', '', '## Components', '', '## Accessibility', '',
  '## Sources', '', '- S1: my-app の決まり(場所: rules.md、version: 0000)', '',
].join('\n');
const FINDING = {
  rule_file: 'DESIGN.md', rule_id: 'Colors-01', rule_line: DESIGN.split('\n').findIndex((l) => l.startsWith('### Colors-01: ')) + 1, rule_viewpoint: 'Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする', rule_quote: '本文の文字と背景の色の比は 4.5:1 以上とする',
  file: 'src/pages/login.tsx', line: 42, quote: 'color: #999999;', occurrence: 1, problem: '白の背景に #999999 の本文で、比が 2.85:1 である。',
  fix_before: 'color: #999999;', fix_after: 'color: #1A1A1C;', fix_reason: 'DESIGN.md の colors.text の値にそろえるため。', decision_needed: false, checked_by: ['code'], kind: 'replace',
};
// 直し方の案が 2 つある指摘。重さの違いと、案を選ぶ欄を、見本だけで見分けられるようにする
const CHOICE = {
  ...FINDING, rule_id: 'Colors-02', rule_line: DESIGN.split('\n').findIndex((l) => l.startsWith('### Colors-02: ')) + 1, rule_viewpoint: 'Colors-02: 枠の線の色は、決めた色の名前で書く', rule_quote: '枠の線の色は、決めた色の名前で書く',
  line: 43, quote: 'border-color: #dddddd;', problem: '枠の線の色が、色の名前でなく値で書かれている。',
  fix_before: 'border-color: #dddddd;', fix_after: ['border-color: #1A1A1C;', 'border-color: #FFFFFF;'], fix_reason: 'DESIGN.md の colors の値にそろえるため。', decision_needed: true,
};

// 値が要る指摘。値の欄が空の状態を、見本で見せる
const LIMIT = {
  ...FINDING, rule_id: 'Layout-01', rule_line: DESIGN.split('\n').findIndex((l) => l.startsWith('### Layout-01: ')) + 1, rule_viewpoint: 'Layout-01: 名前の入力欄は、文字数の上限を持つ', rule_quote: '名前の入力欄は、文字数の上限を持つ',
  line: 44, quote: '<input name="name" />', problem: '名前の入力欄に、文字数の上限がない。',
  fix_before: '<input name="name" />', fix_after: '<input name="name" maxlength={値} />', fix_reason: '入力欄に上限を付けるため。',
};
// 開いた直後に画面を操作して、選んだあとの状態を見せる見本。名前の後ろの言葉と、画面で行う操作の組
const STATES = [
  ['2件を選んだ状態', "Array.from(document.querySelectorAll('[data-fs-item]')).filter(function (c) { return !c.querySelector('[data-fs-value]'); }).slice(0, 2).forEach(function (c) { c.querySelector('[data-fs-check]').click(); });"],
  ['値が空の状態', "document.querySelector('[data-fs-value]').closest('[data-fs-item]').querySelector('[data-fs-check]').click();"],
  ['今後も直さないの状態', "document.querySelector('[data-fs-skip]').click();"],
];

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const node = (script, ...args) => spawnSync(process.execPath, [path.join(HERE, script), ...args], { encoding: 'utf8', env: { ...process.env, CHECKING_UI_AGAINST_DESIGN_MD_TODAY: '2026-12-04' } });
const must = (r, name) => {
  if (r.status !== 0) throw new StopError(1, `${name} が見本の入力で失敗した(${(r.stderr || r.stdout).trim()})`, `${name} のテストを流して直してから、もう一度実行する。`);
  return r;
};
try {
  const proj = path.join(tmp, 'my-app');
  const results = path.join(tmp, 'ui-check-results', 'my-app', '2026-12-04-1030');
  fs.mkdirSync(path.join(proj, 'src', 'pages'), { recursive: true });
  fs.mkdirSync(results, { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'pages', 'login.tsx'), Array.from({ length: 41 }, () => '').concat(['  color: #999999;', '  border-color: #dddddd;', '  <input name="name" />']).join('\n'));
  fs.writeFileSync(path.join(proj, 'DESIGN.md'), DESIGN);
  fs.mkdirSync(path.join(tmp, '照合'));
  for (const who of ['1-1', '1-2']) fs.writeFileSync(path.join(tmp, '照合', `${who}.json`), JSON.stringify({ 判定: [], 指摘: [FINDING, CHOICE, LIMIT].map((f) => ({ ...f, file: path.join(proj, f.file) })) }));
  fs.mkdirSync(out, { recursive: true });
  const input = {
    // Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
    調べ直しか: '最初の照合', 結果のフォルダ: results.split(path.sep).join('/'), 書く先のフォルダ: results.split(path.sep).join('/'), プロジェクトのフォルダ: proj.split(path.sep).join('/'),
    'DESIGN.md のパス': path.join(proj, 'DESIGN.md').split(path.sep).join('/'), 'DESIGN.md の版': crypto.createHash('sha256').update(DESIGN).digest('hex'), 調べる範囲: 'src/pages/login.tsx', 入口のファイルか: '入口のファイルでない',
    '画面のパスの一覧': [], 終わり方: '報告まで', 直した画面のファイルの一覧: [], 調べ直しの回: null,
    開始日時: '2026-12-04-1030', 結果の置き場: path.dirname(results).split(path.sep).join('/'), 直さないと決めた箇所の一覧: [], '前の回の一覧の json': null, '前の回の DESIGN.md の版': null, 前の回の照合した画面のファイルの一覧: [],
  };
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(input));
  fs.writeFileSync(path.join(tmp, '画面のファイルと当てる節の組.json'), JSON.stringify([{ file: path.join(proj, 'src', 'pages', 'login.tsx'), sections: ['Colors', 'Layout'] }]));
  // Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
  fs.writeFileSync(path.join(tmp, 'CSSの変数.json'), JSON.stringify({ root: proj.split(path.sep).join('/'), vars: {}, insert_target: '' }));
  must(node('read-design-md.mjs', path.join(proj, 'DESIGN.md'), path.join(tmp, 'DESIGN.mdの規則の一覧.json')), 'read-design-md.mjs');
  must(node('merge-findings.js', '--design', path.join(proj, 'DESIGN.md'), '--root', proj, '--out', path.join(tmp, 'まとめた指摘.json'), '--dropped', path.join(tmp, '外した指摘.json'), path.join(tmp, '照合', '1-1.json'), path.join(tmp, '照合', '1-2.json')), 'merge-findings.js');
  must(node('compare-findings.mjs', tmp), 'compare-findings.mjs');
  const listShape = (n) => `../references/${n}.schema.json:../references/まとめ.sql/確かめるだけ.sql`;
  const listFiles = [['入力', '確定した入力'], ['突き合わせ', '突き合わせた結果'], ['組', '画面のファイルと当てる節の組'], ['設計の規則', 'DESIGN.mdの規則の一覧'], ['外した', '外した指摘'], ['決まらない', '決まらなかった箇所'], ['測った', '測った値']];
  must(node('../../共通/scripts/shared/書き出す.mjs', '../references/まとめ.sql/一覧を書く.sql', ...listFiles.flatMap(([n, f]) => ['--確かめ', `${n}=${listShape(f)}`]), '--事実', 'list-sarif.mjs', `一時:=${tmp}`, ...listFiles.map(([n, f]) => `${n}=${path.join(tmp, `${f}.json`)}`)), 'まとめ.sql/一覧を書く.sql');
  must(node('../../共通/scripts/shared/書き出す.mjs', '../references/まとめ.sql/案を並べる.sql', '--確かめ', `指摘=${listShape('一覧の指摘')}`, '--確かめ', `変数=${listShape('CSSの変数')}`, `指摘=${path.join(tmp, '一覧の指摘.json')}`, `変数=${path.join(tmp, 'CSSの変数.json')}`, `設計:=${path.join(proj, 'DESIGN.md')}`, `先:=${path.join(tmp, '勧める案.json')}`), 'まとめ.sql/案を並べる.sql');
  const shape = (n) => `../references/${n}.schema.json:../references/まとめ.sql/確かめるだけ.sql`;
  must(node('../../共通/scripts/shared/書き出す.mjs', '../references/まとめ.sql/勧める案を足す.sql', '--確かめ', `入力=${shape('確定した入力')}`, '--確かめ', `規則=${shape('DESIGN.mdの規則の一覧')}`, '--確かめ', `案=${shape('勧める案')}`, '--確かめ', `一覧=${shape('指摘の一覧')}`, `一時:=${tmp}`, `入力=${path.join(tmp, '確定した入力.json')}`, `規則=${path.join(tmp, 'DESIGN.mdの規則の一覧.json')}`, `案=${path.join(tmp, '勧める案.json')}`, `一覧=${path.join(results, '指摘の一覧.json')}`), 'まとめ.sql/勧める案を足す.sql');
  const screen = path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/一覧の画面.json');
  must(node('../../共通/scripts/shared/HTMLを作る.mjs', screen, screen, path.join(results, '指摘の一覧.html'), `一時:=${tmp}`, '--yes'), 'HTMLを作る.mjs');
  const shown = must(node('../../共通/scripts/shared/書き出す.mjs', '../references/まとめ.sql/調べ終わりの文.sql', `一時:=${tmp}`), 'まとめ.sql/調べ終わりの文.sql');
  // 一時フォルダのパスは実行のたびに変わり、見本が毎回違う中身になるため、決まったパスに置き換える
  const fix = (text) => text.split(results).join('/work/ui-check-results/my-app/2026-12-04-1030').split(proj).join('/work/my-app').split(tmp).join('/work');
  const json = fix(fs.readFileSync(path.join(results, '指摘の一覧.json'), 'utf8'));
  fs.writeFileSync(path.join(out, '指摘の一覧.json'), json);
  // HTML の一覧の版は、書いた一覧のバイトの sha256 なので、パスを置き換えたあとの JSON の版に替える
  const oldVersion = crypto.createHash('sha256').update(fs.readFileSync(path.join(results, '指摘の一覧.json'))).digest('hex');
  const newVersion = crypto.createHash('sha256').update(json).digest('hex');
  // JSON の中身の一時フォルダのパスを置き換えたので、HTML が持つ一覧の版も、置き換えたあとの版に替える。
  const page = fix(fs.readFileSync(path.join(results, '指摘の一覧.html'), 'utf8')).split(oldVersion).join(newVersion);
  fs.writeFileSync(path.join(out, '指摘の一覧.html'), page);
  const end = page.lastIndexOf('</body>');
  for (const [state, action] of STATES) fs.writeFileSync(path.join(out, `指摘の一覧-${state}.html`), `${page.slice(0, end)}<script>${action}</script>\n${page.slice(end)}`);
  fs.writeFileSync(path.join(out, '調べ終わりの文.txt'), fix(shown.stdout));
  console.log(`書いた: ${out}`);
} catch (e) {
  process.exitCode = reportStop(e, 'make-sample.mjs');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
