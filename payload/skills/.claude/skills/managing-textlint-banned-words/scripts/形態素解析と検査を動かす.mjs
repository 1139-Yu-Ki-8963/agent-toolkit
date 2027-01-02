#!/usr/bin/env node
// 目的: 決まり(決まり/まとめ.sql/分ける.sql、決まり/まとめ.sql/試験する.sql、決まり/まとめ.sql/書いたあと.sql)の「動かす」が挙げた例文とファイルを、kuromojin、textlint、hook のスクリプトに渡し、その結果を事実として返す
// 引数: なし(書き出す.mjs の「--事実 形態素解析と検査を動かす.mjs」が、default の関数を呼ぶ)。値 動作 は決まりの名前、一時 は一時フォルダ、ツール はツールのフォルダ
// 読むもの: 値 動作 の決まりが読むファイル、<ツール>/node_modules の kuromojin と textlint
// 書くもの: <一時>/試験の例文.md(試験する)、<一時>/hook の確かめ.md(書いたあと)
// 終了コード: なし(パッケージが動かないときは、理由と次にすることを 動かない で返すか、終了コードと出力の 1 行を事実として返し、決まりが止める)
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';

const HERE = import.meta.dirname;
const firstLine = (s) => (s || '').split('\n').find((l) => l.trim()) ?? '標準エラーは空';
const run = (args, input) => spawnSync(process.execPath, args, { input, encoding: 'utf8', maxBuffer: 1 << 28 });

// パッケージの本体か、設定が使う規則のパッケージがないと分かるか。辞書と設定の誤りと分ける
// textlint は、規則のパッケージがないときも「No rules found」とだけ出すので、フォルダの有無も見る
const lacks = (bin, r) => !fs.existsSync(bin) || (/No rules found/.test(`${r.stdout}${r.stderr}`) && !fs.existsSync(path.join(path.resolve(bin, '..', '..', '..'), 'textlint-rule-preset-ai-words-ja'))) || /Cannot find (?:module|package)|MODULE_NOT_FOUND|Failed to load/.test(`${r.stdout}${r.stderr}`);

const TOOLS = {
  分ける: async ({ 文 }, tools) => {
    try {
      // ツールのフォルダの中の仮のファイルを起点にすると、そのフォルダの node_modules から読まれる
      const { tokenize } = createRequire(path.join(tools, 'loader.cjs'))('kuromojin');
      const 形態素 = {};
      for (const s of 文) 形態素[s] = await tokenize(s);
      return { 形態素 };
    } catch (e) { return { 動かない: [`例文を形態素に分けられない(${e.message})`, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', 8] }; }
  },
  試験する: ({ 文, ファイル, 設定 }, tools) => {
    if (!文.length) return { 行: [] };
    fs.writeFileSync(ファイル, `${文.join('\n\n')}\n`);
    const bin = path.join(tools, 'node_modules', 'textlint', 'bin', 'textlint.js');
    const r = run([bin, '--config', 設定, '--format', 'json', ファイル]);
    // 検査できたかと、止まる文は 決まり/まとめ.sql/試験する.sql が決める
    let 行;
    try { 行 = JSON.parse(r.stdout).flatMap((f) => f.messages).map((m) => m.line); } catch { /* 行を渡さない */ }
    return { パッケージがない: lacks(bin, r), 'textlint の終了': r.status, ...(行 && { 行 }), 'textlint の一行': [firstLine(r.stderr || r.error?.message)] };
  },
  書いたあと: ({ ファイル, 設定, 本体 }) => {
    fs.writeFileSync(ファイル, '\n');
    const r = run([path.join(HERE, 'textlint-hook.js'), 設定, 本体], JSON.stringify({ tool_input: { file_path: ファイル } }));
    return { パッケージがない: lacks(本体, r), 'hook の終了': r.status, 'hook の一行': firstLine(r.stderr) };
  },
};

// 決まりを、パッケージの結果なしで 1 回流す。止まる理由があるときはパッケージを動かさない(同じ決まりが、同じ理由で止める)
export default async (値, base) => {
  const inputs = Object.fromEntries(Object.entries(値).map(([k, v]) => [k, { 値: v }]));
  const r = judgeSync({ rules: path.join(HERE, '決まり', `まとめ.sql/${値.動作}.sql`), base, inputs });
  if (r.問題.length) return {};
  try { return await TOOLS[値.動作](r.出す物.動かす, path.resolve(base, 値.ツール)); }
  catch (e) { return { 動かない: [`${e.path ?? 値.一時} に書けない(${e.message})`, 'フォルダに書けるかを確かめてから、もう一度実行する'] }; }
};
