#!/usr/bin/env node
// 目的: site.mjs の build が、変換の下書きのフォルダに決めたファイルを書き、失敗の原因ごとに決めた終了コードと 2 行の文を出し、取得先を必ず消すかを、偽の git と偽の hugo で確かめる。assets/ の設定ファイルの型が、共通の CSS と、明るい表示と暗い表示の切り替えの JS の写しを、始まりと終わりのコメントの間に持ち、決めた字下げと末尾の改行を持つかも確かめる
// 引数: なし
// 読むもの: assets/ の hugo.toml、theme-sekkei.css、start.html、custom-header.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格(Windows では、偽のコマンドを置けないので、コマンドを使わない確かめだけを行う)。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { settingText } from '../site.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'site.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-site-'));
const fake = (file, body) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
};
const assets = path.join(here, '..', '..', 'assets');
const read = (name) => fs.readFileSync(path.join(assets, name), 'utf8');
try {
  const header = read('custom-header.html').replace(/\n$/, ''); // 末尾の改行 1 つは、下で全部の型についてまとめて確かめる
  // 印の行と <script> の並びを、ファイルの先頭から末尾までで確かめる。
  assert.match(header, /^<script>\/\* skill-output-theme\.js ここから \*\/\n[\s\S]*localStorage\.getItem\('so-theme'\)[\s\S]*\n\/\* skill-output-theme\.js ここまで \*\/<\/script>$/, '切り替えの JS を、印の間に、<script> で囲んで持つ');
  // CSS では @import が先頭にないと効かないので、テーマの読み込みを 1 行目、共通の CSS の写しをその後ろとする。
  assert.match(read('theme-sekkei.css'), /^@import "theme-relearn-light\.css";\n\n\/\* skill-output\.css ここから \*\/\n[\s\S]+\n\/\* skill-output\.css ここまで \*\/\n/, '共通の CSS を印の間に持つ');
  assert.equal(read('start.html'), '{{- partial "topbar/button/toc.html" (dict\n\t"page" .\n)}}\n', '目次ボタンの部品の 2 行目だけがタブ 1 つ');
  assert.equal(read('hugo.toml').split('<題名>').length, 2, '題名の欄が 1 つある');
  // 末尾の改行が 2 つ以上あるか、1 つもない型を見つける。
  for (const name of ['hugo.toml', 'theme-sekkei.css', 'start.html', 'custom-header.html']) assert.match(read(name), /[^\n]\n$/, `${name} の末尾の改行は 1 つ`);
  // 文字の太さは、共通の CSS の変数で書く。
  assert.doesNotMatch(read('theme-sekkei.css').split('/* skill-output.css ここまで */')[1], /weight: \d/);

  // 題名の「$&」が置き換えの記号にならず、「\」と「"」が TOML の形になる。
  assert.ok(settingText('hugo.toml', 'a "b" \\c $& d').includes('\ntitle = "a \\"b\\" \\\\c $& d"\n'));

  if (process.platform !== 'win32') {
    const md = path.join(tmp, 'flow.md');
    const text = '# 流れ\r\n\n```mermaid\nflowchart LR\n  A --> B\n```';
    fs.writeFileSync(md, text);
    const bin = path.join(tmp, 'bin');
    const tools = path.join(tmp, 'tools');
    const hugo = path.join(tools, 'node_modules', 'hugo-extended', 'bin', 'hugo');
    const cli = path.join(tools, 'node_modules', 'hugo-extended', 'dist', 'cli.mjs');
    // 本物の cli.mjs と同じく、本体に引数を渡し、終了コードを返す。
    fake(cli, `import {spawnSync} from 'node:child_process';const r=spawnSync(${JSON.stringify(hugo)},process.argv.slice(2),{stdio:'inherit'});if(r.error){console.error('Failed to spawn Hugo binary:',r.error.message);process.exit(1)}process.exit(r.status??0)`);
    const work = path.join(tmp, 'work');
    fs.mkdirSync(work);
    const gitOk = `const fs=require('fs'),p=require('path');const a=process.argv.slice(2),d=a.at(-1);fs.writeFileSync(${JSON.stringify(path.join(tmp, 'git-args.json'))},JSON.stringify(a.slice(0,-1)));for(const f of ['.git/HEAD','.claude/x','CLAUDE.md','docs/CLAUDE.md','docs/.git/keep','theme.toml','layouts/a.html']){fs.mkdirSync(p.dirname(p.join(d,f)),{recursive:true});fs.writeFileSync(p.join(d,f),f)}`;
    const hugoOk = "const fs=require('fs');const a=process.argv.slice(2);if(a[0]!=='--source'||a[2]!=='--cleanDestinationDir')process.exit(9);console.error('WARN 非推奨');fs.mkdirSync(a[1]+'/public');fs.writeFileSync(a[1]+'/public/index.html','<p>x</p>')";
    let n = 0;
    // 組ごとに新しい出力先を使い、1 つの組の失敗が次の組に残らないようにする。
    const run = ({ git = gitOk, body = hugoOk, out = path.join(tmp, `out-${n++}`), from = md, file = script, title = '流れ' } = {}) => {
      fake(path.join(bin, 'git'), git);
      if (body === null) fs.rmSync(hugo, { force: true });
      else fake(hugo, body);
      const r = spawnSync(process.execPath, [file, 'build', from, out, title, tools], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, TMPDIR: work } });
      assert.deepEqual(fs.readdirSync(work), [], '取得先が一時フォルダに残らない');
      return { ...r, out };
    };
    const stops = (r, code, reason, next) => {
      assert.equal(r.status, code, r.stderr);
      assert.ok(r.stderr.includes(`理由: ${reason}`), r.stderr);
      assert.ok(r.stderr.includes(`ユーザーが次にすること: ${next}`), r.stderr);
    };

    const ok = run();
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'git-args.json'), 'utf8')), ['-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', '9.1.0', 'https://github.com/McShelby/hugo-theme-relearn.git']);
    assert.equal(fs.readFileSync(path.join(ok.out, 'content', '_index.md'), 'utf8'), text, 'md を 1 字も変えずに写す');
    assert.equal(fs.statSync(path.join(ok.out, 'layouts/partials/menu-footer.html')).size, 0);
    assert.equal(fs.statSync(path.join(ok.out, 'layouts/partials/heading.html')).size, 0);
    // 並べ替えは、フォルダを読む順が OS で変わるのをそろえるため。
    assert.deepEqual(fs.readdirSync(path.join(ok.out, 'themes/hugo-theme-relearn'), { recursive: true }).sort(), ['docs', 'docs/.git', 'docs/.git/keep', 'layouts', 'layouts/a.html', 'theme.toml'], '直下の .git と .claude と、すべての CLAUDE.md を除く');

    const untitled = run({ title: '' });
    assert.equal(untitled.status, 0, untitled.stderr);
    assert.ok(fs.readFileSync(path.join(untitled.out, 'hugo.toml'), 'utf8').includes('\ntitle = ""\n'), '空の題名でも作る');

    stops(run({ out: ok.out }), 5, `${ok.out} がすでにある。`, '別のフォルダを指定してから');
    const empty = path.join(tmp, 'empty');
    fs.mkdirSync(empty);
    stops(run({ out: empty }), 5, `${empty} がすでにある。`, '別のフォルダを指定してから');
    assert.deepEqual(fs.readdirSync(empty), [], 'すでにあるフォルダには書かない');
    stops(run({ out: path.join(md, 'x') }), 6, `${path.join(md, 'x')} を作れなかった。`, 'フォルダの権限を確かめてから');
    const noGit = run({ git: "console.error('fatal: つながらない');process.exit(128)" });
    stops(noGit, 7, 'Relearn の取得か展開が失敗した。', 'github.com に接続できるかを確かめてから');
    assert.ok(noGit.stderr.includes('fatal: つながらない'), 'git の失敗の文も出す');
    assert.ok(!fs.existsSync(path.join(noGit.out, 'hugo.toml')), '取得に失敗したら、設定ファイルを書かない');
    stops(run({ git: gitOk.concat(";fs.rmSync(p.join(d,'theme.toml'));fs.symlinkSync('none',p.join(d,'theme.toml'))") }), 7, 'Relearn の取得か展開が失敗した。', 'github.com に接続できるかを確かめてから');
    const outBad = path.join(tmp, 'out-bad');
    stops(run({ out: outBad, git: `${gitOk};fs.mkdirSync(${JSON.stringify(path.join(outBad, 'hugo.toml'))})` }), 8, `${path.join(outBad, 'hugo.toml')} を書けない。`, 'フォルダの権限を確かめてから');
    stops(run({ from: path.join(tmp, 'none.md') }), 9, 'md のコピーが失敗した。', `${path.join(tmp, 'none.md')} を読めるかと`);
    stops(run({ body: "console.error('ERROR 1 つ目');console.log('ERROR 2 つ目');process.exit(1)" }), 10, 'HTML の生成が失敗した。ERROR 2 つ目、ERROR 1 つ目。', 'md 側を直してから');
    stops(run({ body: 'process.exit(1)' }), 10, 'HTML の生成が失敗した。hugo の終了コードが 0 でなかった。', 'md 側を直してから');
    // hugo-extended のファイルがないときは、入れてよいかを聞く step へ進む 127 で終わり、入れたあとに同じ出力先で実行し直せる。
    for (const missing of [hugo, cli]) {
      const kept = fs.readFileSync(missing);
      const out = path.join(tmp, `out-missing-${path.basename(missing)}`);
      if (missing === cli) fs.rmSync(cli);
      const none = run({ out, body: missing === hugo ? null : hugoOk });
      assert.equal(none.status, 127, none.stderr);
      assert.ok(none.stderr.includes(`ない物: hugo-extended(${missing} がない)`), none.stderr);
      assert.ok(none.stderr.includes('step 1-3 で入れてよいかを 1 回だけ聞き'), none.stderr);
      assert.ok(!fs.existsSync(out), '変換の下書きのフォルダを作らない');
      fs.writeFileSync(missing, kept, { mode: 0o755 });
      const again = run({ out });
      assert.equal(again.status, 0, again.stderr);
    }
    stops(run({ body: "console.error('Failed to spawn Hugo binary: spawn EACCES');process.exit(1)" }), 10, 'HTML の生成が失敗した。hugo を実行できない(Failed to spawn', `${tools} を消してから`);
    stops(run({ body: '' }), 11, 'HTML の生成が失敗した。public/index.html が作られなかった。', 'md 側を直してから');

    // シンボリックリンクを通ったパスで実行しても、何もせずに終わらない。
    fs.symlinkSync(path.dirname(script), path.join(tmp, 'link'));
    assert.equal(run({ file: path.join(tmp, 'link', 'site.mjs'), out: ok.out }).status, 5, 'リンク越しでも動く');
  }
  const none = spawnSync(process.execPath, [script, 'build', 'a.md'], { encoding: 'utf8' });
  assert.equal(none.status, 2);
  assert.ok(none.stderr.includes('理由: 引数の数か形が違う。'));
  console.log('build-site.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
