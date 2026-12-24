#!/usr/bin/env node
// 目的: リファレンス references/テストの実行の仕方.md の「判定の記録の雛形」の章の雛形を読み、スクリプトで確かめるテストの合否と、値を比べたケースの合否と、判定者の判定の結果と、実行の一覧と未実施の実行の一覧から、テストケースごとの判定と合計と実行時の網羅の証明と未実施の実行を埋めた判定の記録の書く中身を一時フォルダに作り、書くパス(実行日時のフォルダの判定の記録)と一時フォルダの中のパスの組を書く一覧に出す。判定の記録は、実行者が SKILL.md の step 6-15 でファイルを書くツールで書く
// 引数: "<一時フォルダのパス>"
// 読むもの: このスクリプトのスキルの references/テストの実行の仕方.md、<一時フォルダのパス>/テスト計画書の内容.json、実行の一覧.json、スクリプトで確かめるテストの合否.json、値を比べたケースの合否.json、判定の結果.json(後の 2 つは、ないときは 0 件とする)、書くパスにファイルがあるか
// 書くもの: <一時フォルダのパス>/書く中身/判定の記録.md(パスのうちホームのフォルダの部分は「~」に置き換える)、<一時フォルダのパス>/書く一覧.json({"書く一覧": [{"書くパス", "一時フォルダの中のパス"}]}。パスは絶対パス)。実行日時のフォルダには書かない。標準出力に、書く一覧.json と同じ JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く中身を作った。1 は中止(雛形を読めない、判定の記録が既にある、書く中身を作れない)。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { byCase } from './read-test-plan.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references', 'テストの実行の仕方.md');
const [tmp] = process.argv.slice(2);
if (!tmp || !fs.existsSync(path.join(tmp, 'スクリプトで確かめるテストの合否.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/write-judgment-record.mjs "<一時フォルダのパス>" の形で、スクリプトで確かめるテストの合否.json がある一時フォルダを渡して実行してください。\n');
  process.exit(2);
}
const stop = (reason, todo) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(1);
};
const read = (name, empty) => {
  const p = path.join(tmp, name);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : empty;
};
const plan = read('テスト計画書の内容.json');
const list = read('実行の一覧.json');
const scripts = read('スクリプトで確かめるテストの合否.json', []);
const compared = read('値を比べたケースの合否.json', []);
const judged = read('判定の結果.json', { 判定: [] }).判定;

let template;
try {
  const text = fs.readFileSync(REF, 'utf8');
  const body = text.split(/^## 判定の記録の雛形\s*$/m)[1] ?? '';
  template = /^(`{4,})markdown\n([\s\S]*?)\n\1\s*$/m.exec(body)[2].split('\n');
} catch {
  stop(`${REF} の「判定の記録の雛形」の章を読めない。`, `スキルのフォルダに ${REF} があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。`);
}

const scenarioOrder = (a, b) => a.シナリオ.localeCompare(b.シナリオ, 'ja', { numeric: true }) || a.何回目 - b.何回目;
const tag = (r) => `${r.シナリオ}-${r.何回目}`;
const cell = (v) => String(v ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
const row = (cells) => `| ${cells.map(cell).join(' | ')} |`;
const scriptsFailed = scripts.some((r) => r.合否 !== '合格');

// ケースが属するシナリオの番号(シナリオテストの表のすべての行の「含むケース」から)
const scenariosOf = (id) => plan.シナリオテストの表.filter((s) => String(s['含むケース'] ?? '').split(/[、,\s]+/).includes(id)).map((s) => s['シナリオの番号']);
function notRunReason(id) {
  if (scriptsFailed) return 'スクリプトで確かめるテストが合格でない';
  const mine = scenariosOf(id);
  const hit = list.未実施の実行の一覧.find((r) => mine.includes(r.シナリオ));
  return hit ? hit.理由 : '流さないシナリオに属する';
}

const caseRows = [];
const verdicts = new Map();
for (const c of [...plan.テストケースの一覧].sort((a, b) => byCase(a['番号'], b['番号']))) {
  const id = c['番号'];
  if (c['確かめ方'] === 'スクリプトで確かめる') {
    const r = scripts.find((x) => x.ケース === id) ?? { 合否: '判定できない', 根拠: 'テストのファイルがない' };
    verdicts.set(id, r.合否);
    caseRows.push(row([id, '値を比べる', '実施した', `スクリプト: ${r.合否}`, '', '', '', r.合否, r.根拠]));
    continue;
  }
  const ai = c['判定'] === 'AI が読んで判定する';
  const runs = (ai ? judged : compared).filter((x) => x.ケース === id).sort(scenarioOrder);
  if (runs.length === 0) {
    verdicts.set(id, '未実施');
    caseRows.push(row([id, c['判定'], '未実施', '', '', '', '', '', notRunReason(id)]));
    continue;
  }
  const verdict = runs.some((x) => x.合否 === '不合格') ? '不合格' : '合格';
  verdicts.set(id, verdict);
  // AI が読んで判定するケースの根拠は、多数と同じ合否の最初の判定者の根拠とする
  const reason = (x) => (ai ? x.根拠[Math.max(0, x.各回.indexOf(x.合否))] : x.根拠);
  const nthVote = (k) => (ai ? runs.filter((x) => x.各回.length > k).map((x) => `${tag(x)}: ${x.各回[k]}`).join('、') : '');
  caseRows.push(row([id, c['判定'], '実施した', runs.map((x) => `${tag(x)}: ${x.合否}`).join('、'), nthVote(0), nthVote(1), ai ? nthVote(2) : '', verdict, runs.map((x) => `${tag(x)}: ${reason(x)}`).join('、')]));
}
const count = (v) => [...verdicts.values()].filter((x) => x === v).length;

const targets = plan.テストの対象の一覧.map((t) => {
  const listed = String(t['確かめるケースの番号'] ?? '').split(/[、,\s]+/).filter(Boolean);
  const ids = listed.filter((id) => verdicts.get(id) === '合格').sort(byCase);
  return { id: t['対象の番号'], ids };
});

const notRun = [...list.未実施の実行の一覧, ...(scriptsFailed ? list.実行の一覧.map((r) => ({ シナリオ: r.シナリオ, 何回目: r.何回目, 理由: 'スクリプトで確かめるテストが合格でない' })) : [])].sort(scenarioOrder);

const values = {
  テスト対象のスキルの名前: plan.テスト対象のスキルの名前,
  テスト計画書のパス: plan.テスト計画書のパス,
  テスト対象のスキルのフォルダ: plan.テスト対象のスキルのフォルダ,
  実行日時のフォルダの名前: path.basename(list.実行日時のフォルダ),
  スキルの中身のハッシュ値: list.スキルの中身のハッシュ値,
  持つ対象の数: targets.filter((t) => t.ids.length > 0).length,
  全対象の数: targets.length,
};
const tables = {
  ケースごとの判定: caseRows,
  合計: [row([count('合格'), count('不合格'), count('判定できない'), count('未実施')])],
  実行時の網羅の証明: targets.length > 0 ? targets.map((t) => row([t.id, t.ids.length > 0 ? t.ids.join('、') : 'なし', t.ids.length > 0 ? '持つ' : '持たない'])) : null,
  未実施の実行: notRun.length > 0 ? notRun.map((r) => row([r.シナリオ, r.何回目, r.理由])) : null,
};

// 雛形の行を順に写し、表の山かっこの行を作った行に、表を持たないとき(null)は表の 3 行を「なし」に置き換える
const out = [];
let section = '';
for (let i = 0; i < template.length; i++) {
  const line = template[i];
  const h = /^## (.+)$/.exec(line);
  if (h) section = h[1];
  if (line.startsWith('|') && Object.hasOwn(tables, section)) {
    const rows = tables[section];
    if (rows === null) {
      out.push('なし');
      while (i + 1 < template.length && template[i + 1].startsWith('|')) i++;
      continue;
    }
    if (line.includes('<')) {
      out.push(...rows);
      continue;
    }
  }
  out.push(line.replace(/<([^<>]+)>/g, (all, key) => (Object.hasOwn(values, key) ? String(values[key]) : all)));
}
const home = os.homedir();
// ホームのフォルダの絶対パスの部分を「~」に置き換える(パスの区切りは残す)
const text = `${out.join('\n')}\n`.split(home).join('~');
const recordPath = path.resolve(list.実行日時のフォルダ, '判定の記録.md');
// ファイルを書くツールは既にあるファイルを上書きするので、既にあるときは、書く中身を作らずに止める
if (fs.existsSync(recordPath)) stop(`${recordPath} が既にある。`, '実行日時のフォルダの中身を確かめてから、もう一度実行する。');
const staged = path.resolve(tmp, '書く中身', '判定の記録.md');
try {
  fs.mkdirSync(path.dirname(staged), { recursive: true });
  fs.writeFileSync(staged, text);
} catch {
  stop(`${staged} を書けない。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
}
const listText = `${JSON.stringify({ 書く一覧: [{ 書くパス: recordPath, 一時フォルダの中のパス: staged }] }, null, 2)}\n`;
fs.writeFileSync(path.join(tmp, '書く一覧.json'), listText);
process.stdout.write(listText);
