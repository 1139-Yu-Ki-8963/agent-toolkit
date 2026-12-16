#!/usr/bin/env node
// 目的: step 5-5 で、画面のファイルと当てる節の組を、パスの名前の順に並べて 20 本ずつの照合の束に区切り、束ごとに、束の番号、コードで確かめる規則の番号の一覧、画面で確かめる規則の番号の一覧(画面の URL が 1 件以上のときの束 1 だけ)、ファイルと当てる節の組、下調べで当たった箇所を添えた照合の束の一覧を書く。ボタンの位置の規則を持つ節は、見た目のファイルと下調べで当たったファイルに追加する
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/画面のファイルと当てる節の組.json、<一時フォルダのパス>/DESIGN.mdの規則の一覧.json(read-design-md.mjs が書く)、<一時フォルダのパス>/下調べで当たった箇所.json、<一時フォルダのパス>/確定した入力.json(画面の URL の一覧)
// 書くもの: <一時フォルダのパス>/部品の規則の対象.json(component-scope.js が決めた対象の要素の集まり)、<一時フォルダのパス>/照合の束の一覧.json([{"number", "code_rules", "screen_rules", "files": [{"file", "sections"}], "hits": [{"rule_id", "file", "line", "text"}], "scoped": [{"rule_id", "description", "targets": [{"file", "line", "line_end", "tag", "classes"}]}]}]。screen_rules は番号の配列か "なし")。標準出力の最後の行に要約の JSON {"束の数", "画面の URL の数"}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(組か規則の一覧の形が違う、画面のファイルが 0 件)。2 は呼び出しの誤りか、読むファイルを読めないか、書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import search from './search-violation-examples.js';
import componentScope from './component-scope.js';

const { isPlacementRule, STYLE_FILE } = search;
const { scopeTargets } = componentScope;

export const HEAD_WORDS = ['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'];
// 照合者 1 人が 1 回で全文を読めるファイルの数として、束 1 つのファイルを 20 本までにする。
export const BUNDLE_SIZE = 20;
// 画面の写真と測った値で確かめる規則の、確かめる場所の値。
const SCREEN_WHERE = ['画面', 'コードと画面'];
const NONE = 'なし';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Stop(2, `${slash(file)} を JSON として読めない(${e.code ?? e.message.split('\n')[0]})`, 'そのファイルを書く step(step 2-3、step 4-2、step 5-2、step 5-3)を行ったかを確かめてから、もう一度実行する。');
  }
};
// 規則の並びを、DESIGN.md の形の節の順、同じ節の中は番号の数の順にする(Colors-02 を Colors-10 より前にする)。
const sectionIndex = (s) => { const i = HEAD_WORDS.indexOf(s); return i < 0 ? HEAD_WORDS.length : i; };
const numberOf = (id) => Number(String(id).split('-').pop()) || 0;
export const ruleOrder = (a, b) => sectionIndex(a.section) - sectionIndex(b.section) || numberOf(a.id) - numberOf(b.id);
// 照合者に渡すパスと、下調べの file のパスを同じ書き方で比べるため、絶対パスにして区切りを「/」にそろえる。
const norm = (p) => slash(path.resolve(String(p)));

export function makeBundles(pairs, rules, hits, urlCount, scope = { rules: [], targets: [] }) {
  const ordered = [...rules].sort(ruleOrder);
  const sectionOf = new Map(ordered.map((r) => [r.id, r.section]));
  // パスの名前の順は、機械とロケールによらず同じ並びにするため、文字の符号の順で比べる。
  const files = [...pairs].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const bundles = [];
  for (let i = 0; i < files.length; i += BUNDLE_SIZE) {
    // ファイルに当てる節は、step 5-2 が組に書いた順のまま渡す。
    const part = files.slice(i, i + BUNDLE_SIZE).map((p) => ({ file: p.file, sections: [...p.sections] }));
    // ボタンの位置の規則がどの節にあっても照合するため、見た目のファイルと、下調べでその規則が当たったファイルには、その節を追加する。
    for (const p of part) {
      for (const r of ordered.filter(isPlacementRule)) {
        const hit = hits.some((h) => h.rule_id === r.id && norm(h.file) === norm(p.file));
        if ((STYLE_FILE.test(p.file) || hit) && !p.sections.includes(r.section)) p.sections.push(r.section);
      }
    }
    const number = bundles.length + 1;
    const used = new Set(part.flatMap((p) => p.sections));
    // 画面の URL があるときは、確かめる場所が「画面」だけの規則を、コードで確かめる規則から除く(画面で確かめる)。画面の URL がないときは、節の規則をすべて入れる。
    const code = ordered.filter((r) => used.has(r.section) && !(urlCount > 0 && r.where === '画面')).map((r) => r.id);
    const screen = number === 1 && urlCount > 0 ? ordered.filter((r) => SCREEN_WHERE.includes(r.where)).map((r) => r.id) : NONE;
    const sectionsByFile = new Map(part.map((p) => [norm(p.file), p.sections]));
    // 下調べで当たった箇所のうち、その規則の節を、そのファイルに当てた件だけを束に添える。今の規則の一覧にない番号の件は、節が決まらないので添えない。
    const bundleHits = hits.filter((h) => sectionsByFile.has(norm(h.file)) && sectionOf.has(h.rule_id) && sectionsByFile.get(norm(h.file)).includes(sectionOf.get(h.rule_id)));
    // 部品の規則(対象の要素の集まりを持つ規則)は、束のファイルの中の対象の要素だけを、規則ごとに束に添える。対象の要素が 0 件の規則も添える。
    const bundleFiles = new Set(part.map((p) => norm(p.file)));
    const scoped = scope.rules.filter((s) => code.includes(s.rule_id)).map((s) => ({
      rule_id: s.rule_id,
      description: s.description,
      targets: scope.targets.filter((x) => x.rule_id === s.rule_id && bundleFiles.has(norm(x.file))).map(({ file, line, line_end, tag, classes }) => ({ file, line, line_end, tag, classes })),
    }));
    bundles.push({ number, code_rules: code, screen_rules: screen, files: part, hits: bundleHits, scoped });
  }
  return bundles;
}

function checkInputs(pairs, design, hits, input) {
  const bad = [];
  if (!Array.isArray(pairs)) bad.push('画面のファイルと当てる節の組が配列でない');
  else pairs.forEach((p, k) => {
    if (!p || typeof p.file !== 'string' || !Array.isArray(p.sections) || p.sections.length === 0) bad.push(`画面のファイルと当てる節の組の ${k + 1} 件目が、file と 1 つ以上の sections を持たない`);
  });
  if (!design || !Array.isArray(design.rules)) bad.push('DESIGN.mdの規則の一覧.json が rules の配列を持たない');
  else design.rules.forEach((r, k) => {
    if (!r || typeof r.id !== 'string' || typeof r.section !== 'string' || typeof r.where !== 'string') bad.push(`DESIGN.mdの規則の一覧.json の rules の ${k + 1} 件目が、id、section、where を持たない`);
  });
  if (!Array.isArray(hits)) bad.push('下調べで当たった箇所.json が配列でない');
  if (!input || !Array.isArray(input['画面の URL の一覧'])) bad.push('確定した入力.json が「画面の URL の一覧」の配列を持たない');
  return bad;
}

export function main(argv) {
  try {
    if (argv.length !== 1) throw new Stop(2, 'make-bundles.mjs の引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/make-bundles.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const [tmp] = argv;
    const pairs = readJson(path.join(tmp, '画面のファイルと当てる節の組.json'));
    const design = readJson(path.join(tmp, 'DESIGN.mdの規則の一覧.json'));
    const hits = readJson(path.join(tmp, '下調べで当たった箇所.json'));
    const input = readJson(path.join(tmp, '確定した入力.json'));
    const bad = checkInputs(pairs, design, hits, input);
    if (bad.length > 0) throw new Stop(1, `照合の束を作る入力の形が違う(${bad.join(' / ')})`, 'step 4-2 と step 5-2 で、そのファイルを決まった形で書き直してから、もう一度実行する。');
    if (pairs.length === 0) throw new Stop(1, `範囲の中に、画面のファイルがありません。範囲: ${input.調べる範囲 ?? NONE}`, '画面のファイルがある範囲を書いて、もう一度依頼する。');
    const urls = input['画面の URL の一覧'];
    // 部品の規則の対象の要素の集まりは、AI でなくスクリプトが決める。
    let scope;
    try {
      scope = scopeTargets(design.rules, pairs.map((p) => p.file));
    } catch (e) {
      throw new Stop(2, `画面のファイルを読めない(${e.code ?? e.message.split('\n')[0]})`, '画面のファイルの権限を確かめてから、もう一度実行する。');
    }
    const bundles = makeBundles(pairs, design.rules, hits, urls.length, scope);
    const out = path.join(tmp, '照合の束の一覧.json');
    try {
      fs.writeFileSync(path.join(tmp, '部品の規則の対象.json'), JSON.stringify(scope, null, 2) + '\n');
      fs.writeFileSync(out, JSON.stringify(bundles, null, 2) + '\n');
    } catch (e) {
      throw new Stop(2, `${slash(out)} を書けない(${e.code ?? e.message})`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
    }
    process.stdout.write(JSON.stringify({ 束の数: bundles.length, '画面の URL の数': urls.length }) + '\n');
    return 0;
  } catch (e) {
    // 決めていない誤り(読んだ JSON が思わぬ形のときなど)も、中止の 2 行で止める。
    if (!(e instanceof Stop)) e = new Stop(2, `make-bundles.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, '一時フォルダの、このスクリプトが読むファイルの形を確かめてから、もう一度実行する。');
    process.stderr.write(`理由: ${e.reason}。\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
