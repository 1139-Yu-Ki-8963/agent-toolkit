#!/usr/bin/env node
// 目的: check-folder-and-references.mjs が、木の図に合うスキルで 0 を、フォルダ、リファレンス、assets を読ませる文、見本を作るコマンドの行の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: このスキルのフォルダと、スキル generating-skill-guide のフォルダ(check-guide.mjs と同じ探し方で見つけ、一時フォルダに写して使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(公開の置き場の形の 2 つの木と、架空のスキルを置き、終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある。2 は generating-skill-guide が見つからない
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findGuideGenerator } from '../check-guide.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const found = findGuideGenerator();
if (!found) {
  console.error('generating-skill-guide が見つからない。環境変数 SKILL_GUIDE_GENERATOR に generate-guide.mjs のパスを入れるか、スキル generating-skill-guide を入れてから流してください。');
  process.exit(2);
}
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-folder-and-references-'));
// 公開の置き場の形に、このスキルと案内のスキルを写し、環境変数なしで案内のスクリプトを見つけさせる。
const pub = path.join(tmp, 'pub');
const checker = path.join(pub, 'skill-factory', '.claude', 'skills', 'checking-skill-with-template');
fs.cpSync(path.join(here, '..', '..'), checker, { recursive: true });
fs.cpSync(path.dirname(path.dirname(fs.realpathSync(found))), path.join(pub, 'skills', '.claude', 'skills', 'generating-skill-guide'), { recursive: true });
const env = { ...process.env };
delete env.SKILL_GUIDE_GENERATOR;
const run = (...args) => spawnSync(process.execPath, [path.join(checker, 'scripts', 'check-folder-and-references.mjs'), ...args], { encoding: 'utf8', env });
const many = (n, head = '') => head + Array.from({ length: n }, (_, i) => `行 ${i + 1}`).join('\n') + '\n';
const HEAD = '#!/usr/bin/env node\n// 目的: 数える。\n// 引数: なし\n// 読むもの: なし\n// 書くもの: なし\n// 終了コード: 0 は数えた\n';
const common = '| `references/全スキル共通の決まり.md` | なし(ファイル全体) | 全スキル共通の決まり | 全スキル共通の決まり | 決まり | すべて |';
const skill = (base, name, refsTable, files, steps = '', extra = '') => {
  const d = path.join(base, name);
  const all = {
    'SKILL.md': `---\nname: ${name}\n---\n\n# 架空\n\n### 最終出力\n\n| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |\n|---|---|---|---|\n| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |\n${extra}\n## 使用するリファレンス\n\n| パス | 章 | 章の種類 | 外に出す理由 | 内容 | 使う step |\n|---|---|---|---|---|---|\n${refsTable}\n\n## phase 1 読み込み\n\n${steps}\n`,
    'guide.html': '<!doctype html>\n',
    'references/全スキル共通の決まり.md': '# 全スキル共通の決まり\n\n## 1. ツールの呼び方\n',
    ...files,
  };
  for (const [rel, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true });
    fs.writeFileSync(path.join(d, rel), text);
  }
  return path.join(d, 'SKILL.md');
};
const rows = (r) => r.stdout.trim().split('\n').filter(Boolean);
try {
  const base = path.join(tmp, 'skills');
  const okFiles = {
    'references/見本.md': many(100, '# 見本\n\n## 見本\n\n'),
    'references/基準.md': '# 基準\n\n## 判定の基準\n\n- 基準: 架空\n',
    'scripts/a.mjs': HEAD, 'scripts/tests/test-a.mjs': HEAD, 'scripts/tests/見本のアプリ/index.js': 'x\n',
    'assets/型.html': '<p></p>\n', 'assets/guide/用語.html': '<p></p>\n', '.tools/.gitignore': '*\n', 'LICENSE': 'MIT\n',
  };
  const okTable = `${common}\n| \`references/見本.md\` | 見本 | 完成例 | 真似る完成例 | 見本 | 3-1 |\n| \`references/基準.md\` | 判定の基準 | 判定の基準 | 判断の基準と結果の形 | 基準 | 3-2 |`;
  const okSteps = 'assets/ の型はスクリプトが使うので、ファイルを読むツールで読まない。\n`scripts/a.mjs` が `assets/型.html` を読む。\n';
  const r0 = run(skill(base, 'ok', okTable, okFiles, okSteps));
  assert.equal(r0.status, 0, `木の図に合うスキルは 0: ${r0.stdout}`);

  // 作業のフォルダ(output/<開始日時>/skills/)の中のスキルだけが、tests/、構成の案.md、依頼の一覧.md を持てる。
  const work = path.join(tmp, 'output', '2000-01-01-0000', 'skills');
  const workFiles = { 'tests/テスト計画書.md': '#\n', '構成の案.md': '#\n', '依頼の一覧.md': '#\n' };
  assert.equal(run(skill(work, 'in-work', common, workFiles)).status, 0, '作業のフォルダの中のスキルは、tests/、構成の案.md、依頼の一覧.md を持てる');
  const r1 = run(skill(base, 'not-work', common, workFiles));
  assert.equal(r1.status, 1, '作業のフォルダの外のスキルは、作業のフォルダの成果物を持てない');
  assert.equal(rows(r1).length, 3, `外れは tests、構成の案.md、依頼の一覧.md の 3 行: ${r1.stdout}`);
  // ui/、要件定義書.md、分割設計書.md は作業のフォルダの直下に置くもので、作業のフォルダの中のスキルのフォルダでも持てない。
  const rUi = run(skill(work, 'in-work-ui', common, { 'ui/state.json': '{}\n', '要件定義書.md': '#\n', '分割設計書.md': '#\n' }));
  assert.equal(rUi.status, 1, '作業のフォルダの中のスキルも、ui/ と要件定義書.md と分割設計書.md を持てない');
  assert.equal(rows(rUi).length, 3, `外れは ui、要件定義書.md、分割設計書.md の 3 行: ${rUi.stdout}`);

  const bad = skill(base, 'bad', `${common}\n| \`references/短い.md\` | 短い | 判定の基準 | 読まない実行がある資料 | 短い | すべて |\n| \`references/理由なし.md\` | 理由なし | 判定の基準 | 便利だから | x | 3-1 |\n| \`references/読まれない.md\` | 読まれない | 完成例 | 真似る完成例 | x | なし |\n| \`references/基準.md\` | 違う章 | 対応表 | 判断の基準と結果の形 | x | 3-1 |`,
    {
      'references/短い.md': many(10, '## 短い\n'), 'references/理由なし.md': many(100, '## 理由なし\n'), 'references/読まれない.md': many(100, '## 読まれない\n'),
      'references/基準.md': '## 基準\n', 'references/表にない.md': '#\n', 'references/図.html': '<p></p>\n', 'README.md': '#\n',
      'scripts/a.mjs': HEAD, 'scripts/lib/b.mjs': HEAD, 'assets/other/c.json': '{}\n', 'assets/guide/d.txt': 'x\n', '.tools/x': '',
    },
    '`assets/型.html` を、ファイルを読むツールで全文読む。\n`assets/guide/x.html` を読み、章の中身を決める。\n');
  const r2 = run(bad);
  assert.equal(r2.status, 1, '外れがあれば 1');
  const want = [
    'README.md', 'scripts/ の下に tests/ のほかのフォルダがある', 'assets/ の下に guide/ のほかのフォルダがある', 'assets/guide/ に .html でないファイルかフォルダがある',
    '.gitignore がない', '「違う章」が', '章の種類が「判定の基準」か「雛形」でない', '.md でないファイル', '行の数が 100 より少ない(11 行)', '使う step が「すべて」の行がある',
    'のどれでもない(便利だから)', 'どの step からも読まれていない', '表に、このファイルの行がない', 'assets/ のファイルを読ませている',
  ];
  for (const w of want) assert.ok(r2.stdout.includes(w), `外れ「${w}」を出す: ${r2.stdout}`);
  assert.equal(rows(r2).length, 15, `外れは 15 行(assets を読ませる文は 2 行): ${r2.stdout}`);

  // リファレンスの章と主題の名前、リンク、表の列と値
  const bad2 = skill(base, 'bad2', `${common}\n| \`references/全スキル共通の決まり.md\` | 1. ツールの呼び方 | 全スキル共通の決まり | 全スキル共通の決まり | x | 3-1 |\n| \`references/メモ.md\` | 目次 | 図表 | 委任の指示文 | x | 3-1 |`,
    { 'references/メモ.md': '## 目次\n\n[戻る](../README.md)\n' }, '[説明](README.md) を読む。\n');
  const r5 = run(bad2);
  for (const w of ['章ごとの行も持つ', '列「章の種類」の値「図表」', '主題の名前「メモ」', '目次の章がある', 'リンクの先「../README.md」が ../SKILL.md でない', 'リンクの先「README.md」が', '章の種類が「委任の指示文」でない行がある']) assert.ok(r5.stdout.includes(w), `外れ「${w}」を出す: ${r5.stdout}`);
  assert.equal(rows(r5).length, 7, `外れは 7 行: ${r5.stdout}`);
  const noCol = skill(base, 'no-col', '', {});
  fs.writeFileSync(noCol, fs.readFileSync(noCol, 'utf8').replace('| パス | 章 | 章の種類 | 外に出す理由 | 内容 | 使う step |\n|---|---|---|---|---|---|\n', '| パス | 章 | 内容 | 使う step |\n|---|---|---|---|\n| \`references/全スキル共通の決まり.md\` | なし(ファイル全体) | 決まり | すべて |\n'));
  const r6 = run(noCol);
  assert.ok(r6.stdout.includes('列「章の種類」「外に出す理由」を持たない'), `列がない表は外れ: ${r6.stdout}`);

  const out = '| 報告書 | ファイル | `<出力先>/報告書.md` | いいえ |\n';
  const sample = (name, body) => run(skill(base, name, common, {}, '', out + body));
  const r3 = sample('writes-no-sample', '');
  assert.equal(r3.status, 1, 'ファイルを出すのに見本を作るコマンドがなければ 1');
  assert.ok(r3.stdout.includes('見本を作るコマンド'));
  assert.equal(sample('writes-sample', '\n見本を作るコマンド: `node scripts/make-sample.mjs "<見本のフォルダ>"`\n').status, 0, '決まった形の行が 1 つあれば 0');
  assert.equal(sample('outside', '\n見本を作るコマンド: `node scripts/make-sample.mjs` "<見本のフォルダ>"\n').status, 1, '<見本のフォルダ> がバッククォートの外にあれば 1');
  assert.equal(sample('two-holes', '\n見本を作るコマンド: `node scripts/make-sample.mjs "<見本のフォルダ>" "<見本のフォルダ>"`\n').status, 1, '<見本のフォルダ> が 2 つあれば 1');
  assert.equal(sample('in-code', '\n```text\n見本を作るコマンド: `node scripts/make-sample.mjs "<見本のフォルダ>"`\n```\n').status, 1, 'コードブロックの中にしかない行は数えない');
  assert.equal(run(skill(base, 'tools-only', common, {}, '', '| ツールのフォルダ | フォルダ | `<ツールのフォルダのパス>/.tools/` | いいえ |\n')).status, 0, 'ツールのフォルダの行だけなら、見本を作るコマンドは要らない');

  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'none', 'SKILL.md')).status, 2, 'SKILL.md がないときは 2');
  console.log('test-check-folder-and-references.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-folder-and-references.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
