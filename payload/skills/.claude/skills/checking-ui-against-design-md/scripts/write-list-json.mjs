#!/usr/bin/env node
// 目的: 突き合わせた結果から、指摘の一覧.json(調べ直しは調べ直しの結果.json)を SARIF 2.1.0 の形で、最終の置き場に直接書き、書いた直後に check-list-json.mjs(形、規則の番号、引用)で確かめる。外れたときは、書いたファイルを消して止まる。今の回で当たらなくなった直さない記録は、一覧の run の properties に出し、直さないと決めた箇所の一覧.json から消す(一覧の確かめに合格したあと)。あとの step が読む表示用の指摘の配列(旧欄)を、一時フォルダの 一覧の指摘.json に書く
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json、突き合わせた結果.json、画面のファイルと当てる節の組.json、DESIGN.mdの規則の一覧.json、外した指摘.json、測った値.json(あるときだけ)、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json(あるときだけ)
// 書くもの: <結果のフォルダ>/指摘の一覧.json(調べ直しは <書く先のフォルダ>/調べ直しの結果.json)、<一時フォルダのパス>/一覧の指摘.json、当たらなくなった記録があるときの <プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json。標準出力に「書いた: <パス>(<件数> 件)」の行。止まるときは、標準エラーに外れの行と、「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は確かめに合わないか書けない。2 は呼び出しの誤りか、読めないファイル
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SARIF_SCHEMA, TOOL_NAME, fileUriOf, listView, relUri, sarifText } from './list-sarif.mjs';
import { allRecords, readRecords, withoutFingerprints, writeRecords } from './not-fix-records.mjs';
import { checkListJson } from './check-list-json.mjs';
import { unverifiedRules } from './list-report.mjs';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const slash = (p) => String(p).split(path.sep).join('/');
const readJson = (file, step, optional = false) => {
  if (optional && !fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    throw new Stop(2, `${slash(file)} を読めない(${e.code ?? 'JSON の形でない'})。`, `${step} で書いたかを確かめてから、もう一度実行する。`);
  }
};

// 一覧の SARIF を組み立てる。env は、読んだ入力
export function buildSarif(env) {
  const { input, compared, pairs, design, dropped, measured, undecided = [] } = env;
  const root = input.プロジェクトのフォルダ;
  const recheck = input.調べ直しか === '調べ直し';
  const rel = (p) => relUri(p, root);
  const checked = pairs.map((p) => rel(p.file));
  const withResult = new Set(compared.results.map((r) => r.locations?.[0]?.physicalLocation.artifactLocation.uri).filter(Boolean));
  const unverified = unverifiedRules({ design, input, measured }).map((t) => {
    const at = t.indexOf(': ');
    return { 規則の番号: t.slice(0, at), 理由: t.slice(at + 2) };
  });
  const props = {
    回: recheck ? input.調べ直しの回 : 1,
    プロジェクトのフォルダ: root,
    'DESIGN.md のパス': rel(input['DESIGN.md のパス']),
    'DESIGN.md の版': input['DESIGN.md の版'],
    範囲: input.調べる範囲,
    入口のファイルか: input.入口のファイルか === '入口のファイル',
    画面: input['画面のパスの一覧'] ?? [],
    照合した画面のファイル: checked,
    ...(recheck ? { 直した画面のファイル: (input.直した画面のファイルの一覧 ?? []).map(rel), 前の回の一覧: input['前の回の一覧の json'] } : {}),
    ...(recheck && input['前の回の DESIGN.md の版'] ? { '前の回の DESIGN.md の版': input['前の回の DESIGN.md の版'] } : {}),
    合格: checked.filter((f) => !withResult.has(f)),
    画面で確かめていない規則: unverified,
    直し方の案を出せなかった箇所: dropped.map((d) => ({
      ruleId: d.rule_id, ...(d.file ? { file: d.file } : {}), ...(Number.isInteger(d.line) && d.line >= 1 ? { line: d.line } : {}), problem: d.problem, undefined_vars: d.undefined_vars ?? [],
    })),
    // 「決まらない」と答えられ、「当たる」と答えたレビュアーがいない行は、人が確かめるため、一覧に残す(1 件もないときは欄を持たない)。
    ...(undecided.length > 0 ? { 決まらなかった箇所: undecided.map((u) => ({ ruleId: u.rule_id, file: u.file, line: u.line, reason: u.reason })) } : {}),
    'DESIGN.md の形に合わない点': design.mismatches ?? [],
    当たらなくなった直さない記録: compared.当たらなくなった直さない記録,
  };
  return {
    $schema: SARIF_SCHEMA,
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: TOOL_NAME, rules: compared.rules } },
      originalUriBaseIds: { '%SRCROOT%': { uri: fileUriOf(root) } },
      results: compared.results,
      properties: props,
    }],
  };
}

export function main(argv) {
  const [tmp, ...rest] = argv;
  try {
    if (!tmp || rest.length > 0) throw new Stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/write-list-json.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const input = readJson(path.join(tmp, '確定した入力.json'), 'step 2-3');
    const env = {
      input,
      compared: readJson(path.join(tmp, '突き合わせた結果.json'), 'step 7-1'),
      pairs: readJson(path.join(tmp, '画面のファイルと当てる節の組.json'), 'step 5-2'),
      design: readJson(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'step 4-2'),
      dropped: readJson(path.join(tmp, '外した指摘.json'), 'step 6-7'),
      undecided: readJson(path.join(tmp, '決まらなかった箇所.json'), 'step 6-7', true) ?? [],
      measured: readJson(path.join(tmp, '測った値.json'), 'step 6-1', true) ?? [],
    };
    const recheck = input.調べ直しか === '調べ直し';
    const target = recheck ? path.join(input.書く先のフォルダ, '調べ直しの結果.json') : path.join(input.結果のフォルダ, '指摘の一覧.json');
    const sarif = buildSarif(env);
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, sarifText(sarif));
    } catch (e) {
      throw new Stop(1, `${slash(target)} を書けない(${e.code ?? e.message})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
    }
    const checkedResult = checkListJson(target, input['DESIGN.md のパス'], input.プロジェクトのフォルダ);
    if (checkedResult.code !== 0) {
      fs.rmSync(target, { force: true });
      process.stderr.write(`${checkedResult.lines.join('\n')}\n`);
      throw new Stop(1, `書いた ${slash(target)} が指摘の一覧の確かめに合わない(${checkedResult.lines.slice(0, 3).join(' / ')})。`, 'このスクリプトか形のファイル(references/指摘の一覧.schema.json)の誤りなので、標準エラーの外れの行を添えて知らせる。');
    }
    const recordsFile = path.join(input.プロジェクトのフォルダ, 'ui-check-results', '直さないと決めた箇所の一覧.json');
    let records;
    try { records = readRecords(recordsFile); } catch (e) { throw new Stop(1, `${e.message}。`, '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。'); }
    if (env.compared.当たらなくなった直さない記録.length > 0) {
      try { writeRecords(recordsFile, withoutFingerprints(records, env.compared.当たらなくなった直さない記録.map((r) => r.指紋))); } catch (e) { throw new Stop(1, `${e.message}。`, '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。'); }
    }
    fs.writeFileSync(path.join(tmp, '一覧の指摘.json'), JSON.stringify(listView(sarif, allRecords(records)), null, 2));
    process.stdout.write(`書いた: ${slash(target)}(${sarif.runs[0].results.length} 件)\n`);
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
