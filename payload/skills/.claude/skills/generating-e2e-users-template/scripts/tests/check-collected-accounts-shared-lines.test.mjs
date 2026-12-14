#!/usr/bin/env node
// 目的: check-collected-accounts.mjs が、同じ ID の行を 2 つ持つ宣言したファイルで、区分の欄を決めた文の行と見出しの行を両方の件の根拠に入れた結果(文の行を 1 つ目の根拠に置く)を、重なりとせずに終了コード 0 で通し(文の行を同じ ID の 2 件だけが共有するときも同じ)、同じアカウントの行を 2 回書いた結果は終了コード 1 にすることと、1 行に 2 つの値の組を持つ INSERT の行を ID ごとのアカウントの行とすることと、ID と同じ字を持つ権限の表の行を同じ ID の 2 行が共有しても、それぞれが自分の行を持てば通し、同じアカウントの行を 2 回書いた件は、片方がほかの行を足していても件の並びによらずに止めることと、宣言したファイルの中か外かを根拠の順によらずに決めることと、終了コード 1 のときに標準エラーの最後の行に流し直してよいか(「決まらない」の行か件があるときは「できない」、選択肢にない値だけのときは「できる」)を出すことと、読むファイルの一覧(読むファイルの一覧.json)のファイルを、accounts と outsideDeclared の件のアカウントの行にも noAccountFiles にも書かなかった結果(所属を引いた行だけを根拠に持つときを含む)を終了コード 1 にし、noAccountFiles に足すと終了コード 0 にすることと、件の ID の値を持つ行を持つファイルを noAccountFiles に入れた結果を、そのパスと行の番号を出して終了コード 1 にし、ID の言及の行を idLines に挙げると終了コード 0 にすることを、架空のリポジトリで確かめる
// 引数: なし
// 読むもの: 1 つ上の check-collected-accounts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-collected-accounts.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-collected-shared-test-'));
const repo = path.join(root, 'repo');
const work = path.join(root, 'work');
const run = (result) => {
  fs.writeFileSync(path.join(work, '集めたアカウントの結果.json'), JSON.stringify(result));
  return spawnSync(process.execPath, [script, path.join(work, '集めたアカウントの結果.json'), repo], { encoding: 'utf8' });
};
try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.mkdirSync(work);
  // 宣言したファイル。同じ ID の行が 2 つ(店舗ごと)あり、区分の欄(呼び名)を決めた文の行が表の前にある
  fs.writeFileSync(path.join(repo, 'docs', '利用者.md'), [
    '# 利用者',
    'ログインに使う利用者は、この表に載っているものだけ',
    '呼び名は、テストケースの「だれ:」で利用者を指す名前です。',
    '| ログイン名 | 役職名 | 呼び名 | 権限 | 店舗 |',
    '|---|---|---|---|---|',
    '| ten-a | 店長 | 店長A | viewer | 北店 |',
    '| ten-a | 店長 | 店長A | viewer | 南店 |',
    '| ten-b | 店長 | 店長B | viewer | 北店 |',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(repo, 'docs', 'seed.json'), ['[', '  {"loginId": "extra-user", "role": "viewer"}', ']', ''].join('\n'));
  fs.writeFileSync(path.join(repo, 'docs', '手順.md'), ['# 手順', '画面を開いてから、ログインする。', ''].join('\n'));
  const sentence = { path: 'docs/利用者.md', line: 3, quote: '呼び名は、テストケースの「だれ:」で利用者を指す名前です。' };
  const header = { path: 'docs/利用者.md', line: 4, quote: '呼び名' };
  const row = (line, id, title, store) => ({ id, permission: 'viewer', belong: store, assignments: [], status: null, title, titleField: '呼び名', active: '有効', evidence: [sentence, header, { path: 'docs/利用者.md', line, quote: `| ${id} | 店長 | ${title} | viewer | ${store} |` }] });
  const outside = { id: 'extra-user', permission: 'viewer', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/seed.json', line: 2, quote: '"loginId": "extra-user", "role": "viewer"' }] };
  const base = {
    accounts: [row(6, 'ten-a', '店長A', '北店'), row(7, 'ten-a', '店長A', '南店'), row(8, 'ten-b', '店長B', '北店')],
    declared: { path: 'docs/利用者.md', line: 2, quote: 'ログインに使う利用者は、この表に載っているものだけ' },
    outsideDeclared: [outside],
  };

  // N: 区分の欄を決めた文の行と見出しの行は、多くの件が共有するので、重なりに数えない
  let r = run(base);
  assert.equal(r.status, 0, `同じ ID の 2 つの行が、区分の欄を決めた文の行と見出しの行を共有しても 0(${r.stderr})`);
  // 同じアカウントの行を 2 回書いた結果は、今のとおり 1
  r = run({ ...base, accounts: [...base.accounts, row(6, 'ten-a', '店長A', '北店')] });
  assert.equal(r.status, 1, '同じアカウントの行を 2 回書いた結果は 1');
  assert.ok(r.stderr.includes('docs/利用者.md:6 から') && r.stderr.includes('重ねて書いている'), `重なったアカウントの行の場所を出す(${r.stderr})`);
  // 区分の欄を決めた文の行を、同じ ID の 2 件だけが共有するときも 0
  r = run({ ...base, accounts: base.accounts.slice(0, 2) });
  assert.equal(r.status, 0, `同じ ID の 2 件だけが区分の欄を決めた文の行を共有しても 0(${r.stderr})`);
  // 1 行に 2 つの値の組を持つ INSERT の行は、ID ごとにアカウントの行とする
  fs.writeFileSync(path.join(repo, 'docs', 'seed.sql'), "INSERT INTO users (login_id, role) VALUES ('m-1', 'viewer'), ('m-2', 'viewer');\n");
  const tuple = (id) => ({ id, permission: 'viewer', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/seed.sql', line: 1, quote: `('${id}', 'viewer')` }] });
  r = run({ accounts: [tuple('m-1'), tuple('m-2')] });
  assert.equal(r.status, 0, `1 行の 2 つの値の組の 2 件は 0(${r.stderr})`);
  r = run({ accounts: [tuple('m-1'), tuple('m-2'), tuple('m-1')] });
  assert.equal(r.status, 1, '1 行の値の組の同じ ID を 2 回書いた結果は 1');
  fs.rmSync(path.join(repo, 'docs', 'seed.sql'));
  // ID と同じ字を持つ権限の表の行を、同じ ID の 2 行が共有しても、それぞれが自分の行を持てば重ならない
  fs.writeFileSync(path.join(repo, 'docs', '管理者.md'), ['| ログイン名 | 権限番号 | 店舗 |', '|---|---|---|', '| admin | 1 | 北店 |', '| admin | 1 | 南店 |', ''].join('\n'));
  fs.writeFileSync(path.join(repo, 'docs', '権限.md'), ['| 番号 | 名前 |', '|---|---|', '| 1 | admin |', ''].join('\n'));
  const adminRow = (line, store) => ({ id: 'admin', permission: 'admin', belong: store, assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/管理者.md', line, quote: `| admin | 1 | ${store} |` }, { path: 'docs/権限.md', line: 3, quote: '| 1 | admin |' }] });
  r = run({ accounts: [adminRow(3, '北店'), adminRow(4, '南店')] });
  assert.equal(r.status, 0, `ID と同じ字を持つ権限の行を、同じ ID の 2 行が共有しても 0(${r.stderr})`);
  r = run({ accounts: [adminRow(3, '北店'), adminRow(4, '南店'), adminRow(3, '北店')] });
  assert.equal(r.status, 1, '権限の行を共有する件でも、同じアカウントの行を 2 回書いた結果は 1');
  // 同じアカウントの行を 2 回書いた件は、片方がほかの行を足していても、件の並びによらずに止まる
  const twoLines = { ...adminRow(3, '北店'), evidence: [...adminRow(3, '北店').evidence, { path: 'docs/管理者.md', line: 4, quote: '| admin | 1 | 南店 |' }] };
  r = run({ accounts: [adminRow(3, '北店'), twoLines] });
  assert.ok(r.status === 1 && r.stderr.includes('$.accounts[0]: ID admin を docs/管理者.md:3 から $.accounts[1] と重ねて書いている'), `1 件目だけの行がない結果は 1(${r.stderr})`);
  r = run({ accounts: [twoLines, adminRow(3, '北店')] });
  assert.ok(r.status === 1 && r.stderr.includes('$.accounts[1]: ID admin を docs/管理者.md:3 から $.accounts[0] と重ねて書いている'), `並びを変えても 1(${r.stderr})`);
  // 宣言したファイルの中か外かは、根拠の順によらない
  const declaredAdmin = { declared: { path: 'docs/管理者.md', line: 1, quote: 'ログイン名' }, accounts: [3, 4].map((line) => { const a = adminRow(line, line === 3 ? '北店' : '南店'); return { ...a, evidence: [...a.evidence].reverse() }; }) };
  r = run(declaredAdmin);
  assert.equal(r.status, 0, `権限の行を先に置いても宣言したファイルの行とする(${r.stderr})`);
  // 件がアカウントの行として引く ID の行は、noAccountFiles のファイルにあっても止めない(結果に書かれているため)
  r = run({ ...declaredAdmin, noAccountFiles: ['docs/権限.md'] });
  assert.equal(r.status, 0, `件が引く ID の行だけを持つファイルは、noAccountFiles に入れても 0(${r.stderr})`);
  fs.rmSync(path.join(repo, 'docs', '管理者.md'));
  fs.rmSync(path.join(repo, 'docs', '権限.md'));
  // 終了コード 1 のときは、標準エラーの最後の行に、流し直してよいかを出す(選択肢を並べる指摘は語「決まらない」を持っても流し直せる)
  const lastLine = (res) => res.stderr.trim().split('\n').pop();
  r = run({ ...base, accounts: [{ ...base.accounts[0], active: 'たぶん有効' }, ...base.accounts.slice(1)] });
  assert.equal(lastLine(r), '流し直し: できる', `選択肢にない active の値は、流し直せる(${r.stderr})`);
  r = run({ ...base, undecided: [{ path: 'docs/利用者.md', line: 6, question: '問い 3' }] });
  assert.ok(lastLine(r).startsWith('流し直し: できない'), `「決まらない」の行があるときは、流し直せない(${r.stderr})`);
  r = run({ ...base, accounts: [{ ...base.accounts[0], active: '決まらない' }, ...base.accounts.slice(1)] });
  assert.ok(lastLine(r).startsWith('流し直し: できない'), `active が「決まらない」の件があるときは、流し直せない(${r.stderr})`);

  // P: 読むファイルの一覧のファイルを、どこにも書かなかった結果は 1
  fs.writeFileSync(path.join(work, '読むファイルの一覧.json'), JSON.stringify({ files: ['docs/seed.json', 'docs/利用者.md', 'docs/手順.md'], notSelected: [], tables: [] }));
  r = run(base);
  assert.equal(r.status, 1, '読むファイルの 1 つをどこにも書かなかった結果は 1');
  assert.ok(r.stderr.includes('読むファイル docs/手順.md が'), `どこにも書かなかったファイルのパスを出す(${r.stderr})`);
  r = run({ ...base, outsideDeclared: [] });
  assert.equal(r.status, 1, '宣言したファイルの外の行を省いた結果は 1');
  assert.ok(r.stderr.includes('読むファイル docs/seed.json が'), `外の行を省いたファイルのパスを出す(${r.stderr})`);
  // アカウントの行を持たないファイルの一覧に足すと 0
  r = run({ ...base, noAccountFiles: ['docs/手順.md'] });
  assert.equal(r.status, 0, `アカウントの行を持たないファイルの一覧に足すと 0(${r.stderr})`);
  // アカウントの行を持つファイルを noAccountFiles に入れて外の行を省いた結果は、そのファイルのパスと行の番号を出して 1
  // (宣言したファイルの ID ten-a の、ほかのファイルの行を省いた結果)
  fs.writeFileSync(path.join(repo, 'docs', '古い一覧.json'), ['[', '  {"loginId": "ten-a", "role": "manager"}', ']', ''].join('\n'));
  fs.writeFileSync(path.join(work, '読むファイルの一覧.json'), JSON.stringify({ files: ['docs/seed.json', 'docs/利用者.md', 'docs/手順.md', 'docs/古い一覧.json'], notSelected: [], tables: [] }));
  r = run({ ...base, noAccountFiles: ['docs/手順.md', 'docs/古い一覧.json'] });
  assert.ok(r.status === 1 && r.stderr.includes('$.noAccountFiles: docs/古い一覧.json は、どの件もアカウントの行として引かない、件の ID の値を持つ行を持つ(docs/古い一覧.json:2(ID ten-a))'), `アカウントの行を持つファイルを noAccountFiles に入れると、パスと行の番号を出して 1(${r.stderr})`);
  fs.rmSync(path.join(repo, 'docs', '古い一覧.json'));
  fs.writeFileSync(path.join(work, '読むファイルの一覧.json'), JSON.stringify({ files: ['docs/seed.json', 'docs/利用者.md', 'docs/手順.md'], notSelected: [], tables: [] }));
  // ほかの語の一部の ID は当てない(手順.md の「ログイン」は ID ではない)
  r = run({ ...base, accounts: [...base.accounts], noAccountFiles: ['docs/手順.md'] });
  assert.equal(r.status, 0, `ID の値を持たないファイルは noAccountFiles に入れられる(${r.stderr})`);
  // アカウントの行でない、ID の言及の行(手順書の文)は、idLines に行の番号を挙げれば、noAccountFiles に入れられる
  fs.writeFileSync(path.join(repo, 'docs', '案内.md'), ['# 案内', 'テストでは ten-a でログインする。', 'Log in as ten-a.', 'See ten-a.example for details.', 'Use ten-a._x and ten-a.@x here', ''].join('\n'));
  fs.writeFileSync(path.join(work, '読むファイルの一覧.json'), JSON.stringify({ files: ['docs/seed.json', 'docs/利用者.md', 'docs/手順.md', 'docs/案内.md'], notSelected: [], tables: [] }));
  r = run({ ...base, noAccountFiles: ['docs/手順.md'] });
  assert.ok(r.status === 1 && r.stderr.includes('読むファイル docs/案内.md が'), `ID の言及の行だけのファイルを書かないと 1(${r.stderr})`);
  r = run({ ...base, noAccountFiles: ['docs/手順.md', 'docs/案内.md'] });
  assert.ok(r.status === 1 && r.stderr.includes('docs/案内.md:2(ID ten-a)') && r.stderr.includes('idLines に入れてください'), `idLines なしで入れると、行の番号と idLines の直し方を出して 1(${r.stderr})`);
  // ID のすぐ後ろが文の終わりの . の行(3 行目)は当て、. のあとに英数字が続く行(4 行目)は、ほかの語の一部なので当てない
  assert.ok(r.stderr.includes('docs/案内.md:3(ID ten-a)') && !r.stderr.includes('docs/案内.md:4(') && !r.stderr.includes('docs/案内.md:5('), `文の終わりの . の前の ID は当て、. のあとに英数字か _ @ - が続くほかの語の一部は当てない(${r.stderr})`);
  r = run({ ...base, noAccountFiles: ['docs/手順.md', { path: 'docs/案内.md', idLines: [2, 3] }] });
  assert.equal(r.status, 0, `ID の言及の行を idLines に挙げると 0(${r.stderr})`);
  r = run({ ...base, noAccountFiles: ['docs/手順.md', { path: 'docs/案内.md', idLines: [1] }] });
  assert.ok(r.status === 1 && r.stderr.includes('idLines の 1 行目は、件の ID の値を持たない'), `ID の値を持たない行を idLines に挙げると 1(${r.stderr})`);
  // step 4-2 のとおり、idLines の 1 行(6 行目)をアカウントの行に直して outsideDeclared と includeIds に足し、idLines から外しても、ファイルは noAccountFiles に残せ、ほかの idLines の行(2 行目と 3 行目)を残せる
  fs.appendFileSync(path.join(repo, 'docs', '案内.md'), '| ten-a | manager | 南店 |\n');
  const promoted = { id: 'ten-a', permission: 'manager', belong: '南店', assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/案内.md', line: 6, quote: '| ten-a | manager | 南店 |' }] };
  r = run({ ...base, outsideDeclared: [outside, promoted], includeIds: ['ten-a'], noAccountFiles: ['docs/手順.md', { path: 'docs/案内.md', idLines: [2, 3] }] });
  assert.equal(r.status, 0, `アカウントの行に直した行は止めず、ほかの idLines の行を残せる(${r.stderr})`);
  fs.rmSync(path.join(repo, 'docs', '案内.md'));
  fs.writeFileSync(path.join(work, '読むファイルの一覧.json'), JSON.stringify({ files: ['docs/seed.json', 'docs/利用者.md', 'docs/手順.md'], notSelected: [], tables: [] }));
  // 読むファイルの一覧にないファイルは、この一覧に入れられない
  r = run({ ...base, noAccountFiles: ['docs/手順.md', 'docs/ない.md'] });
  assert.equal(r.status, 1, '読むファイルの一覧にないファイルを一覧に入れると 1');
  // 所属を引いた行だけを根拠に持つファイルは、アカウントの行を持たないので、出たことにしない
  fs.writeFileSync(path.join(repo, 'docs', '店舗.md'), ['| 番号 | 店舗 |', '|---|---|', '| 1 | 北店 |', ''].join('\n'));
  fs.writeFileSync(path.join(work, '読むファイルの一覧.json'), JSON.stringify({ files: ['docs/seed.json', 'docs/利用者.md', 'docs/手順.md', 'docs/店舗.md'], notSelected: [], tables: [] }));
  const withStore = { ...base, noAccountFiles: ['docs/手順.md'], accounts: [{ ...base.accounts[0], evidence: [...base.accounts[0].evidence, { path: 'docs/店舗.md', line: 3, quote: '| 1 | 北店 |' }] }, ...base.accounts.slice(1)] };
  r = run(withStore);
  assert.ok(r.status === 1 && r.stderr.includes('読むファイル docs/店舗.md が'), `所属を引いた行だけを根拠に持つファイルは、出たことにしない(${r.stderr})`);
  r = run({ ...withStore, noAccountFiles: ['docs/手順.md', 'docs/店舗.md'] });
  assert.equal(r.status, 0, `所属を引いた行だけのファイルは、アカウントの行を持たないファイルの一覧に入れられる(${r.stderr})`);
  console.log('check-collected-accounts-shared-lines.test.mjs: すべて合格');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
