#!/usr/bin/env node
// 目的: シナリオの JSON(シナリオ-<工程>.json)の欄、決まった値、空を許す欄と許さない欄、ID と番号の参照が、references/シナリオの JSON の形.md の形を満たすかを確かめる。
// 引数: <シナリオの JSON のパス>
// 読むもの: 引数の JSON
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validate(obj) は、外れの文字列の配列を返す(外れがなければ空の配列)
'use strict';
const fs = require('fs');

const STAGES = ['結合', '総合'];
const COVER_KINDS = ['分かれ道', '例外', '状態の移り変わり', '業務の流れ(主要業務)', '業務の流れ(例外業務)', '移るところ', '工程の単位', 'テスト観点'];
const MISSING_KINDS = ['観点表のマス', '工程の単位', '移るところ', '業務の名前'];
const DENSITIES = ['決まりまで書かれている', '一部だけ', '名前だけ'];
const CANDIDATE_HANDLINGS = ['テストケースにした', '読んだが、テストケースにしていない'];
const SPLITS = ['範囲', '参照'];
const FINDING_KINDS = ['欠落', '矛盾', '曖昧'];
const SECTIONS = ['今回の状態', '網羅', '仮に決めた点', '足りない箇所', '業務の資料への指摘', '読んだ範囲'];
const STATE_KEYS = ['回', '前の回', '調べた候補', '消えた指摘', '増えた指摘', '残った指摘', '仮に決めた点の件数', 'この工程に影響のある指摘', '追加したシナリオ', '消したシナリオ', 'これまでに振った最大の番号'];
const SCENARIO_KEYS = ['ID', '名前', '種類', '業務', 'ドメイン', '担い手', '流れ', '始まりの状態', '期待する業務の結果', '出典', '仮の番号'];
const SCENARIO_KINDS = ['主要', '例外'];
const STEP_KINDS = ['画面', '処理', '外部'];
const SC_RE = /^SC-\d+$/;
const FINDING_RE = /^指摘-\d+$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const blank = (v) => !isStr(v) || v.trim() === '';
const isInt = (v) => Number.isInteger(v);

function validate(obj) {
  const errors = [];
  const err = (p, m) => errors.push(`${p}: ${m}`);
  const obj_ = (v, p) => (isObj(v) ? true : (err(p, 'オブジェクトでない'), false));
  const arr_ = (v, p) => (Array.isArray(v) ? true : (err(p, '配列でない'), false));
  const keys_ = (o, p, keys) => {
    for (const k of keys) if (!(k in o)) err(`${p}.${k}`, '欄がない');
    for (const k of Object.keys(o)) if (!keys.includes(k)) err(`${p}.${k}`, '決まった欄の外の欄');
  };
  const str_ = (o, k, p, { empty = false } = {}) => {
    if (!(k in o)) return;
    const v = o[k];
    if (!isStr(v)) err(`${p}.${k}`, '文字列でない');
    else if (!empty && v.trim() === '') err(`${p}.${k}`, '空の値');
  };
  const enum_ = (o, k, p, values) => {
    if (!(k in o)) return;
    if (!values.includes(o[k])) err(`${p}.${k}`, `決まった値(${values.join('、')})の外: ${JSON.stringify(o[k])}`);
  };
  const int_ = (o, k, p, min) => {
    if (!(k in o)) return;
    if (!isInt(o[k]) || o[k] < min) err(`${p}.${k}`, `${min} 以上の整数でない: ${JSON.stringify(o[k])}`);
  };
  const strArr_ = (v, p, { nonEmptyArray = false, pattern = null } = {}) => {
    if (!arr_(v, p)) return;
    if (nonEmptyArray && v.length === 0) err(p, '空の配列');
    v.forEach((s, i) => {
      if (blank(s)) err(`${p}[${i}]`, '空の値か文字列でない');
      else if (pattern && !pattern.test(s)) err(`${p}[${i}]`, `形が ${pattern} に合わない: ${s}`);
    });
  };
  const intArr_ = (v, p) => {
    if (!arr_(v, p)) return;
    v.forEach((n, i) => { if (!isInt(n) || n < 1) err(`${p}[${i}]`, `1 以上の整数でない: ${JSON.stringify(n)}`); });
  };
  const rows_ = (v, p, keys, each) => {
    if (!arr_(v, p)) return;
    v.forEach((row, i) => {
      const rp = `${p}[${i}]`;
      if (!obj_(row, rp)) return;
      keys_(row, rp, keys);
      each(row, rp);
    });
  };
  const sources_ = (v, p) => {
    rows_(v, p, ['ファイル', '見出し', '行の範囲'], (o, op) => { for (const k of ['ファイル', '見出し', '行の範囲']) str_(o, k, op); });
    if (Array.isArray(v) && v.length === 0) err(p, '空の配列');
  };

  if (!obj_(obj, '(全体)')) return errors;
  keys_(obj, '(全体)', ['工程', '業務の資料', '確かめる範囲', 'シナリオ', '節']);
  enum_(obj, '工程', '(全体)', STAGES);
  if ('業務の資料' in obj) strArr_(obj['業務の資料'], '業務の資料', { nonEmptyArray: true });
  str_(obj, '確かめる範囲', '(全体)');

  // ---- シナリオ ----
  const scenarioIds = new Set();
  const scenarioPhases = [];
  if ('シナリオ' in obj && arr_(obj['シナリオ'], 'シナリオ')) {
    if (obj['シナリオ'].length === 0) err('シナリオ', '空の配列');
    obj['シナリオ'].forEach((sc, i) => {
      const p = `シナリオ[${i}]`;
      if (!obj_(sc, p)) return;
      keys_(sc, p, SCENARIO_KEYS);
      if ('ID' in sc) {
        if (!isStr(sc.ID) || !SC_RE.test(sc.ID)) err(`${p}.ID`, `形が SC-<番号> でない: ${JSON.stringify(sc.ID)}`);
        else if (scenarioIds.has(sc.ID)) err(`${p}.ID`, `ID が重複している: ${sc.ID}`);
        else scenarioIds.add(sc.ID);
      }
      for (const k of ['名前', '業務', '担い手', '始まりの状態', '期待する業務の結果']) str_(sc, k, p);
      str_(sc, 'ドメイン', p, { empty: true });
      enum_(sc, '種類', p, SCENARIO_KINDS);
      if ('流れ' in sc && arr_(sc['流れ'], `${p}.流れ`)) {
        if (sc['流れ'].length === 0) err(`${p}.流れ`, '空の配列');
        sc['流れ'].forEach((st, j) => {
          const sp = `${p}.流れ[${j}]`;
          if (!obj_(st, sp)) return;
          keys_(st, sp, ['種類', '名前', '担い手', '出典']);
          enum_(st, '種類', sp, STEP_KINDS);
          str_(st, '名前', sp);
          str_(st, '担い手', sp);
          if ('出典' in st && obj_(st['出典'], `${sp}.出典`)) {
            keys_(st['出典'], `${sp}.出典`, ['ファイル', '見出し', '行の範囲']);
            for (const k of ['ファイル', '見出し', '行の範囲']) str_(st['出典'], k, `${sp}.出典`);
          }
        });
      }
      if ('出典' in sc) sources_(sc['出典'], `${p}.出典`);
      if ('仮の番号' in sc) {
        intArr_(sc['仮の番号'], `${p}.仮の番号`);
        if (Array.isArray(sc['仮の番号'])) for (const n of sc['仮の番号']) scenarioPhases.push(n);
      }
    });
  }
  const scenarioIdList = (v, p) => {
    strArr_(v, p, { pattern: SC_RE });
    if (Array.isArray(v)) v.forEach((q, i) => { if (isStr(q) && SC_RE.test(q) && !scenarioIds.has(q)) err(`${p}[${i}]`, `トップの シナリオ に無い ID: ${q}`); });
  };

  // ---- 節 ----
  const sections = obj['節'];
  if ('節' in obj && obj_(sections, '節')) {
    keys_(sections, '節', SECTIONS);

    // 指摘(先に集めて、ほかの節の参照先にする)
    const findingNums = new Set();
    const fs_ = sections['業務の資料への指摘'];
    if ('業務の資料への指摘' in sections) {
      rows_(fs_, '節.業務の資料への指摘', ['番号', '種類', '場所', 'ファイル', '行', '問題', '直し方の案', '確かめる相手', '影響'], (row, p) => {
        int_(row, '番号', p, 1);
        enum_(row, '種類', p, FINDING_KINDS);
        for (const k of ['場所', 'ファイル', '問題', '直し方の案', '確かめる相手', '影響']) str_(row, k, p);
        int_(row, '行', p, 1);
        if (isInt(row['番号'])) {
          if (findingNums.has(row['番号'])) err(`${p}.番号`, `番号が重複している: ${row['番号']}`);
          findingNums.add(row['番号']);
        }
        for (const k of ['問題', '直し方の案', '影響']) if (isStr(row[k]) && row[k].trim() !== '' && !row[k].trim().endsWith('。')) err(`${p}.${k}`, '末尾が「。」でない');
      });
    }
    const findingRef = (o, k, p, { required = false } = {}) => {
      if (!(k in o)) return;
      const v = o[k];
      if (v === '' && !required) return;
      if (!isStr(v) || !FINDING_RE.test(v)) { err(`${p}.${k}`, `${required ? '' : '空の文字列か '}指摘-<番号> の形でない: ${JSON.stringify(v)}`); return; }
      if (Array.isArray(fs_) && !findingNums.has(Number(v.slice(3)))) err(`${p}.${k}`, `節.業務の資料への指摘に無い番号: ${v}`);
    };
    const findingList = (v, p) => {
      strArr_(v, p, { pattern: FINDING_RE });
      if (Array.isArray(v) && Array.isArray(fs_)) v.forEach((s, i) => { if (isStr(s) && FINDING_RE.test(s) && !findingNums.has(Number(s.slice(3)))) err(`${p}[${i}]`, `節.業務の資料への指摘に無い番号: ${s}`); });
    };

    if ('今回の状態' in sections && obj_(sections['今回の状態'], '節.今回の状態')) {
      const s = sections['今回の状態'];
      const p = '節.今回の状態';
      keys_(s, p, STATE_KEYS);
      enum_(s, '回', p, ['1 回目', '2 回目以降']);
      str_(s, '前の回', p);
      enum_(s, '調べた候補', p, ['依頼の文面で指定した', '前の回の選択を引き継いだ', '決まりを持つ候補のすべて', 'すべての候補', '候補がない']);
      // 消えた指摘は、今回の指摘の一覧にない番号を持つので、形だけを見る
      if ('消えた指摘' in s) strArr_(s['消えた指摘'], `${p}.消えた指摘`, { pattern: FINDING_RE });
      for (const k of ['増えた指摘', '残った指摘', 'この工程に影響のある指摘']) if (k in s) findingList(s[k], `${p}.${k}`);
      if ('仮に決めた点の件数' in s && obj_(s['仮に決めた点の件数'], `${p}.仮に決めた点の件数`)) {
        const c = s['仮に決めた点の件数'];
        keys_(c, `${p}.仮に決めた点の件数`, ['前の回', '今回']);
        for (const k of ['前の回', '今回']) {
          if (k in c && c[k] !== null && (!isInt(c[k]) || c[k] < 0)) err(`${p}.仮に決めた点の件数.${k}`, `0 以上の整数か null でない: ${JSON.stringify(c[k])}`);
        }
        if ('今回' in c && c['今回'] === null) err(`${p}.仮に決めた点の件数.今回`, '空の値(null)');
      }
      if ('追加したシナリオ' in s) scenarioIdList(s['追加したシナリオ'], `${p}.追加したシナリオ`);
      if ('消したシナリオ' in s) strArr_(s['消したシナリオ'], `${p}.消したシナリオ`, { pattern: SC_RE });
      if ('これまでに振った最大の番号' in s && obj_(s['これまでに振った最大の番号'], `${p}.これまでに振った最大の番号`)) {
        const m = s['これまでに振った最大の番号'];
        keys_(m, `${p}.これまでに振った最大の番号`, ['SC', '仮']);
        for (const k of ['SC', '仮']) int_(m, k, `${p}.これまでに振った最大の番号`, 0);
      }
    }

    if ('網羅' in sections) {
      rows_(sections['網羅'], '節.網羅', ['確かめるべきもの', '種類', 'シナリオ', '網羅', '確かめていない理由'], (row, p) => {
        str_(row, '確かめるべきもの', p);
        enum_(row, '種類', p, COVER_KINDS);
        if ('シナリオ' in row) scenarioIdList(row['シナリオ'], `${p}.シナリオ`);
        enum_(row, '網羅', p, ['○', '×']);
        str_(row, '確かめていない理由', p, { empty: true });
        const has = Array.isArray(row['シナリオ']) && row['シナリオ'].length > 0;
        if (row['網羅'] === '○') {
          if (!has) err(p, '網羅が ○ なのに、シナリオが空');
          if (!blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が ○ のとき、空でない値は外れ');
        } else if (row['網羅'] === '×') {
          if (has) err(p, '網羅が × なのに、シナリオが空でない');
          if (blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が × のとき、空の値は外れ');
        }
      });
    }

    if ('仮に決めた点' in sections) {
      const seen = new Set();
      rows_(sections['仮に決めた点'], '節.仮に決めた点', ['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘'], (row, p) => {
        int_(row, '番号', p, 1);
        if (isInt(row['番号'])) { if (seen.has(row['番号'])) err(`${p}.番号`, `番号が重複している: 仮-${row['番号']}`); seen.add(row['番号']); }
        for (const k of ['テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手']) str_(row, k, p);
        findingRef(row, '指摘', p);
      });
      for (const n of new Set(scenarioPhases)) if (!seen.has(n)) err('シナリオ.仮の番号', `節.仮に決めた点に無い番号: 仮-${n}`);
    } else {
      for (const n of new Set(scenarioPhases)) err('シナリオ.仮の番号', `節.仮に決めた点に無い番号: 仮-${n}`);
    }

    if ('足りない箇所' in sections) {
      rows_(sections['足りない箇所'], '節.足りない箇所', ['種類', '名前', 'テストベースのどこに書かれていなかったか', '確かめる相手', '指摘'], (row, p) => {
        enum_(row, '種類', p, MISSING_KINDS);
        for (const k of ['名前', 'テストベースのどこに書かれていなかったか', '確かめる相手']) str_(row, k, p);
        findingRef(row, '指摘', p, { required: true });
      });
    }

    if ('読んだ範囲' in sections && obj_(sections['読んだ範囲'], '節.読んだ範囲')) {
      const r = sections['読んだ範囲'];
      keys_(r, '節.読んだ範囲', ['ファイル', '候補', '見出しの分け方']);
      if ('ファイル' in r) {
        rows_(r['ファイル'], '節.読んだ範囲.ファイル', ['テストベースのファイル', '行の数', '読んだ行の範囲'], (row, p) => {
          str_(row, 'テストベースのファイル', p);
          int_(row, '行の数', p, 0);
          str_(row, '読んだ行の範囲', p);
        });
      }
      if ('候補' in r) {
        const seen = new Set();
        rows_(r['候補'], '節.読んだ範囲.候補', ['番号', '名前', '出典', '中身の濃さ', '扱い'], (row, p) => {
          int_(row, '番号', p, 1);
          if (isInt(row['番号'])) { if (seen.has(row['番号'])) err(`${p}.番号`, `番号が重複している: 候補-${row['番号']}`); seen.add(row['番号']); }
          str_(row, '名前', p);
          enum_(row, '中身の濃さ', p, DENSITIES);
          enum_(row, '扱い', p, CANDIDATE_HANDLINGS);
          if ('出典' in row) sources_(row['出典'], `${p}.出典`);
        });
      }
      if ('見出しの分け方' in r) {
        rows_(r['見出しの分け方'], '節.読んだ範囲.見出しの分け方', ['ファイル', '見出し', '分け方', '決め手になった文', '指摘'], (row, p) => {
          for (const k of ['ファイル', '見出し', '決め手になった文']) str_(row, k, p);
          enum_(row, '分け方', p, SPLITS);
          findingRef(row, '指摘', p);
        });
      }
    }
  }
  return errors;
}

module.exports = { validate };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    process.stderr.write('理由: 引数が、node check-scenarios-json.js <シナリオの JSON のパス> の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
    process.exit(2);
  }
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  } catch (e) {
    process.stderr.write(`理由: ${args[0]} を JSON として読めない(${e.code || e.message})\nユーザーが次にすること: JSON のパスと中身の書き方を確かめてから、もう一度実行する\n`);
    process.exit(1);
  }
  const errors = validate(obj);
  if (errors.length > 0) {
    process.stderr.write('理由: シナリオの JSON の形から外れた箇所が ' + errors.length + ' 件ある\n' + errors.join('\n') + '\nユーザーが次にすること: 上の行の箇所を直してから、もう一度実行する\n');
    process.exit(1);
  }
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
