#!/usr/bin/env node
// 目的: シナリオのスキルの references から、言葉の一覧 assets/言葉の一覧.json を作る。
// 引数: [--scenario-skill <シナリオのスキルのフォルダ>] [--check](--check は書かずに、今の一覧と同じかだけを見る)
// 読むもの: シナリオのスキルの references の「シナリオに要る情報の項目.json」と「テストの決めごと.json」(無ければ決めごとは空)、このスキルの assets/表示の名前.json
// 書くもの: assets/言葉の一覧.json(--check のときは何も書かない)
// 終了コード: 0 は書けた(同じだった)。1 は表示の名前の不足か、一覧の食い違い。2 は引数か読み込みの誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_SCENARIO = path.join(SKILL, '..', 'designing-business-flow-test-scenarios');
export const PHASES = ['結合', '総合'];

export function build(scenarioDir, labels) {
  const items = JSON.parse(fs.readFileSync(path.join(scenarioDir, 'references', 'シナリオに要る情報の項目.json'), 'utf8'));
  const ruleFile = path.join(scenarioDir, 'references', 'テストの決めごと.json');
  const rules = fs.existsSync(ruleFile) ? JSON.parse(fs.readFileSync(ruleFile, 'utf8')) : null;
  const missing = [];
  const kinds = [];
  const out = { '工程': PHASES, '求める情報': {}, '決めごと': {}, '決めごとの取得元': rules ? 'テストの決めごと.json' : 'なし', '資料の種類': kinds };
  for (const phase of PHASES) {
    out['求める情報'][phase] = items[phase]['項目'].map((i) => {
      const label = labels['求める情報'][i['項目']];
      if (!label) missing.push(i['項目']);
      if (!kinds.includes(i['出どころの区分'])) kinds.push(i['出どころの区分']);
      return { '名前': i['項目'], '表示の名前': label ?? null, '使いみち': i['何に使うか'] };
    });
    out['決めごと'][phase] = (rules?.[phase] ?? []).map((r) => {
      if (typeof r?.['決めごと'] !== 'string' || !Array.isArray(r['選べる値'])) throw new Error(`テストの決めごと.json の ${phase} の行の形が読めない: ${JSON.stringify(r)}`);
      return { '名前': r['決めごと'], '既定': r['既定'] ?? '', '選べる値': r['選べる値'] };
    });
  }
  out['チャットで渡す情報'] = labels['チャットで渡す情報'];
  out['チャットに入力する文の例'] = labels['チャットに入力する文の例'];
  return { vocabulary: out, missing };
}

function main(args) {
  let scenario = DEFAULT_SCENARIO;
  let check = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check') check = true;
    else if (args[i] === '--scenario-skill' && args[i + 1]) scenario = args[++i];
    else { console.error(`引数の誤り: ${args[i]}。[--scenario-skill <フォルダ>] [--check] の形で実行する`); return 2; }
  }
  const labels = JSON.parse(fs.readFileSync(path.join(SKILL, 'assets', '表示の名前.json'), 'utf8'));
  const { vocabulary, missing } = build(scenario, labels);
  if (missing.length) {
    console.error(`表示の名前が無い項目があるので、一覧を作らない。assets/表示の名前.json に次の名前を足す: ${missing.join('、')}`);
    return 1;
  }
  const file = path.join(SKILL, 'assets', '言葉の一覧.json');
  const text = JSON.stringify(vocabulary, null, 2) + '\n';
  if (check) {
    const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
    if (same) console.log('言葉の一覧は、シナリオのスキルと同じ');
    else console.error('言葉の一覧が、シナリオのスキルと食い違う。--check を付けずに実行して作り直す');
    return same ? 0 : 1;
  }
  fs.writeFileSync(file, text);
  console.log(`書いた: ${file}(決めごとの取得元: ${vocabulary['決めごとの取得元']})`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exit(main(process.argv.slice(2))); } catch (e) { console.error(`読み込めない(${e.message})。シナリオのスキルのフォルダと assets/表示の名前.json を確かめる`); process.exit(2); }
}
