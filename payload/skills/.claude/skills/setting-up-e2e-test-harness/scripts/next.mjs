#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、assets/手順の進め方/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む)。テストのときだけ、環境変数 SETTING_UP_E2E_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、references/手順の進め方の値.schema.json、一時フォルダの決める手順の結果の JSON(準備情報.json、利用者の確かめ方.json、追加する利用者とデータの決定.json、ログインの手段.json、依存と e2e の入れ方.json、準備のファイルの決定.json、ブラウザの置き場.json、実行の方法の確認の決定.json)、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値かファイルが足りない。標準エラーに、足りない値の名前と渡し方)
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESULTS, checkPrep, readJson, tryJson, lines, firstLine, compareLines, mergeObject, baseCtx, runFlow } from '../../共通/scripts/e2e-setup-common.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const shapeOf = (name) => fileURLToPath(new URL(`../references/${encodeURIComponent(name)}.schema.json`, import.meta.url));

const HERE = path.dirname(fileURLToPath(import.meta.url));
// e2eを動かす.mjs は 共通/ に置けるので、このスキルの表のパスを渡す
const TABLE = path.join(HERE, '決まり/e2eを動かす.json');
const skillDir = () => process.env.SETTING_UP_E2E_SKILL_DIR || path.resolve(HERE, '..');

// 値を読む部品。どのスキルも使うものは e2e-setup-common.mjs の baseCtx が持ち、このスキルだけが使うものを追加する
function makeCtx(tmp, values) {
  const ctx = baseCtx(tmp, values, '4-1', '準備情報.json');
  const { tmpFile } = ctx;
  // スプレッド構文は getter をその場で実行するので、定義のまま移す
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    get dbKind() {
      const v = ctx.prepInfo.データ?.db?.kind?.value;
      checkPrep('dbKind', '5-8', tmpFile('準備情報.json'), Boolean(v));
      return v;
    },
  }));
  return ctx;
}

const s = (name) => path.join(skillDir(), 'scripts', name);
// 上書きを聞く step の前に見せる行を、スクリプトの出力から集める
const overwriteLines = (stdout, json) => {
  const out = lines(stdout).filter((l) => /^(上書き|上書きするファイル|上書きするパス): /.test(l));
  if (json && Array.isArray(json['上書きするファイル'])) for (const p of json['上書きするファイル']) out.push(`上書きするファイル: ${p}`);
  return out;
};

// ---- step の定義(assets/手順の進め方/流れ.md の 28 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

// 前の版の lib/data.ts の移し方を step 5-13 が決めたときだけ、書くスクリプトに渡す
const migration = (c) => { const f = c.tmpFile('前の版の data.ts の移し方.json'); return fs.existsSync(f) ? [`移し方=${f}`] : []; };
const decisionArgs = (c) => ['決まり/まとめ.sql/write-prep-decision-files.sql', `決定=${c.file('準備のファイルの決定.json', '5-8')}`, `フォルダ:=${c.e2e}`, `種類:=${c.dbKind}`, `控え:=${c.tmpFile('この実行で書いたファイル.json')}`];
const readTemplates = (c, r, j) => { if (j) { c.set('雛形から書いた準備のファイルの結果', j); mergeObject(c, j); } else compareLines(c, r.stdout); };

export const STEPS = {
  '3-3': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs prepare-e2e-workspace',
    args: (c) => [TABLE, 'prepare-e2e-workspace', '--write', c.app, `phase 2 入力の確定=${c.need('phase 2 を始めた時刻')}=${c.need('phase 2 を終えた時刻')}`],
    read: (c, r, j) => { for (const x of j?.[RESULTS] ?? []) c.merge(x.パス, x.結果, x.この実行で書いた === true); },
    next: { 0: '4-1' },
  },
  '4-6': { script: 'test-env.mjs', args: (c) => ['node-version', c.nodeDir], next: { 0: '4-7' } },
  '4-7': {
    script: '../../共通/scripts/shared/書き出す.mjs', name: '書き出す.mjs 決まり/まとめ.sql/check-users-env.sql',
    args: (c) => ['決まり/まとめ.sql/check-users-env.sql', '--事実', '../../共通/scripts/環境の応答.mjs', '見る:=すべて', `e2e:=${c.e2e}`, `下書き=${c.file('準備情報.json', '4-1')}`],
    read: (c, r, j) => {
      if (!j) return;
      c.set('利用者の確かめの結果', j.users);
      if (j.running) c.append('手で立てた結果', [{ '応答を確かめた URL': j.running.url, 終了コード: j.running.exitCode }]);
    },
    next: { 0: '4-8', 5: '4-10' },
  },
  '4-11': {
    script: 'test-env.mjs',
    args: (c) => ['find-users', c.file('利用者の確かめ方.json', '4-10'), c.e2e],
    // やり直しで 2 回目に来たときに、前の回の追加の結果を step 4-22 が読まないように、前の結果を空にする
    read: (c, r, j) => { c.set('テスト用の環境にない利用者とデータ', j?.ない利用者 ?? []); for (const k of ['追加した結果', '追加できない利用者とデータ', '追加したあとも環境にない利用者とデータ']) c.set(k, []); },
    next: { 0: '4-12' },
  },
  '4-13': {
    script: 'test-env.mjs',
    args: (c) => ['add-users', c.file('追加する利用者とデータの決定.json', '4-12'), c.e2e],
    read: (c, r, j) => { c.set('追加した結果', j?.追加した結果 ?? []); c.set('追加できない利用者とデータ', j?.追加できない利用者 ?? []); },
    next: { 0: '4-14' },
  },
  '4-14': {
    script: 'test-env.mjs',
    args: (c) => ['find-users', c.file('利用者の確かめ方.json', '4-10'), c.e2e],
    read: (c, r, j) => {
      const cannot = (c.values['追加できない利用者とデータ'] ?? []).map((x) => x.名前);
      c.set('追加したあとも環境にない利用者とデータ', (j?.ない利用者 ?? []).filter((n) => !cannot.includes(n)));
    },
    next: { 0: '4-15' },
  },
  '4-15': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs route-preparation-env',
    args: (c) => [TABLE, 'route-preparation-env', 'login', c.file('準備情報.json', '4-1'), c.e2e],
    // やり直しで 2 回目に来たときに、前の回の件数を step 4-18 が読まないように、前の結果を消す
    read: (c, r) => { c.set('ログインに使う利用者', firstLine(r.stdout)); c.set('ログインの前とあとの件数', null); },
    next: { 0: '4-16', 5: '4-16', 6: '4-18' },
  },
  '4-17': {
    script: 'test-env.mjs',
    args: (c) => ['measure-login', c.file('準備情報.json', '4-1'), c.file('ログインの手段.json', '4-16'), c.e2e],
    read: (c, r, j) => { c.set('ログインの前とあとの件数', j); },
    next: { 0: '4-18', 5: '4-18' },
  },
  '4-19': {
    script: 'test-env.mjs',
    args: (c) => ['long-rows', c.file('準備情報.json', '4-1'), c.e2e],
    read: (c, r, j) => { c.set('1 万字の行の結果', j); },
    next: { 0: '4-20', 5: '4-20' },
  },
  '4-20': { script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs route-preparation-env', args: (c) => [TABLE, 'route-preparation-env', 'stop', c.file('準備情報.json', '4-1'), c.e2e], next: { 0: '4-21', 5: '4-22' } },
  '4-23': { script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs route-preparation-env', args: (c) => [TABLE, 'route-preparation-env', 'ask', c.file('追加する利用者とデータの決定.json', '4-12'), c.values['step 4-24 の回答'] ?? 'なし'], next: { 0: '4-24', 5: '4-25' } },
  '4-25': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--write', ...writtenFlags(c, ['info/準備情報.json', 'reports/準備情報.html'], true), c.file('準備情報.json', '4-1'), c.e2e],
    read: (c, r, j) => { if (j) for (const x of j.results ?? []) c.merge(x.path, x.state); else compareLines(c, r.stdout); },
    next: { 0: '5-1', 4: '4-26' },
  },
  '4-27': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--write', '--overwrite', c.file('準備情報.json', '4-1'), c.e2e],
    read: (c, r, j) => { for (const x of j?.results ?? []) c.merge(x.path, x.state); },
    next: { 0: '5-1' },
  },
  '5-1': {
    script: '../../共通/scripts/write-prep-templates.mjs', name: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.tmpFile('この実行で書いたファイル.json')],
    read: readTemplates,
    next: { 0: '5-4', 4: '5-2' },
  },
  '5-3': {
    script: '../../共通/scripts/write-prep-templates.mjs', name: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.tmpFile('この実行で書いたファイル.json'), '--yes'],
    read: readTemplates,
    next: { 0: '5-4' },
  },
  '5-6': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs install-e2e-and-deps',
    args: (c) => [TABLE, 'install-e2e-and-deps', c.file('依存と e2e の入れ方.json', '5-4'), c.e2e, c.nodeDir],
    next: { 0: '5-7' },
  },
  '5-10': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--redraft', c.file('準備情報.json', '5-9'), c.e2e],
    read: (c, r, j) => {
      // 形に合わないときの欄ごとの行は、step 5-11 が「準備の確かめの違反」にする
      if (r.status === 1) { c.set('準備の確かめの違反', lines(r.stdout)); return; }
      if (!j) return;
      mergeObject(c, j);
      if (Array.isArray(j.warnings) && j.warnings.length) c.append('手順書で進められなかった点', j.warnings);
    },
    next: { 0: '5-12', 1: '5-11' },
  },
  '5-12': {
    script: '../../共通/scripts/shared/書き出す.mjs',
    args: (c) => [...decisionArgs(c), ...migration(c)],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '5-16', 4: '5-14', 6: '5-13' },
  },
  '5-15': {
    script: '../../共通/scripts/shared/書き出す.mjs',
    args: (c) => [...decisionArgs(c), 'yes:=1', ...migration(c)],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '5-16' },
  },
  '5-16': {
    script: '../../共通/scripts/shared/順に動かす.mjs', name: '順に動かす.mjs check-prep-passwords',
    args: (c) => ['check-prep-passwords', c.e2e],
    read: (c, r) => { if (r.status === 1) c.set('準備の確かめの違反', lines(r.stdout)); },
    next: { 0: '5-18', 1: '5-17' },
  },
  '5-18': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-e2e-doctor',
    args: (c) => [TABLE, 'run-e2e-doctor', c.e2e],
    read: (c, r, j) => { if (j) { c.set('ブラウザの入れ方', j['ブラウザの入れ方']); c.set('doctor の終了コード', j['doctor の終了コード']); } },
    next: { 0: '5-23', 5: '5-19' },
  },
  '5-20': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-e2e-doctor',
    args: (c) => {
      const where = readJson(c.file('ブラウザの置き場.json', '5-19')).置き場;
      return [TABLE, 'run-e2e-doctor', c.e2e, ...(where === '示さない' ? [] : ['--browsers-path', where])];
    },
    read: (c, r, j) => { if (j) { c.set('ブラウザの入れ方', j['ブラウザの入れ方']); c.set('doctor の終了コード', j['doctor の終了コード']); } },
    next: { 0: '5-23', 5: '5-21' },
  },
  '5-22': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-e2e-doctor',
    args: (c) => [TABLE, 'run-e2e-doctor', c.e2e, '--install'],
    read: (c, r, j) => { if (j) c.set('doctor の終了コード', j['doctor の終了コード']); },
    next: { 0: '5-23' },
  },
  '5-23': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-login-setup',
    args: (c) => [TABLE, 'run-login-setup', c.e2e, ...c.browsersPath],
    read: (c, r, j) => {
      if (!j) return;
      c.set('setup の終了コード', j['setup の終了コード']);
      if (j['実行の方法の確認の結果'] !== null && j['実行の方法の確認の結果'] !== undefined) c.set('実行の方法の確認の結果', j['実行の方法の確認の結果']);
    },
    next: { 0: '5-24', 5: '5-27' },
  },
  '5-25': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-other-config-trial',
    args: (c) => [TABLE, 'run-other-config-trial', c.e2e, c.file('実行の方法の確認の決定.json', '5-24'), ...c.browsersPath],
    read: (c, r) => { const j = tryJson(firstLine(r.stdout)); if (j) c.set('実行の方法の確認の結果', j['実行の方法の確認の結果']); },
    next: { 0: '5-26' },
  },
  '5-27': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-prep-check-and-mask-reports',
    args: (c) => [TABLE, 'run-prep-check-and-mask-reports', c.e2e, '--copy-counts', ...c.browsersPath],
    read: (c, r) => {
      const j = tryJson(firstLine(r.stdout));
      if (j) c.set('prep:check の終了コード', j['prep:check の終了コード']);
      const all = String(r.stdout).split('\n');
      const at = all.findIndex((l) => l.startsWith('伏せて読んだ setup と prep:check の報告:'));
      if (at >= 0) c.set('伏せて読んだ setup と prep:check の報告', all.slice(at + 1).join('\n') || 'なし');
    },
    next: { 0: '5-28' },
  },
  '5-34': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--checked', c.file('準備情報.json', '5-33'), c.e2e],
    read: (c, r, j) => {
      if (!j) return;
      if (Array.isArray(j['警告']) && j['警告'].length) c.append('手順書で進められなかった点', j['警告']);
      for (const x of j[RESULTS] ?? []) c.merge(x.パス, x.結果, x.この実行で書いた === true);
      if (r.status === 1) c.set('準備情報の形の違反', j['準備情報の形の違反'] ?? []);
      if (r.status === 6) c.set('準備の確かめの違反', j['準備の確かめの違反'] ?? []);
    },
    next: { 0: '6-1', 1: '5-35', 6: '5-36' },
  },
  '6-1': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-prep-checks',
    args: (c) => [TABLE, 'run-prep-checks', c.e2e],
    read: (c, r, j) => { if (j) c.set('準備の検査のコマンドの終了コード', j); },
    next: { 0: '6-2', 5: '6-2' },
  },
};

// 「書く先の比べた結果」で「この実行で書いた」の印を持つパスに --written を付ける
function writtenFlags(c, keys, absolute) {
  const done = c.writtenKeys();
  return keys.filter((k) => done.includes(k)).flatMap((k) => ['--written', absolute ? c.absOf(k) : k]);
}

// ---- 中止の文 ----

if (直接か(import.meta.url)) {
  process.exitCode = runFlow(process.argv.slice(2), { STEPS, makeCtx, s, overwriteLines, 形: shapeOf('手順の進め方の値') });
}
