#!/usr/bin/env node
// 目的: check-fixed-phases.mjs が、先頭と最後の固定の phase と合格の条件が雛形と合う SKILL.md で 0 を、phase の名前、step の見出し、固定の step の本文の文、phase の直後の合格の条件の行、assets/合格の条件.md の章と行、step 2-1 と 2-2 の見出し、[固定] の step 2-1 の「終了コード 0 →」の行がない外れ、宣言の位置の外れで 1 を、引数の誤りと雛形がないときに 2 を返すかを確かめる。
// 引数: なし
// 読むもの: このスキルの scripts/check-fixed-phases.mjs(一時フォルダに写して使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空の雛形と SKILL.md と assets/合格の条件.md を置き、終わる前に消す)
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
  '## phase 1 全スキル共通の決まりの読み込みと前提ツールの準備', '', '合格の条件: `assets/合格の条件.md` の章「phase 1」', '',
  '### step 1-1 決まりを読む [固定]', '', '`references/決まり.md` を読む。', '読めないときは、中止する。理由: <SKILL.md があるフォルダ>/references/決まり.md を読めない。ユーザーが次にすること: 入れ直す。', '',
  '【前提ツールがあるときだけ】', '### step 1-2 ツールを探す [固定]', '', '【スキルごとのツールがあるときだけ】', 'ツールのフォルダを決める。', '',
];
const LAST = [
  '## phase <最後の phase の番号> 最終出力の確認とユーザーへの完了の報告', '', '合格の条件: `assets/合格の条件.md` の章「phase <最後の phase の番号>」', '',
  '### step <最後の phase の番号>-1 最終出力を確かめる [固定]', '', '章「5」を行う。', '',
];
const COND_TPL = ['# 合格の条件', '', '## phase 1', '', '- 決まりが、読み込まれている。', '- 中止で終わるときは、中止の表示の step の番号が、1-1、1-2 のどれかである。', '【前提ツールがあるときだけ】', '- ツールが、ある。', '', '## phase 2', '', '- <見るもの>が、<状態>。', '', '## phase <最後の phase の番号>', '', '- 報告が、1 回表示されている。', '- 中止で終わるときは、中止の表示の step の番号が、<最後の phase の番号>-1 である。', ''];
const tpl = ['# 雛形', '', '## 雛形の本文', '', '````markdown', ...P1, '## phase 2 <名前>', '', ...LAST, '````', '', '## 合格の条件の雛形', '', '````markdown', ...COND_TPL, '````', ''].join('\n');
fs.mkdirSync(path.join(root, 'rules', 'skill-writing', 'skill-template'), { recursive: true });
fs.writeFileSync(path.join(root, 'rules', 'skill-writing', 'skill-template', 'skill-template.md'), tpl);

const fill = (lines) => lines.filter((l) => !l.startsWith('【')).map((l) => l.replace(/<最後の phase の番号>/g, '3'));
const skill = (tools, body) => ['# 架空', '', '## 前提ツール', '', tools ? '| ツール |\n|---|\n| node |' : 'なし', '', ...body].join('\n') + '\n';
const P2 = ['## phase 2 入力の確定', '', '合格の条件: `assets/合格の条件.md` の章「phase 2」', '', '### step 2-1 依頼を読み取る [AI]', '', '読み取る。', '作業の開始をユーザーに伝える宣言を出す → step 3-1。', ''];
const withTools = [...fill(P1), ...P2, ...fill(LAST)];
const COND = ['# 合格の条件', '', '## phase 1', '', '- 決まりが、読み込まれている。', '- 中止で終わるときは、中止の表示の step の番号が、1-1 である。', '', '## phase 2', '', '- パスが、依頼の文面と一致する。', '', '## phase 3', '', '- 報告が、1 回表示されている。', '- 中止で終わるときは、中止の表示の step の番号が、3-1 である。', ''].join('\n');
const put = (name, text, cond = COND) => { const p = path.join(tmp, name, 'SKILL.md'); fs.mkdirSync(path.join(path.dirname(p), 'assets'), { recursive: true }); fs.writeFileSync(p, text); if (cond !== null) fs.writeFileSync(path.join(path.dirname(p), 'assets', '合格の条件.md'), cond); return p; };
try {
  const r0 = run(put('ok', skill(true, withTools)));
  assert.equal(r0.status, 0, `雛形と合えば 0: ${r0.stdout}`);
  // 前提ツールがないスキルは、phase 1 の名前が変わり、step 1-1 だけを持つ。
  const noTools = withTools.join('\n').replace('の読み込みと前提ツールの準備', 'の読み込み').replace(/### step 1-2 [\s\S]*?(?=## phase 2)/, '').split('\n');
  const r1 = run(put('no-tools', skill(false, noTools)));
  assert.equal(r1.status, 0, `前提ツールがないスキルの形も 0: ${r1.stdout}`);
  // 聞き取りの step 2-2 が宣言を出す形。
  const ask = withTools.join('\n').replace('作業の開始をユーザーに伝える宣言を出す → step 3-1。', '→ step 2-2。').replace('## phase 3 ', '### step 2-2 依頼から読み取れなかった開始時の入力をユーザーに聞く [固定]\n\n聞く。\n作業の開始をユーザーに伝える宣言を出す → step 3-1。\n\n## phase 3 ');
  const r2 = run(put('ask-ok', skill(true, ask.split('\n'))));
  assert.equal(r2.status, 0, `聞き取りの step 2-2 で宣言を出す形も 0: ${r2.stdout}`);

  const W = withTools.join('\n');
  // 聞き取りがなく、step「入力を確定する」がある形は、その step で宣言を出す。
  const DECL = '作業の開始をユーザーに伝える宣言を出す → step 3-1。';
  const later = W.replace(DECL, '→ step 2-2。').replace('## phase 3 ', `### step 2-2 入力を確定する [固定]\n\n確定する。\n${DECL}\n\n## phase 3 `);
  const r5 = run(put('later-ok', skill(true, later.split('\n'))));
  assert.equal(r5.status, 0, `step「入力を確定する」で宣言を出す形は 0: ${r5.stdout}`);
  // step 2-1 を [固定] にして、依頼の文面を渡してスクリプトを実行する形。
  const FIXED_HEAD = W.replace('### step 2-1 依頼を読み取る [AI]', '### step 2-1 依頼を読み取る [固定]');
  const NODE_LINE = '`node "<SKILL.md があるフォルダ>/scripts/read.mjs" "<スキルを呼んだ作業のフォルダ>" "<依頼の文面>"` を実行し、標準出力の JSON を「読み取った値」(パス 1 つ)にする。\n';
  const fixedNoExit = FIXED_HEAD.replace('読み取る。\n', NODE_LINE);
  const fixed = FIXED_HEAD.replace('読み取る。\n', NODE_LINE + '終了コード 0 → 次の行、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。\n');
  const r4 = run(put('fixed-ok', skill(true, fixed.split('\n'))));
  assert.equal(r4.status, 0, `[固定] の step 2-1 が依頼の文面を渡す形も 0: ${r4.stdout}`);
  const cases = [
    ['name', W.replace('## phase 3 最終出力の確認とユーザーへの完了の報告', '## phase 3 最後の確かめ'), COND, '「## phase 3 最後の確かめ」がある'],
    ['heading', W.replace('### step 1-1 決まりを読む [固定]', '### step 1-1 決まりを読み込む [固定]'), COND, '「### step 1-1 決まりを読み込む [固定]」がある'],
    ['text', W.replace('章「5」を行う。', '章「5」を読む。'), COND, 'step 3-1 の本文の「章「5」を読む。」が雛形の行と違う'],
    ['text-1-1', W.replace('`references/決まり.md` を読む。', '`references/決まり.md` を開く。'), COND, 'step 1-1 の本文の'],
    ['tools-mismatch', W, COND, '前提ツールがないスキルの phase 1 は step 1-1 だけ'],
    ['field', W.replace('合格の条件: `assets/合格の条件.md` の章「phase 2」', '- phase の入力: なし'), COND, '「## phase 2 入力の確定」の直後の行が'],
    ['cond-chapter', W, COND.replace('## phase 2\n\n- パスが、依頼の文面と一致する。\n\n', ''), '「## phase 2」の章がない'],
    ['cond-form', W, COND.replace('- パスが、依頼の文面と一致する。', 'パスを確かめる'), '「- <見るもの>が、<数か有無か一致の状態>。」の形でない'],
    ['cond-fixed', W, COND.replace('- 報告が、1 回表示されている。\n', ''), '「## phase 3」の章に、雛形の行がない'],
    ['cond-missing', W, null, 'assets/合格の条件.md がない'],
    ['read-no-script', FIXED_HEAD, COND, 'スクリプトを実行する行がない'],
    ['read-no-exit', fixedNoExit, COND, '「終了コード 0 →」で始まる行がない'],
    ['read-name',W.replace('### step 2-1 依頼を読み取る [AI]', '### step 2-1 依頼を解釈する [AI]'), COND, '「### step 2-1 依頼を解釈する [AI]」がある'],
    ['ask-place', W.replace('## phase 3 ', '### step 2-3 依頼から読み取れなかった開始時の入力をユーザーに聞く [固定]\n\n聞く。\n\n## phase 3 '), COND, '「### step 2-3 依頼から読み取れなかった'],
    ['decl-early', W.replace('## phase 3 ', '### step 2-2 入力を確定する [固定]\n\n確定する。\n\n## phase 3 '), COND, 'step「入力を確定する」でない step にある'],
    ['decl', W.replace('作業の開始をユーザーに伝える宣言を出す → step 3-1。', '→ step 3-1。'), COND, '宣言を出す行'],
  ];
  for (const [name, text, cond, want] of cases) {
    const r = run(put(name, skill(name !== 'tools-mismatch', text.split('\n')), cond));
    assert.equal(r.status, 1, `${name} は 1: ${r.stdout}`);
    assert.ok(r.stdout.includes(want), `${name} は「${want}」を出す: ${r.stdout}`);
  }
  // 【】の行を持つ step 1-2 の本文は、スキルごとに変わるので比べない。
  const r3 = run(put('free-1-2', skill(true, W.replace('ツールのフォルダを決める。', '別の文。').split('\n'))));
  assert.equal(rows(r3).length, 0, `【】の行を持つ本文は比べない: ${r3.stdout}`);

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
