#!/usr/bin/env node
// 目的: 出どころの文書を、リファレンスの章「出どころの文書の種類の見分け方」で「判定の記録」「ユーザーの依頼の一覧」「照合の指摘の一覧」のどれかに見分け、章「判定の記録とテスト計画書から読む章と列」のとおりに、指摘の行か、判定の記録とテスト計画書の値と直す対象のケースの材料(実行の記録のパスと、前の判定の記録の同じケースの値)を取り出して、出どころの内容.json に書く
// 引数: "<出どころの文書のパス>" "<対象のスキルのフォルダ>" "<一時フォルダのパス>" ["<中止の文で出どころの文書を呼ぶ名前>"](パスの先頭の「~」はホームのフォルダにし、相対パスは作業フォルダを起点にする)
// 読むもの: 出どころの文書。判定の記録のときは、テスト計画書、判定の記録があるフォルダの <シナリオの番号>-*-実行の記録.md、1 つ上のフォルダの下の前の判定の記録
// 書くもの: <一時フォルダのパス>/出どころの内容.json。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は照合の指摘の一覧かユーザーの依頼の一覧。3 は判定の記録。1 は中止(読めない、どの種類でもない、決まった章や行や表がない、スキルのフォルダが違う、実行の記録がない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop, resolvePath, markOutside, splitChapters, firstTable, listValue } from './read-markdown.mjs';

const has = (head, names) => names.every((n) => head.includes(n));

// 見出しの行(「#」の数は問わない)のあとの行の並びを返す。同じ見出しが 2 つ以上あるときは、それぞれの並び
function afterHeadings(text, title) {
  const marked = markOutside(text);
  const found = [];
  marked.forEach((m, i) => {
    if (m.outside && new RegExp(`^#{1,6} ${title}\\s*$`).test(m.line.trim())) found.push(marked.slice(i + 1).map((x) => x.line));
  });
  return found;
}

// 見出しの下の、決まった列を持つ最初の表。見出しの下に別の同じ深さ以上の見出しが来る前の表だけを見る必要はないので、最初の表で決める
function tableWith(lines, names) {
  const t = firstTable(lines);
  return t && has(t.head, names) ? t : null;
}

export function classify(text) {
  const chapters = splitChapters(text);
  if (['対象', 'ケースごとの判定', '合計'].every((c) => chapters.has(c))) return { kind: '判定の記録', chapters };
  for (const lines of afterHeadings(text, 'ユーザーの依頼の一覧')) {
    const t = tableWith(lines, ['ファイルのパス', '前の文', '後の文', '直す理由']);
    if (t && t.rows.length > 0) return { kind: 'ユーザーの依頼の一覧', findings: t.rows.map((v) => ({ 表: 'ユーザーの依頼の一覧', 値: v })) };
  }
  for (const lines of afterHeadings(text, '指摘の一覧')) {
    const tpl = afterHeadings(lines.join('\n'), '雛形の照合');
    const rule = afterHeadings(lines.join('\n'), '規約の照合');
    if (tpl.length > 0 && rule.length > 0) {
      const rows = [];
      // それぞれの表は、その見出しから次の見出しの前までにあるときだけ使う(行が 0 の表でも、見出しは持つ)
      const before = (ls) => { const k = ls.findIndex((l) => /^#{1,6} /.test(l.trim())); return k === -1 ? ls : ls.slice(0, k); };
      const tt1 = firstTable(before(tpl[0]));
      if (tt1 && has(tt1.head, ['項目', '雛形の該当行', '対象の箇所', '違い'])) for (const v of tt1.rows) rows.push({ 表: '雛形の照合', 値: v });
      const tt2 = firstTable(before(rule[0]));
      if (tt2 && has(tt2.head, ['規則', 'ファイル:行', '違反の内容', '直し方の案'])) for (const v of tt2.rows) rows.push({ 表: '規約の照合', 値: v });
      return { kind: '照合の指摘の一覧', form: 'checking-skill-with-template', findings: rows };
    }
    const t = tableWith(lines, ['ファイル:行', '根拠', '引用', '違反の内容', '直し方の案']);
    if (t) return { kind: '照合の指摘の一覧', form: 'checking-markdown-document-with-rules', findings: t.rows.map((v) => ({ 表: '文書の照合', 値: v })) };
    if (lines.some((l) => l.trim() === '指摘なし')) return { kind: '照合の指摘の一覧', form: 'checking-markdown-document-with-rules', findings: [] };
  }
  return null;
}

const split = (s) => String(s ?? '').split(/[、,]/).map((x) => x.trim()).filter((x) => x !== '');

// 前の判定の記録: 1 つ上のフォルダの直下で、名前が今のフォルダより小さく、判定の記録.md を持つフォルダのうち、名前が最も大きいもの
function previousRecord(dir, targetValue) {
  const parent = path.dirname(dir);
  const me = path.basename(dir);
  let names = [];
  try { names = fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name < me && fs.existsSync(path.join(parent, e.name, '判定の記録.md'))).map((e) => e.name).sort(); } catch { return null; }
  if (names.length === 0) return null;
  const file = path.join(parent, names[names.length - 1], '判定の記録.md');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const ch = splitChapters(text);
  if (!ch.has('対象') || !ch.has('ケースごとの判定')) return null;
  if (listValue(ch.get('対象'), 'テスト対象のスキルのフォルダ') !== targetValue) return null;
  const t = firstTable(ch.get('ケースごとの判定'));
  if (!t) return null;
  return { file, rows: new Map(t.rows.map((r) => [r['ケースの番号'], { 合否: r['合否'] ?? '', 根拠か未実施の理由: r['根拠か未実施の理由'] ?? '' }])) };
}

// 2 つのパスが同じフォルダを指すか。書いたとおりに解いて同じか、実体のパスが同じなら同じとする
function sameFolder(a, b) {
  const ra = resolvePath(a);
  const rb = resolvePath(b);
  if (ra === rb) return true;
  try { return fs.realpathSync(ra) === fs.realpathSync(rb); } catch { return false; }
}

function readRecord(name, sourcePath, text, chapters, targetFolder) {
  const missing = [];
  const target = chapters.get('対象');
  const planPathValue = listValue(target, 'テスト計画書のパス');
  const targetValue = listValue(target, 'テスト対象のスキルのフォルダ');
  if (planPathValue === null) missing.push('「- テスト計画書のパス:」の行');
  if (targetValue === null) missing.push('「- テスト対象のスキルのフォルダ:」の行');
  const cases = firstTable(chapters.get('ケースごとの判定'));
  if (!cases || cases.rows.length === 0) missing.push('章「ケースごとの判定」の表の行');
  const total = firstTable(chapters.get('合計'));
  if (!total || total.rows.length === 0) missing.push('章「合計」の表');
  if (missing.length > 0) stop(1, `出どころの文書に、${missing.join('、')} がない。`, 'testing-skill-with-template でテストを実行し直して、新しい判定の記録のパスで、もう一度実行する。');
  if (!sameFolder(targetValue, targetFolder)) stop(1, `判定の記録のテスト対象のスキルのフォルダ ${targetValue} が、依頼の ${targetFolder} と違う。`, '依頼の対象のスキルのフォルダか、判定の記録のパスを確かめてから、もう一度実行する。');

  const unread = [];
  const planPath = resolvePath(planPathValue);
  let planText = null;
  try { planText = fs.readFileSync(planPath, 'utf8'); } catch { unread.push(planPathValue); }
  let plan = { テストケースの一覧: [], 最初に流すケース: '', 回帰の選び方: '', シナリオテストの表: [] };
  if (planText !== null) {
    const pc = splitChapters(planText);
    const tc = pc.has('テストケースの一覧') ? firstTable(pc.get('テストケースの一覧')) : null;
    if (!pc.has('テストケースの一覧')) unread.push('章「テストケースの一覧」');
    else if (!tc || tc.rows.length === 0) unread.push('章「テストケースの一覧」の表の行');
    if (!pc.has('合否と中断の基準')) unread.push('章「合否と中断の基準」');
    if (!pc.has('シナリオテストの表')) unread.push('章「シナリオテストの表」');
    const first = pc.has('合否と中断の基準') ? listValue(pc.get('合否と中断の基準'), '最初に流すケース') : null;
    const reg = pc.has('合否と中断の基準') ? listValue(pc.get('合否と中断の基準'), '回帰の選び方') : null;
    if (pc.has('合否と中断の基準') && first === null) unread.push('「- 最初に流すケース:」の行');
    if (pc.has('合否と中断の基準') && reg === null) unread.push('「- 回帰の選び方:」の行');
    const sc = pc.has('シナリオテストの表') ? firstTable(pc.get('シナリオテストの表')) : null;
    plan = { テストケースの一覧: tc ? tc.rows : [], 最初に流すケース: first ?? '', 回帰の選び方: reg ?? '', シナリオテストの表: sc ? sc.rows : [] };
  }
  if (unread.length > 0) stop(1, `${unread.join('、')} を読めない。`, '判定の記録のテスト計画書のパスの行を確かめてから、もう一度実行する。');

  const dir = path.dirname(sourcePath);
  const prev = previousRecord(dir, targetValue);
  const targets = cases.rows.filter((r) => r['実施したか'] === '実施した' && (r['合否'] === '不合格' || r['合否'] === '判定できない'));
  const files = fs.readdirSync(dir);
  const notRead = [];
  const materials = targets.map((r) => {
    const no = r['ケースの番号'];
    const scenarios = plan.シナリオテストの表.filter((s) => split(s['含むケース']).includes(no)).map((s) => s['シナリオの番号']);
    const logs = [];
    for (const sc of scenarios) {
      for (const f of files.filter((x) => x.startsWith(`${sc}-`) && x.endsWith('-実行の記録.md') && x.length > sc.length + '-実行の記録.md'.length + 1).sort()) {
        const p = path.join(dir, f);
        try { fs.readFileSync(p, 'utf8'); logs.push(p); } catch { notRead.push(p); }
      }
    }
    if (logs.length === 0) notRead.push(`ケース ${no} の実行の記録(0 件)`);
    const row = plan.テストケースの一覧.find((t) => t['番号'] === no) ?? null;
    const before = prev && prev.rows.has(no) ? prev.rows.get(no) : 'なし';
    return { ケースの番号: no, 合否: r['合否'], '1 回目': r['1 回目'] ?? '', '2 回目': r['2 回目'] ?? '', 根拠か未実施の理由: r['根拠か未実施の理由'] ?? '', テストケース: row, シナリオの番号: scenarios, 実行の記録のパス: logs, 前の判定の記録の同じケース: before };
  });
  if (notRead.length > 0) stop(1, `${notRead.join('、')} を読めない。`, '判定の記録があるフォルダの実行の記録を確かめてから、もう一度実行する。');
  const t0 = total.rows[0];
  return {
    出どころの種類: '判定の記録',
    出どころの文書: name,
    判定の記録: { テスト計画書のパス: planPathValue, テスト対象のスキルのフォルダ: targetValue, 判定の記録があるフォルダ: dir, ケースごとの判定: cases.rows, 合計: { 合格: t0['合格'] ?? '', 不合格: t0['不合格'] ?? '', 判定できない: t0['判定できない'] ?? '', 未実施: t0['未実施'] ?? '' } },
    テストの材料: plan,
    前の判定の記録: prev ? prev.file : 'なし',
    直す対象のケース: materials,
  };
}

function main(argv) {
  const [src, target, tmp, label] = argv;
  if (!src || !target || !tmp) {
    process.stderr.write('呼び出しの誤り: node scripts/read-source.mjs "<出どころの文書のパス>" "<対象のスキルのフォルダ>" "<一時フォルダのパス>" ["<出どころの文書を呼ぶ名前>"] の形で実行してください。\n');
    return 2;
  }
  const name = label || src;
  const sourcePath = resolvePath(src);
  let text;
  try { text = fs.readFileSync(sourcePath, 'utf8'); } catch { stop(1, `${name} を読めない。`, '出どころの文書のパスを確かめてから、もう一度実行する。'); }
  const c = classify(text);
  if (!c) stop(1, `${name} が、判定の記録でも照合の指摘の一覧でもユーザーの依頼の一覧でもない。`, 'testing-skill-with-template が書いた判定の記録か、checking-skill-with-template か checking-markdown-document-with-rules が出した指摘の一覧か、ユーザーの依頼の一覧を指定して、もう一度実行する。');
  const out = c.kind === '判定の記録'
    ? readRecord(name, sourcePath, text, c.chapters, target)
    : { 出どころの種類: c.kind, 出どころの文書: name, 形: c.form ?? 'ユーザーの依頼の一覧', 指摘: c.findings };
  fs.writeFileSync(path.join(tmp, '出どころの内容.json'), JSON.stringify(out, null, 2) + '\n');
  process.stdout.write(`出どころの種類: ${out.出どころの種類}\n`);
  return out.出どころの種類 === '判定の記録' ? 3 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
