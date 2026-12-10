#!/usr/bin/env node
// 目的: check-fixed-phases.mjs が、先頭と最後の固定の phase が雛形と合う SKILL.md で 0 を、phase の名前、step の見出し、固定の手順の文の外れで 1 を、引数の誤りと雛形がないときに 2 を返すかを確かめる。
// 引数: なし
// 読むもの: このスキルの scripts/check-fixed-phases.mjs(一時フォルダに写して使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空の雛形と SKILL.md を置き、終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-fixed-phases.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-fixed-phases-'));
// スクリプトは、自分のスキルのフォルダの 2 つ上の rules/ から雛形を読むので、その形の木を作る。
const root = path.join(tmp, '.claude');
const script = path.join(root, 'skills', 'checking-skill-with-template', 'scripts', 'check-fixed-phases.mjs');
fs.mkdirSync(path.dirname(script), { recursive: true });
fs.copyFileSync(src, script);
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const rows = (r) => r.stdout.trim().split('\n').filter(Boolean);
const P1 = [
  '## phase 1 全スキル共通の決まりの読み込みと前提ツールの準備', '', '- phase の入力: なし', '- phase の出力: なし', '- 合格の条件:', '  - 決まりが読み込まれている。', '',
  '### step 1-1 決まりを読む', '', '#### 手順', '', '`references/決まり.md` を読む。', '', '読めないときは、中止する。', '理由: <SKILL.md があるフォルダ>/references/決まり.md を読めない。', '',
  '#### ── step 1-1 の情報 ──', '', '- 種別: 固定の手順', '',
  '【前提ツールがあるときだけ】', '### step 1-2 ツールを探す', '', '#### 手順', '', '【スキルごとのツールがあるときだけ】', 'ツールのフォルダを決める。', '', '#### ── step 1-2 の情報 ──', '', '- 種別: 固定の手順', '',
];
const LAST = [
  '## phase <最後の phase の番号> 最終出力の確認とユーザーへの完了の報告', '', '- phase の入力: なし', '- phase の出力: なし', '- 合格の条件:', '  - 決まりが読み込まれている。', '',
  '### step <最後の phase の番号>-1 最終出力を確かめる', '', '#### 手順', '', '章「5」を行う。', '', '#### ── step <最後の phase の番号>-1 の情報 ──', '', '- 種別: 固定の手順', '',
];
const tpl = ['# 雛形', '', '## 雛形の本文', '', '````markdown', ...P1, '## phase 2 <名前>', '', ...LAST, '````', ''].join('\n');
fs.mkdirSync(path.join(root, 'rules', 'skill-writing', 'skill-template'), { recursive: true });
fs.writeFileSync(path.join(root, 'rules', 'skill-writing', 'skill-template', 'skill-template.md'), tpl);

const fill = (lines) => lines.filter((l) => !l.startsWith('【')).map((l) => l.replace(/<最後の phase の番号>/g, '3'));
const skill = (tools, body) => ['# 架空', '', '## 前提ツール', '', tools ? '| ツール |\n|---|\n| node |' : 'なし', '', ...body].join('\n') + '\n';
const withTools = [...fill(P1),'## phase 2 入力の確定', '', '- phase の入力: なし', '- phase の出力: なし', '- 合格の条件:', '  - 決まりが読み込まれている。', '', '### step 2-1 依頼を読み取る', '', '#### 手順', '', '読み取る。', '', 'リファレンス `references/全スキル共通の決まり.md` の「2. チャットへの表示の書式」の章にある、作業の開始をユーザーに伝える宣言を出したら終わる。', '', '#### ── step 2-1 の情報 ──', '', '- 種別: 固定の手順', '', ...fill(LAST)];
const put = (name, text) => { const p = path.join(tmp, name, 'SKILL.md'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
try {
  const r0 = run(put('ok', skill(true, withTools)));
  assert.equal(r0.status, 0, `雛形と合えば 0: ${r0.stdout}`);
  // 前提ツールがないスキルは、phase 1 の名前が変わり、step 1-1 だけを持つ。
  const noTools = withTools.join('\n').replace('の読み込みと前提ツールの準備', 'の読み込み').replace(/### step 1-2 [\s\S]*?(?=## phase 2)/, '').split('\n');
  const r1 = run(put('no-tools', skill(false, noTools)));
  assert.equal(r1.status, 0, `前提ツールがないスキルの形も 0: ${r1.stdout}`);

  const cases = [
    ['name', withTools.join('\n').replace('## phase 3 最終出力の確認とユーザーへの完了の報告', '## phase 3 最後の確かめ'), '「## phase 3 最後の確かめ」がある'],
    ['heading', withTools.join('\n').replace('### step 1-1 決まりを読む', '### step 1-1 決まりを読み込む'), '「### step 1-1 決まりを読み込む」がある'],
    ['text', withTools.join('\n').replace('章「5」を行う。', '章「5」を読む。'), 'step 3-1 の手順の「章「5」を読む。」が雛形の行と違う'],
    ['tools-mismatch', withTools.join('\n'), '前提ツールがないスキルの phase 1 は step 1-1 だけ'],
  ];
  for (const [name, text, want] of cases) {
    const r = run(put(name, skill(name === 'tools-mismatch' ? false : true, text.split('\n'))));
    assert.equal(r.status, 1, `${name} は 1`);
    assert.ok(r.stdout.includes(want), `${name} は「${want}」を出す: ${r.stdout}`);
  }
  const more = [
    ['fields', withTools.join('\n').replace('## phase 2 入力の確定\n\n- phase の入力: なし\n', '## phase 2 入力の確定\n\n'), '「- phase の入力:」「- phase の出力:」「- 合格の条件:」'],
    ['read-name', withTools.join('\n').replace('### step 2-1 依頼を読み取る', '### step 2-1 依頼を読む'), '「### step 2-1 依頼を読む」がある'],
    ['ask-place', withTools.join('\n').replace('## phase 3 ', '### step 2-3 依頼から読み取れなかった開始時の入力をユーザーに聞く\n\n#### 手順\n\n聞く。\n\n#### ── step 2-3 の情報 ──\n\n- 種別: 固定の手順\n\n## phase 3 '), '「### step 2-3 依頼から読み取れなかった'],
  ];
  for (const [name, text, want] of more) {
    const r = run(put(name, skill(true, text.split('\n'))));
    assert.ok(r.stdout.includes(want), `${name} は「${want}」を出す: ${r.stdout}`);
  }
  // 【】の行を持つ step 1-2 の手順は、スキルごとに変わるので比べない。
  const r2 = run(put('free-1-2', skill(true, withTools.join('\n').replace('ツールのフォルダを決める。', '別の文。').split('\n'))));
  assert.equal(rows(r2).length, 0, `【】の行を持つ手順は比べない: ${r2.stdout}`);

  assert.equal(run().status, 2, '引数がないときは 2');
  fs.rmSync(path.join(root, 'rules'), { recursive: true });
  assert.equal(run(path.join(tmp, 'ok', 'SKILL.md')).status, 2, '雛形がないときは 2');
  console.log('test-check-fixed-phases.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-fixed-phases.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
