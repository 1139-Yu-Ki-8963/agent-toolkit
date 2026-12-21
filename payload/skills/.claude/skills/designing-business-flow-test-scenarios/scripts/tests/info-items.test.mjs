#!/usr/bin/env node
// 目的: 情報の項目の定義(references/シナリオに要る情報の項目.md と .json)が同じ項目名と無いときの扱いを持つこと、list-headings.mjs が深さ 2 以下の見出しを候補として出すこと、check-info-items.mjs が対応表の外れと止める条件を確かめ、通ったときに見出しの分け方と記録を書くこと、assemble-part.mjs と write-scenarios-json.js が記録をシナリオの JSON に入れることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../../references/シナリオに要る情報の項目.md と .json、../list-headings.mjs、../check-info-items.mjs、../assemble-part.mjs、../write-scenarios-json.js、../check-scenarios-json.js、受注の見本/業務の資料/受注の業務フロー.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const scripts = path.join(skill, 'scripts');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'info-items-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const node = (script, ...args) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd: skill });
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const defs = read(path.join(skill, 'references', 'シナリオに要る情報の項目.json'));

// ---------- 【1】定義の md と json が合う ----------
test('【1】シナリオに要る情報の項目の md と json は、工程ごとに、同じ項目名と、同じ無いときの扱いと、同じ出どころの区分を持つ', () => {
  const md = fs.readFileSync(path.join(skill, 'references', 'シナリオに要る情報の項目.md'), 'utf8');
  for (const stage of ['結合', '総合']) {
    const start = md.indexOf(`\n## ${stage}\n`);
    assert.ok(start >= 0, `${stage} の節がない`);
    const body = md.slice(start + 1).split(/\n## /)[0];
    const rows = body.split('\n').filter((l) => l.startsWith('| ') && !/^\| (項目|---)/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
    assert.deepEqual(rows.map((r) => [r[0], r[3], r[4]]), defs[stage]['項目'].map((d) => [d['項目'], d['無いときの扱い'], d['出どころの区分']]), `${stage} の項目名、無いときの扱い、区分が、md と json で合わない`);
    for (const d of defs[stage]['項目']) assert.ok(['止める', '仮に決めた点', '足りない箇所'].includes(d['無いときの扱い']) && ['業務の資料', '詳細設計'].includes(d['出どころの区分']));
  }
  assert.ok(md.includes(defs['結合']['止める条件']));
  assert.deepEqual(defs['使い方の決まり'].map((r) => md.includes(r)), [true, true, true]);
  assert.deepEqual(defs['結合']['項目'].map((d) => d['項目']), ['承認や画面遷移の経路', '各段で登録・更新・表示されるデータ', '処理対象者の決まり', '外部 I/F とバッチの一覧', '失敗したときの扱い']);
  assert.deepEqual(defs['総合']['項目'].map((d) => [d['項目'], d['無いときの扱い']]), [['業務の一覧と業務の結果', '止める'], ['業務の結果を変える条件', '足りない箇所'], ['後に続く業務', '足りない箇所'], ['担い手', '仮に決めた点']]);
});

// ---------- 入力の資料と目次 ----------
const docRel = 'scripts/tests/受注の見本/業務の資料/受注の業務フロー.md';
const setup = (name) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  const toc = path.join(dir, '目次.json');
  assert.equal(node('make-toc.mjs', '--out', toc, docRel).status, 0);
  return { dir, toc };
};
const lines = fs.readFileSync(path.join(skill, docRel), 'utf8').split(/\r?\n/);
const firstSentence = (from, to) => { const l = lines.slice(from - 1, to).find((x) => /[\p{L}\p{N}]/u.test(x) && !x.startsWith('#')); return l ? l.trim() : null; };

// ---------- 【2】候補の見出し ----------
test('【2】list-headings.mjs は、深さ 2 以下の見出しを、候補の見出し.json に書き、標準出力に「## <ファイル>」の行と「行の範囲<TAB>見出し」の行を出す。0 件は終了コード 1、引数の誤りは 2', () => {
  const { dir, toc } = setup('lh');
  const r = node('list-headings.mjs', dir, toc);
  assert.equal(r.status, 0, r.stderr);
  const t = read(toc);
  const want = t['ファイル'].flatMap((f) => f['見出し'].filter((h) => h['深さ'] <= 2).map((h) => ({ ファイル: f['パス'], 見出し: h['名前'], 行の範囲: h['行の範囲'], 深さ: h['深さ'] })));
  assert.deepEqual(read(path.join(dir, '候補の見出し.json'))['候補の見出し'], want);
  const out = r.stdout.trim().split('\n');
  assert.equal(out[0], `## ${docRel}`);
  assert.ok(out.slice(1).every((l) => /^\d+(-\d+)?\t.+/.test(l)));
  assert.equal(out.length - 1, want.length);
  // 深さ 3 の見出しだけの目次は、候補が 0 件
  const deep = path.join(tmp, 'deep.json');
  fs.writeFileSync(deep, JSON.stringify({ ファイル: [{ パス: 'x.md', 行の数: 3, 見出し: [{ 行の範囲: '1-3', 深さ: 3, 名前: '深い', 流れの語: false }] }] }));
  assert.equal(node('list-headings.mjs', dir, deep).status, 1);
  assert.equal(node('list-headings.mjs', dir).status, 2);
});

test('【2】make-toc.mjs の --business は、本文に指定の語が 3 回以上出る資料も残す', () => {
  const docs = path.join(tmp, '資料2');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(path.join(docs, '設計.md'), '# 画面の設計\n\n返品の入力と、返品の確認と、返品の一覧を決める。\n');
  fs.writeFileSync(path.join(docs, '用語.md'), '# 用語\n\n返品は 1 回だけ出る。\n');
  const r = node('make-toc.mjs', '--business', '返品', docs);
  assert.equal(r.status, 0, r.stderr);
  const names = JSON.parse(r.stdout)['ファイル'].map((f) => path.basename(f['パス']));
  assert.deepEqual(names, ['設計.md']);
});

// ---------- 【3】対応表の確かめ ----------
const goodTable = (toc) => {
  const t = read(toc);
  const heads = t['ファイル'][0]['見出し'].filter((h) => h['深さ'] <= 2);
  // 本文に文を持つ最初の候補の見出し
  const range = (h) => h['行の範囲'].split('-').map(Number);
  const h0 = heads.find((h) => firstSentence(range(h)[0], range(h)[1] || range(h)[0])) || heads[0];
  const [a, b] = h0['行の範囲'].split('-').map(Number);
  return {
    確かめる範囲: '受注の流れで、画面から画面へ移るところが受け渡す値を確かめる',
    対応: [{ ファイル: docRel, 見出し: h0['名前'], 行の範囲: h0['行の範囲'], 満たす項目: ['承認や画面遷移の経路', '外部 I/F とバッチの一覧'], 決め手になった文: firstSentence(a, b || a) }],
    満たさない項目の指摘: [
      { 項目: '処理対象者の決まり', 場所: h0['名前'], ファイル: docRel, 行: a, 問題: '権限と案件の振り分けの決まりが書かれていない。', 直し方の案: '権限と振り分けの決まりを書き足す。', 確かめる相手: '業務の担当者', 影響: '担い手と処理対象者を決められない。' },
    ],
  };
};
const runCheck = (dir, toc, table, stage = '結合') => {
  node('list-headings.mjs', dir, toc);
  fs.writeFileSync(path.join(dir, '情報の項目の対応表.json'), JSON.stringify(table));
  return node('check-info-items.mjs', dir, stage, toc);
};

test('【3】check-info-items.mjs は、対応表が通ったとき、項目ごとの結果を出し、見出しの分け方と情報の項目の記録を書く。見出しの分け方は、check-piece.mjs を通る', { skip: AJV_SKIP }, () => {
  const { dir, toc } = setup('ok');
  const r = runCheck(dir, toc, goodTable(toc));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('**承認や画面遷移の経路**\n- 満たす: はい\n- 出どころの見出しの数: 1\n- 無いときの扱い: 足りない箇所'));
  assert.ok(r.stdout.includes('**処理対象者の決まり**\n- 満たす: いいえ'));
  const split = read(path.join(dir, '見出しの分け方.json'));
  const heads = read(toc)['ファイル'][0]['見出し'];
  assert.equal(split['見出しの分け方'].length, heads.length, '目次のすべての見出しに 1 行がある');
  const own = split['見出しの分け方'].find((x) => x['見出し'] === goodTable(toc)['対応'][0]['見出し']);
  assert.equal(own['分け方'], '範囲');
  assert.equal(own['決め手になった文'], goodTable(toc)['対応'][0]['決め手になった文']);
  assert.ok(split['見出しの分け方'].some((x) => x['分け方'] === '参照'), '満たさない見出しは参照');
  assert.ok(split['見出しの分け方'].filter((x) => x['分け方'] === '参照').every((x) => !/^[\s\-|:]*$/.test(x['決め手になった文']) && /[\p{L}\p{N}]/u.test(x['決め手になった文']) && !x['決め手になった文'].startsWith('#')), '参照の決め手の文は、記号だけの行でも、見出しの行でもない');
  assert.equal(node('check-piece.mjs', path.join(dir, '見出しの分け方.json'), toc).status, 0);
  const rec = read(path.join(dir, '情報の項目の記録.json'));
  assert.deepEqual(rec['情報の項目の対応'].map((x) => [x['項目'], x['満たす']]), defs['結合']['項目'].map((d) => [d['項目'], ['承認や画面遷移の経路', '外部 I/F とバッチの一覧'].includes(d['項目']) ? 'はい' : 'いいえ']));
  assert.deepEqual(rec['情報の項目の対応'][0]['出どころ'], [{ ファイル: docRel, 見出し: goodTable(toc)['対応'][0]['見出し'] }]);
  assert.equal(rec['情報の項目の対応'][0]['区分'], '業務の資料');
  assert.equal(rec['情報の項目の指摘'].length, 1);
});

test('【3】check-info-items.mjs は、8 つの外れで終了コード 1 にし、標準エラーに欄の場所を出す', { skip: AJV_SKIP }, () => {
  const { dir, toc } = setup('ng');
  const mutate = (f) => { const t = goodTable(toc); f(t); return runCheck(dir, toc, t); };
  const cases = {
    '対応表が形に合わない': [(t) => { delete t['確かめる範囲']; }, '形のファイル'],
    '対応の見出しが、候補の見出しに無い': [(t) => { t['対応'][0]['見出し'] = '無い見出し'; }, '対応[0]'],
    '満たす項目が、工程の項目の名前に無い': [(t) => { t['対応'][0]['満たす項目'] = ['無い項目']; }, '満たす項目'],
    '決め手になった文が、そのファイルの本文に無い': [(t) => { t['対応'][0]['決め手になった文'] = '本文に無い文'; }, '決め手になった文'],
    '足りない箇所の項目が満たされないのに、指摘が無い': [(t) => { t['満たさない項目の指摘'] = []; }, '指摘が無い'],
    '指摘の行が空か、ファイルに無い': [(t) => { t['満たさない項目の指摘'][0]['行'] = 99999; }, '行'],
    '指摘の問題の末尾が「。」でない': [(t) => { t['満たさない項目の指摘'][0]['問題'] = '書かれていない'; }, '問題'],
    '満たされている項目に、指摘がある': [(t) => { t['満たさない項目の指摘'].push({ ...t['満たさない項目の指摘'][0], 項目: '承認や画面遷移の経路' }); }, '満たされている'],
  };
  for (const [name, [f, word]] of Object.entries(cases)) {
    const r = mutate(f);
    assert.equal(r.status, 1, `${name}: 終了コード ${r.status}`);
    assert.ok(r.stderr.includes('理由:') && r.stderr.includes('ユーザーが次にすること:') && r.stderr.includes(word), `${name}: ${r.stderr}`);
  }
  // 無いときの扱いが仮に決めた点の項目に、指摘を書くのも外れ
  const t = goodTable(toc); t['満たさない項目の指摘'].push({ ...t['満たさない項目の指摘'][0], 項目: '各段で登録・更新・表示されるデータ' });
  assert.equal(runCheck(dir, toc, t).status, 1);
});

test('【3】check-info-items.mjs は、止める項目が満たされないとき、結合の止める条件に当たるとき、終了コード 3 にする', { skip: AJV_SKIP }, () => {
  const { dir, toc } = setup('stop');
  // 結合: 承認や画面遷移の経路と、外部 I/F とバッチの一覧が、どちらも無い
  const t = goodTable(toc);
  t['対応'][0]['満たす項目'] = ['各段で登録・更新・表示されるデータ'];
  t['満たさない項目の指摘'] = ['承認や画面遷移の経路', '処理対象者の決まり', '外部 I/F とバッチの一覧'].map((x) => ({ ...goodTable(toc)['満たさない項目の指摘'][0], 項目: x }));
  const r = runCheck(dir, toc, t);
  assert.equal(r.status, 3, r.stderr);
  assert.ok(r.stderr.includes('理由:') && r.stderr.includes('ユーザーが次にすること:'));
  assert.ok(!fs.existsSync(path.join(dir, '見出しの分け方.json')), '止めるときは、見出しの分け方を書かない');
  // 結合: どちらか 1 つがあれば、止めない
  assert.equal(runCheck(dir, toc, goodTable(toc)).status, 0);
  // 総合: 業務の一覧と業務の結果(止める)が無い
  const all = goodTable(toc);
  all['対応'][0]['満たす項目'] = ['担い手'];
  all['満たさない項目の指摘'] = ['業務の結果を変える条件', '後に続く業務'].map((x) => ({ ...goodTable(toc)['満たさない項目の指摘'][0], 項目: x }));
  const r2 = runCheck(dir, toc, all, '総合');
  assert.equal(r2.status, 3, r2.stderr);
  assert.ok(r2.stderr.includes('業務の一覧と業務の結果'));
});

test('【1】check-info-items.mjs は、止める判定を、満たさない項目の指摘の確かめより先にする。経路と外部 I/F の一覧がどちらも無く、指摘も書いていない対応表は、終了コード 3 で止まる', { skip: AJV_SKIP }, () => {
  const { dir, toc } = setup('stop-first');
  const t = goodTable(toc);
  t['対応'][0]['満たす項目'] = ['各段で登録・更新・表示されるデータ'];
  t['満たさない項目の指摘'] = [];
  const r = runCheck(dir, toc, t);
  assert.equal(r.status, 3, r.stderr);
  assert.ok(r.stderr.includes('承認や画面遷移の経路') && r.stderr.includes('外部 I/F とバッチの一覧'));
  assert.ok(!r.stderr.includes('指摘が無い'), '止めるときは、指摘が無いことを外れにしない');
  // 見出しや項目の名前の外れは、止める判定より先に、終了コード 1
  const bad = goodTable(toc);
  bad['対応'][0]['満たす項目'] = ['無い項目'];
  bad['満たさない項目の指摘'] = [];
  assert.equal(runCheck(dir, toc, bad).status, 1);
});

// ---------- 【5】記録をシナリオの JSON に入れる ----------
test('【5】assemble-part.mjs(部分の番号 1)は、情報の項目の記録.json があるとき、部分の JSON に 情報の項目の対応 と 情報の項目の指摘 を入れ、ないときは入れない', { skip: AJV_SKIP }, () => {
  const { dir, toc } = setup('asm');
  assert.equal(runCheck(dir, toc, goodTable(toc)).status, 0);
  const r = node('assemble-part.mjs', dir, '1');
  assert.equal(r.status, 0, r.stderr);
  const part = read(path.join(dir, 'シナリオの部分-1.json'));
  assert.equal(part['情報の項目の対応'].length, defs['結合']['項目'].length);
  assert.equal(part['情報の項目の指摘'].length, 1);
  fs.rmSync(path.join(dir, '情報の項目の記録.json'));
  assert.equal(node('assemble-part.mjs', dir, '1').status, 0);
  assert.equal('情報の項目の対応' in read(path.join(dir, 'シナリオの部分-1.json')), false);
});

test('【5】write-scenarios-json.js は、情報の項目の対応を 節.読んだ範囲 に書き(前の回の行は、同じ項目の今回の行で置き換える)、満たさない項目の指摘 1 件ごとに、足りない箇所の行(種類「情報の項目」)と、指摘 1 件を足す', { skip: AJV_SKIP }, () => {
  const { dir, toc } = setup('wr');
  assert.equal(runCheck(dir, toc, goodTable(toc)).status, 0);
  assert.equal(node('assemble-part.mjs', dir, '1').status, 0);
  const rec = read(path.join(dir, 'シナリオの部分-1.json'));
  // 見本の部分の JSON(シナリオ、覆うべきもの)に、情報の項目の欄を足した部分
  const base = read(path.join(here, '受注の見本', '部分-結合.json'));
  const part = { ...base, 情報の項目の対応: rec['情報の項目の対応'], 情報の項目の指摘: rec['情報の項目の指摘'] };
  const p = path.join(tmp, 'part-info.json');
  fs.writeFileSync(p, JSON.stringify(part));
  const out = path.join(tmp, 'info.json');
  const r = node('write-scenarios-json.js', out, '結合', p);
  assert.equal(r.status, 0, r.stderr);
  const j = read(out);
  assert.equal(j['節']['読んだ範囲']['情報の項目の対応'].length, defs['結合']['項目'].length);
  const gap = j['節']['足りない箇所'].find((g) => g['名前'] === '情報の項目: 処理対象者の決まり');
  assert.ok(gap && gap['種類'] === '情報の項目' && gap['確かめる相手'] === '業務の担当者');
  const f = j['節']['業務の資料への指摘'].find((x) => `指摘-${x['番号']}` === gap['指摘']);
  assert.ok(f && f['種類'] === '欠落' && f['ファイル'] === docRel && f['問題'].endsWith('。'));
  assert.equal(node('check-scenarios-json.js', out, skill).status, 0);
  assert.equal(node('check-scenarios.js', out, '--root', skill).status, 0);
  // 2 回目: 同じ項目の今回の行で置き換える(満たすが「いいえ」から「はい」に変わる)
  const part2 = clone(part);
  part2['情報の項目の対応'] = part2['情報の項目の対応'].map((x) => (x['項目'] === '処理対象者の決まり' ? { ...x, 満たす: 'はい', 出どころ: [{ ファイル: docRel, 見出し: 'x' }] } : x));
  part2['情報の項目の指摘'] = [];
  const p2 = path.join(tmp, 'part-info2.json');
  fs.writeFileSync(p2, JSON.stringify({ ...part2, シナリオ: [], 覆うべきもの: [], 仮に決めた点: [], 足りない箇所: [] }));
  const out2 = path.join(tmp, 'info2.json');
  const r2 = node('write-scenarios-json.js', out2, '結合', p2, '--prev', out);
  assert.equal(r2.status, 0, r2.stderr);
  const j2 = read(out2);
  const rows = j2['節']['読んだ範囲']['情報の項目の対応'].filter((x) => x['項目'] === '処理対象者の決まり');
  assert.equal(rows.length, 1);
  assert.equal(rows[0]['満たす'], 'はい');
});
