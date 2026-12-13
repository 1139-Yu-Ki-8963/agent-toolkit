#!/usr/bin/env node
// 目的: テストの架空の入力(DESIGN.md、照合者 2 人の返り値、一覧の Markdown)で merge-findings.js と show-result.mjs を流し、指摘の一覧.json と指摘の一覧.md と調べ終わりの文の見本を書く(見本を作るコマンド)。同じ入力からは、いつも同じ中身を書く
// 引数: "<見本のフォルダ>"
// 読むもの: 同じフォルダの merge-findings.js と show-result.mjs
// 書くもの: <見本のフォルダ>/指摘の一覧.json、<見本のフォルダ>/指摘の一覧.md、<見本のフォルダ>/調べ終わりの文.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は見本を作るスクリプトが失敗した。2 は呼び出しの誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [out, ...rest] = process.argv.slice(2);
if (!out || rest.length > 0) stop(2, '見本のフォルダを 1 つだけ渡していない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');

const DESIGN = [
  '---', 'version: alpha', 'name: my-app', 'colors:', '  text: "#1A1A1C"', '  background: "#FFFFFF"', '---', '',
  '# my-app のデザインの決まり', '', '## Overview', '', 'my-app の画面は、読みやすさを先にする。', '', '## Colors', '',
  '### Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする', '- 出典: S1 「本文の色の比」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `color: #1A1A1C;`', '- 違反の例: `color: #999999;`', '',
  '## Sources', '', '- S1: my-app の決まり(場所: rules.md、version: 0000)', '',
].join('\n');
const FINDING = {
  rule_file: 'DESIGN.md', rule_id: 'Colors-01', rule_viewpoint: 'Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする', rule_quote: '本文の文字と背景の色の比は 4.5:1 以上とする',
  file: 'src/pages/login.tsx', line: 42, quote: 'color: #999999;', occurrence: 1, problem: '白の背景に #999999 の本文で、比が 2.85:1 である。',
  fix_before: 'color: #999999;', fix_after: 'color: #1A1A1C;', fix_reason: 'DESIGN.md の colors.text の値にそろえるため。', decision_needed: false, checked_by: ['code'], kind: 'replace',
};

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
try {
  const proj = path.join(tmp, 'my-app');
  fs.mkdirSync(path.join(proj, 'src', 'pages'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'pages', 'login.tsx'), Array.from({ length: 41 }, () => '').concat(['  color: #999999;']).join('\n'));
  fs.writeFileSync(path.join(proj, 'DESIGN.md'), DESIGN);
  fs.mkdirSync(path.join(tmp, '照合'));
  for (const who of ['1-1', '1-2']) fs.writeFileSync(path.join(tmp, '照合', `${who}.json`), JSON.stringify([{ ...FINDING, file: path.join(proj, FINDING.file) }]));
  fs.mkdirSync(out, { recursive: true });
  const listJson = path.join(out, '指摘の一覧.json');
  const merged = spawnSync(process.execPath, [path.join(HERE, 'merge-findings.js'), '--design', path.join(proj, 'DESIGN.md'), '--root', proj, '--out', listJson, '--dropped', path.join(tmp, '外した指摘.json'), path.join(tmp, '照合', '1-1.json'), path.join(tmp, '照合', '1-2.json')], { encoding: 'utf8' });
  if (merged.status !== 0) stop(1, `merge-findings.js が見本の入力で失敗した(${(merged.stdout || merged.stderr).split('\n')[0]})。`, 'merge-findings.js のテストを流して直してから、もう一度実行する。');
  const list = JSON.parse(fs.readFileSync(listJson, 'utf8'));
  const f = list[0];
  const md = [
    '# 指摘の一覧', '', '## 照合の入力', '', '- プロジェクトのフォルダ: /work/my-app', '- DESIGN.md: DESIGN.md', '- DESIGN.md の版: 3f1c…(sha256)', '- 範囲: src/pages/login.tsx', '- 入口のファイルか: 入口のファイルでない',
    '- 画面: なし', '- 照合した画面のファイル: src/pages/login.tsx', '', '## 件数のまとめ', '', `- 直す: ${list.filter((x) => x.weight === '直す').length} 件`, `- できれば直す: ${list.filter((x) => x.weight === 'できれば直す').length} 件`, `- DESIGN.md の節 Colors: ${list.length} 件`, '',
    '## 指摘', '', `**${f.number}. ${f.weight}**`, `- DESIGN.md の規則: ${f.rule_id}(DESIGN.md の ${f.rule_line} 行目)「${f.rule_quote}」`, `- 場所: \`${f.file}:${f.line}\``, `- 違反しているコードの引用: \`${f.quote}\``,
    `- 何が合わないか: ${f.problem}`, `- 直し方の案: 直す前 \`${f.fix_before}\`、直した後 \`${[].concat(f.fix_after).join('` か `')}\`、理由: ${f.fix_reason}`, '- 確かめ方: コードで確かめた', '',
    '## 合格', '', '- なし', '', '## 決めてもらうこと', '', 'なし', '', '## 画面で確かめていない規則', '', 'なし', '', '## 直し方の案を出せなかった箇所', '', 'なし', '', '## DESIGN.md の形に合わない点', '', 'なし', '',
  ].join('\n');
  fs.writeFileSync(path.join(out, '指摘の一覧.md'), md);
  const input = { 調べ直しか: '最初の照合', 結果のフォルダ: out.split(path.sep).join('/'), 書く先のフォルダ: out.split(path.sep).join('/') };
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(input));
  const shown = spawnSync(process.execPath, [path.join(HERE, 'show-result.mjs'), tmp], { encoding: 'utf8' });
  if (shown.status !== 0) stop(1, `show-result.mjs が見本の入力で失敗した(${(shown.stderr || shown.stdout).split('\n')[0]})。`, 'show-result.mjs のテストを流して直してから、もう一度実行する。');
  fs.writeFileSync(path.join(out, '調べ終わりの文.txt'), shown.stdout);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`書いた: ${out}`);
