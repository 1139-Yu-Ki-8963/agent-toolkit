#!/usr/bin/env node
// 目的: append-records.mjs が、中身のハッシュと識別を契約どおりに作り、前の行を書き換えず消さずに追記し、同じ (仮の番号, 中身のハッシュ) を重ねず、番号を次から振り、元の JSON を書き換えないかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある

import '../../../共通/scripts/tests/テストの準備.js';
import { argv } from './呼び方.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'append-records.mjs');
const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'append-records-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));

// 契約の仕様どおりの計算(テスト側で独立に持つ)
const sha = (s) => createHash('sha256').update(s).digest('hex');
// 欄の順が違うだけの JSON で、ハッシュが変わらないようにするため。
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;
const canon = (v) => JSON.stringify(sortKeys(v));

const tc = (id, extra = {}) => ({
  'ID': id, '対象': '画面:架空の入力画面', '確かめること': '架空', '前提条件': {
    '実施する利用者': { '役割': '未ログイン', '仮の番号': [] },
    '開始する画面': { '名前': '入力画面', 'URL': '', '仮の番号': [] },
    '事前のデータ': { '内容': '空', '仮の番号': [] },
  }, '準備': '値を用意する。', '手順': [{ '手順': '入れる。', '期待結果': '' }], '結果': { '結果': '実行前' }, ...extra,
});
function fixture() {
  const t1 = tc('TC-001', { '手順': [{ '手順': '入力チェックを動かす(操作は仮-2)。', '期待結果': '文言が出る(場所は仮-3)。' }] });
  t1['前提条件']['開始する画面']['仮の番号'] = [1];
  const t2 = tc('TC-002', { '準備': '件数は仮-10 と仮-1 を見る。' });
  const t3 = tc('TC-003', { '手順': [{ '手順': '仮-3 を使う。', '期待結果': '仮-2 のとおり。' }] });
  return {
    '工程': '単体', 'テストベース': ['docs/架空.md'], '確かめる範囲': '架空', 'テスト環境': '',
    'テストケース': [t3, t2, t1],
    '節': {
      '仮に決めた点': [
        { '番号': 1, 'テストベースのどこが読めなかったか': '画面のパスがない', '仮に決めた中身': '名前で指す', '確かめる相手': '作成者', '指摘': '' },
        { '番号': 2, 'テストベースのどこが読めなかったか': '操作がない', '仮に決めた中身': '動かすとだけ書く', '確かめる相手': '作成者', '指摘': '' },
        { '番号': 3, 'テストベースのどこが読めなかったか': '場所がない', '仮に決めた中身': '場所を問わない', '確かめる相手': '利用者', '指摘': '' },
        { '番号': 4, 'テストベースのどこが読めなかったか': '上限がない', '仮に決めた中身': '決めた: 100 件(決めた人: 甲、決めた日: 2026-01-01。テストのために決めた値)', '確かめる相手': '作成者', '指摘': '' },
      ],
    },
  };
}
const expectedHash = (j, n) => {
  const row = j['節']['仮に決めた点'].find((r) => r['番号'] === n);
  const uses = (t) => {
    const p = t['前提条件'];
    if (['実施する利用者', '開始する画面', '事前のデータ'].some((k) => p[k]['仮の番号'].includes(n))) return true;
    // 仮-1 を探すときに、仮-10 や 仮-12 を拾わないため、後ろに数字が続く字を除く。
    const re = new RegExp(`仮-${n}(?![0-9])`);
    return [JSON.stringify(p), t['準備'], ...t['手順'].flatMap((s) => [s['手順'], s['期待結果']])].some((x) => re.test(x));
  };
  // テストケースの並びを入れ替えても、ハッシュが変わらないようにするため。
  const tcs = j['テストケース'].filter(uses).sort((a, b) => (a['ID'] < b['ID'] ? -1 : 1))
    .map((t) => ({ 'ID': t['ID'], '前提条件': t['前提条件'], '準備': t['準備'], '手順': t['手順'] }));
  return sha(canon({
    '節の行': { '番号': row['番号'], 'テストベースのどこが読めなかったか': row['テストベースのどこが読めなかったか'], '仮に決めた中身': row['仮に決めた中身'], '確かめる相手': row['確かめる相手'] },
    'テストケース': tcs,
  }));
};
const expectedId = (n, h) => sha(canon({ '仮の番号': n, '中身のハッシュ': h })).slice(0, 16);

let seq = 0;
function setup(values, j = fixture()) {
  const dir = join(root, `c${seq++}`);
  const tmp = join(dir, 'tmp');
  const out = join(dir, 'out');
  const src = join(dir, 'src');
  for (const d of [tmp, out, src]) mkdirSync(d, { recursive: true });
  const jp = join(src, 'テストケース-単体-1.json');
  writeFileSync(jp, JSON.stringify(j, null, 2) + '\n');
  writeFileSync(join(tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': values, '今は決めない': [] }));
  return { jp, tmp, out, src };
}
const dv = (n, v, who = '佐藤', origin = '今回の答え') => ({ '仮の番号': n, '決めた値': v, '決めた人': who, '決めた日': '2026-01-02', '由来': origin });
// step 6-5 が、書く一覧のファイルを書く先へ書く動きを、コピーで写す
const runOnly = (s) => spawnSync('node', argv(dirname(script), 'append-records.mjs', [s.jp, s.tmp, s.out]), { encoding: 'utf8' });
const run = (s) => {
  const r = runOnly(s);
  if (r.status === 0 || r.status === 4) {
    for (const w of JSON.parse(r.stdout)['書く一覧']) {
      mkdirSync(dirname(w['書く先']), { recursive: true });
      writeFileSync(w['書く先'], readFileSync(w['一時フォルダの中のパス']));
    }
  }
  return r;
};
const readRec = (s) => JSON.parse(readFileSync(join(s.out, '決めた記録-単体.json'), 'utf8'));

test('今回の答えを、契約どおりのハッシュと識別と番号 D001 から追記する。元の JSON は変わらない', { skip: AJV_SKIP }, () => {
  const j = fixture();
  const s = setup([dv(1, '/screens/a'), dv(2, 'クリック')], j);
  const before = readFileSync(s.jp, 'utf8');
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o['記録のパス'], join(s.out, '決めた記録-単体.json'));
  assert.equal(o['追記した件数'], 2);
  assert.equal(o['記録の件数'], 2);
  const rec = readRec(s);
  assert.equal(rec['版'], '1');
  assert.equal(rec['工程'], '単体');
  const [a, b] = rec['決めた記録'];
  assert.equal(a['番号'], 'D001');
  assert.equal(b['番号'], 'D002');
  assert.equal(a['中身のハッシュ'], expectedHash(j, 1));
  assert.equal(b['中身のハッシュ'], expectedHash(j, 2));
  assert.equal(a['識別'], expectedId(1, a['中身のハッシュ']));
  assert.deepEqual([a['仮の番号'], a['決めた値'], a['決めた人'], a['決めた日']], [1, '/screens/a', '佐藤', '2026-01-02']);
  assert.equal(readFileSync(s.jp, 'utf8'), before);
});

test('仮 1 を使うテストケースだけがハッシュに入る(仮-10 は仮-1 に数えない)', { skip: AJV_SKIP }, () => {
  const j = fixture();
  const h1 = expectedHash(j, 1);
  // 仮-10 を使う TC-002 の準備を変えても、仮 1 のハッシュは、仮-1 の語を含むので変わる(TC-002 は「仮-1 」を含む)
  const j2 = fixture();
  j2['テストケース'].find((t) => t['ID'] === 'TC-003')['準備'] = '別の準備';
  assert.equal(expectedHash(j2, 1), h1, '仮 1 を使わない TC-003 の変更は仮 1 のハッシュに影響しない');
  const s = setup([dv(1, 'x')], j2);
  assert.equal(run(s).status, 0);
  assert.equal(readRec(s)['決めた記録'][0]['中身のハッシュ'], h1);
});

test('前の行を書き換えず消さず、番号を次から振る。同じ (仮の番号, 中身のハッシュ) で同じ値の行は重ねない', { skip: AJV_SKIP }, () => {
  const j = fixture();
  const s = setup([dv(1, 'v1')], j);
  assert.equal(run(s).status, 0);
  const first = readFileSync(join(s.out, '決めた記録-単体.json'), 'utf8');
  // 2 回目: 同じ仮 1(同じ中身、同じ値)と、新しい仮 3
  writeFileSync(join(s.tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': [dv(1, 'v1', '鈴木'), dv(3, 'v3'), dv(2, 'x', '佐藤', '前の回の決定')], '今は決めない': [] }));
  const r = run(s);
  assert.equal(r.status, 4, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o['追記した件数'], 1);
  assert.equal(o['記録の件数'], 2);
  const rec = readRec(s)['決めた記録'];
  assert.equal(JSON.stringify(rec[0]), JSON.stringify(JSON.parse(first)['決めた記録'][0]), '前の行は 1 字も変わらない');
  assert.equal(rec[0]['決めた値'], 'v1');
  assert.equal(rec[1]['番号'], 'D002');
  assert.equal(rec[1]['仮の番号'], 3);
  // 3 回目: 仮 1 の中身が変わると、同じ仮の番号でも新しい行になる
  const j2 = fixture();
  j2['節']['仮に決めた点'][0]['仮に決めた中身'] = '別の中身';
  writeFileSync(s.jp, JSON.stringify(j2));
  writeFileSync(join(s.tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': [dv(1, 'v1b')], '今は決めない': [] }));
  assert.equal(run(s).status, 4);
  const rec3 = readRec(s)['決めた記録'];
  assert.equal(rec3.length, 3);
  assert.equal(rec3[2]['番号'], 'D003');
  assert.notEqual(rec3[2]['中身のハッシュ'], rec3[0]['中身のハッシュ']);
});

test('出力先に記録がなければ、JSON があるフォルダの前の記録を引き継いでから追記する', { skip: AJV_SKIP }, () => {
  const j = fixture();
  const s = setup([dv(2, 'new')], j);
  const h = expectedHash(j, 1);
  const prev = { '識別': expectedId(1, h), '番号': 'D007', '仮の番号': 1, '決めた値': 'old', '決めた人': '甲', '決めた日': '2025-05-05', '中身のハッシュ': h };
  writeFileSync(join(s.src, '決めた記録-単体.json'), JSON.stringify({ '版': '1', '工程': '単体', '決めた記録': [prev] }));
  assert.ok(!existsSync(join(s.out, '決めた記録-単体.json')));
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  const rec = readRec(s)['決めた記録'];
  assert.equal(JSON.stringify(rec[0]), JSON.stringify(prev));
  assert.equal(rec[1]['番号'], 'D008');
});

test('由来が前の回の決定の行は追記しない。今回の答えが 0 件でも記録を書く', { skip: AJV_SKIP }, () => {
  const s = setup([dv(1, 'x', '甲', '前の回の決定')]);
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['追記した件数'], 0);
  assert.equal(readRec(s)['決めた記録'].length, 0);
});

test('失敗: 既に決めた仮、節にない仮、壊れた記録、引数なし', { skip: AJV_SKIP }, () => {
  let s = setup([dv(4, 'x')]);
  let r = run(s);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
  s = setup([dv(99, 'x')]);
  assert.equal(run(s).status, 1);
  s = setup([dv(1, 'x')]);
  writeFileSync(join(s.out, '決めた記録-単体.json'), JSON.stringify({ '版': '1', '決めた記録': [{ '識別': 'zz' }] }));
  r = run(s);
  assert.equal(r.status, 1);
  assert.equal(spawnSync('node', argv(dirname(script), 'append-records.mjs', []), { encoding: 'utf8' }).status, 2);
});

test('スクリプトは出力先のフォルダに書かず、書く中身のフォルダに作り、書く一覧に書く先と一時フォルダの中のパスの組を出す', { skip: AJV_SKIP }, () => {
  const s = setup([dv(1, 'v1')]);
  const r = runOnly(s);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(join(s.out, '決めた記録-単体.json')), '出力先には書かない');
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o['書く一覧'], [{ '書く先': join(s.out, '決めた記録-単体.json'), '一時フォルダの中のパス': join(s.tmp, '書く中身', '決めた記録-単体.json') }]);
  assert.equal(JSON.parse(readFileSync(o['書く一覧'][0]['一時フォルダの中のパス'], 'utf8'))['決めた記録'].length, 1);
});

test('追記が 0 件で出力先に記録があるときは、書き直さず、変更なしが true になる', { skip: AJV_SKIP }, () => {
  const s = setup([dv(1, 'v1')]);
  assert.equal(run(s).status, 0);
  const path = join(s.out, '決めた記録-単体.json');
  const first = readFileSync(path, 'utf8');
  // 同じ (仮の番号, 中身のハッシュ) だけを渡すので、追記は 0 件になる
  writeFileSync(join(s.tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': [dv(1, 'v1')], '今は決めない': [] }));
  // 記録の中身を、整形の違う同じ中身にして、書き直しがあれば見分けられるようにする
  writeFileSync(path, JSON.stringify(JSON.parse(first)));
  const compact = readFileSync(path, 'utf8');
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o['追記した件数'], 0);
  assert.equal(o['変更なし'], true);
  assert.equal(readFileSync(path, 'utf8'), compact, '書き直されていない');
  assert.deepEqual(o['書く一覧'], [], '書く一覧が 0 件');
  assert.ok(existsSync(join(s.tmp, '書く中身')), '書く中身のフォルダは、いつも作る');
});

test('書く先に今ある決めた記録を書き換えるときだけ、終了コード 4 と上書きするパスの一覧を出す', { skip: AJV_SKIP }, () => {
  const fresh = setup([dv(1, 'v1')]);
  const first = runOnly(fresh);
  assert.equal(first.status, 0, '記録がまだない出力先への書き込みは、上書きでない');
  assert.deepEqual(JSON.parse(first.stdout)['上書きするパスの一覧'], []);
  const s = setup([dv(1, 'v1'), dv(2, 'v2')]);
  writeFileSync(join(s.out, '決めた記録-単体.json'), JSON.stringify({ '版': '1', '工程': '単体', '決めた記録': [] }));
  const r = runOnly(s);
  assert.equal(r.status, 4, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['上書きするパスの一覧'], [join(s.out, '決めた記録-単体.json')]);
});

test('追記があるときと、出力先に記録がないときは、変更なしが false になる', { skip: AJV_SKIP }, () => {
  const s = setup([dv(1, 'v1')]);
  assert.equal(JSON.parse(run(s).stdout)['変更なし'], false);
  const t = setup([]);
  const o = JSON.parse(run(t).stdout);
  assert.equal(o['変更なし'], false);
  assert.ok(existsSync(join(t.out, '決めた記録-単体.json')));
});

test('書く全文が形に外れるときは、書かずに終了コード 1 で、理由と次にすることを標準エラーに出す', { skip: AJV_SKIP }, () => {
  const s = setup([dv(1, '')]);
  const r = run(s);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
  assert.match(r.stderr, /ユーザーが次にすること: /);
  assert.ok(!existsSync(join(s.out, '決めた記録-単体.json')), '書いていない');
});

test('前の記録が形に外れる(余分な欄)ときは、終了コード 1', { skip: AJV_SKIP }, () => {
  const j = fixture();
  const s = setup([dv(2, 'x')], j);
  const h = expectedHash(j, 1);
  const bad = { '識別': expectedId(1, h), '番号': 'D001', '仮の番号': 1, '決めた値': 'a', '決めた人': '甲', '決めた日': '2025-05-05', '中身のハッシュ': h, '余分': 1 };
  writeFileSync(join(s.out, '決めた記録-単体.json'), JSON.stringify({ '版': '1', '工程': '単体', '決めた記録': [bad] }));
  const r = run(s);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});
