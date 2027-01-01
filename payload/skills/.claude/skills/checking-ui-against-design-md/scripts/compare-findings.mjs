#!/usr/bin/env node
// 目的: 今の回のまとめた指摘から SARIF の結果を作り、前の回の指摘の一覧と、指摘の識別コード(partialFingerprints の値)で突き合わせて、前の回と比べた状態(新しく出た、変わらない、変わった、なくなった)と、直さないと決めた箇所の一覧との突き合わせ(なし、直さないと決めた、別の決まりの指摘)を付け、番号を付ける。最初の突き合わせは、前の回がないので、すべて新しく出たになる。指摘の識別コードは、作り方ごとに名前が違うが、前の版の一覧と記録はどの作り方も fileQuote/v1 の名前で持つので、名前のあとの 32 桁だけを比べる。直した行.json の fixed_numbers の 1 件は、指摘の識別コードと規則で前の回の一覧の指摘を指し、読む直前に、確かめる.mjs のつながり と、番号が同じ 1 件を指すかの確かめにかける。番号だけの件(前の版が書いた形)は、番号で前の回の指摘に当てる。前の回の指摘は、2 段で当てる。1 段目は、指摘の識別コードが同じものを、規則が同じもの、まとめた規則も含めて同じ規則を持つもの、規則が違うもの(直した行.json の fixed_numbers にある指摘には当てない)の順に当てる。2 段目は、指摘の識別コードで当たらない今の回の指摘を、直した記録にない前の回の指摘のうち、規則とファイルと、引用の id と name(value と type を含む)の値が同じものに当てる。前の回の指摘のうち、直したもの(直した行.json の番号にあるもの)には、指摘の識別コードと規則が同じ今の回の指摘だけを当て、同じ行に出た別の規則の指摘は、新しく出たにする(直した指摘が、別の規則の指摘のために、残っていると表示されないため)。指摘の識別コードで当たらない前の回の指摘のうち、直していないもの(直した行.json の番号にないもの)は、規則とファイルが同じで、引用が持つ id と name(value と type を含む)の値が同じ今の回の指摘と、同じ指摘にする(同じ行の別の指定を直すと識別コードが変わり、残っている指摘が新しい番号でも出るため)。前の回にあって今回ない結果(なくなった)は、前の回の写しを残し、範囲の外(今回突き合わせていないファイルか URL)、規則が消えた(今の DESIGN.md にない規則)、直した記録にある(直した行.json の fixed_numbers にある)のどれに当たるかを書く。直さないと決めた箇所の一覧の記録のうち、今の回で当たらなくなったもの(引用が今のファイルにない)を、報告用に出す。fingerprint.mjs の compare は、なくなった指摘の識別コードと古い記録を決めるのに使い、規則か重さが変わったかは、compare が持たない結果ごとの突き合わせなので、この部品が決める
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json、まとめた指摘.json、DESIGN.mdの規則の一覧.json、画面のファイルと当てる節の組.json、前の回の一覧の JSON(調べ直しのとき)、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json(あるときだけ)、前の回の一覧と同じフォルダか結果のフォルダの 直した行.json(あるときだけ)、結果のフォルダの下のすべての回の一覧(番号の最大値を見る)、references/ の形のファイル(確定した入力.schema.json、まとめた指摘.schema.json、DESIGN.mdの規則の一覧.schema.json、画面のファイルと当てる節の組.schema.json、直した行.schema.json、直さないと決めた箇所の一覧.schema.json、指摘の一覧.schema.json、突き合わせた結果.schema.json)、references/まとめ.sql/指摘の識別の確かめ.sql(list-sarif.mjs の linkProblems が流す)、references/まとめ.sql/突き合わせの止め.sql(止まる条件と文、番号を数える回)、references/まとめ.sql/突き合わせの分類.sql(直さない記録との照合と、なくなった指摘の理由)
// 書くもの: <一時フォルダのパス>/突き合わせた結果.json({results, rules, 当たらなくなった直さない記録, 件数})と、fingerprint.mjs の compare に渡す一時ファイル 3 つ(指紋の名前を fileQuote/v1 にそろえる)。環境変数 TMPDIR の下の、直した行.json のつながりを確かめるための一時フォルダ(確かめたあとに消す)。標準出力の最後の行に件数の JSON({fixed, out_of_range, not_fix, not_fix_other_rule, rule_removed, new, new_on_fixed_lines, new_on_other_lines, remaining, remaining_count})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。1 は、前の回の一覧か、直さないと決めた箇所の一覧か、一時フォルダの JSON か、直した行.json が形かつながりに合わない。2 は呼び出しの誤りか、読めないファイル
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare as fingerprintCompare } from '../../共通/scripts/fingerprint.mjs';
import { displayOf, fingerprintHash, fingerprintIn, identitiesOf, relUri, resultFromFinding, rulesOfFinding, NEW_FIXED, NEW_OTHER, OTHER } from './list-sarif.mjs';
import { allRecords, compareInput, comparePrint, goneRecords, readRecords } from './list-sarif.mjs';
import { keepChars, linkProblems } from './list-sarif.mjs';
import { judgeSync, runShape } from '../../共通/scripts/shared/確かめる.mjs';
import { StopError, readShaped, reportStop, shapeProblems, writeShaped } from './json-files.mjs';
import { SARIFの版 } from '../../共通/scripts/shared/決まった値.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => String(p).split(path.sep).join('/');
const LIST_SHAPE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '指摘の一覧.schema.json');
const ids = (res) => [res.ruleId, ...(res.properties.related_rules ?? [])];
const fp = (res) => fingerprintHash(fingerprintIn(res));
const STOPS = path.join(path.dirname(LIST_SHAPE), 'まとめ.sql/突き合わせの止め.sql');
const SORTS = path.join(path.dirname(LIST_SHAPE), 'まとめ.sql/突き合わせの分類.sql');

// 止まるかと、理由と次にすることは、references/まとめ.sql/突き合わせの止め.sql が決める。止まらないときは、出す物を返す
function stopIf(material) {
  const { sent, restore } = keepChars(material, [JSON.stringify(material)]);
  const { 問題: [p], 出す物 } = judgeSync({ rules: STOPS, inputs: { 材料: { 中身: sent } } });
  if (p) throw new StopError(p.終了, restore(p.理由), restore(p.直し方));
  return 出す物;
}

// 直した行.json を、前の回の一覧と同じフォルダか結果のフォルダから読む。target が前の回の一覧の JSON と同じものだけを使う。numbers は、直した前の回の指摘の番号の集まり。指紋と規則を持つ件は、その 2 つと番号が前の回の一覧の同じ 1 件を指すことを確かめる。前の形の件(番号だけの整数)は、番号をそのまま使う
export function readFixedRecord(previousFile, resultsDir, root) {
  const dirs = [...new Set([path.dirname(path.resolve(previousFile)), path.resolve(resultsDir)])];
  for (const d of dirs) {
    const file = path.join(d, '直した行.json');
    if (!fs.existsSync(file)) continue;
    // 読む直前に、形のファイルで形を確かめる。形に合わないときは、止める
    let rec;
    try { rec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stopIf({ 種: '直した行の読み取り', 道: slash(file), 誤り: String(e.message) }); }
    stopIf({ 種: '直した行の形', 道: slash(file), 外れ: shapeProblems('直した行', rec) });
    if (path.resolve(rec.target) !== path.resolve(previousFile)) continue;
    const loose = linkProblems({ fixed_numbers: rec.fixed_numbers }, identitiesOf(JSON.parse(fs.readFileSync(previousFile, 'utf8')))).map((b) => b.理由);
    stopIf({ 種: '直した行のつながり', 道: slash(file), 前: slash(previousFile), 外れ: loose });
    const files = (rec.files ?? []).map((x) => ({ file: relUri(x.file || x.path || '', root), lines: Array.isArray(x.lines) ? x.lines : [] }));
    return { numbers: new Set(rec.fixed_numbers.map((x) => (typeof x === 'object' ? x.number : x))), files };
  }
  return null;
}

// どの回の一覧の番号とも重ならない番号を付けるため、結果のフォルダの下のすべての回の番号の最大値を出す
export function maxNumber(resultsDir, extra = []) {
  let max = Math.max(0, ...extra);
  const files = [path.join(resultsDir, '指摘の一覧.json')];
  // 結果のフォルダの下の、調べ直しの回のフォルダだけを読むため、名前の形で見分ける。
  for (const d of fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir) : []) if (/^調べ直し-\d+$/.test(d)) files.push(path.join(resultsDir, d, '調べ直しの結果.json'));
  const rounds = [];
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      const nums = Array.isArray(j) ? j.map((x) => x.number) : (j.runs?.[0]?.results ?? []).map((r) => r.properties?.number);
      rounds.push({ 道: slash(f), 読めた: true, 最大: Math.max(0, ...nums.filter(Number.isInteger)) });
    } catch (e) { rounds.push({ 道: slash(f), 読めた: false, 誤り: String(e.message) }); }
  }
  // どの回の番号を数えるかは、まとめ.sql/突き合わせの止め.sql が決める
  return Math.max(max, ...stopIf({ 種: '前の回の番号', 回: rounds }).数える.map((i) => rounds[i].最大));
}

// 画面の指摘の突き合わせの材料(file のない画面の指摘は、直した行と重ならない)
const onFixedLines = (f, record) => {
  if (!record || !f.file) return false;
  const end = f.line_end ?? f.line;
  return record.files.some((x) => x.file === f.file && x.lines.some(([a, b]) => f.line <= b && a <= end));
};

// 1 段目。指紋が同じ前の回の指摘を当てる。cur は {f, res} の配列。返す値は、cur と同じ並びの、当てた前の回の指摘か null の配列。当てた前の回の指摘は used に足し、2 度使わない。
// 規則の違う指摘が、規則の同じ指摘の相手を先に取らないように、1 件ごとでなく、回りごとに今の回の指摘の全部を見る
export function pairByFingerprint(cur, prevResults, used, fixedRecord) {
  const passes = [
    (res, p) => p.ruleId === res.ruleId,
    (res, p) => ids(p).some((id) => ids(res).includes(id)),
    // 直した指摘に別の規則の指摘を当てると、直した指摘が残っていると表示される
    (res, p) => !fixedRecord?.numbers.has(p.properties.number),
  ];
  const matched = cur.map(() => null);
  for (const fits of passes) {
    cur.forEach(({ res }, i) => {
      if (matched[i]) return;
      const hit = prevResults.find((p) => !used.has(p) && fp(p) === fp(res) && fits(res, p));
      if (!hit) return;
      matched[i] = hit;
      used.add(hit);
    });
  }
  return matched;
}

// 属性 1 つ(名前=値)。名前の全体と値の全体を読み進めるので、data-id のような別の属性の名前の一部と、別の属性の値の中の文には当たらない。値は、引用符、{ }(中の { } は 2 重まで)、引用符なしのどれか
const ATTRIBUTE = /(?<![^\s"'}])([^\s"'<>/={}]+)\s*=(?!=)\s*(?:"([^"]*)"|'([^']*)'|(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})|([^\s"'<>]+))/g;
const PART_NAMES = new Set(['id', 'name', 'value', 'type']);

// 引用の中の id、name、value、type の「名前=値」を並べ替えてつないだ文。空でない id か name を持たない引用は null。value と type は、同じ name を持つラジオボタンを分けるために入れる
function partValue(res) {
  const region = res.locations?.[0]?.physicalLocation?.region;
  const text = region?.snippet?.text ?? '';
  const { 画面: screen, kind, insert_after: insertAfter } = res.properties;
  // 引用がない指摘の snippet は、引用の代わりの文(URL と場所か、CSS を置く先の行)なので、読まない
  if ((screen && text.startsWith(`${screen.url} の `)) || (kind === 'insert' && text === insertAfter)) return null;
  const pairs = [...text.matchAll(ATTRIBUTE)]
    // 値の中の空白の並びの違いだけで別の要素としないため、1 つの空白にそろえる。
    .map(([, name, ...values]) => [name.toLowerCase(), (values.find((v) => v !== undefined) ?? '').replace(/\s+/g, ' ').trim()])
    .filter(([name]) => PART_NAMES.has(name));
  if (!pairs.some(([name, value]) => (name === 'id' || name === 'name') && value !== '')) return null;
  // 属性を書いた順が違う同じ要素を、同じ鍵にするため、並べ替える。
  return pairs.map(([name, value]) => `${name}=${value}`).sort().join('\n');
}

// 2 段目。1 段目で当たらなかった今の回の指摘を、直した記録にない前の回の指摘のうち、ruleId、ファイル、部品の値がすべて同じものに当てる。matched の null の場所に書き、同じ配列を返す。同じ行の別の属性を直すと指紋が変わるので、直していない指摘が新しい番号でも出ないようにするため
export function pairUnfixed(cur, matched, prevResults, used, fixedRecord) {
  const uri = (res) => res.locations?.[0]?.physicalLocation?.artifactLocation?.uri;
  cur.forEach(({ res }, i) => {
    if (matched[i]) return;
    const part = partValue(res);
    if (part === null) return;
    const hit = prevResults.find((p) => !used.has(p) && !fixedRecord?.numbers.has(p.properties.number) && p.ruleId === res.ruleId && uri(p) === uri(res) && partValue(p) === part);
    if (!hit) return;
    matched[i] = hit;
    used.add(hit);
  });
  return matched;
}

// 今の回のまとめた指摘と前の回の SARIF を突き合わせる。env は、読んだ入力
export function compareRounds(env) {
  const { findings, previous, records, design, checked, urls, root, fixedRecord, tmp, resultsDir } = env;
  const cur = findings.map((f) => ({ f, res: resultFromFinding(f, root) }));
  const prevAll = previous ? previous.runs[0].results : [];
  // 前の回で既になくなった結果は、前の回の写しなので、突き合わせの相手にしない
  const prevResults = prevAll.filter((r) => r.properties['前の回との比較'] !== 'なくなった');
  const slim = (r) => ({ ruleId: r.ruleId, level: r.level, partialFingerprints: { 'fileQuote/v1': comparePrint(fingerprintIn(r)) } });
  const wrap = (rs) => ({ version: SARIFの版, runs: [{ results: rs.map(slim) }] });
  const paths = { prev: path.join(tmp, '比べる前の回.json'), cur: path.join(tmp, '比べる今の回.json'), rec: path.join(tmp, '比べる直さない記録.json') };
  fs.writeFileSync(paths.prev, JSON.stringify(wrap(prevResults)));
  fs.writeFileSync(paths.cur, JSON.stringify(wrap(cur.map((c) => c.res))));
  compareInput(records, paths.rec);
  // compare は、今の回の指紋に当たらなかった記録(古い記録)を決めるのに使う。結果ごとの比べる状態は、規則と重さが同じかを、このあとの突き合わせで決める
  let cmp;
  try { cmp = fingerprintCompare(paths.prev, paths.cur, paths.rec); } catch (e) { stopIf({ 種: '指紋', 誤り: String(e.message) }); }

  const recByFp = new Map();
  for (const r of allRecords(records)) recByFp.set(fingerprintHash(r.指紋), [...(recByFp.get(fingerprintHash(r.指紋)) ?? []), r.規則]);

  const used = new Set();
  const matched = pairByFingerprint(cur, prevResults, used, fixedRecord);
  pairUnfixed(cur, matched, prevResults, used, fixedRecord);
  const gone = prevResults.filter((p) => !used.has(p));

  // 直さない記録との照合と、なくなった指摘の理由は、references/まとめ.sql/突き合わせの分類.sql が決める
  const kind = (res) => ({ 規則: res.ruleId, 記録の規則: recByFp.get(fp(res)) ?? null });
  const material = {
    今: cur.map(({ res }) => kind(res)),
    消えた: gone.map((old) => {
      const p = old.properties;
      const loc = old.locations?.[0]?.physicalLocation;
      return { ...kind(old), 規則の並び: ids(old), 番号: p.number, 画面: Boolean(p.画面), url: p.画面?.url, ファイル: !p.画面 && loc ? relUri(loc.artifactLocation.uri, root) : null };
    }),
    規則の一覧: [...design], 突き合わせたURL: urls, 突き合わせたファイル: [...checked], 直した番号: [...(fixedRecord?.numbers ?? [])],
  };
  const { sent } = keepChars(material, [JSON.stringify(material)]);
  const sorted = judgeSync({ rules: SORTS, inputs: { 材料: { 中身: sent } } }).出す物;

  let next = maxNumber(resultsDir, prevAll.map((r) => r.properties.number));
  const renumber = new Map();
  const results = [];
  const newFixed = [];
  const newOther = [];
  cur.forEach(({ f, res }, i) => {
    const old = matched[i];
    const p = res.properties;
    p.number = old ? old.properties.number : ++next;
    renumber.set(f.number, p.number);
    p['前の回との比較'] = !old ? '新しく出た' : old.ruleId === res.ruleId && old.level === res.level ? '変わらない' : '変わった';
    if (old) p['前の回の番号'] = old.properties.number;
    p['直さない記録との照合'] = sorted.今[i];
    if (previous) {
      const onFixed = p['前の回との比較'] === '新しく出た' && onFixedLines(f, fixedRecord);
      if (p['前の回との比較'] === '新しく出た') p['直しで書き換えた行'] = onFixed;
      if (onFixed) newFixed.push(p.number); else if (p['前の回との比較'] === '新しく出た') newOther.push(p.number);
    }
    results.push(res);
  });
  // same_place_numbers は、今の回のまとめの番号を指すので、付け直した番号に置き換える
  for (const res of results) {
    const same = (res.properties.same_place_numbers ?? []).map((n) => renumber.get(n)).filter((n) => n !== undefined);
    if (same.length > 0) res.properties.same_place_numbers = same; else delete res.properties.same_place_numbers;
  }
  gone.forEach((old, i) => {
    const mark = sorted.消えた[i];
    const copy = JSON.parse(JSON.stringify(old));
    const p = copy.properties;
    p['前の回との比較'] = 'なくなった';
    p['直さない記録との照合'] = mark.照合;
    delete p.same_place_numbers;
    delete p['直しで書き換えた行'];
    if (mark.規則が消えた) p.規則が消えた = true;
    if (mark.範囲の外) p.範囲の外 = true;
    if (mark.直した記録にある) p.直した記録にある = true;
    results.push(copy);
  });
  // 一覧を番号の順に表示するため、番号の小さい順に並べる。
  results.sort((a, b) => a.properties.number - b.properties.number);

  // 規則の表は、今の回の指摘の規則と、前の回の写しの規則を並べる(同じ番号は、今の回の値を使う)
  const rules = new Map();
  for (const x of previous ? previous.runs[0].tool.driver.rules : []) rules.set(x.id, x);
  for (const { f } of cur) for (const r of rulesOfFinding(f)) rules.set(r.id, r);
  const used2 = new Set(results.flatMap(ids));
  const ruleList = [...rules.values()].filter((r) => used2.has(r.id));

  const stale = cmp.古い記録;
  const goneRecs = goneRecords(records, stale, { root, checked });
  const label = (r) => displayOf(r.properties).label;
  const by = (name) => results.filter((r) => label(r) === name).map((r) => r.properties.number);
  const counts = {
    fixed: by('直った'), out_of_range: by('範囲の外'), not_fix: by('直さないと決めた'), not_fix_other_rule: by(OTHER), rule_removed: by('規則が消えた'),
    // 2 つの表示の名前の番号を、1 つの小さい順の並びにするため。
    new: [...by(NEW_FIXED), ...by(NEW_OTHER)].sort((a, b) => a - b), new_on_fixed_lines: by(NEW_FIXED), new_on_other_lines: by(NEW_OTHER),
    remaining: by('残っている'),
  };
  counts.remaining_count = counts.remaining.length + counts.new.length;
  return { results, rules: ruleList, 当たらなくなった直さない記録: goneRecs, 件数: counts };
}

function main(argv) {
  try {
    const [tmp, ...rest] = argv;
    stopIf({ 種: '引数', 一時: tmp ?? '', 余り: rest.length });
    const input = readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    const root = path.resolve(input.プロジェクトのフォルダ);
    const findings = readShaped(path.join(tmp, 'まとめた指摘.json'), 'まとめた指摘', 'step 6-7 の merge-findings.js');
    const designRules = readShaped(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'DESIGN.mdの規則の一覧', 'step 4-2 の read-design-md.mjs');
    const pairs = readShaped(path.join(tmp, '画面のファイルと当てる節の組.json'), '画面のファイルと当てる節の組', 'step 5-2');
    const recheck = input.調べ直しか === '調べ直し';
    let previous = null;
    let fixedRecord = null;
    if (recheck) {
      const prevFile = input['前の回の一覧の json'];
      const r = runShape(LIST_SHAPE, prevFile);
      stopIf({ 種: '前の回の形', 道: slash(prevFile), code: r.code, 行: r.lines });
      previous = JSON.parse(fs.readFileSync(prevFile, 'utf8'));
      fixedRecord = readFixedRecord(prevFile, input.結果のフォルダ, root);
    }
    let records;
    try { records = readRecords(path.join(root, 'ui-check-results', '直さないと決めた箇所の一覧.json')); } catch (e) { stopIf({ 種: '記録', 誤り: String(e.message) }); }
    const env = {
      findings, previous, records, fixedRecord, tmp, root,
      design: new Set(designRules.rules.map((r) => r.id)),
      checked: new Set(pairs.map((p) => relUri(p.file, root))),
      urls: input['画面のパスの一覧'],
      resultsDir: input.結果のフォルダ,
    };
    const out = compareRounds(env);
    writeShaped(path.join(tmp, '突き合わせた結果.json'), '突き合わせた結果', out, 'step 7-1 の compare-findings.mjs');
    process.stdout.write(`${JSON.stringify(out.件数)}\n`);
    return 0;
  } catch (e) {
    return reportStop(e, 'compare-findings.mjs');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
