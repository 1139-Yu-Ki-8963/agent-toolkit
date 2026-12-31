#!/usr/bin/env node
// 目的: 中間の JSON の形のファイル 17 個のそれぞれが、通る例を通し、欄の抜け、空の値、決まった値の外、知らない欄の 4 つの外れを見つけることと、形のファイルが 確かめる.mjs の形 の書き方の決まりに合うことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../json-files.mjs、../確かめる.mjs の形、./helper.mjs、../../references/ の形のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSchemaShape } from '../../../共通/scripts/shared/確かめる.mjs';
import { shapeProblems } from '../json-files.mjs';
import { fullDesign, fullInput } from './helper.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'references');
const PRINT = `fileQuote/v1:${'0'.repeat(32)}`;
const base = { rule_id: 'Colors-01', rule_line: 10, rule_viewpoint: 'Colors-01: 規則の文', rule_quote: '規則の文', file: '/app/a.css', line: 3, quote: 'x: 1;', occurrence: 1, problem: '問題', fix_before: 'x: 1;', fix_after: 'x: 2;', fix_reason: '理由', decision_needed: false, checked_by: ['code'], kind: 'replace' };
const finding = { rule_file: 'DESIGN.md', ...base };
const merged = { ...finding, number: 1, weight: '直す', single: false, line_end: 3 };
const listed = { ...base, number: 1, weight: '直す', single: false, line_end: 3, insert_after: '', fingerprint: PRINT, comparison: '新しく出た', display: '新しく出た(書き換えていない行)', note: '', status: '新しく出た', fixed_line: false, not_found_again: false };
const look = Object.fromEntries(['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'].map((k) => [k, { 値: '', css: null }]));
const measured = {
  url: '/login', number: 1, width: 1440, photo: '/tmp/写真/1-1440.png', 利用者: 'admin', 権限のグループ: null, contrast: [{ selector: 'p', text: '文字', kind: '文字', color: '#000000', ratio: 21 }], page_background: '#ffffff', 要素の数: 1,
  要素: [{ タグ: 'p', クラス: [], 種類の属性: null, 文字: '文字', 独自のタグ: false, 祖先のタグ: ['body'], 見た目: { ...look, 文字の色: { 値: 'rgb(0, 0, 0)', css: { ファイル: 'a.css', 種類: '案件の css', セレクタ: 'p' } } }, 数: 1 }],
};
const result = {
  ruleId: 'Colors-01', level: 'error', message: { text: '問題' }, partialFingerprints: { 'fileQuote/v1': PRINT }, locations: [{ physicalLocation: { artifactLocation: { uri: 'a.css', uriBaseId: '%SRCROOT%' }, region: { startLine: 3, endLine: 3, snippet: { text: 'x: 1;' } } } }],
  properties: { number: 1, 重さ: '直す', single: false, occurrence: 1, kind: 'replace', fix_before: 'x: 1;', fix_after: 'x: 2;', fix_reason: '理由', decision_needed: false, checked_by: ['code'], 前の回との比較: '新しく出た', 直さない記録との照合: 'なし' },
};
const target = { file: '/app/a.html', line: 1, line_end: 2, tag: 'th', classes: ['cell'] };
const hit = { rule_id: 'Colors-01', file: '/app/a.css', line: 3, text: 'x: 1;' };

// 形の名前ごとに、通る例と、欄の抜け(lack)、空(empty)、決まった値の外(outside)にする書き換え
const CASES = {
  確定した入力: { good: fullInput(), lack: (d) => { delete d.終わり方; }, empty: (d) => { d['DESIGN.md のパス'] = ''; }, outside: (d) => { d.終わり方 = '途中まで'; } },
  画面のファイルと当てる節の組: { good: [{ file: '/app/a.css', sections: ['Colors'] }, { file: '/app/b.css', undecided: '拡張子が分からない' }], lack: (d) => { delete d[0].sections; }, empty: (d) => { d[0].sections = []; }, outside: (d) => { d[0].sections = ['Overview']; } },
  レビュアーの返り値: { good: { 判定: [{ rule_id: 'Colors-01', file: '/app/a.css', line: 3, verdict: '当たる', reason: '理由', finding }], 指摘: [finding] }, lack: (d) => { delete d.指摘[0].problem; }, empty: (d) => { d.判定[0].reason = ''; }, outside: (d) => { d.判定[0].verdict = 'たぶん'; } },
  'DESIGN.mdの規則の一覧': { good: fullDesign([{ id: 'Colors-01' }]), lack: (d) => { delete d.tokens; }, empty: (d) => { d.rules = []; }, outside: (d) => { d.rules[0].section = 'Overview'; } },
  下調べで当たった箇所: { good: [hit], lack: (d) => { delete d[0].line; }, empty: (d) => { d[0].file = ''; }, outside: (d) => { d[0].rule_id = 'Colors-1'; } },
  CSSの変数: { good: { root: '/app', insert_target: '', vars: { '--main': [{ file: 'a.css', line: 1, value: '#000' }] } }, lack: (d) => { delete d.insert_target; }, empty: (d) => { d.vars['--main'] = []; }, outside: (d) => { d.vars.main = d.vars['--main']; } },
  部品の規則の対象: { good: { rules: [{ rule_id: 'Components-01', kind: 'classes', tag: 'th', description: 'クラス cell を持つ th', classes: ['cell'] }], targets: [{ rule_id: 'Components-01', ...target }] }, lack: (d) => { delete d.targets[0].tag; }, empty: (d) => { d.rules[0].description = ''; }, outside: (d) => { d.rules[0].kind = 'id'; } },
  照合の束の一覧: { good: [{ number: 1, code_rules: ['Colors-01'], screen_rules: 'なし', files: [{ file: '/app/a.css', sections: ['Colors'] }], hits: [hit], scoped: [{ rule_id: 'Components-01', description: 'クラス cell を持つ th', targets: [target] }] }], lack: (d) => { delete d[0].hits; }, empty: (d) => { d[0].files = []; }, outside: (d) => { d[0].screen_rules = 'ない'; } },
  測った値: { good: [measured], lack: (d) => { delete d[0].利用者; }, empty: (d) => { d[0].photo = ''; }, outside: (d) => { d[0].要素[0].見た目.文字の色.css.種類 = '不明の css'; } },
  まとめた指摘: { good: [merged], lack: (d) => { delete d[0].weight; }, empty: (d) => { d[0].checked_by = []; }, outside: (d) => { d[0].weight = '重い'; } },
  外した指摘: { good: [{ rule_id: 'Colors-01', file: '/app/a.css', line: 3, problem: '問題', undefined_vars: ['--x'] }], lack: (d) => { delete d[0].problem; }, empty: (d) => { d[0].undefined_vars = []; }, outside: (d) => { d[0].undefined_vars = ['x']; } },
  対象の外の指摘: { good: [{ rule_id: 'Components-01', file: '/app/a.html', line: 3, problem: '問題' }], lack: (d) => { delete d[0].file; }, empty: (d) => { d[0].problem = ''; }, outside: (d) => { d[0].rule_id = 'Parts-01'; } },
  決まらなかった箇所: { good: [{ rule_id: 'Colors-01', file: '/app/a.css', line: 3, reason: '理由' }], lack: (d) => { delete d[0].reason; }, empty: (d) => { d[0].reason = ''; }, outside: (d) => { d[0].line = 0; } },
  突き合わせた結果: { good: { results: [result], rules: [], 当たらなくなった直さない記録: [], 件数: { ...Object.fromEntries(['fixed', 'out_of_range', 'not_fix', 'not_fix_other_rule', 'rule_removed', 'new', 'new_on_fixed_lines', 'new_on_other_lines', 'remaining'].map((k) => [k, []])), new: [1], new_on_other_lines: [1], remaining_count: 1 } }, lack: (d) => { delete d.results[0].message; }, empty: (d) => { d.results[0].message.text = ''; }, outside: (d) => { d.results[0].level = 'note'; } },
  一覧の指摘: { good: [listed], lack: (d) => { delete d[0].status; }, empty: (d) => { d[0].problem = ''; }, outside: (d) => { d[0].comparison = '増えた'; } },
  勧める案: { good: [{ number: 1, recommended: 1, options: [{ option: 1, uses_known_values: true, changes_design_md: false, ratio: null, ratio_ok: null }, { option: 2, uses_known_values: true, changes_design_md: false, ratio: 4.5, ratio_ok: true }] }], lack: (d) => { delete d[0].recommended; }, empty: (d) => { d[0].options = []; }, outside: (d) => { d[0].options[1].ratio = 0.5; } },
  手順の進め方の値: { good: { 終わり方: '修正まで', 調べ直しの回: '2' }, lack: (d) => { d.形の崩れたレビュアー = [{ ファイル: '/tmp/1-1.json' }]; }, empty: (d) => { d['DESIGN.md のパス'] = ''; }, outside: (d) => { d.終わり方 = '途中まで'; } },
};

const PRINTS = ['fileQuote/v1', 'screenPlace/v1', 'fileLine/v1'].map((n) => `${n}:${'0'.repeat(32)}`);
test('直した行と直す指摘の選択は、番号と指紋と規則を持つ件と、番号だけの前の形の件を通し、知らない名前の指紋と、規則のない直した行の件を外れにする', { skip: AJV_SKIP }, () => {
  const fixedOf = (x) => shapeProblems('直した行', { target: '/app/指摘の一覧.json', fixed_numbers: [x], files: [] });
  const chosen = (x) => shapeProblems('直す指摘の選択', { 承認: [{ 一覧: '指摘の一覧.json', 一覧の版: 'a'.repeat(64), 承認した日: '2026-12-04', fix: [x], skip: [], 選んだもの: 'checking-ui-against-design-md のチャットの答え' }] });
  for (const fingerprint of PRINTS) for (const check of [fixedOf, chosen]) assert.deepEqual(check({ number: 1, fingerprint, ruleId: 'Colors-01' }), []);
  assert.deepEqual([...fixedOf(1), ...chosen({ number: 1 })], []);
  for (const check of [fixedOf, chosen]) assert.ok(check({ number: 1, fingerprint: `other/v1:${'0'.repeat(32)}`, ruleId: 'Colors-01' }).length > 0);
  assert.ok(fixedOf({ number: 1, fingerprint: PRINTS[0] }).length > 0);
});

for (const [name, c] of Object.entries(CASES)) {
  test(`形のファイル「${name}」は、通る例を通し、4 つの外れを見つける`, { skip: AJV_SKIP }, () => {
    const schema = JSON.parse(fs.readFileSync(path.join(REFERENCES, `${name}.schema.json`), 'utf8'));
    assert.deepEqual(checkSchemaShape(schema), []);
    assert.deepEqual(shapeProblems(name, c.good), []);
    // 知らない欄は、配列なら 1 件目、オブジェクトならいちばん外側に追加する
    const unknown = (d) => { (Array.isArray(d) ? d[0] : d).知らない欄 = 1; };
    for (const [kind, change] of [['欄の抜け', c.lack], ['空', c.empty], ['決まった値の外', c.outside], ['知らない欄', unknown]]) {
      const data = structuredClone(c.good);
      change(data);
      const bad = shapeProblems(name, data);
      assert.ok(bad.length > 0, `${name} の${kind}を見つけられない`);
      // 外れの 1 件が「<場所>: <理由>。直し方: <直し方>」の形かを見る。
      for (const line of bad) assert.match(line, /^\/.*: .+。直し方: .+/, `${name} の${kind}`);
    }
  });
}
