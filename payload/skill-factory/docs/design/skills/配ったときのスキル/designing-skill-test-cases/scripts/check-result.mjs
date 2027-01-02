#!/usr/bin/env node
// 目的: AI が決める step(2-4、2-8、3-1、3-3、3-4、3-6、4-1)が一時フォルダに書いた結果を、リファレンス「テスト計画書の書き方」の章「結果の JSON の形」の形と、閉じた選択肢と、件数と、同じ一時フォルダのほかの結果との食い違いで確かめる
// 引数: <step の番号> "<結果のファイルのパス>" ["<テスト対象のスキルのフォルダ>"(step 3-1 だけ)]
// 読むもの: <結果のファイルのパス>、同じフォルダの テストの対象の一覧.json、ケースと求める件数の一覧.json、テストケースの表.json、テスト観点の一覧の元.json、計画の項目.json、網羅の証明.json(step ごとに使うものだけ)、step 3-1 ではテスト対象のスキルのフォルダの下の、結果が指すファイル
// 書くもの: なし(合うときは標準出力に 1 行。外れたときは、標準エラーに、直す箇所を並べた「理由: 」の行と「ユーザーが次にすること: 」の行)
// 終了コード: 0 は形のとおり。1 は外れがある(「決まらない」を持つときを含む)。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  KINDS, ROWS, SCRIPT_ROWS, FIRST_ROW, TECHS, CATS, CASE_KINDS, METHODS, JUDGES, STATES, CHAPTERS, CASE_COLUMNS, FILES,
  Stop, readJson, sibling, stopAndExit, tableIn, visibleLines, chapterLines, rowsOf, idsOf,
} from './lib-plan.mjs';

const [step, file, targetDir] = process.argv.slice(2);
const STEPS = ['2-4', '2-8', '3-1', '3-3', '3-4', '3-6', '4-1'];
if (!STEPS.includes(step) || !file || (step === '3-1' && !targetDir)) {
  console.error('引数の誤り。node scripts/check-result.mjs <2-4、2-8、3-1、3-3、3-4、3-6、4-1 のどれか> "<結果のファイルのパス>" ["<テスト対象のスキルのフォルダ>"(3-1 のときだけ)] の形で実行してください。');
  process.exit(2);
}

const problems = [];
const add = (m) => problems.push(m);
const str = (v) => typeof v === 'string' && v.trim() !== '';
const closed = (where, v, list) => {
  if (v === '決まらない') add(`${where} が「決まらない」`);
  else if (!list.includes(v)) add(`${where} の値「${v}」が選択肢(${list.join('、')})にない`);
};
const arr = (where, v) => { if (!Array.isArray(v)) { add(`${where} が配列でない`); return []; } return v; };
const posInt = (v) => Number.isInteger(v) && v > 0;

// テストの規約の有無の欄の名前(規約集 skill-template-rule の 3 つの規約)
const RULES = ['テストの確かめ方と範囲', 'テストケースの選び方', 'テスト計画書とテストケースの形'];
function check24(r) {
  const got = r['テストの規約の有無'];
  if (!got || typeof got !== 'object') { add('欄「テストの規約の有無」がない'); return; }
  for (const k of RULES) closed(`テストの規約の有無の「${k}」`, got[k], ['ある', 'ない']);
  if (problems.length === 0 && RULES.some((k) => got[k] === 'ない')) {
    throw new Stop('規約集 skill-template-rule のテストの規約が読み込まれていない。', 'このスキルが skills フォルダの直下にあり、規約集 skill-template-rule の `paths` がこのスキルのフォルダに当たるかを確かめてから、もう一度実行する。');
  }
}

// 操作を決める要件定義書の値の欄の名前(リファレンスの章「要件定義書から読む値」の項目と、分割設計書の見本のパス)
const REQ_KEYS = ['15-1', '26', '25', '11-1', '10', '4-1', '17-1', '見本のパス'];
function check28(r) {
  const v = r['操作を決める要件定義書の値'];
  if (v === 'なし') return;
  if (v === '決まらない') { add('操作を決める要件定義書の値 が「決まらない」'); return; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) { add('欄「操作を決める要件定義書の値」が「なし」でも、8 つの欄を持つ件でもない'); return; }
  for (const k of REQ_KEYS) {
    if (v[k] === '決まらない') add(`操作を決める要件定義書の値の「${k}」が「決まらない」`);
    else if (!str(v[k])) add(`操作を決める要件定義書の値の「${k}」が空(値がないときは「なし」と書く)`);
  }
}

function check31(r) {
  const list = arr('欄「テストの対象の一覧」', r['テストの対象の一覧']);
  const seen = new Set();
  const lineCount = new Map();
  list.forEach((t, i) => {
    const w = `テストの対象の一覧の ${i + 1} 件目(${t?.['対象の番号'] ?? '番号なし'})`;
    closed(`${w}の対象の種類`, t['対象の種類'], Object.keys(KINDS));
    const re = KINDS[t['対象の種類']];
    if (!str(t['対象の番号'])) add(`${w}の対象の番号が空`);
    else if (re && !re.test(t['対象の番号'])) add(`${w}の対象の番号が、対象の種類「${t['対象の種類']}」の番号の形に合わない`);
    if (seen.has(t['対象の番号'])) add(`${w}の対象の番号が、ほかの件と重なる`);
    seen.add(t['対象の番号']);
    if (!str(t['対象の文'])) add(`${w}の対象の文が空`);
    if (!str(t['ファイル'])) { add(`${w}のファイルが空`); return; }
    const full = path.join(targetDir, t['ファイル']);
    if (!lineCount.has(full)) {
      try { lineCount.set(full, fs.readFileSync(full, 'utf8').split(/\r?\n/).length); } catch { lineCount.set(full, -1); }
    }
    const n = lineCount.get(full);
    if (n < 0) add(`${w}のファイル ${t['ファイル']} が、テスト対象のスキルのフォルダにないか読めない`);
    else if (!posInt(t['行']) || t['行'] > n) add(`${w}の行 ${t['行']} が、${t['ファイル']} の行の範囲(1 から ${n})にない`);
  });
}

function check33(r) {
  const targets = new Set((readJson(sibling(file, FILES.targets))['テストの対象の一覧'] || []).map((t) => t['対象の番号']));
  const cases = arr('欄「ケース」', r['ケース']);
  const nums = new Set();
  cases.forEach((c, i) => {
    const w = `ケースの ${i + 1} 件目(ケースの番号 ${c?.['ケースの番号'] ?? 'なし'})`;
    if (!posInt(c['ケースの番号'])) add(`${w}のケースの番号が 1 以上の整数でない`);
    if (nums.has(c['ケースの番号'])) add(`${w}のケースの番号が、ほかの件と重なる`);
    nums.add(c['ケースの番号']);
    closed(`${w}の確かめ方`, c['確かめ方'], METHODS);
    closed(`${w}の分類`, c['分類'], CATS);
    closed(`${w}の使う技法`, c['使う技法'], TECHS);
    const rows = rowsOf(c);
    for (const row of rows) closed(`${w}の表の行`, row, ROWS);
    if (!/^V-\d+$/.test(String(c['観点の番号']))) add(`${w}の観点の番号が「V-<番号>」の形でない`);
    if (!str(c['何を疑うか'])) add(`${w}の何を疑うかが空`);
    // 表の行が「突き合わせのスクリプト 1 本」か「スクリプト 1 本」を持つケースは、スクリプトで確かめる(エラー推測の行にも数えるスクリプトのケースを含む)
    const want = rows.some((row) => SCRIPT_ROWS.includes(row)) ? 'スクリプトで確かめる' : 'スキルを流して確かめる';
    if (rows.every((row) => ROWS.includes(row)) && c['確かめ方'] !== want) add(`${w}の確かめ方が、表の行「${rows.join('、')}」の確かめ方「${want}」と違う`);
    for (const n of arr(`${w}の対象の番号`, c['対象の番号'])) if (!targets.has(n)) add(`${w}の対象の番号 ${n} が、テストの対象の一覧にない`);
  });
  // 観点の番号は、分類と何を疑うかが同じケースで同じにし、ケースの番号の小さい順に V-1 から付ける
  const byKey = new Map();
  const byV = new Map();
  let next = 1;
  for (const c of [...cases].sort((a, b) => a['ケースの番号'] - b['ケースの番号'])) {
    const key = `${c['分類']}\n${c['何を疑うか']}`;
    if (!byKey.has(key) && !byV.has(c['観点の番号'])) {
      if (c['観点の番号'] !== `V-${next}`) add(`ケースの番号 ${c['ケースの番号']} の観点の番号 ${c['観点の番号']} が、ケースの番号の小さい順に付けた番号 V-${next} と違う`);
      next++;
    }
    if (byKey.has(key) && byKey.get(key) !== c['観点の番号']) add(`ケースの番号 ${c['ケースの番号']} は、分類と何を疑うかが同じケースと観点の番号が違う`);
    if (byV.has(c['観点の番号']) && byV.get(c['観点の番号']) !== key) add(`観点の番号 ${c['観点の番号']} が、分類か何を疑うかの違うケースに付いている`);
    if (!byKey.has(key)) byKey.set(key, c['観点の番号']);
    if (!byV.has(c['観点の番号'])) byV.set(c['観点の番号'], key);
  }
  const want = arr('欄「求める件数」', r['求める件数']);
  if (want.length !== ROWS.length || want.some((w, i) => w?.['表の行'] !== ROWS[i])) add(`求める件数が、表の行 ${ROWS.length} 行を、この順に持たない(${ROWS.join('、')})`);
  for (const w of want) {
    if (!Number.isInteger(w?.['数']) || w['数'] < 0) { add(`求める件数の表の行「${w?.['表の行']}」の数が 0 以上の整数でない`); continue; }
    const made = cases.filter((c) => rowsOf(c).includes(w['表の行'])).length;
    if (made !== w['数']) add(`表の行「${w['表の行']}」のケースが ${made} 件で、求める件数 ${w['数']} と違う`);
  }
}

function check34(r) {
  const cs = readJson(sibling(file, FILES.cases));
  const byNum = new Map((cs['ケース'] || []).map((c) => [c['ケースの番号'], c]));
  const targets = new Set((readJson(sibling(file, FILES.targets))['テストの対象の一覧'] || []).map((t) => t['対象の番号']));
  const pre = arr('欄「前提の状況として置くファイルとコマンド」', r['前提の状況として置くファイルとコマンド']);
  const names = new Set();
  pre.forEach((p, i) => {
    const w = `前提の状況の ${i + 1} 件目(${p?.['名前'] ?? '名前なし'})`;
    if (!str(p['名前'])) add(`${w}の名前が空`);
    if (names.has(p['名前'])) add(`${w}の名前が、ほかの件と重なる`);
    names.add(p['名前']);
    for (const s of arr(`${w}の状態`, p['状態'] ?? [])) { closed(`${w}の状態`, s?.['状態'], STATES); if (!str(s?.['パス'])) add(`${w}の状態のパスが空`); }
    for (const c of arr(`${w}のコマンド`, p['コマンド'] ?? [])) if (!str(c)) add(`${w}のコマンドが空`);
    for (const f of arr(`${w}のファイル`, p['ファイル'] ?? [])) {
      if (!str(f?.['パス'])) add(`${w}のファイルのパスが空`);
      const hasBody = typeof f?.['中身'] === 'string';
      const hasOrig = str(f?.['元のファイル']);
      if (hasBody === hasOrig) add(`${w}のファイル ${f?.['パス']} が、「中身」と「元のファイル」のどちらか 1 つだけを持たない`);
      if (hasBody && f['変える箇所'] !== undefined) add(`${w}のファイル ${f['パス']} が、「中身」と「変える箇所」を両方持つ`);
      for (const ch of arr(`${w}のファイル ${f?.['パス']} の変える箇所`, f?.['変える箇所'] ?? [])) {
        if (typeof ch?.['変える前の文'] !== 'string' || typeof ch?.['変えた後の文'] !== 'string') add(`${w}のファイル ${f['パス']} の変える箇所が、変える前の文と変えた後の文を持たない`);
      }
    }
  });
  const rows = arr('欄「テストケース」', r['テストケース']);
  const inTable = new Set();
  rows.forEach((c, i) => {
    const w = `テストケースの ${i + 1} 件目(番号 ${c?.['番号'] ?? 'なし'})`;
    for (const k of CASE_COLUMNS) if (c[k] === undefined || c[k] === null || c[k] === '') add(`${w}が項目「${k}」を持たない`);
    const src = byNum.get(c['番号']);
    if (!src) add(`${w}の番号が、ケースと求める件数の一覧にない`);
    else {
      if (src['観点の番号'] !== c['観点の番号']) add(`${w}の観点の番号が、ケースと求める件数の一覧の観点の番号 ${src['観点の番号']} と違う`);
      if (src['確かめ方'] !== c['確かめ方']) add(`${w}の確かめ方が、ケースと求める件数の一覧の確かめ方と違う`);
    }
    if (inTable.has(c['番号'])) add(`${w}の番号が、ほかの件と重なる`);
    inTable.add(c['番号']);
    closed(`${w}の確かめ方`, c['確かめ方'], METHODS);
    closed(`${w}の種別`, c['種別'], CASE_KINDS);
    closed(`${w}の判定`, c['判定'], JUDGES);
    if (c['実行の回数'] !== 1 && c['実行の回数'] !== 2) add(`${w}の実行の回数が 1 か 2 でない`);
    if (!/^(なし|\d+(、\d+)*)$/.test(String(c['phase']))) add(`${w}の phase が「なし」か、読点で区切った phase の番号でない`);
    for (const n of arr(`${w}の対象の番号`, c['対象の番号'] ?? [])) if (!targets.has(n)) add(`${w}の対象の番号 ${n} が、テストの対象の一覧にない`);
    if (c['前提の状況'] !== 'なし' && !names.has(c['前提の状況'])) add(`${w}の前提の状況「${c['前提の状況']}」が、前提の状況として置くファイルとコマンドの名前にない`);
    if (c['確かめ方'] === 'スクリプトで確かめる') {
      if (!String(c['依頼の文']).startsWith('node ')) add(`${w}の依頼の文が、node で始まるコマンドでない`);
      if (c['期待する結果'] !== '終了コード 0') add(`${w}の期待する結果が「終了コード 0」でない`);
      for (const k of ['phase', '前提の状況', '回答']) if (c[k] !== 'なし') add(`${w}の ${k} が「なし」でない`);
      if (c['実行の回数'] !== 1) add(`${w}の実行の回数が 1 でない`);
      if (c['判定'] !== '値を比べる') add(`${w}の判定が「値を比べる」でない`);
    }
  });
  const cannot = arr('欄「実行環境で作れない状況」', r['実行環境で作れない状況']);
  const cannotNums = new Set();
  cannot.forEach((x, i) => {
    const w = `実行環境で作れない状況の ${i + 1} 件目`;
    if (!byNum.has(x?.['ケースの番号'])) add(`${w}のケースの番号が、ケースと求める件数の一覧にない`);
    if (inTable.has(x?.['ケースの番号'])) add(`${w}のケースの番号 ${x['ケースの番号']} が、テストケースにもある`);
    for (const n of idsOf(x?.['対象の番号'])) if (!targets.has(n)) add(`${w}の対象の番号 ${n} が、テストの対象の一覧にない`);
    if (!str(x?.['理由'])) add(`${w}の理由が空`);
    cannotNums.add(x?.['ケースの番号']);
  });
  for (const n of byNum.keys()) if (!inTable.has(n) && !cannotNums.has(n)) add(`ケースの番号 ${n} が、テストケースにも実行環境で作れない状況にもない`);
  const firstCands = rows.filter((c) => rowsOf(byNum.get(c['番号'])).includes(FIRST_ROW)).map((c) => c['番号']);
  const first = firstCands.length > 0 ? Math.min(...firstCands) : null;
  if (first === null) add(`表の行「${FIRST_ROW}」のケースが、テストケースにない`);
  else if (r['最初に流すケース'] !== first) add(`最初に流すケースが、表の行「${FIRST_ROW}」のケースのうち番号の最も小さいケース ${first} でない`);
}

function check36(r) {
  const cs = readJson(sibling(file, FILES.cases));
  const tb = readJson(sibling(file, FILES.table));
  const base = readJson(sibling(file, FILES.views));
  // step 3-5 のスクリプトが作った行は、書き換えずにそのまま使う
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const bv of base['テスト観点の一覧'] || []) {
    const pv = (r['テスト観点の一覧'] || []).find((v) => v?.['観点の番号'] === bv['観点の番号']);
    if (!pv) add(`テスト観点の一覧が、テスト観点の一覧の元の観点 ${bv['観点の番号']} の行を持たない`);
    else if (!same(pv, bv)) add(`テスト観点の一覧の観点 ${bv['観点の番号']} の行が、テスト観点の一覧の元の行と違う`);
  }
  for (const bt of base['使わなかった技法と理由'] || []) {
    const pt = (r['使わなかった技法と理由'] || []).find((t) => t?.['技法'] === bt['技法']);
    if (!pt) continue;
    if (pt['使ったか'] !== bt['使ったか']) add(`使わなかった技法と理由の技法「${bt['技法']}」の使ったかが、テスト観点の一覧の元と違う`);
    if (bt['理由'] !== null && pt['理由'] !== bt['理由']) add(`使わなかった技法と理由の技法「${bt['技法']}」の理由が、テスト観点の一覧の元の理由と違う`);
  }
  const tableNums = new Set((tb['テストケース'] || []).map((c) => c['番号']));
  const cannotNums = new Set((tb['実行環境で作れない状況'] || []).map((x) => x['ケースの番号']));
  const env = r['対象と環境'] || {};
  if (env['範囲'] !== 'シナリオテスト') add('対象と環境の範囲が「シナリオテスト」でない');
  for (const k of ['OS', 'node', 'git', '作業フォルダ', '突き合わせのスクリプトの置き場']) if (!str(env[k])) add(`対象と環境の ${k} が空`);
  const views = arr('欄「テスト観点の一覧」', r['テスト観点の一覧']);
  const vs = new Set();
  const usedTechs = new Set();
  views.forEach((v, i) => {
    const w = `テスト観点の一覧の ${i + 1} 件目(${v?.['観点の番号'] ?? '番号なし'})`;
    if (!/^V-\d+$/.test(String(v['観点の番号']))) add(`${w}の観点の番号が「V-<番号>」の形でない`);
    if (vs.has(v['観点の番号'])) add(`${w}の観点の番号が、ほかの件と重なる`);
    vs.add(v['観点の番号']);
    closed(`${w}の分類`, v['分類'], CATS);
    if (!str(v['何を疑うか'])) add(`${w}の何を疑うかが空`);
    arr(`${w}の見る対象`, v['見る対象']);
    if (v['使う技法'] !== 'なし') { closed(`${w}の使う技法`, v['使う技法'], TECHS); usedTechs.add(v['使う技法']); }
    const made = arr(`${w}の作ったケースの番号`, v['作ったケースの番号']);
    for (const n of made) if (!tableNums.has(n)) add(`${w}の作ったケースの番号 ${n} が、テストケースの表にない`);
    const why = v['この観点を当てない理由'];
    // ケースがすべて実行環境で作れない状況に入った観点は、作ったケースが空で、この観点を当てない理由が「なし」のままになる(step 3-5 のスクリプトが作る行のとおり)
    const own = (cs['ケース'] || []).filter((c) => c['観点の番号'] === v['観点の番号']);
    const allCannot = own.length > 0 && own.every((c) => cannotNums.has(c['ケースの番号']));
    if (made.length === 0 && !allCannot && !String(why).startsWith('スキルに該当がない: ')) add(`${w}は、作ったケースがないのに、この観点を当てない理由が「スキルに該当がない: <理由>」の形でない`);
    if (made.length === 0 && allCannot && why !== 'なし') add(`${w}は、ケースがすべて実行環境で作れない状況に入ったのに、この観点を当てない理由が「なし」でない`);
    if (made.length > 0 && why !== 'なし') add(`${w}は、作ったケースがあるのに、この観点を当てない理由が「なし」でない`);
  });
  for (const cat of CATS) if (!views.some((v) => v['分類'] === cat)) add(`テスト観点の一覧が、分類「${cat}」の行を持たない`);
  for (const c of cs['ケース'] || []) if (!vs.has(c['観点の番号'])) add(`テスト観点の一覧が、ケースと求める件数の一覧の観点の番号 ${c['観点の番号']} の行を持たない`);
  const techs = arr('欄「使わなかった技法と理由」', r['使わなかった技法と理由']);
  for (const t of TECHS) {
    const hit = techs.filter((x) => x?.['技法'] === t);
    if (hit.length !== 1) { add(`使わなかった技法と理由が、技法「${t}」の行を 1 行だけ持たない`); continue; }
    closed(`使わなかった技法と理由の技法「${t}」の使ったか`, hit[0]['使ったか'], ['使った', '使わない']);
    const want = usedTechs.has(t) ? '使った' : '使わない';
    if (hit[0]['使ったか'] !== want) add(`使わなかった技法と理由の技法「${t}」の使ったかが、テスト観点の一覧の使う技法から決まる「${want}」と違う`);
    if (!str(hit[0]['理由'])) add(`使わなかった技法と理由の技法「${t}」の理由が空`);
  }
  if (techs.length !== TECHS.length) add(`使わなかった技法と理由の行が ${techs.length} 行で、${TECHS.length} 行でない`);
  const crit = r['合否と中断の基準'] || {};
  for (const k of ['全体の合否の基準', '中断する step の番号', '再開の基準', '回帰の選び方']) if (!str(crit[k])) add(`合否と中断の基準の ${k} が空`);
  if (crit['最初に流すケース'] !== tb['最初に流すケース']) add('合否と中断の基準の最初に流すケースが、テストケースの表の最初に流すケースと違う');
  const outs = arr('欄「テストの成果物」', r['テストの成果物']);
  if (outs.length === 0) add('テストの成果物が 0 件');
  for (const o of outs) for (const k of ['成果物', '作るスキル', '置き場']) if (!str(o?.[k])) add(`テストの成果物の行の ${k} が空`);
}

function check41(text) {
  const tb = readJson(sibling(file, FILES.table));
  const plan = readJson(sibling(file, FILES.plan));
  const cov = readJson(sibling(file, FILES.coverage));
  const lines = visibleLines(text);
  const title = lines.find((l) => l.trim() !== '');
  if (!title || !title.startsWith('# テスト計画書: ')) add('1 行目が「# テスト計画書: <テスト対象のスキルの名前>」でない');
  const heads = lines.filter((l) => /^## /.test(l)).map((l) => l.slice(3).trim());
  if (heads.join('\n') !== CHAPTERS.join('\n')) add(`章「## 」の見出しが、${CHAPTERS.join('、')} の順の 9 つでない(今は ${heads.join('、')})`);
  const cases = tableIn(text, 'テストケースの一覧');
  if (!cases || cases.header.join('\n') !== CASE_COLUMNS.join('\n')) add(`章「テストケースの一覧」の表の列が、${CASE_COLUMNS.join('、')} でない`);
  else if (cases.rows.length !== (tb['テストケース'] || []).length) add(`章「テストケースの一覧」の表の行が ${cases.rows.length} 行で、テストケースの表の ${(tb['テストケース'] || []).length} 件と違う`);
  const views = tableIn(text, 'テスト観点の一覧');
  if (!views || views.rows.length !== (plan['テスト観点の一覧'] || []).length) add(`章「テスト観点の一覧」の表の行が、計画の項目のテスト観点の一覧の ${(plan['テスト観点の一覧'] || []).length} 件と違う`);
  if (!(chapterLines(text, '網羅の証明') || []).some((l) => l.trim() === cov['結論'])) add(`章「網羅の証明」が、網羅の証明の結論の行「${cov['結論']}」を持たない`);
  const home = os.homedir();
  if (home && text.includes(`${home}/`)) add(`ホームのフォルダから始まるパス(${home}/)がある。「~」に置き換える`);
}

try {
  let r;
  if (step === '4-1') {
    try { r = fs.readFileSync(file, 'utf8'); } catch { throw new Stop(`${file} を読めない。`, 'step 4-1 をもう一度実行して、テスト計画書の下書きを書いてから、もう一度実行する。'); }
  } else r = readJson(file);
  ({ '2-4': check24, '2-8': check28, '3-1': check31, '3-3': check33, '3-4': check34, '3-6': check36, '4-1': check41 })[step](r);
} catch (e) { stopAndExit(e); }
if (problems.length > 0) {
  console.error(`理由: step ${step} の結果 ${file} が、リファレンス「テスト計画書の書き方」の章「結果の JSON の形」の形に合わない(${problems.join('。')})。`);
  console.error(`ユーザーが次にすること: もう一度実行する。同じ外れが続くときは、テスト対象のスキルの、外れた箇所が指す行を確かめる。`);
  process.exit(1);
}
console.log(`step ${step} の結果は、形のとおり。`);
