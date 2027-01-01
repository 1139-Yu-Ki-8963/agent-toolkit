#!/usr/bin/env node
// 目的: check-folder-and-references.mjs が、木の図に合うスキル(assets/guide/構成.md と assets/手順の進め方/ を持つ形を含む)で 0 を、フォルダ、リファレンス、目次、assets を読ませる文、見本を作るコマンドの行の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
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
    'references/見本.md': many(100, '# 見本\n\n## 目次\n\n- 見本\n\n## 見本\n\n'),
    'references/基準.md': '# 基準\n\n## 判定の基準\n\n- 基準: 架空\n',
    'scripts/a.mjs': HEAD, 'scripts/tests/test-a.mjs': HEAD, 'scripts/tests/見本のアプリ/index.js': 'x\n',
    'assets/型.html': '<p></p>\n', 'assets/guide/認定.json': '{}\n', '.tools/.gitignore': '*\n', 'LICENSE': 'MIT\n',
  };
  const okTable = `${common}\n| \`references/見本.md\` | 見本 | 完成例 | 真似る完成例 | 見本 | 3-1 |\n| \`references/基準.md\` | 判定の基準 | 判定の基準 | 判断の基準と結果の形 | 基準 | 3-2 |`;
  const okSteps = 'assets/ の型はスクリプトが使うので、ファイルを読むツールで読まない。\n`scripts/a.mjs` が `assets/型.html` を読む。\n';
  const r0 = run(skill(base, 'ok', okTable, okFiles, okSteps));
  assert.equal(r0.status, 0, `木の図に合うスキルは 0: ${r0.stdout}`);

  // samples/: 直下に .txt と .html を置ける。フォルダと、ほかの拡張子のファイルは外れとする。samples/ を持たないスキルは、r0 のとおり 0 とする。
  const rS0 = run(skill(base, 'samples-ok', common, { 'samples/報告.txt': '架空\n', 'samples/画面.html': '<p></p>\n' }));
  assert.equal(rS0.status, 0, `samples/ の直下に .txt と .html を持つスキルは 0: ${rS0.stdout}`);
  const rS1 = run(skill(base, 'samples-dir', common, { 'samples/報告.txt': '架空\n', 'samples/下/画面.html': '<p></p>\n' }));
  assert.equal(rS1.status, 1, 'samples/ の下にフォルダを持つスキルは 1');
  assert.equal(rows(rS1).length, 1, `外れはフォルダの 1 行: ${rS1.stdout}`);
  assert.ok(rS1.stdout.includes('samples/ の直下に、.txt と .html のファイルのほかのファイルかフォルダがある'), `samples/ の外れの文を出す: ${rS1.stdout}`);
  const rS2 = run(skill(base, 'samples-json', common, { 'samples/結果.json': '{}\n' }));
  assert.equal(rS2.status, 1, 'samples/ の直下に .json を持つスキルは 1');
  assert.equal(rows(rS2).length, 1, `外れは .json の 1 行: ${rS2.stdout}`);

  // 作業のフォルダ(output/<開始日時>/skills/)の中のスキルだけが、tests/、構成の案.md、依頼の一覧.md を持てる。
  const work = path.join(tmp, 'output', '2000-01-01-0000', 'skills');
  const workFiles = { 'tests/テスト計画書.md': '#\n', '構成の案.md': '#\n', '依頼の一覧.md': '#\n' };
  assert.equal(run(skill(work, 'in-work', common, workFiles)).status, 0, '作業のフォルダの中のスキルは、tests/、構成の案.md、依頼の一覧.md を持てる');
  const r1 = run(skill(base, 'not-work', common, workFiles));
  assert.equal(r1.status, 1, '作業のフォルダの外のスキルは、作業のフォルダの成果物を持てない');
  assert.equal(rows(r1).length, 3, `外れは tests、構成の案.md、依頼の一覧.md の 3 行: ${r1.stdout}`);
  // output/<スキルの名前>/ のスキルは、tests/ だけを持てる。構成の案.md と依頼の一覧.md は持てない。
  const outDir = path.join(tmp, 'output');
  assert.equal(run(skill(outDir, 'out-tests', common, { 'tests/テスト計画書.md': '#\n' })).status, 0, 'output/<スキルの名前>/ のスキルは、tests/ を持てる');
  const rOut = run(skill(outDir, 'out-request', common, { 'tests/テスト計画書.md': '#\n', '依頼の一覧.md': '#\n', '構成の案.md': '#\n' }));
  assert.equal(rOut.status, 1, 'output/<スキルの名前>/ のスキルは、依頼の一覧.md と構成の案.md を持てない');
  assert.equal(rows(rOut).length, 2, `外れは 依頼の一覧.md と 構成の案.md の 2 行: ${rOut.stdout}`);
  // ui/、要件定義書.md、分割設計書.md は作業のフォルダの直下に置くもので、作業のフォルダの中のスキルのフォルダでも持てない。
  const rUi = run(skill(work, 'in-work-ui', common, { 'ui/state.json': '{}\n', '要件定義書.md': '#\n', '分割設計書.md': '#\n' }));
  assert.equal(rUi.status, 1, '作業のフォルダの中のスキルも、ui/ と要件定義書.md と分割設計書.md を持てない');
  assert.equal(rows(rUi).length, 3, `外れは ui、要件定義書.md、分割設計書.md の 3 行: ${rUi.stdout}`);

  const bad = skill(base, 'bad', `${common}\n| \`references/短い.md\` | 短い | 判定の基準 | 読まない実行がある資料 | 短い | すべて |\n| \`references/理由なし.md\` | 理由なし | 判定の基準 | 便利だから | x | 3-1 |\n| \`references/読まれない.md\` | 読まれない | 完成例 | 真似る完成例 | x | なし |\n| \`references/基準.md\` | 違う章 | 対応表 | 判断の基準と結果の形 | x | 3-1 |`,
    {
      'references/短い.md': many(10, '## 短い\n'), 'references/理由なし.md': many(99, '## 理由なし\n'), 'references/読まれない.md': many(99, '## 読まれない\n'),
      'references/基準.md': '## 基準\n', 'references/表にない.md': '#\n', 'references/図.html': '<p></p>\n', 'README.md': '#\n',
      'scripts/a.mjs': HEAD, 'scripts/lib/b.mjs': HEAD, 'assets/other/c.json': '{}\n', 'assets/guide/d.txt': 'x\n', '.tools/x': '',
    },
    '`assets/型.html` を、ファイルを読むツールで全文読む。\n`assets/guide/x.html` を読み、章の中身を決める。\n');
  const r2 = run(bad);
  assert.equal(r2.status, 1, '外れがあれば 1');
  const want = [
    'README.md', 'scripts/ の下に tests/ のほかのフォルダがある', 'assets/ の下に guide/ と 手順の進め方/ のほかのフォルダがある', 'assets/guide/ に、構成.md と 認定.json のほかのファイルかフォルダがある',
    '.gitignore がない', '「違う章」が', '章の種類が「判定の基準」か「雛形」でない', '.md でないファイル', '行の数が 100 より少ない(11 行)', '使う step が「すべて」の行がある',
    'のどれでもない(便利だから)', 'どの step からも読まれていない', '表に、このファイルの行がない', 'assets/ のファイルを読ませている',
  ];
  for (const w of want) assert.ok(r2.stdout.includes(w), `外れ「${w}」を出す: ${r2.stdout}`);
  assert.equal(rows(r2).length, 15, `外れは 15 行(assets を読ませる文は 2 行): ${r2.stdout}`);

  // リファレンスの章と主題の名前、リンク、表の列と値
  const bad2 = skill(base, 'bad2', `${common}\n| \`references/全スキル共通の決まり.md\` | 1. ツールの呼び方 | 全スキル共通の決まり | 全スキル共通の決まり | x | 3-1 |\n| \`references/メモ.md\` | 目次 | 図表 | 委任の指示文 | x | 3-1 |`,
    { 'references/メモ.md': '## 目次\n\n[戻る](../README.md)\n' }, '[説明](README.md) を読む。\n');
  const r5 = run(bad2);
  for (const w of ['「なし(ファイル全体)」とした 1 行だけでない', '列「章の種類」の値「図表」', '主題の名前「メモ」', '「## 目次」が、題名の次の章でない', '「## 」の章がない', 'リンクの先「../README.md」が ../SKILL.md でない', 'リンクの先「README.md」が', '章の種類が「委任の指示文」でない行がある']) assert.ok(r5.stdout.includes(w), `外れ「${w}」を出す: ${r5.stdout}`);
  assert.equal(rows(r5).length, 8, `外れは 8 行: ${r5.stdout}`);
  // 全スキル共通の決まり.md のほかのリファレンスは、列「章」に「なし(ファイル全体)」を持てない。
  const r7 = run(skill(base, 'whole-other', `${common}\n| \`references/基準.md\` | なし(ファイル全体) | 判定の基準 | 判断の基準と結果の形 | 基準 | 3-2 |`, { 'references/基準.md': '# 基準\n\n## 判定の基準\n' }));
  assert.ok(r7.stdout.includes('全スキル共通の決まり.md の行だけが持つ'), `ほかのリファレンスの「なし(ファイル全体)」は外れ: ${r7.stdout}`);
  assert.equal(rows(r7).length, 1, `外れは 1 行: ${r7.stdout}`);

  // 目次: 100 行を超える references/ と assets/ の .md は、題名の次に、「## 」の見出しをすべて順に並べた「## 目次」を持つ。100 行以下は任意。
  const toc = (name, files) => run(skill(base, name, common, files));
  const rT1 = toc('toc-missing', { 'assets/合格の条件.md': many(100, '# 合格の条件\n\n## phase 1\n\n') });
  assert.ok(rT1.stdout.includes('「## 目次」の章がない'), `100 行を超える assets の .md の目次の抜けは外れ: ${rT1.stdout}`);
  const rT2 = toc('toc-order', { 'assets/合格の条件.md': many(100, '# 合格の条件\n\n## 目次\n\n- phase 2\n- phase 1\n\n## phase 1\n\n## phase 2\n\n') });
  assert.ok(rT2.stdout.includes('目次の行が、見出しの文の並びと合わない'), `見出しの順と違う目次は外れ: ${rT2.stdout}`);
  assert.equal(toc('toc-all', { 'assets/合格の条件.md': many(100, '# 合格の条件\n\n## 目次\n\n- phase 1\n- 細目\n- phase 2\n\n全文を読む。\n\n## phase 1\n\n### 細目\n\n## phase 2\n\n') }).status, 0, 'すべての見出しを順に持ち、一覧のあとに文を持つ目次は 0');
  assert.equal(toc('toc-deep', { 'assets/合格の条件.md': many(100, '# 合格の条件\n\n## 目次\n\n- phase 1\n- phase 2\n\n## phase 1\n\n### 細目\n\n## phase 2\n\n') }).status, 0, '「### 」の見出しを省き、「## 」の見出しをすべて順に持つ目次は 0');
  const rT3 = toc('toc-lack', { 'assets/合格の条件.md': many(100, '# 合格の条件\n\n## 目次\n\n- phase 1\n- 細目\n\n## phase 1\n\n### 細目\n\n## phase 2\n\n') });
  assert.ok(rT3.stdout.includes('目次に「phase 2」がない'), `「## 」の見出しを省いた目次は外れ: ${rT3.stdout}`);
  const rT4 = toc('toc-skip', { 'assets/合格の条件.md': many(100, '# 合格の条件\n\n## 目次\n\n- phase 1\n- 細目\n\n## phase 1\n\n## phase 2\n\n### 細目\n\n') });
  assert.ok(rT4.stdout.includes('目次に「phase 2」がない'), `「### 」の見出しの前の「## 」の見出しを飛ばした目次は外れ: ${rT4.stdout}`);
  assert.equal(toc('toc-short', { 'assets/合格の条件.md': '# 合格の条件\n\n## phase 1\n\n- 条件。\n' }).status, 0, '100 行以下の目次は任意');

  // assets/guide/構成.md と assets/手順の進め方/ を持つ形。使用するリファレンスの表と見本を作るコマンドは、構成.md に置いてよい。
  const layout = `# guide.html の元のデータ\n\n## 目次\n\n- 見本を作るコマンド\n- 使用するリファレンス\n\n## 見本を作るコマンド\n\n見本を作るコマンド: \`node scripts/make-sample.mjs "<見本のフォルダ>"\`\n\n## 使用するリファレンス\n\n| パス | 章 | 章の種類 | 外に出す理由 | 内容 | 使う step |\n|---|---|---|---|---|---|\n${common}\n`;
  const moved = skill(base, 'moved', '', { 'assets/guide/構成.md': layout, 'assets/手順の進め方/流れ.md': '# 手順の進め方\n\n## 目次\n\n- step 2-2 書く [固定]\n\n### step 2-2 書く [固定]\n', 'assets/手順の進め方/結果の表示.md': '# 表示\n\n## 結果の表示\n' }, '', '| 報告書 | ファイル | `<出力先>/報告書.md` | いいえ |\n');
  fs.writeFileSync(moved, fs.readFileSync(moved, 'utf8').replace(/\n## 使用するリファレンス\n[\s\S]*?\n\n## phase/, '\n## phase'));
  const rM = run(moved);
  assert.equal(rM.status, 0, `表と見本を作るコマンドを構成.md に移した形は 0: ${rM.stdout}`);
  const both = skill(base, 'both', common, { 'assets/guide/構成.md': layout });
  const rB = run(both);
  assert.ok(rB.stdout.includes('SKILL.md と assets/guide/構成.md の両方にある'), `表が両方にあれば外れ: ${rB.stdout}`);
  const rN = run(skill(base, 'flow-not-md', common, { 'assets/手順の進め方/x.json': '{}\n' }));
  assert.ok(rN.stdout.includes('assets/手順の進め方/ に、.md でないファイルかフォルダがある'), `手順の進め方/ の .md でないファイルは外れ: ${rN.stdout}`);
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

  const chat = '| 仕分けの結果 | チャットへの表示(成果物の表示) | 見出し「仕分けの結果」 | いいえ |\n';
  const lost = run(skill(base, 'chat-no-sample', common, { 'samples/一覧.txt': '{}\n' }, '', chat));
  assert.equal(lost.status, 1, '必ず出すチャットの成果物の見本がなければ 1');
  assert.ok(lost.stdout.includes('最終出力「仕分けの結果」の見本が samples/ にない'), lost.stdout);
  assert.equal(run(skill(base, 'chat-sample', common, { 'samples/仕分けの結果.txt': '**仕分けの結果**\n' }, '', chat)).status, 0, '名前の合うチャットの見本があれば 0');
  assert.equal(run(skill(base, 'chat-optional', common, {}, '', chat.replace('いいえ', 'はい'))).status, 0, '0 件でもよいチャットの行は、見本がなくても 0');

  assert.equal(run(skill(base, 'data-files', common, { 'references/結果.schema.json': '{}\n', 'references/結果.つながり.json': '{}\n' })).status, 0, '<形の名前>.schema.json と <形の名前>.つながり.json は、リファレンスの表に行がなくても 0'); assert.equal(run(skill(base, 'other-json', common, { 'references/結果.json': '{}\n' })).status, 1, '.schema.json でも .つながり.json でもない .json が references/ にあるときは 1'); assert.equal(run(skill(base, 'old-links-name', common, { 'references/結果.schema.json': '{}\n', 'references/つながりの一覧.json': '{}\n' })).status, 1, '名前が .つながり.json で終わらない「つながりの一覧.json」は、references/ の外れとして 1'); assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'none', 'SKILL.md')).status, 2, 'SKILL.md がないときは 2');
  console.log('test-check-folder-and-references.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-folder-and-references.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
