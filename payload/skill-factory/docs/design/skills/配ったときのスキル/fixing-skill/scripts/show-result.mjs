#!/usr/bin/env node
// 目的: 修正の結果を、出どころの種類ごとの並び(assets/手順の進め方/修正の結果の表示.md)で組み、回帰で流すテストケースの番号を、リファレンスの章「回帰で流すテストケースの決め方」の 4 つの集まりと名指しの番号の和集合で決めて、標準出力に出す
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>"
// 読むもの: <一時フォルダのパス>/出どころの内容.json と 仕分けの結果.json。あるときだけ、探した指摘の一覧.json、承認した直しの記録.json、断った指摘の一覧.json、戻した結果.json、回帰の名指し.json
// 書くもの: なし(標準出力に修正の結果。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は出した。1 は中止(出どころの内容.json か仕分けの結果.json を読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop } from './read-markdown.mjs';
import { shown } from './apply-fixes.mjs';

const byNumber = (a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b));
const list = (xs) => (xs.length > 0 ? xs.join('、') : 'なし');
const flat = (s) => String(s ?? '').replace(/\s*\n\s*/g, ' ');
const fence = (s) => { let f = '```'; while (String(s).includes(f)) f += '`'; return f; };

// 回帰の 4 つの集まりと名指しの番号の和集合。直しの記録が 0 件のときは「なし」
export function regression(src, fixes, named) {
  if (fixes.length === 0) return 'なし';
  const plan = src.テストの材料 ?? {};
  const set = new Set(fixes.map((f) => String(f.指摘の番号)));
  for (const m of String(plan.最初に流すケース ?? '').match(/\d+/g) ?? []) set.add(m);
  const steps = new Set(fixes.flatMap((f) => String(f['直した step の番号'] ?? '').match(/\d+-\d+/g) ?? []));
  const phases = new Set([...steps].map((s) => s.split('-')[0]));
  for (const row of plan.テストケースの一覧 ?? []) {
    // 「<英字>-<phase の数>-<step の数>-<数>」の ID の phase と step が、直した step と一致する行
    const ids = [...String(row['対象の番号'] ?? '').matchAll(/[A-Za-z]+-(\d+)-(\d+)-\d+/g)].map((m) => `${m[1]}-${m[2]}`);
    if (ids.some((id) => steps.has(id))) set.add(String(row['番号']));
    if (String(row['phase'] ?? '').split(/[、,]/).map((x) => x.trim()).some((p) => phases.has(p))) set.add(String(row['番号']));
  }
  for (const n of named) set.add(String(n));
  return list([...set].sort(byNumber));
}

function checkingResult(target, sorted, found, fixes, refused, back) {
  const value = (no) => {
    const f = found.find((x) => String(x.番号) === String(no));
    if (!f) return String(no);
    const v = f.値;
    const place = f.表 === '雛形の突き合わせ' ? v['対象の箇所'] : f.表 === 'ユーザーの依頼の一覧' ? v['ファイルのパス'] : v['ファイル:行'];
    const what = v['違い'] ?? v['違反の内容'] ?? v['直す理由'] ?? '';
    return `${no}(${flat(place)}: ${flat(what)})`;
  };
  const of = (kind) => sorted.filter((s) => s.種類 === kind).map((s) => String(s.番号));
  const reverted = new Set(back.戻す直しの一覧.filter((r) => r.直しの番号 !== null).map((r) => r.直しの番号));
  const live = fixes.filter((_, i) => !reverted.has(i));
  // 動きが変わって戻した機械的な不一致の直しは、推論の好みとして保留に入れる
  const movedBack = of('機械的な不一致').filter((no) => { const mine = fixes.map((f, i) => ({ f, i })).filter((x) => String(x.f.指摘の番号) === no); return mine.length > 0 && mine.every((x) => reverted.has(x.i)); });
  return [
    '**修正の結果**',
    '- 止まっていること: なし',
    '- 段階: スキル開発の流れの 6 番目(静的検証)',
    `- 仕分けの結果: ${list([...sorted].sort((a, b) => byNumber(a.番号, b.番号)).map((s) => `${s.番号}(${s.種類})`))}`,
    `- 直したもの: ${list(live.map((f) => `${shown(target, f.ファイル)}(${flat(f.前の文)})`))}`,
    `- 戻したもの: ${list(back.戻す直しの一覧.map((r) => `${shown(target, r.ファイル)}(${flat(r.戻す理由)})`))}`,
    `- 判定が割れた差分: ${list(back.判定が割れた差分.map((r) => `${shown(target, r.ファイル)}(${flat(r.追加した行.join('\n'))})`))}`,
    `- 範囲の外(致命的): ${list(of('範囲の外(致命的)').map(value))}`,
    `- 範囲の外: ${list(of('範囲の外').map(value))}`,
    `- 致命的の候補: ${list(of('致命的の候補').map(value))}`,
    `- 保留(ユーザーが断った): ${list(refused.map(value))}`,
    `- 保留: ${list([...of('推論の好み'), ...of('保留'), ...movedBack].sort(byNumber).map(value))}`,
    `- 誤検知: ${list(of('誤検知').map(value))}`,
    `- 古い指摘: ${list(of('古い指摘').map(value))}`,
    `- 既知の残り: ${list(of('既知の残り').map(value))}`,
    '',
    '**承認のあとに AI が行う作業**',
    '- 依頼: AI は、checking-skill-with-template を、保留と誤検知の指摘の一覧を「前の回の保留の一覧」として渡して、もう一度実行する',
    '- 終わりの基準: 機械的な不一致の指摘と、致命的な誤りの指摘と、誤検知でない推論の好みの指摘の 1 件ずつが、直した状態か保留の一覧に入った状態なら、修正は終わりである。',
    '- 再び呼ぶ理由: 前の回の保留の一覧にある指摘が次の回にも出たときは、このスキルをもう一度呼ぶ理由にならない。',
  ];
}

export const KINDS = ['判定の材料の不足', 'テストの期待の誤り', '規約か雛形が原因', '実行者の揺れ', 'スキルの誤り'];

function recordResult(target, src, result, fixes, refused, back, named) {
  const sorted = result.指摘 ?? [];
  const of = (kind) => sorted.filter((s) => s.種類 === kind);
  const kindOf = (no) => (sorted.find((s) => String(s.番号) === String(no)) ?? {}).種類;
  const plan = of('テストの期待の誤り').length + of('判定の材料の不足').length > 0;
  const rule = of('規約か雛形が原因').length > 0;
  const stopped = [plan ? 'fixing-test-plan でのテスト計画書の直しの承認待ち' : null, rule ? '雛形か規約の直しの承認待ち' : null].filter(Boolean);
  const t = src.判定の記録.合計;
  const reverted = new Set(back.戻す直しの一覧.filter((r) => r.直しの番号 !== null).map((r) => r.直しの番号));
  const reg = regression(src, fixes, named);
  const out = [
    '**修正の結果**',
    `- 止まっていること: ${stopped.length > 0 ? stopped.join('、') : 'なし'}`,
    '- 段階: スキル開発の流れの 8 番目(テスト実行)',
    `- 合計: 合格 ${t.合格}、不合格 ${t.不合格}、判定できない ${t.判定できない}、未実施 ${t.未実施}`,
    '',
    '**仕分けの結果**',
  ];
  // 直しと戻す直しと判定が割れた差分は、その直しの指摘(ケース)の種類の塊に置く。直しの記録にない差分を戻した直しは、スキルの誤りの塊に置く
  const fixKind = (i) => (i === null || i === undefined ? 'スキルの誤り' : kindOf(fixes[i]?.指摘の番号));
  const block = (code) => { const f = fence(code); return [`  ${f}`, ...String(code).split('\n').map((l) => `  ${l}`), `  ${f}`]; };
  const caseValues = (rows) => list(rows.map((r) => `ケース ${r.番号}: ${flat(r.添える値)}`));
  for (const kind of KINDS) {
    const rows = of(kind);
    const mine = fixes.map((f, i) => ({ f, i })).filter((x) => kindOf(x.f.指摘の番号) === kind);
    const live = mine.filter((x) => !reverted.has(x.i));
    out.push('', `**${kind}**`,
      `- 件数: ${rows.length} 件(ケース ${list(rows.map((r) => String(r.番号)))})`,
      `- 起きたこと: ${rows.length > 0 ? flat((result.種類ごとの起きたこと ?? {})[kind] ?? 'なし') : 'なし'}`,
      `- 原因の文: ${kind === '規約か雛形が原因' && rows.length > 0 ? flat(result.原因の文 ?? 'なし') : 'なし'}`,
      `- 直す案: ${kind === '規約か雛形が原因' && rows.length > 0 ? flat(result.規約か雛形の直す案 ?? 'なし') : list(mine.map((x) => `前の文「${flat(x.f.前の文)}」を後の文「${flat(x.f.後の文)}」にする`))}`);
    if (live.length === 0) out.push('- 直したもの: なし');
    live.forEach((x, k) => {
      const head = `${shown(target, x.f.ファイル)}(ケース ${x.f.指摘の番号}、step ${x.f['直した step の番号']})`;
      out.push(k === 0 ? `- 直したもの: ${head}` : `  ${head}`, '  前の文:', ...block(x.f.前の文), '  後の文:', ...block(x.f.後の文));
    });
    out.push(
      `- 戻したもの: ${list(back.戻す直しの一覧.filter((r) => fixKind(r.直しの番号) === kind).map((r) => `${shown(target, r.ファイル)}(${flat(r.戻す理由)})`))}`,
      `- 判定が割れた差分: ${list(back.判定が割れた差分.filter((r) => fixKind(r.直しの番号) === kind).map((r) => `${shown(target, r.ファイル)}(${flat(r.追加した行.join('\n'))})`))}`,
      `- テスト計画書の直し先: ${kind === 'テストの期待の誤り' || kind === '判定の材料の不足' ? caseValues(rows) : 'なし'}`,
      `- 範囲の外: ${kind === '規約か雛形が原因' ? caseValues(rows) : 'なし'}`,
      `- もう一度実行して確かめるケース: ${kind === '実行者の揺れ' ? list(rows.map((r) => String(r.番号))) : 'なし'}`,
      `- 保留(ユーザーが断った): ${list(refused.map(String).filter((no) => kindOf(no) === kind))}`,
      `- 回帰で流すテストケースの番号: ${reg}`,
    );
  }
  out.push('', '**承認のあとに AI が行う作業**');
  const planPath = src.判定の記録.テスト計画書のパス;
  const outDir = path.dirname(src.判定の記録.判定の記録があるフォルダ);
  if (plan) out.push(`- 依頼: AI は、fixing-test-plan に「${src.出どころの文書} の、ケース ${list([...of('テストの期待の誤り'), ...of('判定の材料の不足')].map((r) => String(r.番号)).sort(byNumber))} を、${planPath} で直して」と依頼する`);
  if (rule) out.push(`- 依頼: AI は、revising-skill-writing-rule に「ケース ${list(of('規約か雛形が原因').map((r) => String(r.番号)))} は、規約か雛形の規則 ${list([...new Set(of('規約か雛形が原因').map((r) => flat(r.添える値)))])} のとおりに書かれたスキルが、そのとおりに動いて期待と違う結果になった。その規則を直す必要があるかを調べて」と依頼する`);
  if (reg === 'なし') out.push('直したケースがないので、回帰は流しません。');
  else out.push(
    `- 依頼: AI は、designing-skill-test-scenarios に「${planPath} にシナリオテストの表を追加して。実施するケースの番号は ${reg}」と依頼する`,
    `- 依頼: AI は、testing-skill-with-template に「${planPath} を ${outDir} にテストして」と依頼し、できた判定の記録のパスで、fixing-skill をもう一度実行する`,
    '- 終わりの基準: 直したケースがすべて合格するなら、修正は終わりである。',
  );
  return out;
}

function main(argv) {
  const [tmp, target] = argv;
  if (!tmp || !target) {
    process.stderr.write('呼び出しの誤り: node scripts/show-result.mjs "<一時フォルダのパス>" "<対象のスキルのフォルダ>" の形で実行してください。\n');
    return 2;
  }
  const read = (name, dflt) => {
    const p = path.join(tmp, name);
    if (dflt !== undefined && !fs.existsSync(p)) return dflt;
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return stop(1, `${p} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); }
  };
  const src = read('出どころの内容.json');
  const result = read('仕分けの結果.json');
  const fixes = read('承認した直しの記録.json', { 直し: [] }).直し ?? [];
  const refused = read('断った指摘の一覧.json', { 断った指摘の一覧: [] }).断った指摘の一覧 ?? [];
  const back = { 戻す直しの一覧: [], 判定が割れた差分: [], ...read('戻した結果.json', {}) };
  const lines = src.出どころの種類 === '判定の記録'
    ? recordResult(target, src, result, fixes, refused, back, read('回帰の名指し.json', { 名指しするケースの番号: [] }).名指しするケースの番号 ?? [])
    : checkingResult(target, result.指摘 ?? [], read('探した指摘の一覧.json', { 指摘: [] }).指摘 ?? [], fixes, refused, back);
  process.stdout.write(lines.join('\n') + '\n');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
