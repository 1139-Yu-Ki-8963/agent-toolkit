#!/usr/bin/env node
// 目的: step 6-1 の決まり 決まり/まとめ.sql/verify-hook.sql が決めた見本のファイルを書き、hook の検査のスクリプトを見本と CSS ごとに動かして、終了コードと標準エラーの文を返す。見本は、終わりにフォルダごと消す。合否は決まりが決める
// 引数: なし(部品。書き出す.mjs の「--事実 見本でhookを動かす.mjs」が、default の関数を呼ぶ)
// 読むもの: <プロジェクト>/.design-md-lint/ の runner.json と check-file.mjs、値と規則の JSON、プロジェクトの css と scss のファイル(node_modules などのフォルダを除く)
// 書くもの: <プロジェクト>/.design-md-lint/samples/ の下の見本(終わりに消す)
// 終了コード: なし(runner.json がないときと、見本を書けないときは、理由、次にすること、終了コードを持つ誤りを投げる)
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judgeSync, 一時の置き場で消す } from '../../共通/scripts/shared/確かめる.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKIP_DIRS = new Set(['node_modules', '.git', '.design-md-lint', 'dist', 'build', '.next', 'coverage', 'vendor']);
const stop = (...案内) => { throw Object.assign(new Error(案内[0]), { 案内 }); };
const cssFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (SKIP_DIRS.has(e.name) ? [] : cssFiles(path.join(dir, e.name))) : /\.(css|scss)$/i.test(e.name) ? [path.join(dir, e.name)] : []));

export default ({ プロジェクト: project, 出力 }, base, paths) => {
  if (!project || !出力 || !paths.runner || !paths.値) return {};
  const dir = path.join(project, '.design-md-lint');
  if (!fs.existsSync(path.join(dir, 'runner.json'))) stop(`${dir}/runner.json がない。`, 'スキルをもう一度最初から実行する。', 2);
  const form = (name) => path.join(HERE, '..', 'references', `${name}.schema.json`);
  const plan = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/verify-hook.sql'), schemas: { runner: form('runner'), 値: form('値') }, inputs: { プロジェクト: { 値: project }, 出力: { 値: 出力 }, runner: { パス: paths.runner }, 値: { パス: paths.値 } } });
  if (plan.問題.length) return {};
  const check = (name, file) => {
    const r = spawnSync(process.execPath, [path.join(dir, 'check-file.mjs')], { input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: file }, cwd: project }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
    return { 名: name, 終了: r.status, 文: r.stderr || '' };
  };
  const samples = path.join(dir, 'samples');
  try {
    fs.mkdirSync(samples, { recursive: true });
    const 見本の結果 = plan.出す物.見本.map((s) => { const file = path.join(samples, s.名); fs.writeFileSync(file, s.文); return check(s.名, file); });
    return { 見本の結果, CSSの結果: plan.出す物.CSSも ? cssFiles(project).sort().map((f) => check(path.relative(project, f).split(path.sep).join('/'), f)) : [] };
  } catch (e) {
    return stop(`処理の途中で止まった(${e.message})。`, 'プロジェクトの .design-md-lint/ に書けるかを確かめてから、もう一度実行する。', 1);
  } finally { 一時の置き場で消す(samples, { フォルダごと: true }); }
};
