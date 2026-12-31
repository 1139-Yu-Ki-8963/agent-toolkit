#!/usr/bin/env node
// 目的: render-ledger-html.mjs が、表の見出し 8 列と、機能の行(要確認の多い順)と、上の 1 行「要確認 <件数> 件(仕様 <件数> 件)」を HTML に直接書き、外のファイルへの参照を持たず、表の外の文が題と上の 1 行と「探す」だけで、モーダルの中身(つながった記載、承認したときの中身と今の中身、読めなかった資料の理由、上流につながらない記載)を HTML の中に持つことを確かめる。画面で機能の行を開くと要確認が 0 件の機能でも要件の行がすべて出て、検索の語があるときは語に当たる行だけが出ることも確かめる
// 引数: なし
// 読むもの: ../render-ledger-html.mjs、../../assets/ledger-template.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { COLS } from '../../../共通/scripts/台帳の部品.mjs';
import { renderLedgerHtml, verifyLedgerHtml } from '../../../共通/scripts/台帳の部品.mjs';
import { fingerprint } from '../../../共通/scripts/台帳の部品.mjs';
import { buildMarksScenario, tmpDir } from './ledger-fixture.mjs';

const tmp = tmpDir('render-ledger-html-');
try {
  const { db } = buildMarksScenario(path.join(tmp, 'a.db'));
  // 承認したときの中身と今の中身(REQ-0007 の基本設計)を出せるよう、承認と、承認した回の文を持たせる
  const old = '承認したときの BD-0005 の文';
  db.prepare("INSERT INTO approval(approval_id, kind, approved_by, approved_at, answer_text, content_hash) VALUES(1, 'つながり', '鈴木', '2026-12-01', '承認', 'h')").run();
  db.prepare("UPDATE req_basic_link SET approval_id = 1, bd_fp = ? WHERE req = 'REQ-0007'").run(fingerprint(old));
  db.prepare("INSERT INTO run(ran_at, reading_config) VALUES('2026-12-01', '{}')").run();
  db.prepare("INSERT INTO entry_version(spec_no, run_id, doc, line, heading, text, fp) VALUES('BD-0005', 2, 'docs/b.md', 1, '見出し', ?, ?)").run(old, fingerprint(old));
  // script を閉じる文字の並びを持つ文があっても、HTML の中の JSON が壊れない
  db.prepare("UPDATE requirement SET text = '危ない </script><b>文' WHERE spec_no = 'REQ-0001'").run();
  const r = renderLedgerHtml(db, { css: ':root{--so-fg:#000}', themeJs: '/* so-theme */' });
  const html = r.html;
  assert.deepEqual([r.要確認, r.仕様], [9, 12]);
  // 上の 1 行と題
  assert.ok(html.includes('<p class="so-sub" id="meta">要確認 9 件(仕様 12 件)</p>'));
  // 受入条件 2(表の見出しが 8 列)を確かめるため、画面のほかの表と混ざらないように、id が main の表の中身だけを取り出す
  const table = /<table id="main"[^>]*>(.*?)<\/table>/s.exec(html)[1];
  // 見出しの行は、表の最初の行にある
  const head = /<tr>(.*?)<\/tr>/s.exec(table)[1];
  // 見出しの文字は、span で囲む列と囲まない列がある
  assert.deepEqual([...head.matchAll(/<th[^>]*>(?:<span>)?([^<]+)/g)].map((m) => m[1]), ['番号', '機能 / 仕様', ...COLS]);
  // 受入条件 10(機能の行は、要確認の多い順)を確かめるため、機能の行だけを、出た順に、名前と欄の印に分けて取り出す
  const groups = [...table.matchAll(/<tr class="g"[^>]*><td><\/td><td>([^<]*)<\/td>(.*?)<\/tr>/gs)].map((m) => [m[1], [...m[2].matchAll(/<td class="m (ng|ok|na)">(✕|●|−|対象外|)<\/td>/g)].map((x) => x[2])]);
  assert.deepEqual(groups.map((g) => g[0]), ['貸出 要確認 8 件', '返却 要確認 1 件']);
  assert.ok(groups.every((g) => g[1].length === 6));
  assert.deepEqual(groups[1][1], ['✕', '−', '−', '−', '−', '✕'], '返却: REQ-0002 の基本設計と総合テストが ✕、ほかは REQ-0003 の書かないと承認済み');
  // 受入条件 7(外のファイルへの参照がない)を確かめるため、外のファイルを読む書き方(<script src>、<link>、<img>、@import、url()、http)をまとめて探す
  assert.ok(!/<script[^>]*\ssrc=|<link\s|<img\s|@import|url\(|https?:\/\//.test(html), '外のファイルへの参照');
  // 受入条件 8(表のほかに画面に出る文は、題と上の 1 行だけで、検索欄は「探す」を持つ)を確かめるため、表と script と style と dialog とタグを取り除き、残る文を見る
  const visible = html.replace(/<style>.*?<\/style>/gs, '').replace(/<script[^>]*>.*?<\/script>/gs, '').replace(/<table.*?<\/table>/gs, '').replace(/<dialog.*?<\/dialog>/gs, '').replace(/<title>.*?<\/title>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(visible, '仕様管理票 要確認 9 件(仕様 12 件)');
  assert.ok(html.includes('placeholder="探す"'));
  assert.ok(html.includes('/* so-theme */') && html.includes('--so-fg:#000'), '共通の CSS と切り替えの JS を入れる');
  // 埋め込んだ JSON が壊れず、script を閉じる文字の並びも持たないことを確かめるため、id が ledger-data の script の中身だけを取り出す
  const json = /<script id="ledger-data" type="application\/json">(.*?)<\/script>/s.exec(html)[1];
  const data = JSON.parse(json);
  assert.ok(!json.includes('</script>'));
  assert.equal(data.rows.find((x) => x[0] === 'REQ-0001')[2], '危ない </script><b>文');
  assert.equal(data.rows.length, 12);
  assert.deepEqual(data.rows.find((x) => x[0] === 'REQ-0007')[4], [3, 1, 1, 1, 1, 1]);
  // モーダルの中身: ✕ の欄は、承認したときの中身と今の中身と、承認した日と人を持つ
  const cell = data.detail['REQ-0007'].基本設計[0];
  assert.equal(cell[0], 'BD-0005');
  assert.ok(cell[2].includes('BD-0005 の今の文') && cell[2].includes(old) && cell[2].includes('2026-12-01') && cell[2].includes('鈴木'), cell[2]);
  // 何が無いか
  assert.ok(data.detail['REQ-0004'].詳細設計[0][2].includes('下流の詳細設計がない'));
  assert.ok(data.detail['REQ-0002'].基本設計[0][2].includes('下流の基本設計がない'));
  assert.ok(data.detail['REQ-0002'].コード[0][2].includes('たどれない'));
  assert.ok(data.detail['REQ-0003'].基本設計[0][2].includes('書かないと承認済み'));
  assert.ok(data.detail['REQ-0008'].基本設計.some((x) => x[2].includes('問い合わせ中')));
  assert.ok(data.detail['REQ-0009'].基本設計[0][2].includes('文書から消えた'));
  // 列の見出しのモーダル: 読めなかった資料の件数と理由、上流につながらない記載
  assert.deepEqual(data.files.基本設計.find((x) => x[1] === '読めなかった'), ['docs/基本設計/画面一覧.docx', '読めなかった', '.docx は読めない']);
  assert.deepEqual(data.unlinked.コード, [['src/b.ts', 1]]);
  assert.ok(data.unlinked.基本設計.every((x) => x.length === 3));
  assert.ok(data.unlinked.単体テスト.length === 0);
  // 書いた HTML の確かめ: 合うときは外れが 0 件で、決まりから外れた HTML は、外れを挙げる
  const v = verifyLedgerHtml(html);
  assert.deepEqual(v.errors, []);
  assert.deepEqual([v.要確認, v.仕様], [9, 12]);
  const errsOf = (h) => verifyLedgerHtml(h).errors.join('、');
  // 次の 6 行は、書き出した HTML の 1 か所だけを壊し、壊した所を言う外れの文が出ることを確かめる
  assert.match(errsOf(html.replace('要確認 9 件(仕様 12 件)</p>', '要確認 8 件(仕様 12 件)</p>')), /件数/);
  assert.match(errsOf(html.replace('placeholder="探す"', 'placeholder="x"')), /探す/);
  assert.match(errsOf(html.replace('<head>', '<head><link rel="stylesheet" href="a.css">')), /外のファイル/);
  assert.match(errsOf(html.replace('<h1>仕様管理票</h1>', '<h1>仕様管理票</h1><p>余計な文</p>')), /表の外の文/);
  assert.match(errsOf(html.replace('貸出 要確認 8 件', '貸出 要確認 0 件')), /要確認/);
  assert.match(errsOf(html.replace('<th class="m" data-open="files:コード"><span>コード</span></th>', '')), /8 列/);
  // JSON の前に余計な文字を入れて、読めない JSON にする
  assert.match(errsOf(html.replace(/"ledger-data" type="application\/json">/, '"ledger-data" type="application/json">{"rows":[],')), /JSON|モーダル/);
  // 同じ DB なら、同じ HTML
  assert.equal(renderLedgerHtml(db, { css: ':root{--so-fg:#000}', themeJs: '/* so-theme */' }).html, html);
  // 要件側の文だけが承認のあとに変わったとき、基本設計の行に、承認したときの要件の中身と今の中身が出る
  const reqOld = db.prepare("SELECT v.text AS text FROM req_basic_link l JOIN entry_version v ON v.spec_no = l.req AND v.fp = l.req_fp WHERE l.req = 'REQ-0001'").get().text;
  db.prepare("UPDATE requirement SET text = '要件だけ変えた文', fp = ? WHERE spec_no = 'REQ-0001'").run(fingerprint('要件だけ変えた文'));
  const drifted = renderLedgerHtml(db, { css: ':root{--so-fg:#000}', themeJs: '/* so-theme */' }).html;
  assert.ok(drifted.includes(`(上流 REQ-0001 が承認のあとに変わった。承認したときの中身: ${reqOld}。今の中身: 要件だけ変えた文)`));
  // ない工程は「対象外」、「書かない」の承認は「−」を出し、書いた HTML の確かめに合格する
  db.prepare("DELETE FROM source_file WHERE layer = '結合テスト'").run();
  const na = renderLedgerHtml(db, { css: ':root{--so-fg:#000}', themeJs: '/* so-theme */' }).html;
  assert.deepEqual(verifyLedgerHtml(na).errors, []);
  assert.ok(na.includes('<td class="m na">対象外</td>'));
  // 詳細のモーダルの中身は、id が ledger-data の script の中の JSON にある
  const naData = JSON.parse(/<script id="ledger-data" type="application\/json">(.*?)<\/script>/s.exec(na)[1]);
  assert.deepEqual(naData.detail['REQ-0004'].結合テスト, [['REQ-0004', 'なし', 'この工程のファイルがないため、対象外']]);
  assert.equal(naData.rows.find((x) => x[0] === 'REQ-0003')[4][0], 0);
  // 機能の全部の欄が「書かない」の承認なら、機能の行も −
  db.prepare("UPDATE requirement SET feature = (SELECT id FROM feature WHERE name = '返却') WHERE spec_no = 'REQ-0003'").run();
  db.prepare("DELETE FROM requirement WHERE spec_no = 'REQ-0002'").run();
  const only = renderLedgerHtml(db, { css: ':root{--so-fg:#000}', themeJs: '/* so-theme */' }).html;
  // 機能の行の要確認が 0 件で、疎通の記号が「−」であることを、並びごと確かめる
  assert.match(only, /返却 要確認 0 件<\/td><td class="m ok">−<\/td>/);
  // 画面の動き: 要確認が 0 件の機能を開いても要件の行がすべて出る。検索の語があるときは、語に当たる行だけが出る
  const els = {};
  const on = {};
  const el = (id) => (els[id] ??= { value: '', innerHTML: '', textContent: '', addEventListener(t, f) { on[`${id}:${t}`] = f; } });
  // 詳細のモーダルの中身は、id が ledger-data の script の中の JSON にある
  const data2 = /<script id="ledger-data" type="application\/json">(.*?)<\/script>/s.exec(only)[1];
  el('ledger-data').textContent = data2;
  // 画面の動きのスクリプトは、属性のない script のうち、const DATA で始まるもの
  vm.runInNewContext(/<script>\s*(const DATA.*?)<\/script>/s.exec(only)[1], { document: { getElementById: el, addEventListener(t, f) { on[`document:${t}`] = f; } } });
  // 要件の行は、data-open の「row:」の後ろに番号を持つ
  const shownNos = () => [...els.main.innerHTML.matchAll(/data-open="row:([^"]+)"/g)].map((m) => m[1]);
  const nosOf = (g) => JSON.parse(data2).rows.filter((x) => x[1] === g).map((x) => x[0]);
  const open = (g) => on['document:click']({ target: { closest: (s) => (s === 'tr.g' ? { dataset: { g } } : null) } });
  assert.deepEqual(shownNos(), []);
  open('返却');
  assert.ok(nosOf('返却').length > 0);
  assert.deepEqual(shownNos(), nosOf('返却'));
  els.q.value = nosOf('貸出')[0];
  on['q:input']();
  assert.deepEqual(shownNos(), [nosOf('貸出')[0]]);
  db.close();
  console.log('render-ledger-html.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
