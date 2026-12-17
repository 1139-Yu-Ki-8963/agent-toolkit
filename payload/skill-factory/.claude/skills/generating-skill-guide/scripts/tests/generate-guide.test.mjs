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
import { findSampleCommand } from '../generate-guide.mjs';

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
    // 止まる所は、step、止まり方、理由、使う人がすることの 4 列の表に出す。
    assert.ok(html.includes('<td>3-1</td><td>中止</td><td>&lt;ログファイルのパス&gt; を読めない。</td>'));
    assert.ok(html.includes('<td>3-3</td><td>選択</td>'));
    assert.ok(html.includes('<td>2-2</td><td>質問</td>'));
    assert.ok(html.includes('<p class="lead">このスキルの目的: ログファイルのエラーと警告をまとめ、何がどれだけ起きているかを一目で分かるようにする。'), '章の頭にスキルの目的を出す');
    assert.ok(html.includes('この章は、このスキルを初めて動かす前に、使う人がすることを 4 つにまとめる。'), '章の目的の文を持つ');
    // 行の数はスキルの手順で変わるので、数の部分を数字の並びとして比べる。
    assert.ok(/<details><summary>追加する [0-9]+ 行を開く<\/summary>/.test(html), '権限の行は開いて見る形にする');
    assert.ok(html.includes('document.querySelector("main").scrollTop=0'), '目次で章を切り替えたら一番上から出す');
    assert.ok(!html.includes('Bash(node:*)'), 'node 全体を通す形を出さない');
    assert.ok(html.includes('"Bash(node \\"&lt;SKILL.md があるフォルダ&gt;/scripts/count-log-levels.mjs\\":*)"'), 'step が実行するスクリプトごとに、SKILL.md のコマンドと同じ二重引用符の形を、設定に写せる行で出す');
    assert.ok(!html.includes('scripts/tests/count-log-levels.test.mjs:*'), 'テストは権限に入れない');
    assert.ok(!html.includes('`'), 'SKILL.md のバッククォートを出さない');
    assert.ok(html.includes('<td>書いて消す</td><td>数えた結果</td><td><code>&lt;一時フォルダ&gt;/数えた結果.json</code></td>'), '表の値から記号を除いて出す');
    assert.ok(html.includes('<td>読むだけ</td><td>ログファイル</td>'));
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
    // 見本の中身は、モーダルで開くための JSON に、< を \u003c にして持つ。
    const data = JSON.parse(html.match(/<script type="application\/json" id="smpdata">(.*?)<\/script>/)[1]);
    assert.deepEqual(data.map((x) => x.rel), ['要約.txt']);
    assert.ok(data[0].text.includes('エラー 2 件 <b>'));
    assert.ok(data[0].text.includes('場所 <見本のフォルダ>'));
    assert.ok(html.includes('見本は 1 個ある(テキスト 1)'), '見本の数と種類を先に出す');
    assert.ok(html.includes('<button type="button" class="smp" data-i="0">'), '見本はカードで並べる');
    assert.ok(html.includes('<div id="modal" hidden>'), '見本はモーダルで開く');
    assert.ok(!html.includes(os.tmpdir()) && !html.includes(tmp));
  });

  // 見本の表示の部品(assets/sample-viewer.css と .js)は、見本の章を持つ guide.html にだけ、1 つずつ埋め込まれる。
  const assetsDir = path.join(here, '..', '..', 'assets');
  const viewerCss = fs.readFileSync(path.join(assetsDir, 'sample-viewer.css'), 'utf8').replace(/\r\n/g, '\n');
  const viewerJs = fs.readFileSync(path.join(assetsDir, 'sample-viewer.js'), 'utf8').replace(/\r\n/g, '\n');
  const count = (text, part) => text.split(part).length - 1;
  const sampleCmd = (name, body) => '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/' + name + '\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/' + name + '", ' + JSON.stringify(body) + ');\n';

  test('見本の章を持つ guide.html は、部品の CSS と JS を 1 つずつ持ち、見本を部品で出す', () => {
    const s = writeFixtureSkill(path.join(tmp, 'v1', 'summarizing-logs'), { 'scripts/sample.mjs': sampleCmd('要約.txt', 'エラー 2 件\n') });
    fs.appendFileSync(path.join(s, 'SKILL.md'), '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    assert.equal(run([s, path.join(tmp, 'v1.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'v1.html'), 'utf8');
    assert.equal(count(html, `<style>${viewerCss}</style>`), 1);
    assert.equal(count(html, `<script>${viewerJs}</script>`), 1);
    assert.ok(html.includes('SampleViewer.render(MB,'), 'モーダルの中身は部品が出す');
    assert.ok(!html.includes('document.createElement("pre")'), '今の pre の出し方を持たない');
  });

  test('見本の章を持たない guide.html は、部品を持たない', () => {
    const html = fs.readFileSync(path.join(tmp, 'g1.html'), 'utf8');
    assert.ok(!html.includes(viewerCss) && !html.includes(viewerJs));
    assert.ok(!html.includes('SampleViewer') && !html.includes('.sv-'));
    assert.equal(count(html, '<style>'), 1);
    assert.equal(count(html, '<script>'), 1);
  });

  test('チャットの見本(samples/<出力の名前>.txt)に種類 chat、フォルダと md と JSON と拡張子のない見本に決まった種類が渡る', () => {
    const s = writeFixtureSkill(path.join(tmp, 'v2', 'summarizing-logs'), {
      'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/ の下の 5 ファイル\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nconst d = process.argv[2];\nfs.writeFileSync(d + "/ログの要約.txt", "# ログの要約\\n");\nfs.writeFileSync(d + "/a.md", "# 題\\n");\nfs.writeFileSync(d + "/b.json", "{}\\n");\nfs.writeFileSync(d + "/c.html", "<p>x</p>\\n");\nfs.writeFileSync(d + "/メモ.txt", "文字\\n");\n',
    });
    fs.appendFileSync(path.join(s, 'SKILL.md'), '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    assert.equal(run([s, path.join(tmp, 'v2.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'v2.html'), 'utf8');
    const data = JSON.parse(html.match(/<script type="application\/json" id="smpdata">(.*?)<\/script>/)[1]);
    const kindOfRel = Object.fromEntries(data.map((x) => [x.rel, x.kind]));
    assert.equal(kindOfRel['ログの要約.txt'], 'chat');
    assert.equal(kindOfRel['a.md'], 'md');
    assert.equal(kindOfRel['b.json'], 'json');
    assert.equal(kindOfRel['c.html'], 'html');
    assert.ok(!('kind' in data.find((x) => x.rel === 'メモ.txt')), '決まらない見本は kind を渡さず、部品の detect に任せる');
  });

  test('出力の種類がフォルダの行と同じ名前の見本に、種類 folder が渡る', () => {
    const s = writeFixtureSkill(path.join(tmp, 'v3', 'summarizing-logs'), { 'scripts/sample.mjs': sampleCmd('木.txt', 'a/\\n') });
    const md = path.join(s, 'SKILL.md');
    fs.writeFileSync(md, fs.readFileSync(md, 'utf8').replace('| ユーザーへの完了の報告 | チャットへの表示', '| 木 | フォルダ | `out/木/` | いいえ |\n| ユーザーへの完了の報告 | チャットへの表示') + '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    assert.equal(run([s, path.join(tmp, 'v3.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'v3.html'), 'utf8');
    const data = JSON.parse(html.match(/<script type="application\/json" id="smpdata">(.*?)<\/script>/)[1]);
    assert.equal(data[0].kind, 'folder');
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
    fs.appendFileSync(path.join(skill, 'guide.html'), '<!-- 手で追加した -->\n');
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

  test('findSampleCommand は、行がないとき、正しい行、コードブロックの中だけの行を、決まりどおりに返す', () => {
    const front = '---\nname: x\ndescription: y\n---\n\n# 題\n\n';
    assert.deepEqual(findSampleCommand(front + '本文\n'), { ok: true, line: null, args: null });
    assert.deepEqual(findSampleCommand(front + '見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n'),
      { ok: true, line: 8, args: ['scripts/sample.mjs', '<見本のフォルダ>'] });
    assert.deepEqual(findSampleCommand(front + '```text\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n```\n'), { ok: true, line: null, args: null });
    assert.deepEqual(findSampleCommand(front + '```text\n見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"`\n```\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n'),
      { ok: true, line: 11, args: ['scripts/sample.mjs', '<見本のフォルダ>'] }, 'コードブロックの中の行は数えない');
    assert.deepEqual(findSampleCommand('見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\r\n'), { ok: true, line: 1, args: ['scripts/sample.mjs', '<見本のフォルダ>'] });
  });

  test('findSampleCommand は、決まりの形でない行に ok: false を返す', () => {
    const bad = {
      '2 行ある': '見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"`\n見本を作るコマンド: `node scripts/b.mjs "<見本のフォルダ>"`\n',
      '山かっこがバッククォートの外にある': '見本を作るコマンド: `node scripts/a.mjs` "<見本のフォルダ>"\n',
      '山かっこが 2 つある': '見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>" "<見本のフォルダ>"`\n',
      '山かっこがない': '見本を作るコマンド: `node scripts/a.mjs "out"`\n',
      '山かっこを二重引用符で囲まない': '見本を作るコマンド: `node scripts/a.mjs <見本のフォルダ>`\n',
      'node で始まらない': '見本を作るコマンド: `sh scripts/a.sh "<見本のフォルダ>"`\n',
      'scripts/ で始まらない': '見本を作るコマンド: `node tools/a.mjs "<見本のフォルダ>"`\n',
      'バッククォートがない': '見本を作るコマンド: node scripts/a.mjs "<見本のフォルダ>"\n',
      'バッククォートが 2 つある': '見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"` と `node scripts/b.mjs`\n',
    };
    for (const [name, text] of Object.entries(bad)) {
      const r = findSampleCommand(text);
      assert.equal(r.ok, false, name);
      assert.ok(typeof r.reason === 'string' && r.reason.length > 0, name);
    }
  });

  test('見本を作るコマンドの山かっこがバッククォートの外にあるときと、行が 2 つあるときは 2', () => {
    for (const [k, line] of [['f', '見本を作るコマンド: `node scripts/sample.mjs` "<見本のフォルダ>"\n'],
      ['g', '見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n']]) {
      const s = writeFixtureSkill(path.join(tmp, k, 'summarizing-logs'));
      fs.appendFileSync(path.join(s, 'SKILL.md'), `\n${line}`);
      assert.equal(run([s, path.join(tmp, `${k}.html`)]).status, 2, k);
    }
  });

  test('権限は、確かめのコマンドと手順の node のコマンドから作り、パッケージの名前と広い形を出さない', () => {
    const s = writeFixtureSkill(path.join(tmp, 'h', 'summarizing-logs'));
    const md = path.join(s, 'SKILL.md');
    const text = fs.readFileSync(md, 'utf8')
      .replace('## 前提ツール\n\nなし\n', [
        '## 前提ツール', '',
        '| ツール | 区分 | 版 | 有無を見るファイル | ツールの有無を確かめるコマンド | そのツールのコマンドを実行する step |',
        '|---|---|---|---|---|---|',
        '| node | 前提 | なし | なし | `node --version` | 3-2 |',
        '| git | 前提 | なし | なし | `git --version` | 3-2 |',
        '| sample-pkg | スキルごとのツール | 1.2.3 | `bin/sample` | `node -e "const f=\'<ツールのフォルダのパス>/node_modules/sample-pkg\';process.exit(require(\'fs\').existsSync(f+\'/bin/a\')||require(\'fs\').existsSync(f+\'/bin/b\')?0:1)"` | 3-2 |',
        '',
      ].join('\n'))
      .replace('ログファイルを読めないときは、中止する。', 'コマンドを実行するツールで `node -e "console.log(require(\'fs\').realpathSync(process.argv[1]))" "<ログファイルのパス>"` を実行する。\nコマンドを実行するツールで `node "<ツールのフォルダのパス>/node_modules/sample-pkg/bin/a" "<ログファイルのパス>"` を実行する。\nコマンドを実行するツールで `node -e "<コード>"` を実行する。\n`node` で始まる 1 行のコマンドで探す。\nログファイルを読めないときは、中止する。');
    fs.writeFileSync(md, text);
    assert.equal(run([s, path.join(tmp, 'h.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'h.html'), 'utf8');
    const part = html.slice(html.indexOf('<h3>2. 許すもの</h3>'), html.indexOf('<h3>3. スキルが触るファイル</h3>'));
    // 権限は、設定に写せる「"Bash(…)",」の行で出す。
    const pre = part.match(/<pre class="copy">([\s\S]*?)<\/pre>/)[1];
    // 行は JSON の文字列なので、HTML の記号を戻して JSON として読む。読めることが、settings.json に写せることになる。
    const un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const perms = pre.split(',\n').map((x) => JSON.parse(un(x)));
    assert.deepEqual(perms, [
      'Bash(node --version)',
      'Bash(git --version)',
      'Bash(node -e "const f=\'&lt;ツールのフォルダのパス&gt;/node_modules/sample-pkg\';process.exit(require(\'fs\').existsSync(f+\'/bin/a\')||require(\'fs\').existsSync(f+\'/bin/b\')?0:1)")',
      'Bash(node -e "console.log(require(\'fs\').realpathSync(process.argv[1]))":*)',
      'Bash(node "&lt;ツールのフォルダのパス&gt;/node_modules/sample-pkg/bin/a":*)',
      'Bash(node "&lt;SKILL.md があるフォルダ&gt;/scripts/count-log-levels.mjs":*)',
    ].map(un));
    assert.ok(part.includes('&lt;SKILL.md があるフォルダ&gt; は、'), '残した山かっこの置き換え方を書く');
    assert.ok(part.includes('&lt;ツールのフォルダのパス&gt; は、'), '残した山かっこの置き換え方を書く');
    assert.ok(!part.includes('Bash(sample-pkg'), 'パッケージの名前を出さない');
  });

  test('前方一致の形がほかの形を通すときは、通される側を出さない', () => {
    const s = writeFixtureSkill(path.join(tmp, 'i', 'summarizing-logs'));
    const md = path.join(s, 'SKILL.md');
    fs.writeFileSync(md, fs.readFileSync(md, 'utf8').replace('選択肢を提示するツールで提示し、回答を待つ。', 'コマンドを実行するツールで `node "<SKILL.md があるフォルダ>/scripts/count-log-levels.mjs" --check "<ログファイルのパス>"` を実行する。\n選択肢を提示するツールで提示し、回答を待つ。'));
    assert.equal(run([s, path.join(tmp, 'i.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'i.html'), 'utf8');
    assert.ok(html.includes('"Bash(node \\"&lt;SKILL.md があるフォルダ&gt;/scripts/count-log-levels.mjs\\":*)"'));
    assert.ok(!html.includes('count-log-levels.mjs" --check'));
  });

  test('閉じた二重引用符のあとに引用符のない山かっこが続くコマンドでも、二重引用符を閉じた権限の形にする', () => {
    const s = writeFixtureSkill(path.join(tmp, 'q', 'summarizing-logs'));
    const md = path.join(s, 'SKILL.md');
    fs.writeFileSync(md, fs.readFileSync(md, 'utf8').replace('選択肢を提示するツールで提示し、回答を待つ。', 'コマンドを実行するツールで `node "<SKILL.md があるフォルダ>/scripts/count-log-levels.mjs" <ログファイルのパス>` を実行する。\n選択肢を提示するツールで提示し、回答を待つ。'));
    assert.equal(run([s, path.join(tmp, 'q.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'q.html'), 'utf8');
    assert.ok(html.includes('"Bash(node \\"&lt;SKILL.md があるフォルダ&gt;/scripts/count-log-levels.mjs\\":*)"'));
    assert.ok(!html.includes('count-log-levels.mjs:*'), '閉じた二重引用符を外さない');
  });

  test('引数の誤りと SKILL.md がないときは 2', () => {
    assert.equal(run([]).status, 2);
    assert.equal(run([path.join(tmp, 'none'), path.join(tmp, 'x.html')]).status, 2);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
