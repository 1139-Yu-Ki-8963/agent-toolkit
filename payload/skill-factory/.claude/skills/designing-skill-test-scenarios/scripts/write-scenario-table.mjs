#!/usr/bin/env node
// 目的: step 4-1 で、シナリオごとに、案の実施する範囲と実施するケースの番号から流すかと流さない理由を決め、assets/シナリオテストの表の雛形.md の山かっこを埋めて章「シナリオテストの表」を作り、読んだテスト計画書の全文の章「シナリオテストの表」を置き換えるか末尾に追加して新しい中身を作り、今のテスト計画書と中身が違うときだけ、書く中身を一時フォルダの中に作り、書く先と一時フォルダの中のパスの組の一覧を出す。書く先には書かない(書く先へは step 4-2 がファイルを書くツールで書く)。新しい中身が読んだテスト計画書と同じかを、書き換えの有無として出す
// 引数: "<一時フォルダのパス>" ["<案の実施する範囲>"](「正常系だけ」「1 回の実行で終わるすべて」「全件」のどれか。ないときは「正常系だけ」)
// 読むもの: <一時フォルダのパス> の 読んだテスト計画書.md、読んだテスト計画書.json、実施するケースの番号.json、シナリオの表の値.json、正常系の phase の判定.json、このスクリプトの 1 つ上のフォルダの assets/シナリオテストの表の雛形.md、<テスト計画書のパス>(今の中身)
// 書くもの: <一時フォルダのパス>/シナリオの流すか.json、<一時フォルダのパス>/書く中身/テスト計画書.md と <一時フォルダのパス>/書く一覧.json(書く中身と書く一覧は、作る前に前の実行のものを消し、終了コード 0 のときだけ作る)。終了コード 0 と 3 のときは、標準出力に JSON {"書く一覧": [{"書く先", "中身のパス", "既にある"}], "変更なし": [<パス>], "書き換えの有無"}(書く先と中身のパスは絶対パス。変更なしは、今のテスト計画書と同じで書かないパス。書き換えの有無は、step 2-4 で読んだテスト計画書と比べた値で、「書いた」か、新しい中身が読んだテスト計画書と同じときの「変更なし」)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く一覧(1 件)を出した。1 は中止(今のテスト計画書を読めない、一時フォルダに書けない)。2 は引数の誤り。3 は今の中身と同じで、書く一覧が 0 件
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES, RANGES, stop, usage, readJson, writeJson, joinList, byNumber, splitChapters, decide } from './lib-scenarios.mjs';

const [tmp, rangeArg] = process.argv.slice(2);
const range = rangeArg === undefined || rangeArg === '' ? '正常系だけ' : rangeArg;
if (!tmp || !RANGES.includes(range)) usage(`引数の誤り。node scripts/write-scenario-table.mjs "<一時フォルダのパス>" ["<案の実施する範囲>"] の形で、案の実施する範囲を ${RANGES.join('、')} のどれかにして実行してください。`);

const original = fs.readFileSync(path.join(tmp, FILES.original), 'utf8');
const plan = readJson(tmp, FILES.plan);
const selected = readJson(tmp, FILES.selected)['実施するスキルを流して確かめるケースの番号'];
const { シナリオ: scenarios } = readJson(tmp, FILES.values);
const excluded = readJson(tmp, FILES.phaseJudge)['phase の一覧'].filter((p) => p['正常系で除くか'] === 'はい').map((p) => String(p['phase'])).sort(byNumber);
const first = plan['最初に流すケース'];
const planPath = plan['テスト計画書のパス'];

const decisions = scenarios.map((s) => ({ シナリオの番号: s['シナリオの番号'], ...decide(s, s['実施する範囲'], range, selected, first) }));
writeJson(tmp, FILES.decisions, { 案の実施する範囲: range, シナリオ: decisions });

// 雛形の行のうち、山かっこの列の行をシナリオごとに埋めて並べ、「- 正常系で除いた phase:」の行を埋める。埋めた値の中の山かっこは、もう一度埋めない
const template = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'シナリオテストの表の雛形.md'), 'utf8').replace(/\n+$/, '').split('\n');
const fill = (line, values) => line.replace(/<([^<>]+)>/g, (m, name) => (name in values ? String(values[name]) : m));
const chapter = template.flatMap((line) => {
  if (line.includes('<シナリオの番号>')) {
    return scenarios.map((s, i) => fill(line, { ...s, ...decisions[i], 含むケース: s['含むケース'].join('、') }));
  }
  return [fill(line, { '正常系で除いた phase': joinList(excluded) })];
});

// 章を置く位置: 章「シナリオテストの表」があるときは、その範囲を置き換え、ないときは、最後の行の改行の後ろに中身のない行を 1 行置いて追加する。新しい中身は改行 1 つで終える
const lines = original.split('\n');
const { chapters } = splitChapters(lines);
const old = chapters.find((c) => c.title === 'シナリオテストの表');
let next;
if (old) {
  const after = lines.slice(old.end);
  const rest = old.end < lines.length ? ['', ...after] : [];
  next = [...lines.slice(0, old.start), ...chapter, ...rest].join('\n').replace(/\n*$/, '\n');
} else {
  next = (original.endsWith('\n') ? original : `${original}\n`) + '\n' + chapter.join('\n') + '\n';
}

// 前の実行(step 4-8 から戻る前)の書く中身と書く一覧が残ると、step 4-3 が古い一覧で確かめるので、比べる前に消す
const contentDir = path.resolve(tmp, '書く中身');
const listFile = path.join(tmp, '書く一覧.json');
const tmpStop = () => stop(`${tmp} に書く中身を作れないか、前の書く中身を消せない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)の権限を確かめてから、もう一度実行する。');
try {
  fs.rmSync(contentDir, { recursive: true, force: true });
  fs.rmSync(listFile, { force: true });
} catch { tmpStop(); }

// ファイルを書くツールに渡すので、書く先は絶対パスにする
const target = path.resolve(planPath);
let now;
try { now = fs.readFileSync(target, 'utf8'); } catch { stop(`${planPath} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。'); }
const changed = next === original ? '変更なし' : '書いた';
if (now === next) {
  process.stdout.write(JSON.stringify({ 書く一覧: [], 変更なし: [target], 書き換えの有無: changed }) + '\n');
  process.exit(3);
}
const result = { 書く一覧: [{ 書く先: target, 中身のパス: path.join(contentDir, 'テスト計画書.md'), 既にある: true }], 変更なし: [], 書き換えの有無: changed };
try {
  fs.mkdirSync(contentDir, { recursive: true });
  fs.writeFileSync(result.書く一覧[0].中身のパス, next);
  fs.writeFileSync(listFile, JSON.stringify(result, null, 2) + '\n');
} catch { tmpStop(); }
process.stdout.write(JSON.stringify(result) + '\n');
