#!/usr/bin/env node
// 目的: テストケースの JSON(テストケース-<工程>.json と、結果入りの テストケース-結果-<番号>.json)が、スキーマ(references/テストケースの JSON の形.schema.json)の形を満たすかを確かめる。
// 引数: <テストケースの JSON のパス>
// 読むもの: 引数の JSON
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validate(obj) は、外れの文字列の配列を返す(外れがなければ空の配列)
'use strict';
const fs = require('fs');

const STAGES = ['単体', '結合', '総合'];
const RESULTS = ['合格', '不合格', '保留', '実行前'];
const APPROVALS = ['未承認', 'する', 'しない'];
const COVER_KINDS = ['境界の値', '値のグループ(正しい値)', '値のグループ(誤った値)', '条件の組み合わせ', '状態の移り変わり', '値の組(2 つの因子)', '業務の流れ(主要業務)', '業務の流れ(例外業務)', '移るところ', 'テスト観点', '工程の単位', '分かれ道', '例外'];
const HANDLINGS = ['見出し', '空の行', '決まりを挙げた', '決まりを含まない', 'テストケースにしていない候補', '別の工程で扱う(単体)', '別の工程で扱う(結合)', '別の工程で扱う(総合)', '候補の外', '参照の見出しの決まり(候補の外)'];
const TECHNIQUES = ['境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'];
const JUDGEMENTS = ['使った', '見送った', '使えなかった', '掛けない'];
const MISSING_KINDS = ['観点表のマス', '工程の単位', '移るところ'];
const DENSITIES = ['決まりまで書かれている', '一部だけ', '名前だけ'];
const CANDIDATE_HANDLINGS = ['テストケースにした', '読んだが、テストケースにしていない'];
const SPLITS = ['範囲', '参照'];
const FINDING_KINDS = ['欠落', '矛盾', '曖昧'];
const OUT_OF_SCOPE = ['ホワイトボックステスト', '経験ベースの技法', '受け入れテスト', '移行と業務(運用など)の領域', 'システム統合テスト(結合に仮に置いた)'];
const SECTIONS = ['今回の状態', '網羅', 'トレーサビリティ', 'テスト技法の選定', '仮に決めた点', '足りない箇所', 'テストしない範囲', '読んだ範囲', '見出しの分け方', 'テストベースへの指摘'];
const STATE_KEYS = ['回', '前の回', '調べた候補', '消えた指摘', '増えた指摘', '残った指摘', '仮に決めた点の件数', 'この工程に影響のある指摘', '追加したテストケース', '消したテストケース', '中身が変わったテストケース', 'これまでに振った最大の番号'];
const CASE_KEYS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', '先に行うテストケース', '準備', '手順', '結果'];
const RESULT_KEYS = ['結果', '実際の結果', '判定', '実施日', '実施者', '実施した環境', '証跡', '保留の理由', '修正の提案'];
const ID_RE = /^TC-\d+$/;
const SC_RE = /^SC-\d+$/;
const SCENARIO_KEYS = ['ID', '名前', '種類', '担い手', '流れ', '始まりの状態', '期待する業務の結果', '出典', '仮の番号'];
const SCENARIO_KINDS = ['主要', '例外'];
const STEP_KINDS = ['画面', '処理', '外部'];
const STATE_OPTIONAL_KEYS = ['追加したシナリオ', '消したシナリオ'];
const FINDING_RE = /^指摘-\d+$/;
const CANDIDATE_RE = /^候補-\d+$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const blank = (v) => !isStr(v) || v.trim() === '';
const isInt = (v) => Number.isInteger(v);

function validate(obj) {
  const errors = [];
  const err = (p, m) => errors.push(`${p}: ${m}`);
  // 欄の形を確かめる小さな部品。値が外れなら false を返す。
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
  const enum_ = (o, k, p, values, { empty = false } = {}) => {
    if (!(k in o)) return;
    const v = o[k];
    if (empty && v === '') return;
    if (!values.includes(v)) err(`${p}.${k}`, `決まった値(${values.join('、')}${empty ? '、空の文字列' : ''})の外: ${JSON.stringify(v)}`);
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
      keys_(row, rp, typeof keys === 'function' ? keys(row) : keys);
      each(row, rp);
    });
  };

  if (!obj_(obj, '(全体)')) return errors;
  keys_(obj, '(全体)', ['工程', 'テストベース', '確かめる範囲', 'テスト環境', 'テストケース', '節'].concat('シナリオ' in obj ? ['シナリオ'] : []));
  enum_(obj, '工程', '(全体)', STAGES);
  if ('テストベース' in obj) strArr_(obj['テストベース'], 'テストベース', { nonEmptyArray: true });
  str_(obj, '確かめる範囲', '(全体)');
  str_(obj, 'テスト環境', '(全体)', { empty: true });

  // ---- シナリオ(任意) ----
  const scenarioIds = new Set();
  const scenarioPhases = [];
  if ('シナリオ' in obj && arr_(obj['シナリオ'], 'シナリオ')) {
    obj['シナリオ'].forEach((sc, i) => {
      const p = `シナリオ[${i}]`;
      if (!obj_(sc, p)) return;
      keys_(sc, p, SCENARIO_KEYS);
      if ('ID' in sc) {
        if (!isStr(sc.ID) || !SC_RE.test(sc.ID)) err(`${p}.ID`, `形が SC-<番号> でない: ${JSON.stringify(sc.ID)}`);
        else if (scenarioIds.has(sc.ID)) err(`${p}.ID`, `ID が重複している: ${sc.ID}`);
        else scenarioIds.add(sc.ID);
      }
      for (const k of ['名前', '担い手', '始まりの状態', '期待する業務の結果']) str_(sc, k, p);
      enum_(sc, '種類', p, SCENARIO_KINDS);
      if ('流れ' in sc && arr_(sc['流れ'], `${p}.流れ`)) {
        if (sc['流れ'].length === 0) err(`${p}.流れ`, '空の配列');
        sc['流れ'].forEach((st, j) => {
          const sp = `${p}.流れ[${j}]`;
          if (!obj_(st, sp)) return;
          keys_(st, sp, ['種類', '名前']);
          enum_(st, '種類', sp, STEP_KINDS);
          str_(st, '名前', sp);
        });
      }
      if ('出典' in sc) {
        rows_(sc['出典'], `${p}.出典`, ['ファイル', '見出し', '行の範囲'], (o, op) => { for (const k of ['ファイル', '見出し', '行の範囲']) str_(o, k, op); });
        if (Array.isArray(sc['出典']) && sc['出典'].length === 0) err(`${p}.出典`, '空の配列');
      }
      if ('仮の番号' in sc) {
        intArr_(sc['仮の番号'], `${p}.仮の番号`);
        if (Array.isArray(sc['仮の番号'])) for (const n of sc['仮の番号']) scenarioPhases.push(n);
      }
    });
  }

  // ---- テストケース ----
  const ids = new Set();
  const priorOf = new Map();
  const casePhase = [];
  if ('テストケース' in obj && arr_(obj['テストケース'], 'テストケース')) {
    const cases = obj['テストケース'];
    if (cases.length === 0 && !(Array.isArray(obj['シナリオ']) && obj['シナリオ'].length > 0)) err('テストケース', '空の配列');
    cases.forEach((tc, i) => {
      const p = `テストケース[${i}]`;
      if (!obj_(tc, p)) return;
      keys_(tc, p, CASE_KEYS.concat('シナリオ' in tc ? ['シナリオ'] : []));
      if ('シナリオ' in tc) {
        if (!isStr(tc['シナリオ']) || !SC_RE.test(tc['シナリオ'])) err(`${p}.シナリオ`, `形が SC-<番号> でない: ${JSON.stringify(tc['シナリオ'])}`);
        else if (!scenarioIds.has(tc['シナリオ'])) err(`${p}.シナリオ`, `トップの シナリオ に無い ID: ${tc['シナリオ']}`);
      }
      if ('ID' in tc) {
        if (!isStr(tc.ID) || !ID_RE.test(tc.ID)) err(`${p}.ID`, `形が TC-<番号> でない: ${JSON.stringify(tc.ID)}`);
        else if (ids.has(tc.ID)) err(`${p}.ID`, `ID が重複している: ${tc.ID}`);
        else ids.add(tc.ID);
      }
      for (const k of ['対象', 'テスト観点', '確かめること', '準備']) str_(tc, k, p);
      if ('テスト技法' in tc) strArr_(tc['テスト技法'], `${p}.テスト技法`);
      if ('前提条件' in tc && obj_(tc['前提条件'], `${p}.前提条件`)) {
        const c = tc['前提条件'];
        const cp = `${p}.前提条件`;
        keys_(c, cp, ['実施する利用者', '開始する画面', '事前のデータ']);
        const sub = (k, keys, required, needOne) => {
          if (!(k in c) || !obj_(c[k], `${cp}.${k}`)) return;
          const o = c[k];
          const sp = `${cp}.${k}`;
          keys_(o, sp, keys);
          for (const f of keys) {
            if (f === '仮の番号') intArr_(o[f], `${sp}.仮の番号`);
            else str_(o, f, sp, { empty: !required.includes(f) });
          }
          if (needOne && Array.isArray(o['仮の番号']) && blank(o[needOne]) && o['仮の番号'].length === 0) err(sp, `${needOne} と 仮の番号 の両方が空`);
        };
        sub('実施する利用者', ['役割', '仮の番号'], ['役割']);
        sub('開始する画面', ['名前', 'URL', '仮の番号'], ['名前'], 'URL');
        sub('事前のデータ', ['内容', '仮の番号'], ['内容']);
      }
      if ('先に行うテストケース' in tc) {
        strArr_(tc['先に行うテストケース'], `${p}.先に行うテストケース`, { pattern: ID_RE });
        if (Array.isArray(tc['先に行うテストケース']) && isStr(tc.ID)) priorOf.set(tc.ID, tc['先に行うテストケース']);
      }
      if ('手順' in tc && arr_(tc['手順'], `${p}.手順`)) {
        const steps = tc['手順'];
        if (steps.length === 0) err(`${p}.手順`, '空の配列');
        let anyExpect = false;
        steps.forEach((s, j) => {
          const sp = `${p}.手順[${j}]`;
          if (!obj_(s, sp)) return;
          keys_(s, sp, ['手順', '期待結果']);
          str_(s, '手順', sp);
          str_(s, '期待結果', sp, { empty: true });
          if (!blank(s['期待結果'])) anyExpect = true;
        });
        if (steps.length > 0 && !anyExpect) err(`${p}.手順`, '空でない期待結果を持つ手順が 1 つもない');
      }
      if ('結果' in tc && obj_(tc['結果'], `${p}.結果`)) {
        const r = tc['結果'];
        const rp = `${p}.結果`;
        keys_(r, rp, RESULT_KEYS);
        enum_(r, '結果', rp, RESULTS);
        if ('実際の結果' in r) strArr_(r['実際の結果'], `${rp}.実際の結果`);
        for (const k of ['判定', '実施日', '実施者', '実施した環境', '保留の理由']) str_(r, k, rp, { empty: true });
        if (isStr(r['判定']) && /[\r\n]/.test(r['判定'])) err(`${rp}.判定`, '1 行の文字列でない');
        if (!blank(r['実施日']) && !/^\d{4}-\d{2}-\d{2}$/.test(r['実施日'])) err(`${rp}.実施日`, `形が YYYY-MM-DD でない: ${r['実施日']}`);
        if ('証跡' in r && arr_(r['証跡'], `${rp}.証跡`)) {
          r['証跡'].forEach((e, j) => {
            const ep = `${rp}.証跡[${j}]`;
            if (!obj_(e, ep)) return;
            keys_(e, ep, ['名前', 'パス']);
            str_(e, '名前', ep);
            str_(e, 'パス', ep);
            if (isStr(e['パス']) && (e['パス'].startsWith('/') || e['パス'].split('/').includes('..'))) err(`${ep}.パス`, `e2e のフォルダからの相対パスでない: ${e['パス']}`);
          });
        }
        if ('修正の提案' in r) {
          rows_(r['修正の提案'], `${rp}.修正の提案`, ['元の文', '直す案', '根拠', '承認'], (row, pp) => {
            for (const k of ['元の文', '直す案', '根拠']) str_(row, k, pp);
            enum_(row, '承認', pp, APPROVALS);
          });
        }
        const filled = (k) => (Array.isArray(r[k]) ? r[k].length > 0 : !blank(r[k]));
        if (r['結果'] === '合格' || r['結果'] === '不合格') {
          for (const k of ['実際の結果', '判定', '実施日', '実施者', '実施した環境']) if (!filled(k)) err(`${rp}.${k}`, `結果が ${r['結果']} のとき、空の値は外れ`);
        } else if (r['結果'] === '保留') {
          if (!filled('保留の理由')) err(`${rp}.保留の理由`, '結果が 保留 のとき、空の値は外れ');
        } else if (r['結果'] === '実行前') {
          for (const k of ['実際の結果', '判定', '実施日', '実施者', '実施した環境', '証跡', '保留の理由', '修正の提案']) if (filled(k)) err(`${rp}.${k}`, '結果が 実行前 のとき、空でない値は外れ');
        }
      }
    });
    // 先に行うテストケース: 存在、自分自身、循環
    for (const [id, priors] of priorOf) {
      for (const q of priors) if (ID_RE.test(q) && !ids.has(q)) err(`テストケース ${id}.先に行うテストケース`, `存在しない ID を指す: ${q}`);
    }
    const state = new Map();
    const visit = (id, stack) => {
      if (state.get(id) === 2) return;
      if (state.get(id) === 1) {
        err(`テストケース ${id}.先に行うテストケース`, `循環している: ${[...stack.slice(stack.indexOf(id)), id].join(' → ')}`);
        return;
      }
      state.set(id, 1);
      for (const q of priorOf.get(id) || []) if (ids.has(q)) visit(q, [...stack, id]);
      state.set(id, 2);
    };
    for (const id of priorOf.keys()) visit(id, []);
  }

  // ---- 節 ----
  const sections = obj['節'];
  if ('節' in obj && obj_(sections, '節')) {
    keys_(sections, '節', SECTIONS);
    const phases = new Set(scenarioPhases);
    for (const tc of Array.isArray(obj['テストケース']) ? obj['テストケース'] : []) {
      for (const k of ['前提条件']) {
        const c = isObj(tc) && isObj(tc[k]) ? tc[k] : {};
        for (const part of ['実施する利用者', '開始する画面', '事前のデータ']) for (const n of (isObj(c[part]) && Array.isArray(c[part]['仮の番号']) ? c[part]['仮の番号'] : [])) phases.add(n);
      }
    }
    const idListOk = (v, p, mustExist) => {
      strArr_(v, p, { pattern: ID_RE });
      if (mustExist && Array.isArray(v)) v.forEach((q, i) => { if (isStr(q) && ID_RE.test(q) && !ids.has(q)) err(`${p}[${i}]`, `存在しないテストケースの ID: ${q}`); });
    };

    // 指摘(先に集めて、ほかの節の参照先にする)
    const findingNums = new Set();
    const fs_ = sections['テストベースへの指摘'];
    if ('テストベースへの指摘' in sections) {
      rows_(fs_, '節.テストベースへの指摘', ['番号', '種類', '場所', 'ファイル', '行', '問題', '直し方の案', '確かめる相手', '影響'], (row, p) => {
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
      if (Array.isArray(fs_) && !findingNums.has(Number(v.slice(3)))) err(`${p}.${k}`, `節.テストベースへの指摘に無い番号: ${v}`);
    };
    const findingList = (v, p) => {
      strArr_(v, p, { pattern: FINDING_RE });
      if (Array.isArray(v) && Array.isArray(fs_)) v.forEach((s, i) => { if (isStr(s) && FINDING_RE.test(s) && !findingNums.has(Number(s.slice(3)))) err(`${p}[${i}]`, `節.テストベースへの指摘に無い番号: ${s}`); });
    };

    if ('今回の状態' in sections && obj_(sections['今回の状態'], '節.今回の状態')) {
      const s = sections['今回の状態'];
      const p = '節.今回の状態';
      keys_(s, p, STATE_KEYS.concat(STATE_OPTIONAL_KEYS.filter((k) => k in s)));
      for (const k of STATE_OPTIONAL_KEYS) if (k in s) strArr_(s[k], `${p}.${k}`, { pattern: SC_RE });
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
      if ('追加したテストケース' in s) idListOk(s['追加したテストケース'], `${p}.追加したテストケース`, true);
      if ('消したテストケース' in s) idListOk(s['消したテストケース'], `${p}.消したテストケース`, false);
      if ('中身が変わったテストケース' in s) {
        rows_(s['中身が変わったテストケース'], `${p}.中身が変わったテストケース`, ['ID', '作り直した列'], (row, rp) => {
          if (!isStr(row['ID']) || !ID_RE.test(row['ID'])) err(`${rp}.ID`, `形が TC-<番号> でない: ${JSON.stringify(row['ID'])}`);
          else if (!ids.has(row['ID'])) err(`${rp}.ID`, `存在しないテストケースの ID: ${row['ID']}`);
          if ('作り直した列' in row) {
            strArr_(row['作り直した列'], `${rp}.作り直した列`, { nonEmptyArray: true });
            if (Array.isArray(row['作り直した列'])) row['作り直した列'].forEach((c, i) => { if (!['前提条件', '準備', '手順', '期待結果'].includes(c)) err(`${rp}.作り直した列[${i}]`, `決まった値(前提条件、準備、手順、期待結果)の外: ${c}`); });
          }
        });
      }
      if ('これまでに振った最大の番号' in s && obj_(s['これまでに振った最大の番号'], `${p}.これまでに振った最大の番号`)) {
        const m = s['これまでに振った最大の番号'];
        keys_(m, `${p}.これまでに振った最大の番号`, ['TC', '仮'].concat('SC' in m ? ['SC'] : []));
        for (const k of ['TC', '仮'].concat('SC' in m ? ['SC'] : [])) int_(m, k, `${p}.これまでに振った最大の番号`, 0);
      }
    }

    if ('網羅' in sections) {
      rows_(sections['網羅'], '節.網羅', (r) => ['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'].concat('シナリオ' in r ? ['シナリオ'] : []), (row, p) => {
        str_(row, '確かめるべきもの', p);
        enum_(row, '種類', p, COVER_KINDS);
        idListOk(row['テストケース'], `${p}.テストケース`, true);
        if ('シナリオ' in row) {
          strArr_(row['シナリオ'], `${p}.シナリオ`, { pattern: SC_RE });
          if (Array.isArray(row['シナリオ'])) row['シナリオ'].forEach((q, i) => { if (isStr(q) && SC_RE.test(q) && !scenarioIds.has(q)) err(`${p}.シナリオ[${i}]`, `存在しないシナリオの ID: ${q}`); });
        }
        enum_(row, '網羅', p, ['○', '×']);
        str_(row, '確かめていない理由', p, { empty: true });
        const has = (Array.isArray(row['テストケース']) && row['テストケース'].length > 0) || (Array.isArray(row['シナリオ']) && row['シナリオ'].length > 0);
        if (row['網羅'] === '○') {
          if (!has) err(p, '網羅が ○ なのに、テストケースとシナリオが空');
          if (!blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が ○ のとき、空でない値は外れ');
        } else if (row['網羅'] === '×') {
          if (has) err(p, '網羅が × なのに、テストケースかシナリオが空でない');
          if (blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が × のとき、空の値は外れ');
        }
      });
    }

    if ('トレーサビリティ' in sections) {
      rows_(sections['トレーサビリティ'], '節.トレーサビリティ', ['ファイル', '開始行', '終了行', '原文', '扱い', '決まり', '挙げた人', 'テストケース', '期待結果の導き方か理由'], (row, p) => {
        str_(row, 'ファイル', p);
        int_(row, '開始行', p, 1);
        int_(row, '終了行', p, 1);
        if (isInt(row['開始行']) && isInt(row['終了行']) && row['終了行'] < row['開始行']) err(`${p}.終了行`, '開始行より小さい');
        str_(row, '原文', p, { empty: true });
        enum_(row, '扱い', p, HANDLINGS);
        idListOk(row['テストケース'], `${p}.テストケース`, true);
        str_(row, '期待結果の導き方か理由', p, { empty: true });
        enum_(row, '挙げた人', p, ['2 人', '1 人'], { empty: true });
        let rule = null;
        if ('決まり' in row) {
          if (row['決まり'] === null) rule = null;
          else if (obj_(row['決まり'], `${p}.決まり`)) {
            rule = row['決まり'];
            keys_(rule, `${p}.決まり`, ['番号', '文']);
            if (!isStr(rule['番号']) || !/^決-\d+$/.test(rule['番号'])) err(`${p}.決まり.番号`, `形が 決-<番号> でない: ${JSON.stringify(rule['番号'])}`);
            str_(rule, '文', `${p}.決まり`);
          }
        }
        const h = row['扱い'];
        if (h === '決まりを挙げた') {
          if (!rule) err(`${p}.決まり`, '扱いが 決まりを挙げた のとき、null は外れ');
          if (blank(row['挙げた人'])) err(`${p}.挙げた人`, '扱いが 決まりを挙げた のとき、空の値は外れ');
          if (blank(row['原文'])) err(`${p}.原文`, '扱いが 決まりを挙げた のとき、空の値は外れ');
          if (blank(row['期待結果の導き方か理由'])) err(`${p}.期待結果の導き方か理由`, '扱いが 決まりを挙げた のとき、空の値は外れ');
        } else if (h === '参照の見出しの決まり(候補の外)') {
          if ((rule === null) !== blank(row['挙げた人'])) err(p, '決まりと挙げた人は、両方を書くか両方を空にする');
          if (Array.isArray(row['テストケース']) && row['テストケース'].length > 0) err(`${p}.テストケース`, '扱いが 参照の見出しの決まり(候補の外) のとき、空でない値は外れ');
          if (blank(row['期待結果の導き方か理由'])) err(`${p}.期待結果の導き方か理由`, '空の値');
        } else if (HANDLINGS.includes(h)) {
          if (rule) err(`${p}.決まり`, `扱いが ${h} のとき、null でない値は外れ`);
          if (!blank(row['挙げた人'])) err(`${p}.挙げた人`, `扱いが ${h} のとき、空でない値は外れ`);
          if (Array.isArray(row['テストケース']) && row['テストケース'].length > 0) err(`${p}.テストケース`, `扱いが ${h} のとき、空でない値は外れ`);
          if (h !== '見出し' && h !== '空の行' && blank(row['期待結果の導き方か理由'])) err(`${p}.期待結果の導き方か理由`, `扱いが ${h} のとき、空の値は外れ`);
        }
      });
    }

    if ('テスト技法の選定' in sections) {
      rows_(sections['テスト技法の選定'], '節.テスト技法の選定', ['テスト条件', '技法'], (row, p) => {
        str_(row, 'テスト条件', p);
        if ('技法' in row && obj_(row['技法'], `${p}.技法`)) {
          keys_(row['技法'], `${p}.技法`, TECHNIQUES);
          for (const t of TECHNIQUES) {
            const tp = `${p}.技法.${t}`;
            if (!(t in row['技法']) || !obj_(row['技法'][t], tp)) continue;
            const c = row['技法'][t];
            keys_(c, tp, ['判定', '理由', '指摘']);
            enum_(c, '判定', tp, JUDGEMENTS);
            str_(c, '理由', tp);
            if (c['判定'] === '使えなかった') findingRef(c, '指摘', tp, { required: true });
            else if (c['判定'] && c['指摘'] !== '') err(`${tp}.指摘`, `判定が ${c['判定']} のとき、空の文字列でない値は外れ`);
          }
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
      for (const n of phases) if (!seen.has(n)) err('テストケース.前提条件.仮の番号', `節.仮に決めた点に無い番号: 仮-${n}`);
    } else {
      for (const n of phases) err('テストケース.前提条件.仮の番号', `節.仮に決めた点に無い番号: 仮-${n}`);
    }

    if ('足りない箇所' in sections) {
      rows_(sections['足りない箇所'], '節.足りない箇所', ['種類', '名前', 'テストベースのどこに書かれていなかったか', '確かめる相手', '指摘'], (row, p) => {
        enum_(row, '種類', p, MISSING_KINDS);
        for (const k of ['名前', 'テストベースのどこに書かれていなかったか', '確かめる相手']) str_(row, k, p);
        findingRef(row, '指摘', p, { required: true });
      });
    }

    if ('テストしない範囲' in sections) {
      const seen = [];
      rows_(sections['テストしない範囲'], '節.テストしない範囲', ['範囲の外と決めたもの', '理由'], (row, p) => {
        str_(row, '範囲の外と決めたもの', p);
        str_(row, '理由', p);
        if (isStr(row['範囲の外と決めたもの'])) seen.push(row['範囲の外と決めたもの']);
      });
      for (const k of OUT_OF_SCOPE) if (!seen.includes(k)) err('節.テストしない範囲', `決まった行がない: ${k}`);
    }

    if ('読んだ範囲' in sections && obj_(sections['読んだ範囲'], '節.読んだ範囲')) {
      const r = sections['読んだ範囲'];
      keys_(r, '節.読んだ範囲', ['ファイル', '候補']);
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
          rows_(row['出典'], `${p}.出典`, ['ファイル', '見出し', '行の範囲'], (o, op) => { for (const k of ['ファイル', '見出し', '行の範囲']) str_(o, k, op); });
          if (Array.isArray(row['出典']) && row['出典'].length === 0) err(`${p}.出典`, '空の配列');
        });
      }
    }

    if ('見出しの分け方' in sections) {
      rows_(sections['見出しの分け方'], '節.見出しの分け方', ['ファイル', '見出し', '分け方', '決め手になった文', '指摘'], (row, p) => {
        for (const k of ['ファイル', '見出し', '決め手になった文']) str_(row, k, p);
        enum_(row, '分け方', p, SPLITS);
        findingRef(row, '指摘', p);
      });
    }
  }
  return errors;
}

module.exports = { validate };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    process.stderr.write('理由: 引数が、node check-test-cases-json.js <テストケースの JSON のパス> の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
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
    process.stderr.write('理由: テストケースの JSON の形から外れた箇所が ' + errors.length + ' 件ある\n' + errors.join('\n') + '\nユーザーが次にすること: 上の行の箇所を直してから、もう一度実行する\n');
    process.exit(1);
  }
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
