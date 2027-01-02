// 各スキルの scripts/shared/ の SQL の部品 12 個。スキルと同じ呼び方か、題材の行を入れた DB で、返る行と終了コードを比べる
import スキル from '../../スキル.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { judgeSync } from '../確かめる.mjs';
import { SKILLS, node, part, put, runner, skillOf, tmp, writer } from './部品.mjs';

const cli = (name, ...args) => node([runner, part(name), ...args]);
// 共通/ の部品はスキルの中にないので、どのスキルで動かすかを渡す
const write = (name, ...args) => node([writer, part(name), ...args, '--スキル', path.join(SKILLS, skillOf(name))]);
const samples = path.join(SKILLS, 'designing-black-box-test-cases', 'scripts', 'tests', '受注の見本');

test('まとめ.sql/最終出力.sql: 表の行のファイルがないと 1、あると 0', (t) => {
  const d = tmp(t);
  const md = put(d, 'SKILL.md', '# x\n\n### 最終出力\n\n| 名前 | 種類 | 見分け | 0 件可 |\n|---|---|---|---|\n| 結果 | ファイル | `out/<名>.md` | いいえ |\n');
  const work = path.join(d, 'w');
  fs.mkdirSync(path.join(work, 'out'), { recursive: true });
  const f = () => cli('まとめ.sql/最終出力.sql', `skill:=${md}`, `作業:=${work}`, '埋:名:=a');
  const no = f();
  assert.equal(no.status, 1, no.stderr);
  assert.match(no.stdout, /out\/a\.md に当たるものがない/);
  put(work, 'out/a.md', 'x');
  const yes = f();
  assert.equal(yes.status, 0, yes.stdout + yes.stderr);
});

test('まとめ.sql/最終出力.sql: 入れるツールがないスキルは、ツールのフォルダがなくても 0、入れるツールがあるスキルは 1', (t) => {
  const d = tmp(t);
  const f = (name, kind) => {
    const md = put(d, `${name}.md`, `# x\n\n### 最終出力\n\n| 名前 | 種類 | 見分け | 0 件可 |\n|---|---|---|---|\n| ツールのフォルダ | フォルダ | \`<ツールのフォルダのパス>/\` | いいえ |\n\n## 前提ツール\n\n| ツール | 区分 |\n|---|---|\n| node | ${kind} |\n`);
    return cli('まとめ.sql/最終出力.sql', `skill:=${md}`, `作業:=${d}`, `埋:ツールのフォルダのパス:=${path.join(d, '.tools')}`);
  };
  const none = f('a', '前提');
  assert.equal(none.status, 0, none.stdout + none.stderr);
  const some = f('b', 'スキルごとのツール');
  assert.equal(some.status, 1, some.stderr);
  assert.match(some.stdout, /\.tools に当たるものがない/);
});

test('まとめ.sql/前提ツールの版.sql: 前提のコマンドがない前提ツールと、版が違う前提ツールを「問題」にする', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE ツール(順, 名前, 区分, コマンド, 要る版, 見つかった版); CREATE TABLE ツールのファイル(順, 在る); CREATE TABLE ブラウザ(順, 本体, 画面なし)');
  db.exec("INSERT INTO ツール VALUES (1,'node','前提',1,NULL,NULL),(2,'git','前提',0,NULL,NULL),(3,'ajv','追加',NULL,'8','8'),(4,'eta','追加',NULL,'3','2'),(5,'playwright','追加',NULL,'1','1'); INSERT INTO ツールのファイル VALUES (3,1),(4,1),(5,1)");
  db.exec(スキル.readSql(part('まとめ.sql/前提ツールの版.sql')));
  assert.deepEqual(db.prepare('SELECT 順 FROM 問題 ORDER BY 順').all().map((r) => r.順), [2, 4, 5]);
  db.close();
});

test('まとめ.sql/つながり.sql: 先にある番号は合格し、ない番号と引用のない行は不合格', (t) => {
  const d = tmp(t);
  put(d, 'ids.txt', 'REQ-1\n本文\n');
  const 一覧 = { つながり: [{ 種類: '番号', 配列: '/items', 欄: 'ref', 先の形式: 'text', 先のファイル: 'ids.txt' }] };
  const f = (ref) => judgeSync({ rules: path.join(SKILLS, skillOf('まとめ.sql/つながり.sql'), 'scripts', 'shared', 'まとめ.sql/つながり.sql'), base: d, inputs: { 一覧: { 中身: 一覧 }, 中身: { 中身: { items: [{ ref }] } } } }).問題;
  assert.deepEqual(f('REQ-1'), []);
  assert.deepEqual(f('REQ-9').map((p) => p.理由), ['値 REQ-9 が ids.txt に語としてない']);
  const 引用 = { つながり: [{ 種類: '引用', 配列: '/items', ファイルの欄: 'f', 行の欄: 'n', 引用の欄: 'q' }] };
  const g = (n, q) => judgeSync({ rules: path.join(SKILLS, skillOf('まとめ.sql/つながり.sql'), 'scripts', 'shared', 'まとめ.sql/つながり.sql'), base: d, inputs: { 一覧: { 中身: 引用 }, 中身: { 中身: { items: [{ f: 'ids.txt', n, q }] } } } }).問題.map((p) => p.理由);
  assert.deepEqual(g(2, '本文'), []);
  assert.deepEqual(g(1, '本文'), ['ids.txt の 1 行に引用がない']);
  assert.deepEqual(g(9, '本文'), ['ids.txt は 3 行で、9 行がない']);
});

test('つながり: 一覧の「外れの案内」が、外れの行の前の理由と、後ろの次にすることになる', (t) => {
  const d = tmp(t);
  const つながり = [{ 種類: '引用', 配列: '/items', ファイルの欄: 'f', 行の欄: 'n', 引用の欄: 'q' }];
  const item = put(d, 'i.json', { items: [{ f: 'ない.md', n: 1, q: 'x' }] });
  const f = (list) => node([runner, '--スキル', path.join(SKILLS, 'checking-ui-breakage'), 'つながり', put(d, 'l.json', list), item, d]).stderr.trim().split('\n');
  const 外れ = '/items/0/f: ファイル ない.md がない。直し方: パスを直す';
  assert.deepEqual(f({ つながり }), [外れ]);
  assert.deepEqual(f({ 外れの案内: { 理由: '外れが {件数} 件ある', 次にすること: '直す' }, つながり }), ['理由: 外れが 1 件ある', 外れ, 'ユーザーが次にすること: 直す']);
});

test('まとめ.sql/テストケース.sql: 見本は 0、欄を消した JSON は 1', (t) => {
  const d = tmp(t);
  const j = JSON.parse(fs.readFileSync(path.join(samples, 'テストケース-結合.json'), 'utf8'));
  for (const f of fs.readdirSync(samples)) fs.copyFileSync(path.join(samples, f), path.join(d, f));
  const ok = write('まとめ.sql/テストケース.sql', `元=${path.join(d, 'テストケース-結合.json')}`);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  delete j.テストケース[0].確かめること;
  const ng = write('まとめ.sql/テストケース.sql', `元=${put(d, 'ng.json', j)}`);
  assert.equal(ng.status, 1, ng.stdout + ng.stderr);
  assert.match(ng.stderr, /確かめること/);
});

test('まとめ.sql/シナリオ.sql: 見本は 0、識別を書き換えた JSON は 1', (t) => {
  const d = tmp(t);
  const skill = path.join(SKILLS, skillOf('まとめ.sql/シナリオ.sql'));
  const f = (j) => node([writer, path.join(skill, 'scripts', '決まり', 'まとめ.sql/シナリオの確かめ.sql'), '--確かめ', '元=../references/シナリオの JSON の形.schema.json:決まり/まとめ.sql/形だけ.sql', `元=${put(d, 's.json', j)}`]);
  const j = JSON.parse(fs.readFileSync(path.join(samples, 'シナリオ-結合.json'), 'utf8'));
  const ok = f(j);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  j.シナリオ[0].識別 = '0000000000000000';
  const ng = f(j);
  assert.equal(ng.status, 1, ng.stdout + ng.stderr);
  assert.match(ng.stderr, /シナリオ\[0\]\.識別/);
});

test('まとめ.sql/ファイルがある.sql: あるは 0、ないは 1、パスが空は 2', (t) => {
  const d = tmp(t);
  const p = put(d, 'a.txt', 'x');
  assert.equal(cli('まとめ.sql/ファイルがある.sql', `ファイル:=${p}`).status, 0);
  assert.equal(cli('まとめ.sql/ファイルがある.sql', `ファイル:=${p}x`).status, 1);
  assert.equal(cli('まとめ.sql/ファイルがある.sql', 'ファイル:=').status, 2);
});

test('まとめ.sql/下書き.sql: 許す文がない下書きは 0 で shape を出し、形に合わない下書きは 1', (t) => {
  const d = tmp(t);
  const skill = path.join(SKILLS, skillOf('まとめ.sql/下書き.sql'));
  fs.mkdirSync(path.join(d, 'e2e'));
  const draft = JSON.parse(fs.readFileSync(path.join(skill, 'assets', '準備情報.json'), 'utf8'));
  draft.categories.環境.shape.shape.value = '許す文がない';
  draft.categories.環境.shape.runningUrl.value = 'http://127.0.0.1:4100/health';
  const f = (j) => node([path.join(SKILLS, '共通', 'scripts', 'shared', '順に動かす.mjs'), path.join(skill, 'scripts', '決まり/順に動かす.json'), 'check-preparation-draft', put(d, 'draft.json', j), path.join(d, 'e2e'), path.join(d, 'w.json')]);
  const ok = f(draft);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).shape, '許す文がない');
  assert.equal(JSON.parse(ok.stdout).runningUrl, 'http://127.0.0.1:4100/health');
  const ng = f({ meta: {} });
  assert.equal(ng.status, 1, ng.stderr);
  assert.match(ng.stderr, /準備情報\.schema\.json\)に合わない/);
});

const 仕分け行 = { ID: 'TC-1', 落ちた実行: '1', 分類: '準備の不足', 原因: 'x', '4 点の点検': 'なし', '判定(はいの数/人数)': 'なし', 根拠: 'x', 直したファイル: 'x', 直したか: 'はい', 変える前の確かめる文: 'x', 変えた後の確かめる文: 'x' };

test('まとめ.sql/仕分け.sql: 整った仕分けは 0、分類と直したかが合わないと 1', (t) => {
  const d = tmp(t);
  const f = (row) => write('まとめ.sql/仕分け.sql', `元=${put(d, 's.json', { 工程: '単体', 行: [row] })}`);
  const ok = f(仕分け行);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const ng = f({ ...仕分け行, 直したか: '不要' });
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /行\[0\]\.直したか: 分類が 準備の不足 なので「はい」のはず/);
});

test('まとめ.sql/記録.sql: 整った記録は 0、表の欄の空の値は 1', (t) => {
  const d = tmp(t);
  const 節 = (段) => ({ スキル: 's', 手順ごとの時刻: [{ 段, 始めた時刻: '1', 終えた時刻: '2' }], 実行したコマンド: [{ 時刻: '1', コマンド: 'c', サンドボックスの中か外か: '中', 終了コード: '0' }], 判定: [], 手順書で進められなかった点: [] });
  const f = (段) => write('まとめ.sql/記録.sql', `元=${put(d, 'r.json', { 節: [節(段)] })}`, '単位:=全体');
  const ok = f('1');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const ng = f('');
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /節\[0\]\.手順ごとの時刻\[0\]\.段: 空の値か文字列でない/);
  // 単位がファイルのときは、工程の値と、欄の外の欄も見る
  const 見本 = JSON.parse(スキル.readSql(path.join(SKILLS, skillOf('まとめ.sql/記録.sql'), 'scripts', 'tests', '見本の JSON', '記録.json')));
  const g = (j) => write('まとめ.sql/記録.sql', `元=${put(d, 'f.json', j)}`, '単位:=ファイル');
  const fine = g(見本);
  assert.equal(fine.status, 0, fine.stdout + fine.stderr);
  const bad = g({ ...見本, 工程: '試験', 余分: 1 });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /工程: 決まった値\(単体、結合、総合、なし\)の外/);
  assert.match(bad.stderr, /余分: 決まった欄の外の欄/);
});

test('まとめ.sql/写真の判定.sql: 判定のない画面を挙げ、直しが出ていない「崩れている」を「決まらない」に置き換える', () => {
  const rules = path.join(SKILLS, skillOf('まとめ.sql/写真の判定.sql'), 'scripts', 'shared', 'まとめ.sql/写真の判定.sql');
  const 一覧 = { 反映されていない疑い: false, 画面: [{ 画面のパス: '/a', 幅: 320, 後の写真: 'a.png', 画面の結果: '変わらない' }] };
  const f = (判定) => judgeSync({ rules, inputs: { 判定: { 中身: { 判定 } }, 一覧: { 中身: 一覧 } } });
  assert.deepEqual(f([]).問題.map((p) => p.場所 + p.理由), ['画面 /a(幅 320) の判定がない']);
  const r = f([{ 画面のパス: '/a', 幅: 320, 判定: '崩れている', 指摘の番号: [] }]);
  assert.equal(r.出す物?.判定?.判定[0]?.判定, '決まらない');
  const 直し = judgeSync({ rules, inputs: { 判定: { 中身: { 判定: [{ 画面のパス: '/a', 幅: 320, 判定: '崩れていない', 指摘の番号: [] }] } }, 一覧: { 中身: 一覧 }, 案: { 中身: { files: [{ status: '書く', fixes: [{ number: 1 }] }] } } } });
  assert.deepEqual(直し.問題.map((p) => p.場所 + p.理由), ['直した指摘 1 が、どの判定の指摘の番号にもない']);
});

test('まとめ.sql/同じ中身.sql: 同じは 0、違うと 1', (t) => {
  const d = tmp(t);
  const a = put(d, 'a', 'x'), b = put(d, 'b', 'x'), c = put(d, 'c', 'y');
  assert.equal(cli('まとめ.sql/同じ中身.sql', `下書き:=${a}`, `書いた:=${b}`).status, 0);
  const r = cli('まとめ.sql/同じ中身.sql', `下書き:=${a}`, `書いた:=${c}`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /中身が、書く中身と違う/);
});

test('まとめ.sql/引用.sql: 行にある引用は通し、ない引用を挙げる', (t) => {
  const d = tmp(t);
  put(d, 'a.css', 'a {\n  color: red;\n}\n');
  const rules = path.join(SKILLS, skillOf('まとめ.sql/引用.sql'), 'scripts', 'shared', 'まとめ.sql/引用.sql');
  const f = (引用) => judgeSync({ rules, base: d, inputs: { 中身: { 中身: { 記録: [{ ファイル: 'a.css', 行: 2, 引用 }] } }, 定数: { 中身: { 種類: 'skip', 番号: [0] } } } }).問題.map((p) => p.場所);
  assert.deepEqual(f('color: red;'), []);
  assert.deepEqual(f('color: blue;'), ['/記録/0/引用: a.css の 2 行から 2 行に引用がない。直し方: 行の番号か引用を直す']);
});
