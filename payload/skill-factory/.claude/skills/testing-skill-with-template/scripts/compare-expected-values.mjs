#!/usr/bin/env node
// 目的: 判定が「値を比べる」で確かめ方が「スキルを流して確かめる」のケースを、期待する結果の「比べる{<場所>; <比べ方>; <値>}」の形で、実行の記録と実行のフォルダのファイルと比べ、合否を JSON で出す。
// 引数: "<テスト計画書のパス>" "<実行日時のフォルダ>"
// 読むもの: <テスト計画書のパス>、<実行日時のフォルダ> の直下の *-実行の記録.md と、その実行のフォルダの下のファイル
// 書くもの: なし(合否の JSON の配列を標準出力に、決まらないケースを標準エラーに出す)
// 終了コード: 0 はすべてのケースの合否が決まった。1 は比べる形がないか形が違うケースがある(決まらない。標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行も出す)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [planPath, runDir] = process.argv.slice(2);
if (!planPath || !runDir) {
  console.error('引数の数が違う。node scripts/compare-expected-values.mjs "<テスト計画書のパス>" "<実行日時のフォルダ>" の形で実行してください。');
  process.exit(2);
}
if (!fs.existsSync(planPath) || !fs.existsSync(runDir)) {
  console.error(`${!fs.existsSync(planPath) ? planPath : runDir} がない。パスを確かめてから実行してください。`);
  process.exit(2);
}

// 表の見出しの行の列の名前から、行ごとの { 列の名前: 値 } を作る。見出しの行は、最初の列の名前で探す
function readTable(lines, firstColumn) {
  const start = lines.findIndex((l) => l.startsWith(`| ${firstColumn} |`));
  if (start < 0) return [];
  const names = lines[start].split('|').slice(1, -1).map((c) => c.trim());
  const rows = [];
  for (let i = start + 2; i < lines.length && lines[i].startsWith('|'); i++) {
    const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
    rows.push(Object.fromEntries(names.map((n, j) => [n, cells[j] ?? ''])));
  }
  return rows;
}

// 実行の記録の書式が決める見出し。チャットへの表示の下には、スキルが出した文書の見出し「## 」があるので、この 5 つだけで区切る
const HEADINGS = ['通った step', 'チャットへの表示', '書いたファイル', '中止した step', 'step ごとの記述'];

// 実行の記録の見出し「## <名前>」の下の、次の書式の見出しまでの文
function section(text, name) {
  const m = text.match(new RegExp(`^## ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n([\\s\\S]*?)(?=^## (?:${HEADINGS.join('|')})[ \\t]*$|(?![\\s\\S]))`, 'm'));
  return m ? m[1].trim() : null;
}

const lines = fs.readFileSync(planPath, 'utf8').split(/\r?\n/);
const cases = new Map(readTable(lines, '番号').map((r) => [r['番号'], r]));
const scenarios = new Map(readTable(lines, 'シナリオの番号').map((r) => [r['シナリオの番号'], r]));

const results = [];
const undecided = [];
// 実行の記録の名前「<シナリオの番号>-<何回目か>-実行の記録.md」から、シナリオと何回目かを取る
for (const name of fs.readdirSync(runDir).sort()) {
  const m = name.match(/^(.+)-(\d+)-実行の記録\.md$/);
  if (!m) continue;
  const [, scenario, nth] = m;
  const record = fs.readFileSync(path.join(runDir, name), 'utf8');
  // 実行役が上限を超えて止まった実行は、判定しない(未実施として扱う)
  if ((section(record, '中止した step') || '').startsWith('上限を超えた')) continue;
  const row = scenarios.get(scenario);
  if (!row) continue;
  const runs = Number(row['実行の回数'] || '1');
  for (const id of row['含むケース'].split(/[、,\s]+/).filter(Boolean)) {
    const c = cases.get(id);
    if (!c || c['判定'] !== '値を比べる' || c['確かめ方'] !== 'スキルを流して確かめる') continue;
    // 区切りは「; 」とする。表の列の区切りの「|」は、表の 1 つのセルの中に書けない
    const checks = [...c['期待する結果'].matchAll(/比べる\{([^;}]*);([^;}]*);([^}]*)\}/g)].map((x) => x.slice(1).map((s) => s.trim()));
    if (checks.length === 0) {
      undecided.push(`ケース ${id}: 期待する結果に「比べる{<場所>; <比べ方>; <値>}」の形がない。テスト計画書のケース ${id} の期待する結果を、この形で書き直してください。`);
      continue;
    }
    const evidence = [];
    let pass = true;
    let compared = 0;
    for (const [place, how, value] of checks) {
      const [kind, target] = [place.split(':')[0], place.slice(place.indexOf(':') + 1)];
      // 実行の回数が 2 のシナリオの 1 回目は、同じ実行のフォルダを 2 回目が使うので、見出しだけを見る
      if (kind === 'ファイル' && runs === 2 && nth === '1') continue;
      let actual;
      if (kind === '見出し') actual = section(record, target);
      else if (kind === 'ファイル') {
        const file = path.join(runDir, scenario, target);
        actual = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
      } else {
        undecided.push(`ケース ${id}: 場所「${place}」が「見出し:」でも「ファイル:」でも始まらない。テスト計画書のケース ${id} の期待する結果を直してください。`);
        pass = null;
        break;
      }
      const ok = {
        含む: () => actual !== null && actual.includes(value),
        含まない: () => actual === null || !actual.includes(value),
        一致: () => actual !== null && actual.trim() === value,
        ある: () => actual !== null,
        ない: () => actual === null,
      }[how];
      if (!ok) {
        undecided.push(`ケース ${id}: 比べ方「${how}」が、含む、含まない、一致、ある、ないのどれでもない。テスト計画書のケース ${id} の期待する結果を直してください。`);
        pass = null;
        break;
      }
      compared++;
      const hit = ok();
      if (!hit) pass = false;
      evidence.push(`${place} ${how}「${value}」: ${hit ? '成り立つ' : '成り立たない'}`);
    }
    if (pass === null || compared === 0) continue;
    results.push({ ケース: id, シナリオ: scenario, 何回目: Number(nth), 合否: pass ? '合格' : '不合格', 根拠: evidence.join('、') });
  }
}
for (const message of undecided) console.error(message);
if (undecided.length > 0) {
  // 中止の表示に写す 2 行
  console.error(`理由: 判定が「値を比べる」のケースの合否が決まらない(${undecided.map((m) => m.replace(/。$/, '')).join('、')})。\nユーザーが次にすること: 標準エラーの行が指すケースの期待する結果を、fixing-test-plan で「比べる{<場所>; <比べ方>; <値>}」の形に直してから、もう一度実行する。`);
}
console.log(JSON.stringify(results, null, 2));
process.exit(undecided.length > 0 ? 1 : 0);
