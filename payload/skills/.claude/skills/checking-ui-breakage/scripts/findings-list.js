#!/usr/bin/env node
// 目的: 崩れの指摘の一覧(SARIF 2.1.0)の中身を、report.json と一時フォルダの点検の材料から作る関数と、点検の材料を一時フォルダに戻す関数を置く。write-report.js と recheck.js が読む
// 引数: なし(ほかのスクリプトが読む)
// 読むもの: <一時フォルダ> の report.json、confirmed-input.json、compare.json、originals.json と、点検の材料のファイル、../共通/references/崩れの基準.md
// 書くもの: 関数 restore が、点検の材料を一時フォルダに書く
// 終了コード: なし(ほかのスクリプトが読む)
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { KINDS } = require('./measure-breaks.js');
const { judgeStage } = require('./judge-stage.js');
const { SARIFの形 } = require('../../共通/scripts/shared/SARIFの形.mjs');
const { SARIFの版 } = require('../../共通/scripts/shared/決まった値.mjs');

const TOOLS = path.resolve(__dirname, '..', '.tools');
const LEVELS = { '使う人が困る': 'error', '読みにくい': 'warning', '気になる': 'note', '決める': 'note' };
// 調べ直しが、AI の記入をやり直さずに同じ点検をくり返すために要るファイル。画面か DB から読んだ行は入れず、調べ直しのときに読み直す。
const MATERIALS = ['confirmed-input.json', 'target.json', 'items.json', 'switch.json', 'kit.json', 'kit-db.json'];
// lookup の where に書く、ログインする利用者の ID を指す語(make-db-tests.js と同じ)。値そのものではない。
const LOGIN_ID = 'ログインする利用者の ID';
const スキル = require('../../共通/scripts/スキル.js');
const CRITERIA = スキル.part(path.join(__dirname, '..', 'references', '崩れの基準.md'));
const FINGERPRINT = 'uiBreakage/v1';
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const posix = (p) => p.split(path.sep).join('/');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
// 根拠の行の合否と理由は、決まり 決まり/まとめ.sql/check-findings-login.sql が決める。
const judgeLogin = (stage, facts) => judgeStage('決まり/まとめ.sql/check-findings-login.sql', stage, facts);

// 種類と要素だけから指紋を作る。同じ組が 2 つ以上あるときは、出た順の番号で分ける。
function fingerprints(items) {
  const seen = new Map();
  return items.map((x) => {
    const base = x.kind + '\n' + x.key;
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return sha(base + '\n' + n).slice(0, 32);
  });
}

// 絶対パスを、別の実行でも読める置き換え用の文字に替える。長いパスから替えないと、一時フォルダの中の作業フォルダを取り違える。
function places(tmp, cwd) {
  const list = [];
  const add = (dir, mark) => { for (const d of new Set([dir, fs.existsSync(dir) ? fs.realpathSync(dir) : dir])) list.push([posix(d), mark]); };
  add(path.resolve(tmp), '<一時フォルダ>'); add(TOOLS, '<ツールのフォルダ>'); add(path.resolve(cwd), '<作業フォルダ>');
  return list.sort((a, b) => b[0].length - a[0].length);
}
function mapStrings(v, f) {
  if (typeof v === 'string') return f(v);
  if (Array.isArray(v)) return v.map((x) => mapStrings(x, f));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapStrings(x, f)]));
  return v;
}
const inside = (s, dir) => s === dir || s.startsWith(dir + '/');
const mark = (list) => (s) => { const hit = list.find(([d]) => inside(s, d)); return hit ? hit[1] + s.slice(hit[0].length) : s; };

// ログインの値を、値の代わりに、根拠の行の中の位置で持つ。値とその行の文字を、出力のファイルに残さないため。
function hideLogin(db, kitDir) {
  const L = db.login;
  if (!L || typeof L !== 'object') return db;
  const { file, line } = L.valueEvidence;
  const text = fs.readFileSync(path.resolve(kitDir, file), 'utf8').split('\n')[line - 1] || '';
  const place = (v) => {
    const at = text.indexOf(String(v));
    return at < 0 ? null : { 始まり: at, 長さ: String(v).length, 数: typeof v === 'number' };
  };
  const login = Object.assign({}, L);
  const places = [];
  const hide = (v) => { if (v === LOGIN_ID) return v; const p = place(v); places.push(p); return p; };
  if (L.value !== undefined) login.value = hide(L.value);
  if (L.lookup) login.lookup = Object.assign({}, L.lookup, { where: Object.fromEntries(Object.entries(L.lookup.where).map(([k, v]) => [k, hide(v)])) });
  if (judgeLogin('値の位置', { 位置: places }).bad) return null;
  login.valueEvidence = { file, line, '行の文字の sha256': sha(text) };
  return Object.assign({}, db, { login });
}
function showLogin(db, kitDir) {
  const L = db.login;
  if (!L || typeof L !== 'object') return;
  const lines = fs.readFileSync(path.resolve(kitDir, L.valueEvidence.file), 'utf8').split('\n');
  const found = judgeLogin('根拠の行', { ファイル: L.valueEvidence.file, 根拠: L.valueEvidence['行の文字の sha256'], 行: lines.map((l) => sha(l)) });
  if (found.bad) throw new Error(found.bad.理由);
  const at = found.出す物.行;
  const text = lines[at];
  const show = (p) => { if (!p || typeof p !== 'object') return p; const v = text.slice(p.始まり, p.始まり + p.長さ); return p.数 ? Number(v) : v; };
  if (L.value !== undefined) L.value = show(L.value);
  if (L.lookup) for (const k of Object.keys(L.lookup.where)) L.lookup.where[k] = show(L.lookup.where[k]);
  L.valueEvidence = { file: L.valueEvidence.file, line: at + 1, quote: text.trim() };
}

// 画面の行をプロジェクトのファイルでなく API か DB から読む道では、ふだんの 1 行の値を残さず、記入が決めた値(行の値と違う項目)だけを残す。
function hideRow(tmp, items, route) {
  if (route === 'ブラウザ側') return items;
  const row = require('./make-items.js').readFirstRow({ route }, tmp);
  const { normal, ...rest } = items;
  return Object.assign(rest, { 記入が決めた値: Object.fromEntries(Object.entries(normal).filter(([k, v]) => JSON.stringify(row[k]) !== JSON.stringify(v))) });
}

function materials(tmp, cwd, input) {
  const list = places(tmp, cwd);
  const files = {};
  for (const name of MATERIALS) {
    const f = path.join(tmp, name);
    if (!fs.existsSync(f)) continue;
    let v = readJson(f);
    if (name === 'items.json') v = hideRow(tmp, v, input['点検の道']);
    if (name === 'kit-db.json') v = hideLogin(v, path.resolve(cwd, input['準備の一式のフォルダ']));
    if (v === null) return { できない理由: judgeLogin('材料なし', {}).bad.理由 };
    files[name] = mapStrings(v, mark(list));
  }
  return { JSON: files };
}

// 画面のコードに入れた物の記録。ほかの行が直されても使えるように、書き換えたファイルは断片の文字だけを持つ。
function embedded(tmp) {
  const f = path.join(tmp, 'compare.json');
  if (!fs.existsSync(f)) return [];
  const cmp = readJson(f);
  return ['点検用のデータ', '切り替えの組み込み'].flatMap((k) => cmp[k] || []).map((r) => {
    if (r.copyOf) return { パス: r.path, 種類: '写し', 元のファイル: r.copyOf, sha256: sha(fs.readFileSync(r.writePath)) };
    if (r.edits) return { パス: r.path, 種類: '書き換え', 断片: r.edits };
    return { パス: r.path, 種類: '追加', sha256: sha(fs.readFileSync(r.writePath)) };
  });
}

// 直す場所の行の文字。切り替えを組み込んだファイルは、行番号が組み込む前の番号なので、組み込む前の写しから読む。
function lineText(tmp, cwd, where) {
  const kept = path.join(tmp, 'originals.json');
  const map = fs.existsSync(kept) ? readJson(kept) : {};
  const text = fs.readFileSync(map[posix(path.normalize(where.file))] || path.resolve(cwd, where.file), 'utf8');
  // Windows の改行の行でも、直しのスキルが同じ文字で探せるようにするため。
  return (text.split('\n')[where.line - 1] || '').replace(/\r$/, '');
}

function resultOf(x, print, part, count, snippets) {
  const fix = part === 'fixes';
  const properties = {
    number: fix ? x.no : count + x.no, 呼び名: (fix ? '直すところ ' : '決めてほしいこと ') + x.no, decision_needed: !fix,
    重さ: x.weight, 要素: x.key, 条件: x.conditions, 状態: x.states,
    入れた値: x.values.map((v) => ({ 項目: v.item, 値: v.label })), 実際の表示: x.actual, after_look: x.expected,
    直し方: fix ? x.fix : '', 候補: fix ? '' : x.candidates, 勧め: fix ? '' : x.recommend,
  };
  return {
    ruleId: x.kind, level: LEVELS[x.weight], message: { text: x.title }, partialFingerprints: { [FINGERPRINT]: print },
    locations: (fix && Array.isArray(x.where) ? x.where : []).map((w, i) => ({ physicalLocation: { artifactLocation: { uri: w.file }, region: { startLine: w.line, snippet: { text: snippets[i] } } }, message: { text: w.text } })),
    properties,
  };
}

// 基準の文書の、種類の名前の見出しか表の行から、あるべき状態を読む。
function criteria() {
  const lines = fs.readFileSync(CRITERIA, 'utf8').split('\n');
  return KINDS.map(([id, weight]) => {
    const at = lines.findIndex((l) => l.startsWith('| ' + id + ' |'));
    const cells = at < 0 ? [] : lines[at].split('|').map((c) => c.trim());
    return { id, defaultConfiguration: { level: LEVELS[weight] }, fullDescription: { text: cells[2] || id }, properties: { 重さ: weight, rule_line: at + 1 } };
  });
}

function sarif(results, properties) {
  return {
    $schema: SARIFの形, version: SARIFの版,
    runs: [{ tool: { driver: { name: 'checking-ui-breakage', rules: criteria() } }, results, properties }],
  };
}

// 直しのスキルが直す前と後の写真を撮るための、点検した画面のパス。準備の記入を持たない道では、欄を持たない
function screenPathOf(tmp) {
  const f = path.join(tmp, 'kit.json');
  const value = fs.existsSync(f) ? readJson(f).screenPath?.value : undefined;
  return value ? { 画面のパス: value } : {};
}
const commonOf = (tmp, cwd, input, draft) => ({ 画面: draft.name, 部品の名前: input['部品の名前'], 対象のパス: input['対象のパス'], 点検の道: input['点検の道'], レポートの置き場: input['レポートの置き場'], 基準: '../共通/references/崩れの基準.md', 組み込み: embedded(tmp), 点検の材料: materials(tmp, cwd, input), ...screenPathOf(tmp) });

function build(tmp, cwd) {
  const report = readJson(path.join(tmp, 'report.json'));
  const input = readJson(path.join(tmp, 'confirmed-input.json'));
  const all = [...report.fixes.map((x) => [x, 'fixes']), ...report.decisions.map((x) => [x, 'decisions'])];
  const prints = fingerprints(all.map(([x]) => x));
  return sarif(all.map(([x, part], i) => resultOf(x, prints[i], part, report.fixes.length, part === 'fixes' ? x.where.map((w) => lineText(tmp, cwd, w)) : [])), commonOf(tmp, cwd, input, report));
}

// 点検の材料を、新しい一時フォルダに戻す。項目の一覧は、ふだんの 1 行を読んでから書くので、戻り値で返す。
function restore(kept, tmp, cwd) {
  const dirs = { '<一時フォルダ>': posix(path.resolve(tmp)), '<ツールのフォルダ>': posix(TOOLS), '<作業フォルダ>': posix(path.resolve(cwd)) };
  const back = (s) => { const k = Object.keys(dirs).find((d) => inside(s, d)); return k ? dirs[k] + s.slice(k.length) : s; };
  let items;
  for (const [name, saved] of Object.entries(kept.JSON)) {
    const v = mapStrings(saved, back);
    if (name === 'items.json') { items = v; continue; }
    if (name === 'kit-db.json') showLogin(v, path.resolve(cwd, back(kept.JSON['confirmed-input.json']['準備の一式のフォルダ'])));
    if (MATERIALS.includes(name)) fs.writeFileSync(path.join(tmp, name), JSON.stringify(v, null, 2) + '\n');
  }
  return items;
}

module.exports = { FINGERPRINT, LEVELS, build, embedded, fingerprints, posix, readJson, restore, resultOf, sarif, sha };
