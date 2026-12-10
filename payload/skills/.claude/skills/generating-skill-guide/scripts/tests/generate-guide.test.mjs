#!/usr/bin/env node
// 目的: generate-guide.mjs が、同じ入力から 1 字も違わない guide.html を作り、章と終了コードが決まりどおりかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixtureSkill } from '../make-sample.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'generate-guide.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'generate-guide-test-'));
const run = (args, opts = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', ...opts });
let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log(`OK ${name}`); } catch (e) { failed++; console.log(`NG ${name}: ${e.message}`); }
};

try {
  const skill = writeFixtureSkill(path.join(tmp, 'a', 'summarizing-logs'));

  test('同じ入力から、作業フォルダと TMPDIR を変えても 1 字も違わない', () => {
    const t2 = path.join(tmp, 'other-tmp');
    fs.mkdirSync(t2);
    assert.equal(run([skill, path.join(tmp, 'g1.html')]).status, 0);
    assert.equal(run([skill, path.join(tmp, 'g2.html')], { cwd: tmp, env: { ...process.env, TMPDIR: t2 } }).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, 'g1.html'), 'utf8'), fs.readFileSync(path.join(tmp, 'g2.html'), 'utf8'));
  });

  test('見本を作るコマンドがないときは、skill構成のマインドマップ、skillスクリプトの一覧、skillを使う前に、断片の章を持ち、skill出力の見本を持たない', () => {
    const html = fs.readFileSync(path.join(tmp, 'g1.html'), 'utf8');
    for (const t of ['skill構成のマインドマップ', 'skillスクリプトの一覧', 'skillを使う前に', '用語']) assert.ok(html.includes(`<h2>${t}</h2>`), t);
    assert.ok(!html.includes('<h2>skill出力の見本</h2>'));
    assert.ok(html.includes('step 3-1 で中止: &lt;ログファイルのパス&gt; を読めない。'));
    assert.ok(html.includes('step 3-3 で選択肢を出して止まる'));
    assert.ok(html.includes('step 2-2 で質問して止まる'));
    assert.ok(!html.includes('Bash(node:*)'), 'node 全体を通す形を出さない');
    assert.ok(html.includes('<code>Bash(node "&lt;SKILL.md があるフォルダ&gt;/scripts/count-log-levels.mjs":*)</code>'), 'step が実行するスクリプトごとに、SKILL.md のコマンドと同じ二重引用符の形を出す');
    assert.ok(!html.includes('scripts/tests/count-log-levels.test.mjs:*'), 'テストは権限に入れない');
    assert.ok(!html.includes('`'), 'SKILL.md のバッククォートを出さない');
    assert.ok(html.includes('数えた結果(中間成果物): &lt;一時フォルダ&gt;/数えた結果.json'), '表の値から記号を除いて出す');
    assert.ok(html.includes('ログファイル(読むだけ)'));
    assert.ok(html.includes('ログファイルから ERROR と WARN を含む行を数える。'));
    assert.ok(!html.includes(tmp), '一時フォルダのパスを持たない');
  });

  test('見本を作るコマンドがあるときは、skill出力の見本の章に書かれたファイルを持ち、一時フォルダのパスを持たない', () => {
    const s2 = writeFixtureSkill(path.join(tmp, 'b', 'summarizing-logs'), {
      'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/要約.txt\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/要約.txt", "エラー 2 件 <b>\\n場所 " + process.argv[2] + "\\n");\n',
    });
    fs.appendFileSync(path.join(s2, 'SKILL.md'), '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    const r = run([s2, path.join(tmp, 'g3.html')]);
    assert.equal(r.status, 0, r.stderr);
    const html = fs.readFileSync(path.join(tmp, 'g3.html'), 'utf8');
    assert.ok(html.includes('<h2>skill出力の見本</h2>'));
    assert.ok(html.includes('エラー 2 件 &lt;b&gt;'));
    assert.ok(html.includes('場所 &lt;見本のフォルダ&gt;'));
    assert.ok(!html.includes(os.tmpdir()) && !html.includes(tmp));
  });

  test('見本を作るコマンドが node scripts/ で始まらないときは 2', () => {
    const s3 = writeFixtureSkill(path.join(tmp, 'c', 'summarizing-logs'));
    fs.appendFileSync(path.join(s3, 'SKILL.md'), '\n見本を作るコマンド: `sh make.sh "<見本のフォルダ>"`\n');
    assert.equal(run([s3, path.join(tmp, 'g4.html')]).status, 2);
  });

  test('--check は、ないときと違うときに 1、同じときに 0 を返す', () => {
    assert.equal(run(['--check', skill]).status, 1);
    assert.equal(run([skill, path.join(skill, 'guide.html')]).status, 0);
    assert.equal(run(['--check', skill]).status, 0);
    fs.appendFileSync(path.join(skill, 'guide.html'), '<!-- 手で足した -->\n');
    assert.equal(run(['--check', skill]).status, 1);
  });

  test('guide.html 自身は、skill構成のマインドマップのファイルの枠に入らない', () => {
    assert.equal(run([skill, path.join(skill, 'guide.html')]).status, 0);
    assert.equal(run(['--check', skill]).status, 0);
  });

  test('対象のスキルのフォルダを相対パスで渡しても、見本を作るコマンドを流せて、絶対パスと同じ中身になる', () => {
    const s4 = writeFixtureSkill(path.join(tmp, 'd', 'summarizing-logs'), {
      'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/要約.txt\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/要約.txt", "見本\\n");\n',
    });
    fs.appendFileSync(path.join(s4, 'SKILL.md'), '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    const r = run([path.join('d', 'summarizing-logs'), path.join(tmp, 'g5.html')], { cwd: tmp });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(run([s4, path.join(tmp, 'g6.html')]).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, 'g5.html'), 'utf8'), fs.readFileSync(path.join(tmp, 'g6.html'), 'utf8'));
  });

  test('直下の tests/ とライセンスのファイルを置いても、guide.html は変わらない', () => {
    const s5 = writeFixtureSkill(path.join(tmp, 'e', 'summarizing-logs'));
    assert.equal(run([s5, path.join(s5, 'guide.html')]).status, 0);
    writeFixtureSkill(s5, { 'tests/テスト計画書.md': '# テスト計画書\n', 'LICENSE': 'MIT\n' });
    assert.equal(run(['--check', s5]).status, 0);
  });

  test('引数の誤りと SKILL.md がないときは 2', () => {
    assert.equal(run([]).status, 2);
    assert.equal(run([path.join(tmp, 'none'), path.join(tmp, 'x.html')]).status, 2);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
