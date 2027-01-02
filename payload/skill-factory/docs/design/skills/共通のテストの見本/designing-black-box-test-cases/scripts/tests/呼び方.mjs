#!/usr/bin/env node
// 目的: テストが使う、書き出し(shared/書き出す.mjs と決まり)の呼び方。元の呼び方の引数の並びを、SKILL.md の step の引数の形にする
// 引数: なし(import して使う)
// 読むもの: 引数で受けたテストケースかシナリオの JSON のファイル
// 書くもの: なし
// 終了コード: なし(import して使う)
// このスキルのテストで使うスクリプト
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

const file = (name, p) => (p === undefined ? [] : [`${name}=${p}`]);
const value = (name, v) => (v === undefined ? [] : [`${name}:=${v}`]);
// show-report の呼び方(--prev などの欄)を、名前:=値 にする
const report = (args) => {
  const pos = [], out = [];
  let skip = 0;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--prev') out.push(...file('前', args[++i]));
    else if (a === '--note') out.push(...value('補足', args[++i]));
    else if (a === '--root') out.push(...value('作業', args[++i]));
    else if (a === '--skip') out.push(...value(`読まなかった${++skip}`, args[++i]));
    else if (a === '--json-unchanged') out.push('JSON変更なし:=はい');
    else if (a === '--html-unchanged') out.push('HTML変更なし:=はい');
    else pos.push(a);
  }
  const [json, html, check, ...extra] = pos;
  return ['決まり/まとめ.sql/チャットの報告.sql', ...file('元', json), ...value('HTML', html), ...value('確かめ', check), ...extra, ...out];
};
const forms = {
  'show-report.mjs': report,
  'places-to-headings.mjs': ([json, root, flag, kind, ...extra]) => ['決まり/まとめ.sql/置き場の見出し.sql', ...file('元', json), ...value('作業', root), ...(flag === '--kind' ? value('種類', kind) : flag ? [flag] : []), ...extra],
  'make-case-table.mjs': ([src, out, ...extra]) => ['決まり/まとめ.sql/テストケースの表.sql', ...file('元', src), ...value('表', out), ...extra],
  'scenario-headings.mjs': ([src, out, ...extra]) => ['決まり/まとめ.sql/見出しの分け方.sql', ...file('元', src), ...value('出力', out), ...extra],
};

// 元の名前の呼び出しは、書き出す.mjs の引数にする。ほかの名前は、そのまま返す
export function argv(scripts, name, args) {
  return forms[name] ? [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), ...forms[name](args)] : [path.join(scripts, name), ...args];
}

// シナリオの決まりを、値を直接渡して流す(テストが、外れの行の配列か、決めた結果を受け取る)
const SCRIPTS = fileURLToPath(new URL('..', import.meta.url));
const judged = (rules, inputs) => {
  const r = judgeSync({ rules: path.join(SCRIPTS, '決まり', rules), inputs: { ...Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, { 中身: v }])), スキルのフォルダ: { 値: path.dirname(path.resolve(SCRIPTS)) } } });
  return r.出す物;
};
export const validate = (obj) => judged('まとめ.sql/シナリオの確かめ.sql', { 元: obj }).行;
export const pickBaseRoute = (S) => judged('まとめ.sql/基本の経路.sql', { 元: S }).書く[0].json;
export const check = (obj, scenarioObj, only) => {
  const inputs = { 元: { 中身: obj }, ...(scenarioObj ? { シ: { 中身: scenarioObj } } : {}), ...(only === undefined ? {} : { 只: { 値: only.join(',') } }), スキルのフォルダ: { 値: path.dirname(path.resolve(SCRIPTS)) } };
  return judgeSync({ rules: path.join(SCRIPTS, '決まり', 'まとめ.sql/つながりと単位.sql'), inputs }).出す物.行;
};
// 元の名前の呼び出し(check-scenarios-json.js、take-scenario-parts.js、check-scenario-links.js、pick-base-route.js)を、SKILL.md の step の引数の形にする
const SCHEMA = 'references/シナリオの JSON の形.schema.json';
const shape = (name) => ['--確かめ', `${name}=../${SCHEMA}:決まり/まとめ.sql/形だけ.sql`];
forms['check-scenarios-json.js'] = ([json, root, ...extra]) => ['決まり/まとめ.sql/シナリオの確かめ.sql', ...shape('元'), ...file('元', json), ...value('作業', root), ...extra];
forms['pick-base-route.js'] = ([json, out, ...extra]) => ['決まり/まとめ.sql/基本の経路.sql', ...file('元', json), ...value('出力', out), ...extra];
forms['take-scenario-parts.js'] = (args) => {
  const pos = [], out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--prev') out.push(...file('前', args[++i] ?? ''));
    else if (args[i] === '--chosen') out.push(...value('選び方', args[++i] ?? ''));
    else pos.push(args[i]);
  }
  const [json, part, ...extra] = pos;
  return ['決まり/まとめ.sql/シナリオの部分.sql', ...shape('元'), ...file('元', json), ...value('部分', part), ...extra, ...out];
};
forms['check-scenario-links.js'] = ([json, flag, only, ...extra]) => {
  let scenario;
  try { const j = JSON.parse(fs.readFileSync(json, 'utf8')); if (j && j['工程'] !== '単体' && typeof j['シナリオのファイル'] === 'string' && j['シナリオのファイル']) scenario = path.join(path.dirname(path.resolve(json)), j['シナリオのファイル']); } catch { /* 読めないときは、決まりが理由を出す */ }
  return ['決まり/まとめ.sql/つながりと単位.sql', ...shape('シ'), ...file('元', json), ...file('シ', scenario), ...(flag === '--only' ? value('只', only ?? '') : flag ? [flag] : []), ...extra];
};
