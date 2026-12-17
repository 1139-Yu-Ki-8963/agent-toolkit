#!/usr/bin/env node
// 目的: check-list-md.mjs が、雛形どおりに埋めた一覧の中身.md(最初の照合の指摘 1 件以上と 0 件、調べ直し)を合格とし、題、章の並び、DESIGN.md の版、指摘の塊の数と番号、決めてもらうことの番号と勧める案、直し方の案を出せなかった箇所の数、山かっこの空欄の残りの外れを終了コード 1 と標準エラーの 2 行で返し、ファイルを読めないときと呼び出しの誤りを終了コード 2 で返すことと、章の並びと空欄の名前が references/指摘の一覧の形.md の雛形と同じことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-list-md.mjs、2 つ上の references/指摘の一覧の形.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRST_TITLE, FIRST_CHAPTERS, RECHECK_CHAPTERS, CODE_PLACEHOLDERS } from '../check-list-md.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-list-md.mjs');
const reference = path.join(here, '..', '..', 'references', '指摘の一覧の形.md');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-list-md-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 外れのときは、標準エラーがちょうど 2 行であることを確かめる。
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
const VER = 'abc123';

let n = 0;
// 一時フォルダと結果のフォルダを作り、確定した入力.json、一覧の JSON、勧める案.json、外した指摘.json、一覧の中身.md を書く。
const make = ({ recheck = false, list, ranks = [], dropped = [], md }) => {
  const root = path.join(base, `c${++n}`);
  const tmp = path.join(root, 'tmp');
  const res = path.join(root, 'r');
  const out = recheck ? path.join(res, '調べ直し-2') : res;
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const input = { 調べ直しか: recheck ? '調べ直し' : '最初の照合', 調べ直しの回: recheck ? 2 : null, 'DESIGN.md の版': VER, 結果のフォルダ: res, 書く先のフォルダ: out };
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(input));
  if (list !== undefined) fs.writeFileSync(path.join(out, recheck ? '調べ直しの結果.json' : '指摘の一覧.json'), JSON.stringify(list));
  fs.writeFileSync(path.join(tmp, '勧める案.json'), JSON.stringify(ranks));
  fs.writeFileSync(path.join(tmp, '外した指摘.json'), JSON.stringify(dropped));
  if (md !== undefined) fs.writeFileSync(path.join(tmp, '一覧の中身.md'), md);
  return tmp;
};

const HEAD = `## 照合の入力

- プロジェクトのフォルダ: /work/app
- DESIGN.md: DESIGN.md
- DESIGN.md の版: ${VER}
- 範囲: src/
- 入口のファイルか: 入口のファイルでない
- 画面: なし
- 照合した画面のファイル: src/a.css、src/b.tsx
`;
const finding = (num, weight, extra = '') => `**${num}. ${weight}**
- DESIGN.md の規則: Colors-01(DESIGN.md の 34 行目)「本文の色の比は 4.5:1 以上とする」
- 場所: \`src/a.css:${num}\`
- 違反しているコードの引用: \`@media (width <= 600px) { .x > div { color: #999; } }\`
- 何が合わないか: 比が 2.85:1 である。
- 直し方の案: 直す前 \`color: #999;\`、直した後 \`color: var(--text);\`、理由: トークンにそろえるため。${extra}
- 確かめ方: コードで確かめた
`;
const decision = (num, rec) => `**${num}. 文字の色**
- 案 1: \`color: var(--text);\`
- 案 2: \`color: #1A1A1C;\`
- 勧める案と理由: 案 ${rec}。(a) 定義のある CSS の変数だけを使う。
`;
const tail = (dropLines) => `## 画面で確かめていない規則

- Motion-01: 動き

## 直し方の案を出せなかった箇所

${dropLines}

## DESIGN.md の形に合わない点

なし
`;
const firstMd = ({ title = FIRST_TITLE, head = HEAD, findings, decisions, drops = 'なし' } = {}) => `${title}

${head}
## 件数のまとめ

- 直す: 1 件
- できれば直す: 1 件
- DESIGN.md の節 Colors: 2 件

## 指摘

${findings ?? `${finding(1, '直す')}\n${finding(2, 'できれば直す', '決めてもらうことの 2 を見る。')}`}
## 合格

- src/b.tsx

## 決めてもらうこと

${decisions ?? decision(2, 2)}
${tail(drops)}`;
const LIST = [
  { number: 1, weight: '直す', decision_needed: false, fix_after: 'color: var(--text);' },
  { number: 2, weight: 'できれば直す', decision_needed: true, fix_after: ['color: var(--text);', 'color: #1A1A1C;'] },
];
const RANKS = [{ number: 2, recommended: 2, options: [] }];
const DROPPED = [{ rule_id: 'Colors-02', file: 'src/a.css', line: 9, problem: 'p', undefined_vars: ['--x'] }];
const DROP_LINE = '- Colors-02 `src/a.css:9` p(案が書いた定義のない CSS の変数: --x)';
const first = (over = {}) => make({ list: LIST, ranks: RANKS, dropped: DROPPED, md: firstMd({ drops: DROP_LINE, ...over }) });

test('まとめた規則の番号が塊にないときは、1 で番号を示し、あるときは 0', () => {
  const list = [{ ...LIST[0], related_rules: [{ rule_id: 'Accessibility-10' }] }, LIST[1]];
  const at = (line) => make({ list, ranks: RANKS, dropped: DROPPED, md: firstMd({ drops: DROP_LINE, findings: `${finding(1, '直す', line)}\n${finding(2, 'できれば直す')}` }) });
  const ng = run(at(''));
  assert.equal(ng.status, 1);
  assert.ok(ng.stderr.includes('Accessibility-10'), ng.stderr);
  const ok = run(at('\n- 同じ直しで合う規則: Accessibility-10(DESIGN.md の 40 行目)「x」'));
  assert.equal(ok.status, 0, ok.stderr);
});

test('分かれた指摘とまとめた指摘の行に、前の回の番号がないときは、1', () => {
  const list = [
    { number: 1, weight: '直す', status: '残っている', decision_needed: false, previous_numbers: [2] },
    { number: 5, weight: '直す', status: '残っている', decision_needed: false, split_from: 1 },
  ];
  const md = (a, b) => `# 調べ直しの結果(2 回目)\n\n## 残っている\n\n- 1. \`src/a.css:1\` x${a}\n- 5. \`src/a.css:1\` y${b}\n`;
  const at = (a, b) => run(make({ recheck: true, list, md: md(a, b) })).stderr;
  assert.ok(at('', '').includes('前の回の番号 2 をまとめた'));
  assert.ok(at('', '').includes('前の回の番号 1 から分かれた'));
  assert.ok(!at('、前の回の番号 2 をまとめた', '、前の回の番号 1 から分かれた').includes('前の回の番号'));
});

test('直していないが今回見つからなかった指摘の行に、その文がないときは 1', () => {
  const list = [{ number: 1, weight: '直す', status: '残っている', decision_needed: false, not_found_again: true }];
  const md = (a) => `# 調べ直しの結果(2 回目)\n\n## 残っている\n\n- 1. \`src/a.css:1\` x${a}\n`;
  assert.ok(run(make({ recheck: true, list, md: md('') })).stderr.includes('直していないが、今回の照合では見つからなかった'));
  assert.ok(!run(make({ recheck: true, list, md: md('、直していないが、今回の照合では見つからなかった') })).stderr.includes('見つからなかった'));
});

// 外れの 1 件ごとに、終了コード 1、標準エラーの 2 行、理由の行が当たる語を持つことを確かめる。
const fails = (tmp, word) => {
  const r = run(tmp);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, TWO_LINES);
  assert.ok(r.stderr.includes(word), r.stderr);
};

test('最初の照合で、指摘と決めてもらうことと外した指摘が一覧の JSON に合うときは、0 で件数の JSON を最後の行に出す', () => {
  const r = run(first());
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1)), { 指摘の数: 2, 決めてもらうことの数: 1 });
});

test('最初の照合で指摘が 0 件のときは、章「指摘」と章「決めてもらうこと」が「なし」なら合格', () => {
  const tmp = make({ list: [], md: firstMd({ findings: 'なし\n', decisions: 'なし' }) });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim()), { 指摘の数: 0, 決めてもらうことの数: 0 });
});

const recheckMd = ({ newBlocks = finding(5, '直す'), newOther = 'なし\n', fixedCount = 1, otherCount = 0, otherRule = [], remain = '- 2. `src/a.css:2` Colors-01: 本文の色の比', decisions = decision(2, 2) } = {}) => `# 調べ直しの結果(2 回目)

${HEAD.replace(`- DESIGN.md の版: ${VER}`, `- DESIGN.md の版: ${VER}(前の回の版: old999)`)}
## 件数のまとめ

- 直った: 1 件
- 範囲の外: 0 件
- 直さないと決めた: 0 件
- 直さないと決めた箇所への、別の決まりの指摘: ${otherRule.length} 件
- 規則が消えた: 0 件
- 新しく出た(直しで書き換えた行): ${fixedCount} 件
- 新しく出た(書き換えていない行): ${otherCount} 件
- 残り: 2 件

## 直った

- 1. \`src/a.css:1\` Colors-01: 本文の色の比

## 範囲の外

なし

## 直さないと決めた

なし

## 直さないと決めた箇所への、別の決まりの指摘

${otherRule.length === 0 ? 'なし' : otherRule.join('\n')}

## 規則が消えた

なし

## 新しく出た(直しで書き換えた行)

${newBlocks}
## 新しく出た(書き換えていない行)

${newOther}
## 残っている

${remain}

## 決めてもらうこと

${decisions}
${tail('なし')}`;
const RLIST = [
  { number: 2, weight: 'できれば直す', status: '残っている', decision_needed: true, fix_after: ['a', 'b'] },
  { number: 5, weight: '直す', status: '新しく出た', fixed_line: true, decision_needed: false, fix_after: 'c' },
];

test('調べ直しで、版の行が前の回の版を添え、新しく出たと残っているの件数が status ごとの件数に合うときは合格', () => {
  const r = run(make({ recheck: true, list: RLIST, ranks: RANKS, md: recheckMd() }));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim()), { 指摘の数: 2, 決めてもらうことの数: 1 });
});

test('調べ直しで、新しく出たか残っているの件数が合わないときは 1', () => {
  fails(make({ recheck: true, list: RLIST, ranks: RANKS, md: recheckMd({ newBlocks: 'なし\n' }) }), '章「新しく出た(直しで書き換えた行)」');
  fails(make({ recheck: true, list: RLIST, ranks: RANKS, md: recheckMd({ fixedCount: 0 }) }), '- 新しく出た(直しで書き換えた行): 1 件');
  // fixed_line が true でない新しく出た指摘は、章「新しく出た(書き換えていない行)」に置く
  const other = [RLIST[0], { ...RLIST[1], fixed_line: false }];
  fails(make({ recheck: true, list: other, ranks: RANKS, md: recheckMd() }), '章「新しく出た(書き換えていない行)」');
  const okMd = recheckMd({ newBlocks: 'なし\n', newOther: finding(5, '直す'), fixedCount: 0, otherCount: 1 });
  const r = run(make({ recheck: true, list: other, ranks: RANKS, md: okMd }));
  assert.equal(r.status, 0, r.stderr);
  fails(make({ recheck: true, list: RLIST, ranks: RANKS, md: recheckMd({ remain: 'なし' }) }), '章「残っている」');
});

test('調べ直しで、直さないと決めた箇所への別の決まりの指摘は、章と件数の行が一覧の JSON に合えば合格し、指摘の数に入れない', () => {
  const OTHER = { number: 7, weight: '直す', status: '直さないと決めた箇所への、別の決まりの指摘', rule_id: 'Components-12', not_fix_rule: 'Layout-30', not_fix_reason: '全画面に効く共通の CSS のため', decision_needed: false };
  const row = '- 7. `src/a.css:3` `<div class="btn-area">` 今回: Components-12 / 前に直さないと決めた規則: Layout-30(理由: 全画面に効く共通の CSS のため)';
  const list = [...RLIST, OTHER];
  const r = run(make({ recheck: true, list, ranks: RANKS, md: recheckMd({ otherRule: [row] }) }));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim()), { 指摘の数: 2, 決めてもらうことの数: 1 });
  // 章が「なし」のとき、件数の行が合わないとき、行に規則がないときは 1
  fails(make({ recheck: true, list, ranks: RANKS, md: recheckMd() }), '章「直さないと決めた箇所への、別の決まりの指摘」');
  fails(make({ recheck: true, list, ranks: RANKS, md: recheckMd({ otherRule: [row.replace('Layout-30', 'Layout-31')] }) }), '前に直さないと決めた規則: Layout-30');
  fails(make({ recheck: true, list: RLIST, ranks: RANKS, md: recheckMd({ otherRule: [row] }) }), '「なし」の 1 行だけにする');
});

test('題が雛形と違うときは 1',() => fails(first({ title: '# 一覧' }), '1 行目の題'));

test('章が足りないか、章の順が違うときは 1', () => {
  fails(make({ list: LIST, ranks: RANKS, dropped: DROPPED, md: firstMd({ drops: DROP_LINE }).replace('## 合格\n\n- src/b.tsx\n\n', '') }), '章の見出しの並び');
  const swapped = firstMd({ drops: DROP_LINE }).replace('## 件数のまとめ', '## TMP').replace('## 照合の入力', '## 件数のまとめ').replace('## TMP', '## 照合の入力');
  fails(make({ list: LIST, ranks: RANKS, dropped: DROPPED, md: swapped }), '章の見出しの並び');
});

test('DESIGN.md の版が確定した入力と違うか、DESIGN.md の行がないときは 1', () => {
  fails(first({ head: HEAD.replace(VER, 'zzz') }), 'DESIGN.md の版');
  fails(first({ head: HEAD.replace('- DESIGN.md: DESIGN.md\n', '') }), '「- DESIGN.md: 」');
});

test('指摘の塊の数か番号の順か重さが一覧の JSON と違うときは 1', () => {
  fails(first({ findings: finding(1, '直す') }), '章「指摘」');
  fails(first({ findings: `${finding(2, 'できれば直す')}\n${finding(1, '直す')}` }), '章「指摘」');
  fails(first({ findings: `${finding(1, 'できれば直す')}\n${finding(2, 'できれば直す')}` }), '塊 1 の重さ');
});

test('決めてもらうことの塊が多いか少ないか、勧める案の番号が違うときは 1', () => {
  fails(first({ decisions: 'なし' }), '章「決めてもらうこと」の塊の番号');
  fails(first({ decisions: `${decision(1, 1)}\n${decision(2, 2)}` }), '章「決めてもらうこと」の塊の番号');
  fails(first({ decisions: decision(2, 1) }), '勧める案.json の recommended');
  fails(make({ list: LIST, ranks: [], dropped: DROPPED, md: firstMd({ drops: DROP_LINE }) }), '勧める案.json に指摘 2');
});

test('直し方の案を出せなかった箇所の行の数が外した指摘.json の件数と違うときは 1', () => {
  fails(first({ drops: 'なし' }), '外した指摘.json の件数');
  fails(make({ list: LIST, ranks: RANKS, dropped: [], md: firstMd({ drops: DROP_LINE }) }), '章「直し方の案を出せなかった箇所」');
});

test('コードの外の空欄とバッククォートの中の雛形の空欄は 1、コードの中の <div> や <= は合格', () => {
  fails(first({ head: HEAD.replace('src/a.css、src/b.tsx', '<画面のファイルと当てる節の組のファイルのパスの一覧>') }), '<画面のファイルと当てる節の組のファイルのパスの一覧>');
  fails(first({ findings: `${finding(1, '直す').replace('`src/a.css:1`', '`<ファイル>:<行>`')}\n${finding(2, 'できれば直す')}` }), '<ファイル>');
  fails(first({ findings: `${finding(1, '直す')}\n${finding(2, 'できれば直す').replace('#999;', '#999; ``<セレクタ>``')}` }), '<セレクタ>');
  const fenced = `${finding(1, '直す')}\n\`\`\`css\n.a > div { color: red; }\n## 見出しでない行\n**9. 塊でない行**\n\`\`\`\n\n${finding(2, 'できれば直す')}`;
  const r = run(first({ findings: fenced }));
  assert.equal(r.status, 0, r.stderr);
});

test('一覧の中身.md か一覧の JSON がないときと、一時フォルダのパスを渡さないときは 2', () => {
  let r = run(make({ list: LIST }));
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO_LINES);
  r = run(make({ md: firstMd() }));
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO_LINES);
  r = run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO_LINES);
});

test('章の並びとバッククォートの中の空欄の名前が、references/指摘の一覧の形.md の 2 つの雛形と同じ', () => {
  const ref = fs.readFileSync(reference, 'utf8');
  // 雛形は、4 つのバッククォートで囲んだ markdown のフェンスに置かれている。
  const fences = [...ref.matchAll(/^````markdown\n([\s\S]*?)^````$/gm)].map((m) => m[1]);
  assert.equal(fences.length, 2);
  const heads = (t) => t.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());
  assert.equal(fences[0].split('\n')[0], FIRST_TITLE);
  assert.match(fences[1].split('\n')[0], /^# 調べ直しの結果\(<回> 回目\)$/);
  assert.deepEqual(heads(fences[0]), FIRST_CHAPTERS);
  assert.deepEqual(heads(fences[1]), RECHECK_CHAPTERS);
  // バッククォートの中の山かっこの名前を集める。
  const inCode = new Set(fences.join('\n').match(/`[^`\n]*`/g).flatMap((c) => c.match(/<[^<>]+>/g) ?? []));
  assert.deepEqual([...inCode].sort(), [...CODE_PLACEHOLDERS].sort());
});
