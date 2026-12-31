#!/usr/bin/env node
// 目的: テストが使う、書き出し(shared/書き出す.mjs と決まり)の呼び方。元の呼び方の引数の並びを、SKILL.md の step の引数の形にする
// 引数: なし(import して使う)
// 読むもの: 引数で受けたテストケースの JSON のファイル
// 書くもの: なし
// 終了コード: なし(import して使う)
// このスキルのテストで使うスクリプト
import fs from 'node:fs';
import path from 'node:path';

const opts = (args, names) => { const o = {}; const rest = []; for (let i = 0; i < args.length; i++) { if (names.includes(args[i])) o[args[i]] = args[++i] ?? ''; else rest.push(args[i]); } return [rest, o]; };
const file = (name, p) => (p === undefined ? [] : [`${name}=${p}`]);
const value = (name, v) => (v === undefined ? [] : [`${name}:=${v}`]);
const stageOf = (json) => { try { return JSON.parse(fs.readFileSync(json, 'utf8')).工程; } catch { return undefined; } };
const inTmp = (tmp, name) => file(name, tmp === undefined ? undefined : `${tmp}/${name}.json`);
const shape = (name, as = name) => ['--確かめ', `${as}=../references/${name}.schema.json:決まり/まとめ.sql/形だけ.sql`];
const records = (json, out) => (json === undefined || out === undefined ? [] : [`記録=${out}/決めた記録-${stageOf(json)}.json`, `元の記録=${path.dirname(json)}/決めた記録-${stageOf(json)}.json`]);
const recordShapes = [...shape('決めた記録', '記録'), ...shape('決めた記録', '元の記録')];

const forms = {
  'read-test-cases.mjs': ([json, tmp]) => ['決まり/まとめ.sql/テストケースを読む.sql', ...file('テスト', json), ...value('一時', tmp)],
  'select-carried-decisions.mjs': ([json, out, tmp]) => ['決まり/まとめ.sql/使える決定.sql', ...recordShapes, ...file('テスト', json), ...value('出力', out), ...value('一時', tmp), ...records(json, out)],
  'append-records.mjs': ([json, tmp, out]) => ['決まり/まとめ.sql/記録の追記.sql', ...recordShapes, ...shape('決めた値の一覧'), ...file('テスト', json), ...value('一時', tmp), ...value('出力', out), ...records(json, out), ...inTmp(tmp, '決めた値の一覧')],
  'make-decisions.mjs': (args) => { const [[tmp, who, ...extra], o] = opts(args, ['--日']); return ['決まり/まとめ.sql/決めた値.sql', ...shape('仮ごとの材料の一覧'), ...shape('使える決定の一覧'), ...shape('聞いた組の一覧'), ...value('一時', tmp), ...value('決めた人', who), ...value('日', o['--日']), ...inTmp(tmp, '仮ごとの材料の一覧'), ...inTmp(tmp, '使える決定の一覧'), ...inTmp(tmp, '聞いた組の一覧'), ...extra]; },
  'decide-ask-mode.mjs': (args) => { const [[tmp], o] = opts(args, ['--仮']); return ['決まり/まとめ.sql/聞き方.sql', ...shape('仮ごとの材料の一覧'), ...shape('聞いた組の一覧'), ...shape('決めた値の一覧'), ...value('一時', tmp), ...value('仮', o['--仮']), ...inTmp(tmp, '仮ごとの材料の一覧'), ...inTmp(tmp, '聞いた組の一覧'), ...inTmp(tmp, '決めた値の一覧')]; },
  'make-new-version.mjs': ([json, tmp, out]) => ['決まり/まとめ.sql/新しい版.sql', ...shape('決めた値の一覧'), ...file('テスト', json), ...value('一時', tmp), ...value('出力', out), ...inTmp(tmp, '決めた値の一覧')],
  'make-materials.mjs': (args) => { const [[json, tmp, ...extra], o] = opts(args, ['--依頼の文', '--直す点の文']); return ['決まり/まとめ.sql/聞く材料.sql', ...shape('使える決定の一覧'), ...shape('仮ごとの材料の一覧'), ...file('テスト', json), ...value('一時', tmp), ...inTmp(tmp, '使える決定の一覧'), ...inTmp(tmp, '仮ごとの材料の一覧'), ...value('依頼の文', o['--依頼の文']), ...value('直す点の文', o['--直す点の文']), ...extra]; },
};

// 元の名前の呼び出しは、書き出す.mjs の引数にする。ほかの名前は、そのまま返す
export function argv(scripts, name, args) {
  return forms[name] ? [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), ...forms[name](args)] : [path.join(scripts, name), ...args];
}
