#!/usr/bin/env node
// 目的: 架空の文書と、架空の指摘と返り値で、このスキルのスクリプトを順に実行し、直した文書と修正の結果の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の入力は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ> の 直した文書.txt と 修正の結果.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 はスクリプトが決めた終了コードで終わらなかった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('理由: 見本のフォルダを渡していない。\nユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。'); process.exit(2);
}
const SUBJECT = 'text-writing-rule.md 文には主語を書く';
const VAGUE = 'text-writing-rule.md 抽象的な言葉の代わりに、何をどうするかを書く';
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-text-sample-'));
try {
  const tmp = path.join(root, 'work');
  fs.mkdirSync(path.join(root, 'docs'));
  fs.mkdirSync(tmp);
  const put = (name, text) => fs.writeFileSync(path.join(tmp, name), typeof text === 'string' ? text : JSON.stringify(text));
  const run = (want, name, ...args) => {
    const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), name), ...args], { cwd: root, encoding: 'utf8' });
    if (r.status !== want) throw new Error(`${name} が終了コード ${r.status} で終わった(${r.stderr.split('\n')[0]})`);
    return r.stdout;
  };
  const doc = path.join(fs.realpathSync(root), 'docs', '申請の手順.md').split(path.sep).join('/');
  fs.writeFileSync(doc, '# 申請の手順\n\n## 保存の前\n\n保存の前に内容を確かめる。\n\n## 送る前\n\n担当者は、申請の内容を調べる。\n');
  fs.writeFileSync(path.join(root, 'text-writing-rule.md'), '# 文章の規約\n');
  put('受け取った指摘の一覧.md', `| ファイル:行 | 根拠 | 引用 | 違反の内容 | 直し方の案 |\n|---|---|---|---|---|\n| ${doc}:5 | ${SUBJECT} | 保存の前に内容を確かめる。 | 誰が確かめるのかが分からない | 担当者は、保存の前に内容を確かめる。 |\n| ${doc}:9 | ${VAGUE} | 申請の内容を調べる | 何と比べて調べるのかが分からない | 申請の内容を、申請書の控えと比べる |\n`);
  run(0, 'make-judge-prompt.mjs', tmp, 'docs', 'text-writing-rule.md', 'なし');
  for (const n of [1, 2, 3]) put(`判定者の返り値-${n}.md`, '## 判定\n| 番号 | 判定 | 理由 |\n|---|---|---|\n| 1 | 違反 | 主語がない |\n| 2 | 違反 | 確かめ方がない |\n');
  run(0, 'decide-majority.mjs', tmp);
  put('仕分けの結果.json', { 仕分けの結果: [{ 番号: '1', 種類: '直す指摘', 理由: '主語が、次の段落の語から決まる' }, { 番号: '2', 種類: '保留', 理由: '何と比べるのかが、対象の文書の語から決まらない' }] });
  run(0, 'check-result.mjs', '3-6', tmp);
  put('直しの記録.json', { 直し: [{ ファイル: doc, 前の文: '保存の前に内容を確かめる。', 後の文: '担当者は、保存の前に内容を確かめる。', 元: '1', 根拠: SUBJECT }], 保留に移した対: [] });
  run(0, 'check-result.mjs', '3-7', tmp);
  run(0, 'apply-fixes.mjs', tmp);
  put('査読者の返り値.md', '## 意味の比較\n| 番号 | 意味 | 理由 |\n|---|---|---|\n| 1 | 同じ | 確かめる人が、次の段落と同じ |\n');
  for (const n of [1, 2]) put(`レビュアーの返り値-${n}.md`, '指摘なし\n');
  run(3, 'decide-reverts.mjs', tmp);
  const result = run(0, 'show-result.mjs', tmp);
  fs.mkdirSync(out, { recursive: true });
  fs.copyFileSync(path.join(tmp, '書く中身', '1.md'), path.join(out, '直した文書.txt'));
  // 一時フォルダの名前は毎回変わるので、文書のパスを docs/ からの形で見せる
  fs.writeFileSync(path.join(out, '修正の結果.txt'), result.replaceAll(doc, 'docs/申請の手順.md'));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
