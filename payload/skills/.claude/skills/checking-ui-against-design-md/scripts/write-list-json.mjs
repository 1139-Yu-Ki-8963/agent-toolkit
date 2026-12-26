#!/usr/bin/env node
// 目的: 突き合わせた結果から、指摘の一覧.json(調べ直しは調べ直しの結果.json)を SARIF 2.1.0 の形で、最終の置き場に直接書き、書いた直後に check-list-json.mjs(check-shape.mjs で形、check-links.mjs で規則の番号、このスキルの確かめで引用)で確かめる。指摘が 0 件なら、results が空の一覧になる。外れたときは、書いたファイルを消して止まる。今の回で当たらなくなった直さない記録は、一覧の run の properties に出し、直さないと決めた箇所の一覧.json から消す(一覧の確かめに合格したあと)。あとの step が読む表示用の指摘の配列(旧欄)を、一時フォルダの 一覧の指摘.json に書く
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json、突き合わせた結果.json、画面のファイルと当てる節の組.json、DESIGN.mdの規則の一覧.json、外した指摘.json、決まらなかった箇所.json(あるときだけ)、測った値.json(あるときだけ)、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json(あるときだけ)、<DESIGN.md のパス> と画面のファイル(check-list-json.mjs の確かめ)、references/ の形のファイル(確定した入力.schema.json、突き合わせた結果.schema.json、画面のファイルと当てる節の組.schema.json、DESIGN.mdの規則の一覧.schema.json、外した指摘.schema.json、決まらなかった箇所.schema.json、測った値.schema.json、一覧の指摘.schema.json、指摘の一覧.schema.json、直さないと決めた箇所の一覧.schema.json)、references/指摘の一覧.つながり.json
// 書くもの: <結果のフォルダ>/指摘の一覧.json(調べ直しは <書く先のフォルダ>/調べ直しの結果.json)、<一時フォルダのパス>/一覧の指摘.json、当たらなくなった記録があるときの <プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json。標準出力に「書いた: <パス>(<件数> 件)」の行。止まるときは、標準エラーに外れの行と、「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は、一覧が確かめに合わないか書けないか、一時フォルダの JSON が形に合わない。2 は呼び出しの誤りか、読めないファイル
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SARIF_SCHEMA, TOOL_NAME, fileUriOf, listView, relUri, sarifText } from './list-sarif.mjs';
import { allRecords, readRecords, withoutFingerprints, writeRecords } from './not-fix-records.mjs';
import { checkListJson } from './check-list-json.mjs';
import { unverifiedRules } from './list-report.mjs';
import { StopError, readShaped, readShapedIfAny, reportStop, writeShaped } from './json-files.mjs';

// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => String(p).split(path.sep).join('/');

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
    // 直しのスキルが、同じ利用者で画面を開けるように、開けた利用者の名前だけを残す(画面を測っていない回は欄を持たない)
    ...(measured.length > 0 ? { 画面の利用者: [...new Map(measured.map((m) => [m.url, m.利用者]))].map(([url, user]) => ({ 画面: url, 利用者: user })) } : {}),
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
    if (!tmp || rest.length > 0) throw new StopError(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/write-list-json.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const input = readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    const env = {
      input,
      compared: readShaped(path.join(tmp, '突き合わせた結果.json'), '突き合わせた結果', 'step 7-1 の compare-findings.mjs'),
      pairs: readShaped(path.join(tmp, '画面のファイルと当てる節の組.json'), '画面のファイルと当てる節の組', 'step 5-2'),
      design: readShaped(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'DESIGN.mdの規則の一覧', 'step 4-2 の read-design-md.mjs'),
      dropped: readShaped(path.join(tmp, '外した指摘.json'), '外した指摘', 'step 6-7 の merge-findings.js'),
      undecided: readShapedIfAny(path.join(tmp, '決まらなかった箇所.json'), '決まらなかった箇所', 'step 6-7 の merge-findings.js') ?? [],
      measured: readShapedIfAny(path.join(tmp, '測った値.json'), '測った値', 'step 6-1 の photograph-screens.mjs') ?? [],
    };
    const recheck = input.調べ直しか === '調べ直し';
    const target = recheck ? path.join(input.書く先のフォルダ, '調べ直しの結果.json') : path.join(input.結果のフォルダ, '指摘の一覧.json');
    const sarif = buildSarif(env);
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, sarifText(sarif));
    } catch (e) {
      throw new StopError(1, `${slash(target)} を書けない(${e.code ?? e.message})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
    }
    const checkedResult = checkListJson(target, input['DESIGN.md のパス'], input.プロジェクトのフォルダ);
    if (checkedResult.code !== 0) {
      fs.rmSync(target, { force: true });
      process.stderr.write(`${checkedResult.lines.join('\n')}\n`);
      throw new StopError(1, `書いた ${slash(target)} が指摘の一覧の確かめに合わない(${checkedResult.lines.slice(0, 3).join(' / ')})。`, 'このスクリプトか形のファイル(references/指摘の一覧.schema.json)の誤りなので、標準エラーの外れの行を添えて知らせる。');
    }
    const recordsFile = path.join(input.プロジェクトのフォルダ, 'ui-check-results', '直さないと決めた箇所の一覧.json');
    let records;
    try { records = readRecords(recordsFile); } catch (e) { throw new StopError(1, `${e.message}。`, '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。'); }
    if (env.compared.当たらなくなった直さない記録.length > 0) {
      try { writeRecords(recordsFile, withoutFingerprints(records, env.compared.当たらなくなった直さない記録.map((r) => r.指紋))); } catch (e) { throw new StopError(1, `${e.message}。`, '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。'); }
    }
    writeShaped(path.join(tmp, '一覧の指摘.json'), '一覧の指摘', listView(sarif, allRecords(records)), 'step 8-1 の write-list-json.mjs');
    process.stdout.write(`書いた: ${slash(target)}(${sarif.runs[0].results.length} 件)\n`);
    return 0;
  } catch (e) {
    return reportStop(e, 'write-list-json.mjs');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
