#!/usr/bin/env node
// 目的: extract-rows.mjs が箇条書き、表のデータ行、後に続く業務へ渡す文を漏れなく拾い、check-rows.mjs が行の欠け、原文の書き換え、分類と欄の抜けを終了コード 1 にして記録を追記し、check-nodes.mjs が「無い」「食い違い」の指摘の抜けを見つけ、read-request.mjs が詳細設計のパスを分けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../extract-rows.mjs、../check-rows.mjs、../check-nodes.mjs、../read-request.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rows-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, text) => { fs.writeFileSync(path.join(tmp, name), typeof text === 'string' ? text : JSON.stringify(text)); };
const read = (name) => JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8'));
const log = path.join(tmp, '記録.jsonl');
const node = (script, ...args) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd: tmp, env: { ...process.env, SKILL_ROW_CHECK_LOG: log } });

put('返品.md', [
  '# 返品の業務フロー', '', '## 1 返品の流れ', '', '説明の段落。', '- 締め日を過ぎた受注は、返金にする。[返金の条件](条件.md)',
  '1. 受注を取り消す。', '', '| 区分 | 結果 |', '|---|---|', '| 締め日の前 | 取消 |', '', '返品の内容を経理へ引き継ぐ。', '```', '- コードの中の行', '```',
].join('\n'));
put('条件.md', '# 返金の条件\n\n返金は翌月に請求する。\n');
put('束の一覧.json', [{ 部分の番号: 2, 見出し: [{ ファイル: '返品.md', 見出し: '1 返品の流れ', 行の範囲: '3-16', 行の数: 14 }] }]);

const classify = (r) => ({ ...r, 分類: ['どれでもない'], どれでもない: { 理由: '見本' } });

test('箇条書き、表のデータ行、渡す文だけを拾い、段落、表の見出し、区切り、コードの中は拾わない', () => {
  const r = node('extract-rows.mjs', tmp, '2');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read('束-2-行の下書き.json')['行'].map((x) => x['行番号']), [6, 7, 11, 13]);
});

test('行の表は、欠け、原文の書き換え、分類と欄の抜けで終了コード 1 になり、実行のたびに記録が増える', () => {
  const draft = read('束-2-行の下書き.json')['行'];
  const run = (rows) => { put('束-2-行の表.json', { 行: rows }); return node('check-rows.mjs', tmp, '2'); };
  const good = draft.map(classify);
  good[0] = { ...draft[0], 分類: ['条件'], 条件: { 名前: '締め日', 結果の名前: '返金', 値: ['前', '後'], 関係: '書いていない' } };
  const added = { ファイル: '条件.md', 行番号: 3, 原文: '返金は翌月に請求する。', 分類: ['結果'], 結果: { 名前: '請求' }, 足した: true };
  const ok = run([...good, added]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(run(good.slice(1)).stderr.includes('消えている'));
  assert.ok(run([{ ...good[0], 原文: '- 書き換え' }, ...good.slice(1)]).stderr.includes('原文が下書きと違う'));
  assert.ok(run([{ ...good[0], 分類: [] }, ...good.slice(1)]).stderr.includes('分類がない'));
  assert.ok(run([{ ...good[0], 条件: { 名前: '締め日' } }, ...good.slice(1)]).stderr.includes('結果の名前'));
  assert.ok(run([...good, { ...added, ファイル: 'ほか.md' }]).stderr.includes('リンク先にない'));
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 6);
});

test('承認のノードの表は、「無い」「食い違い」の行に指摘がないとき終了コード 1 になる', () => {
  const node1 = { ノード: '課長', 順の位置: '1', 分かれる条件: '—', 差戻し先: '申請者', 引戻し: '許可', 取止め: '不許可', 代理: '—', 根拠: 'wf.md:3' };
  const row = (対象, 業務の資料, 指摘 = '') => ({ ノード: '課長', 対象, 業務の資料, 指摘 });
  put('承認のノードの表.json', { ノード: [node1], 照らし合わせ: [row('引戻し', '無い'), row('差戻し先', 'ある')] });
  assert.ok(node('check-nodes.mjs', tmp).stderr.includes('指摘がない'));
  put('指摘.json', { 指摘: [{ key: '指-1' }] });
  put('承認のノードの表.json', { ノード: [node1], 照らし合わせ: [row('引戻し', '食い違い', '指-1'), row('差戻し先', 'ある')] });
  assert.equal(node('check-nodes.mjs', tmp).status, 0);
  put('承認のノードの表.json', { ノード: [node1], 照らし合わせ: [row('差戻し先', 'ある')] });
  assert.equal(node('check-nodes.mjs', tmp).status, 1);
});

test('依頼の「詳細設計は」のあとに並ぶパスは、業務の資料に数えない', () => {
  const r = node('read-request.mjs', tmp, 'docs/業務/ から結合のシナリオを作って。詳細設計は docs/設計/wf.md、docs/設計/権限。');
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j['業務の資料のパス'], ['docs/業務/']);
  assert.deepEqual(j['詳細設計の資料のパス'], ['docs/設計/wf.md', 'docs/設計/権限']);
});

test('拾う行が 1 件もない束は、終了コード 1 で理由を出し、下書きを書かない', () => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rows-zero-'));
  const doc = path.join(d, '地の文.md');
  fs.writeFileSync(doc, '## 1 流れ\n\n受注担当者が受注を登録する。\n');
  fs.writeFileSync(path.join(d, '束の一覧.json'), JSON.stringify([{ 部分の番号: 2, 見出し: [{ ファイル: doc, 見出し: '1 流れ', 行の範囲: '1-3' }] }]));
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extract-rows.mjs'), d, '2'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /拾える行が 1 件もない/);
  assert.ok(!fs.existsSync(path.join(d, '束-2-行の下書き.json')));
  fs.rmSync(d, { recursive: true, force: true });
});

test('図だけで流れを書いた束は、行が 0 件でも終了コード 0 で下書きを書く', () => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rows-fig-'));
  const doc = path.join(d, '図.md');
  fs.writeFileSync(doc, '## 1 流れ\n\n```mermaid\nflowchart LR\n  A --> B\n```\n');
  fs.writeFileSync(path.join(d, '束の一覧.json'), JSON.stringify([{ 部分の番号: 2, 見出し: [{ ファイル: doc, 見出し: '1 流れ', 行の範囲: '1-6' }] }]));
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extract-rows.mjs'), d, '2'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(d, '束-2-行の下書き.json')));
  fs.rmSync(d, { recursive: true, force: true });
});

test('リンクの形 {{< relref "/パス#見出し" >}} の先のファイルの行も、足した行として通り、リンク先でないファイルの行は外れる', () => {
  const d = path.join(tmp, 'relref');
  fs.mkdirSync(path.join(d, 'docs', '返品'), { recursive: true });
  fs.writeFileSync(path.join(d, '受注.md'), '## 1 受注の流れ\n\n- 返品は、[返品の流れ]({{< relref "/docs/返品/取消#1-取消" >}}) に示す。\n');
  fs.writeFileSync(path.join(d, 'docs', '返品', '取消.md'), '- 受注を取り消す。\n');
  fs.writeFileSync(path.join(d, 'docs', '無関係.md'), '- 関係ない行。\n');
  fs.writeFileSync(path.join(d, '束の一覧.json'), JSON.stringify([{ 部分の番号: 2, 見出し: [{ ファイル: '受注.md', 見出し: '1 受注の流れ', 行の範囲: '1-3' }] }]));
  const run = (script) => spawnSync(process.execPath, [path.join(scripts, script), d, '2'], { encoding: 'utf8', cwd: d, env: { ...process.env, SKILL_ROW_CHECK_LOG: log } });
  const extracted = run('extract-rows.mjs');
  assert.equal(extracted.status, 0, extracted.stderr);
  const draft = JSON.parse(fs.readFileSync(path.join(d, '束-2-行の下書き.json'), 'utf8'))['行'].map(classify);
  const check = (file, text) => {
    const added = { ...classify({ ファイル: file, 行番号: 1, 原文: text }), 足した: true };
    fs.writeFileSync(path.join(d, '束-2-行の表.json'), JSON.stringify({ 行: [...draft, added] }));
    return run('check-rows.mjs');
  };
  const ok = check('docs/返品/取消.md', '- 受注を取り消す。');
  assert.equal(ok.status, 0, ok.stderr);
  const ng = check('docs/無関係.md', '- 関係ない行。');
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /リンク先にない/);
});

test('「受け渡す」を持つ行は、後に続く業務へ渡す文として拾う', () => {
  const d = path.join(tmp, 'handover');
  fs.mkdirSync(d);
  // 箇条書きの行は語がなくても拾うので、地の文の行で語を確かめる
  fs.writeFileSync(path.join(d, '受注.md'), '## 1 受注の流れ\n\n- 受注の内容を、倉庫へ受け渡す。\n\n出荷の内容を、返品の担当へ受け渡す。\n');
  fs.writeFileSync(path.join(d, '束の一覧.json'), JSON.stringify([{ 部分の番号: 2, 見出し: [{ ファイル: '受注.md', 見出し: '1 受注の流れ', 行の範囲: '1-5' }] }]));
  const r = spawnSync(process.execPath, [path.join(scripts, 'extract-rows.mjs'), d, '2'], { encoding: 'utf8', cwd: d });
  assert.equal(r.status, 0, r.stderr);
  const draft = JSON.parse(fs.readFileSync(path.join(d, '束-2-行の下書き.json'), 'utf8'));
  assert.deepEqual(draft['行'].map((x) => x['原文']), ['- 受注の内容を、倉庫へ受け渡す。', '出荷の内容を、返品の担当へ受け渡す。']);
});
