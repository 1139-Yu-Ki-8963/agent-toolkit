#!/usr/bin/env node
// 目的: render-html.js(テストケースの JSON から書く今の版)が、基準の版(コミット 6cfb65e2 の render-html.js。テストケースの md から書く版)と、サイドバーの項目(行き先、名前、件数)と、節の見出しと並びが同じ画面を書くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ./.baseline/render-html.js(基準の版の写し)、見本の JSON(このフォルダの 見本の JSON/ か black-box-samples/ の *.json)、../render-html.js、../../assets/skill-output.css
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは、画面の作りが基準の版から外れている
// 流し方: node --test scripts/tests/render-html-baseline.test.mjs
// 同じテストケースのデータを、今の版には JSON のまま、基準の版には md と指摘の材料の JSON に書き直して渡す。
// 基準の版から変えてよいのは、入力、テストケースの一覧とモーダル、共通の見た目、サイドバーの頭の見出しと項目の並びなので、サイドバーは項目の集まり(並びを問わない)と、節の見出しだけを比べる。 トップの欄 シナリオのファイル を持つ JSON(一覧の列、選択、帯が基準の版にない)は、比べない。
// このファイルと ./.baseline/render-html.js は、designing-black-box-test-cases と automating-e2e-test-execution と setting-up-test-case-provisional-values の scripts/tests に、見本の置き場の行以外は同じ字で置く
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const { validate: validateRules, assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
// 見本を書き換えた JSON でも、識別の食い違いでなく、書き換えた中身だけを見るため、識別を作り直してから確かめる
const validate = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return validateRules(c); };
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-baseline-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 基準の版が読む、テスト観点表の 3 つの表(references/テスト観点表.md と同じ値)
const VIEW_TABLE = ['## 縦軸', '', '| 品質特性 |', '|---|', ...['機能性', '相互運用性', 'セキュリティ', '信頼性', '使用性', '効率性', '保守性', '移植性'].map((x) => '| ' + x + ' |'), '',
  '## 横軸', '', '| ハイレベルなテスト観点 | 説明 |', '|---|---|', '| 機能 | 働き |', '| データ | 値 |', '| 状態 | いつもと違う状況 |', '| 操作 | 操作のしかた |', '',
  '## 工程ごとに使う行', '', '| 工程 | 使う行 | 説明 |', '|---|---|---|',
  '| 単体 | 機能性 | 単体テストでは、1 つの画面が仕様どおりに動くかを見るので、機能性の行だけを見る。 |',
  '| 結合 | 機能性、相互運用性 | 結合テストでは、業務の流れの中で見る。 |',
  '| 総合 | 機能性、相互運用性、セキュリティ、信頼性、使用性、効率性、移植性 | 総合テストでは、システム全体を見る。 |', ''].join('\n');

// 表の 1 マスが崩れないように、値の | を \| に、改行を空白に置き換える
const cell = (s) => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.map(cell).join(' | ') + ' |')].join('\n');
const list = (a) => (a.length ? a.join('、') : 'なし');
const tags = (l) => l.map((n) => '仮-' + n).join(' ');

// テストケースの JSON を、基準の版が読む md に書き直す
function toMd(J) {
  const N = J.節, st = N.今回の状態;
  const cases = J.テストケース.map((c) => {
    const p = c.前提条件, r = c.結果;
    return [c.ID, c.対象, c.テスト観点, c.確かめること, c.テスト技法.join('、'),
      '実施する利用者: ' + p.実施する利用者.役割 + ' ' + tags(p.実施する利用者.仮の番号) + ' 開始する画面: ' + p.開始する画面.名前 + ' ' + tags(p.開始する画面.仮の番号) + ' 事前のデータ: ' + p.事前のデータ.内容 + ' ' + tags(p.事前のデータ.仮の番号),
      list(c.先に行うテストケース), c.準備,
      c.手順.map((s, i) => (i + 1) + '. ' + s.手順).join(' '), c.手順.map((s, i) => (s.期待結果 ? (i + 1) + '. ' + s.期待結果 : '')).filter(Boolean).join(' '),
      r.結果 === '保留' ? '保留(' + r.保留の理由 + ')' : r.結果 === '実行前' ? '' : r.結果, r.実際の結果.join(' '), r.実施日, r.実施者, r.証跡.map((e) => e.パス).join(' ')];
  });
  const head = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', '結果(合格、不合格、保留)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
  const state = [['回', st.回], ['前の回の md', st.前の回], ['調べた候補', st.調べた候補], ['この工程に影響のある指摘', list(st.この工程に影響のある指摘)], ['消えた指摘', list(st.消えた指摘)], ['増えた指摘', list(st.増えた指摘)], ['残った指摘', list(st.残った指摘)],
    ['仮に決めた点の件数', '前の回 ' + (st.仮に決めた点の件数.前の回 == null ? 'なし' : st.仮に決めた点の件数.前の回) + ' 件、今回 ' + st.仮に決めた点の件数.今回 + ' 件'],
    ['追加したテストケース', list(st.追加したテストケース)], ['消したテストケース', list(st.消したテストケース)], ['中身が変わったテストケース', st.中身が変わったテストケース.length ? st.中身が変わったテストケース.map((x) => x.ID + '(' + x.作り直した列.join('、') + ')').join('、') : 'なし'],
    ['これまでに振った最大の番号', 'テストケース ' + st.これまでに振った最大の番号.TC + '、仮 ' + st.これまでに振った最大の番号.仮]];
  const T = ['境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'];
  return ['# ' + J.工程 + 'のテストケース', '', '- テストベース: ' + J.テストベース.join('、'), '- 確かめる範囲: ' + J.確かめる範囲, '- テスト環境: ' + J.テスト環境, '', table(head, cases), '',
    '## 今回の状態', '', table(['項目', '値'], state), '',
    '## 網羅', '', table(['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'], N.網羅.map((x) => [x.確かめるべきもの, x.種類, x.テストケース.join('、'), x.網羅, x.確かめていない理由])), '',
    '## 仕様のトレーサビリティ', '', table(['行', '原文', '扱い', '決まり', '挙げた人', 'テストケース', '期待結果の導き方か理由'], N.トレーサビリティ.map((x) => [x.ファイル + ':' + x.開始行 + (x.終了行 !== x.開始行 ? '-' + x.終了行 : ''), x.原文, x.扱い, x.決まり ? x.決まり.番号 + ' ' + x.決まり.文 : '', x.挙げた人, list(x.テストケース), x.期待結果の導き方か理由])), '',
    '## テスト技法の選定', '', table(['テスト条件', ...T], N.テスト技法の選定.map((x) => [x.テスト条件, ...T.map((t) => x.技法[t].判定 + ': ' + x.技法[t].理由 + (x.技法[t].指摘 ? '(' + x.技法[t].指摘 + ')' : ''))])), '',
    '## 仮に決めた点', '', table(['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘の番号'], N.仮に決めた点.map((x) => ['仮-' + x.番号, x.テストベースのどこが読めなかったか, x.仮に決めた中身, x.確かめる相手, x.指摘 || 'なし'])), '',
    '## 見出しの分け方', '', table(['テストベースのファイル', '見出し', '分け方', '決め手になった文', '指摘の番号'], N.見出しの分け方.map((x) => [x.ファイル, x.見出し, x.分け方, x.決め手になった文, x.指摘 || 'なし'])), '',
    '## 足りない箇所', '', table(['観点表のマスか単位', 'テストベースのどこに書かれていなかったか', '確かめる相手', '指摘'], N.足りない箇所.map((x) => [(x.種類 === '観点表のマス' ? '' : x.種類 + ': ') + x.名前, x.テストベースのどこに書かれていなかったか, x.確かめる相手, x.指摘])), '',
    '## テストしない範囲', '', table(['範囲の外と決めたもの', '理由'], N.テストしない範囲.map((x) => [x.範囲の外と決めたもの, x.理由])), '',
    '## 読んだ範囲', '', table(['テストベースのファイル', '行の数', '読んだ行の範囲'], N.読んだ範囲.ファイル.map((x) => [x.テストベースのファイル, x.行の数, x.読んだ行の範囲])), '',
    table(['候補', '書かれているところ', '中身の濃さ', '扱い'], N.読んだ範囲.候補.map((x) => ['候補-' + x.番号 + ' ' + x.名前, x.出典.map((o) => o.ファイル + '(' + o.見出し + '、' + o.行の範囲 + ')').join('、'), x.中身の濃さ, x.扱い])), ''].join('\n');
}

// HTML から、サイドバーの項目(まとまりの名前、項目の名前と件数と行き先)と、画面ごとの見出しの並びを取り出す
function shape(html) {
  // 比べる字だけにするため、タグを消し、続く空白を 1 つにする
  const text = (s) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  // サイドバーの nav の範囲だけを取り出す
  const side = (html.match(/<nav class="side"[\s\S]*?<\/nav>/) || [''])[0];
  const sidebar = [];
  for (const m of side.matchAll(/<a class="item[^"]*" href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) sidebar.push('項目 ' + m[1] + ' ' + text(m[2].replace(/<\/span><span/g, '</span> <span')).replace(/ (件|決まり|見出し|マス|技法|か所)$/, '')); // 今の版は件数を数字だけで出すので、基準の版の単位を外して比べる
  // 版の間で並び順が違っても比べられるように、項目を文字の順に並べる
  sidebar.sort();
  // 本文の節だけを数えるため、template と dialog と script の中身を消す
  const stripped = html.replace(/<template[\s\S]*?<\/template>/g, '').replace(/<dialog[\s\S]*?<\/dialog>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  const views = [];
  // view の節ごとに、id と中身を、次の節か main の終わりまで取り出す
  for (const m of stripped.matchAll(/<section class="view[^"]*" id="([^"]+)"[^>]*>([\s\S]*?)(?=<section class="view|<\/main>)/g)) {
    // 節の中の h1 と h3 の見出しを、段と字の組にして並べる
    views.push(m[1] + ' | ' + [...m[2].matchAll(/<h([13])[^>]*>([\s\S]*?)<\/h\1>/g)].map((h) => 'h' + h[1] + ' ' + text(h[2])).join(' / '));
  }
  return { sidebar, views };
}

const SAMPLE_DIR = ['見本の JSON', 'black-box-samples'].map((d) => path.join(here, d)).find((d) => fs.existsSync(d));
const samples = fs.readdirSync(SAMPLE_DIR).filter((n) => n.endsWith('.json')).map((n) => path.join(SAMPLE_DIR, n))
  .filter((p) => { try { const j = JSON.parse(fs.readFileSync(p, 'utf8')); return validate(j).length === 0 && !('シナリオのファイル' in j); } catch (e) { return false; } });

test('テストケースの JSON の見本が、1 つ以上ある', () => { assert.ok(samples.length >= 1); });

for (const sample of samples) {
  test('見本 ' + path.basename(sample) + ': 基準の版と今の版で、サイドバーの項目の集まりと、節の見出しと並びが同じ', () => {
    const J = JSON.parse(fs.readFileSync(sample, 'utf8'));
    const dir = path.join(tmp, path.basename(sample, '.json'));
    fs.mkdirSync(path.join(dir, 'base', 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'base', 'references'));
    fs.mkdirSync(path.join(dir, 'base', 'assets'));
    fs.mkdirSync(path.join(dir, 'out'));
    fs.copyFileSync(path.join(here, '.baseline', 'render-html.js'), path.join(dir, 'base', 'scripts', 'render-html.js'));
    fs.copyFileSync(スキル.part(path.join(skill, 'assets', 'skill-output.css')), path.join(dir, 'base', 'assets', 'skill-output.css'));
    fs.writeFileSync(path.join(dir, 'base', 'references', 'テスト観点表.md'), VIEW_TABLE);
    fs.writeFileSync(path.join(dir, 'out', 'テストケース-' + J.工程 + '.md'), toMd(J));
    fs.writeFileSync(path.join(dir, 'findings.json'), JSON.stringify({ stage: J.工程, base: J.テストベース, findings: J.節.テストベースへの指摘.map((x) => ({ key: '指摘-' + x.番号, kind: x.種類, place: x.場所, problem: x.問題, fix: x.直し方の案, ask: x.確かめる相手, impact: x.影響, file: x.ファイル, line: x.行 })) }));
    const b = spawnSync(process.execPath, [path.join(dir, 'base', 'scripts', 'render-html.js'), path.join(dir, 'out'), '--findings', path.join(dir, 'findings.json')], { encoding: 'utf8' });
    assert.equal(b.status, 0, '基準の版が書けない: ' + b.stderr);
    const now = path.join(dir, 'now.html');
    const n = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), sample, now], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
    const base = shape(fs.readFileSync(path.join(dir, 'out', 'テスト仕様書.html'), 'utf8'));
    const cur = shape(fs.readFileSync(now, 'utf8'));
    assert.ok(base.sidebar.length >= 10 && base.views.length >= 10, '基準の版から、サイドバーの項目と画面を取り出せた');
    // 今の版で名前を変えた画面「概要」(基準の版は「今回の状態」)は、読み替えて比べる
    const renamed = (list) => list.map((x) => x.replace(/今回の状態/g, '概要')).sort();
    assert.deepEqual(cur.sidebar, renamed(base.sidebar));
    // 種類ごとの表は、欄 テストの種類 を持つ今の版だけにある
    assert.deepEqual(cur.views.map((x) => x.replace(' / h3 テストの種類ごとの件数と結果', '')).sort(), renamed(base.views));
    // 単体・結合・総合の切り替えのリンクの属性が、HTML にないことを確かめる
    for (const h of [fs.readFileSync(path.join(dir, "out", "テスト仕様書.html"), "utf8"), fs.readFileSync(now, "utf8")]) assert.ok(!/class="sw[ "]|data-s="/.test(h), "サイドバーに、単体・結合・総合の切り替えがない");
  });
}
