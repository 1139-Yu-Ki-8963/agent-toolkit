#!/usr/bin/env node
// 目的: 使う人が対話で答えた承認(「する」か「しない」)を、突き合わせ.json の欄「テストケースの修正の提案」の欄「承認」に書く(step 2-6)。承認が「未承認」の提案にだけ書き、「する」か「しない」が決まっている提案は書き換えない
// 引数: <工程> <ID>=<する か しない>... か、<工程> --all <する か しない>(<e2e のフォルダ> をカレントのフォルダにして実行する。--all は、承認が「未承認」のすべての提案に同じ答えを書く。依頼の文に添えた答え(例: 「修正の提案は承認しない」)は、--all しないで書く)
// 読むもの: cases/<工程>/突き合わせ.json
// 書くもの: cases/<工程>/突き合わせ.json の欄「承認」だけ(ほかの欄は、読んだ値のまま書き戻す)。標準出力に、ID ごとに「承認を書いた: <ID> = <答え>(<件数> 件)」か「決まっているので書かない: <ID>(<今の承認>)」の行を出す
// 終了コード: 0 は書いた(書く提案が 0 件のときを含む)。2 は呼び出しの誤りか、突き合わせ.json を読めないか、答えが「する」「しない」の外か、突き合わせ.json にない ID を指す
import { matchFile, readJson, writeJson, MATCH_KEYS, APPROVALS } from './test-cases.mjs';

const [stage, ...rest] = process.argv.slice(2);
const abort = (reason, next) => { console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`); process.exit(2); };
const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/approve-proposals.mjs" <工程> <ID>=<する か しない>... か、<工程> --all <する か しない> の形で、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。';
// 工程の名前が . で始まるか区切りの / や \ を持つときに、ほかのフォルダへ書かないよう止めるため
if (!stage || !/^[^/\\.][^/\\]*$/.test(stage) || rest.length === 0) abort('承認を書くスクリプトの呼び出しが誤っている(引数が <工程> と、答えの組か --all の答えでない)。', USAGE);
const ANSWERS = APPROVALS.filter((a) => a !== '未承認');
let all = null;
const pairs = [];
if (rest[0] === '--all') {
  if (rest.length !== 2 || !ANSWERS.includes(rest[1])) abort(`--all のあとが「${ANSWERS.join('」か「')}」の 1 つでない(${rest.slice(1).join(' ') || 'なし'})。`, USAGE);
  all = rest[1];
} else {
  for (const a of rest) {
    const at = a.lastIndexOf('=');
    const id = at > 0 ? a.slice(0, at) : '';
    const v = at > 0 ? a.slice(at + 1) : '';
    if (!id || !ANSWERS.includes(v)) abort(`答え ${a} が「<ID>=<${ANSWERS.join(' か ')}>」の形でない。`, USAGE);
    pairs.push([id, v]);
  }
}
const file = matchFile('.', stage);
let j;
try { j = readJson(file); } catch (e) { abort(`${file} を JSON として読めない(${e.code ?? e.message})。`, 'setting-up-e2e-test-data でテスト準備をしてから、もう一度実行する。'); }
const list = j?.[MATCH_KEYS.proposals];
if (!Array.isArray(list)) abort(`${file} に、欄「${MATCH_KEYS.proposals}」の配列がない。`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。');
const known = new Set(list.map((p) => String(p.ID)));
const unknown = pairs.map(([id]) => id).filter((id) => !known.has(id));
if (unknown.length > 0) abort(`突き合わせ.json の欄「${MATCH_KEYS.proposals}」にない ID ${unknown.join('、')} の答えが渡された。`, '未承認の提案の ID を確かめてから、もう一度実行する。');
const answerOf = (id) => (all !== null ? all : pairs.findLast(([x]) => x === id)?.[1]);
const out = [];
const ids = all !== null ? [...known] : [...new Set(pairs.map(([id]) => id))];
for (const id of ids) {
  const mine = list.filter((p) => String(p.ID) === id);
  const open = mine.filter((p) => p.承認 === '未承認');
  if (open.length === 0) { out.push(`決まっているので書かない: ${id}(${mine.map((p) => p.承認).join('、')})`); continue; }
  for (const p of open) p.承認 = answerOf(id);
  out.push(`承認を書いた: ${id} = ${answerOf(id)}(${open.length} 件)`);
}
// 書く提案が 0 件のときは、ファイルを書き直さない
if (out.some((l) => l.startsWith('承認を書いた'))) writeJson(file, j);
for (const l of out) console.log(l);
