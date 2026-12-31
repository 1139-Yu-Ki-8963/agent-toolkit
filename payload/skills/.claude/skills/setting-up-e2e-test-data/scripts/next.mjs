#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、assets/手順の進め方/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む)。テストのときだけ、環境変数 SETTING_UP_E2E_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、一時フォルダの決める手順の結果の JSON(調べた結果.json、準備情報.json、追加する利用者とデータの決定.json)、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json(step 9-5 で一時フォルダを消したあとは書かない)、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値かファイルが足りない。標準エラーに、足りない値の名前と渡し方)
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { tryUnknown } from '../../共通/scripts/e2e-layout.mjs';
import { fileURLToPath } from 'node:url';
import { RESULTS, Missing, needValue, readJson, tryJson, lines, firstLine, compareLines, mergeObject, baseCtx, runFlow } from '../../共通/scripts/e2e-setup-common.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// e2eを動かす.mjs は 共通/ に置けるので、このスキルの表のパスを渡す
const TABLE = path.join(HERE, '決まり/e2eを動かす.json');
const skillDir = () => process.env.SETTING_UP_E2E_SKILL_DIR || path.resolve(HERE, '..');

// 合否は 決まり/まとめ.sql/next.sql が決める。大きすぎて無限大になった数は、null と取り違えないように字にして渡す
function decide(材料) {
  const 中身 = JSON.parse(JSON.stringify(材料, (_, x) => (x === Infinity || x === -Infinity ? String(x) : x)));
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/next.sql'), inputs: { 材料: { 中身 } } });
  if (p) throw new Missing([p.理由]);
  return 出す物;
}

// 値を読む部品。どのスキルも使うものは e2e-setup-common.mjs の baseCtx が持ち、このスキルだけが使うものを追加する
function makeCtx(tmp, values) {
  const ctx = baseCtx(tmp, values, '5-1', '準備情報.json');
  const { tmpFile } = ctx;
  let survey;
  const readSurvey = () => {
    if (survey === undefined) survey = fs.existsSync(tmpFile('調べた結果.json')) ? readJson(tmpFile('調べた結果.json')) : null;
    return survey;
  };
  const fromValuesOrSurvey = (name) => values[name] ?? readSurvey()?.[name];
  // スプレッド構文は getter をその場で実行するので、定義のまま移す
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    get stage() {
      const v = fromValuesOrSurvey('工程');
      if (!v) throw needValue('工程');
      return v;
    },
    get casesAbs() {
      const v = fromValuesOrSurvey('元の JSON の絶対パス');
      if (!v || v === 'なし') throw needValue('元の JSON の絶対パス');
      return v;
    },
    get addUserNames() {
      let v = values['追加する利用者の一覧'];
      if (v === undefined) {
        const p = tmpFile('追加する利用者とデータの決定.json');
        if (!fs.existsSync(p)) throw needValue('追加する利用者の一覧');
        v = readJson(p);
      }
      if (v && !Array.isArray(v) && typeof v === 'object') v = v['追加する利用者'] ?? [];
      // 1 つの文字列で渡された利用者の名前を、空白と読点とカンマで区切って配列にするため
      if (typeof v === 'string') v = v.split(/[\s、,]+/).filter(Boolean);
      const names = Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x?.名前)) : null;
      return decide({ 段: '追加', 一覧: names }).残す.map((i) => names[i]);
    },
  }));
  return ctx;
}

const s = (name) => path.join(skillDir(), 'scripts', name);
// 上書きを聞く step の前に見せる行を、スクリプトの出力から集める
const overwriteLines = (stdout, json) => {
  const out = lines(stdout).filter((l) => /^(上書き|上書きするファイル|上書きするパス): /.test(l));
  if (json && Array.isArray(json['上書きするファイル'])) for (const p of json['上書きするファイル']) out.push(`上書きするファイル: ${p}`);
  if (json && Array.isArray(json['工程が決まらない試しのファイル'])) for (const p of json['工程が決まらない試しのファイル']) out.push(`案内: ${p}: ${tryUnknown()}`);
  return out;
};
// read-masked.mjs の出力から、行の番号と見出しと「伏せた行:」の行を外して、元の字に戻す
const unmask = (text) => lines(text).map((l) => /^\s*\d+\t(.*)$/.exec(l)?.[1]).filter((l) => l !== undefined).join('\n');
const findTrace = (o) => {
  // 値の中から、trace.md で終わるパスを見分けるため
  if (typeof o === 'string') return /trace\.md$/.test(o) ? o : null;
  if (o && typeof o === 'object') for (const x of Object.values(o)) { const t = findTrace(x); if (t) return t; }
  return null;
};
const placeFile = (ctx) => path.join(ctx.e2e, 'cases', ctx.stage, 'テストケースの場所.json');

// ---- step の定義(assets/手順の進め方/流れ.md の 29 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

export const STEPS = {
  '2-4': {
    script: '../../共通/scripts/shared/確かめる.mjs',
    args: (c) => [path.join(skillDir(), 'references', 'まとめ.sql/仕組みがある.sql'), `リポジトリ:=${c.app}`],
    next: { 0: '2-5', 127: '2-8' },
    // 中止の 2 行は、出力の JSON の欄「知らせ」にある(呼び出しの誤りは標準エラー)
    stopText: (c, r) => tryJson(r.stdout)?.['知らせ'] ?? lines(r.stderr),
  },
  '3-3': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs prepare-e2e-workspace',
    args: (c) => [TABLE, 'prepare-e2e-workspace', '--write', c.app, c.stage],
    read: (c, r, j) => { for (const x of j?.[RESULTS] ?? []) c.merge(x.パス, x.結果, x.この実行で書いた === true); },
    next: { 0: '4-1' },
  },
  '4-2': {
    script: 'test-data.mjs',
    args: (c) => ['place', '--ask', c.casesAbs, c.e2e],
    read: (c, r) => {
      const p = lines(r.stdout).filter((l) => l.startsWith('提案: '));
      c.set('形に合わない前提条件の行', p.length ? p : 'なし');
      compareLines(c, r.stdout);
    },
    next: { 0: '5-1', 4: '4-3' },
  },
  '4-4': {
    script: 'test-data.mjs',
    args: (c) => ['place', c.casesAbs, c.e2e],
    read: (c) => c.merge(placeFile(c), 'この実行で書いた'),
    next: { 0: '5-1' },
  },
  '5-5': {
    script: '../../共通/scripts/shared/書き出す.mjs', name: '書き出す.mjs 決まり/まとめ.sql/check-users-env.sql',
    args: (c) => ['決まり/まとめ.sql/check-users-env.sql', '--事実', '../../共通/scripts/環境の応答.mjs', '見る:=すべて', `e2e:=${c.e2e}`, `下書き=${c.file('準備情報.json', '5-1')}`, `元:=${c.casesAbs}`],
    read: (c, r, j) => {
      if (!j) return;
      c.set('利用者の確かめの結果', j.users);
      if (j.running) c.append('手で立てた結果', [{ '応答を確かめた URL': j.running.url, 終了コード: j.running.exitCode }]);
    },
    next: { 0: '5-6', 5: '5-8' },
  },
  '5-13': { script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs route-preparation-env', args: (c) => [TABLE, 'route-preparation-env', 'stop', c.file('準備情報.json', '5-1'), c.e2e], next: { 0: '5-14', 5: '5-15' } },
  '5-18': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--write', ...writtenFlags(c, ['info/準備情報.json', 'reports/準備情報.html'], true), c.file('準備情報.json', '5-1'), c.e2e],
    read: (c, r, j) => { if (j) for (const x of j.results ?? []) c.merge(x.path, x.state); else compareLines(c, r.stdout); },
    next: { 0: '6-1', 4: '5-19' },
  },
  '5-20': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--write', '--overwrite', c.file('準備情報.json', '5-1'), c.e2e],
    read: (c, r, j) => { for (const x of j?.results ?? []) c.merge(x.path, x.state); },
    next: { 0: '6-1' },
  },
  '6-5': {
    script: '../../共通/scripts/shared/書き出す.mjs',
    args: (c) => ['決まり/まとめ.sql/write-test-data-plan.sql', '--確かめ', '下書き=../references/テストデータの計画.schema.json:../../共通/references/まとめ.sql/準備の3つのJSON.sql', `下書き=${c.file('テストデータの計画の下書き.json', '6-4')}`, `フォルダ:=${c.e2e}`, `工程:=${c.stage}`, `控え:=${c.tmpFile('この実行で書いたファイル.json')}`],
    read: (c, r) => compareLines(c, r.stdout),
    next: { 0: '7-1', 4: '6-6' },
  },
  '6-7': {
    script: '../../共通/scripts/shared/書き出す.mjs',
    args: (c) => ['決まり/まとめ.sql/write-test-data-plan.sql', '--確かめ', '下書き=../references/テストデータの計画.schema.json:../../共通/references/まとめ.sql/準備の3つのJSON.sql', `下書き=${c.file('テストデータの計画の下書き.json', '6-4')}`, `フォルダ:=${c.e2e}`, `工程:=${c.stage}`, `控え:=${c.tmpFile('この実行で書いたファイル.json')}`, 'yes:=1'],
    read: (c, r) => compareLines(c, r.stdout),
    next: { 0: '7-1' },
  },
  '7-1': {
    script: '../../共通/scripts/write-prep-templates.mjs', name: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.stage, c.tmpFile('この実行で書いたファイル.json')],
    read: (c, r, j) => { if (j) { c.set('雛形から書いた準備のファイルの結果', j); mergeObject(c, j); } else compareLines(c, r.stdout); },
    next: { 0: '7-4', 4: '7-2' },
  },
  '7-3': {
    script: '../../共通/scripts/write-prep-templates.mjs', name: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.stage, c.tmpFile('この実行で書いたファイル.json'), '--yes'],
    read: (c, r, j) => { if (j) { c.set('雛形から書いた準備のファイルの結果', j); mergeObject(c, j); } else compareLines(c, r.stdout); },
    next: { 0: '7-4' },
  },
  '7-7': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--redraft', c.file('準備情報.json', '7-6'), c.e2e],
    read: (c, r, j) => {
      // 形に合わないときの欄ごとの行は、step 7-8 が「準備の確かめの違反」にする
      if (r.status === 1) { c.set('準備の確かめの違反', lines(r.stdout)); return; }
      if (!j) return;
      mergeObject(c, j);
      if (Array.isArray(j.warnings) && j.warnings.length) c.append('手順書で進められなかった点', j.warnings);
    },
    next: { 0: '7-9', 1: '7-8' },
  },
  '7-9': {
    script: '../../共通/scripts/shared/書き出す.mjs',
    args: (c) => ['決まり/まとめ.sql/write-prep-decision-files.sql', `決定=${c.file('準備のファイルの決定.json', '7-5')}`, `フォルダ:=${c.e2e}`, `控え:=${c.tmpFile('この実行で書いたファイル.json')}`],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '7-12', 4: '7-10' },
  },
  '7-11': {
    script: '../../共通/scripts/shared/書き出す.mjs',
    args: (c) => ['決まり/まとめ.sql/write-prep-decision-files.sql', `決定=${c.file('準備のファイルの決定.json', '7-5')}`, `フォルダ:=${c.e2e}`, `控え:=${c.tmpFile('この実行で書いたファイル.json')}`, 'yes:=1'],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '7-12' },
  },
  '7-12': {
    script: '../../共通/scripts/shared/順に動かす.mjs', name: '順に動かす.mjs check-generated-users',
    args: (c) => ['check-generated-users', c.e2e, ...c.addUserNames],
    read: (c, r, j) => {
      if (!j) return;
      const now = { ...(c.values['利用者の確かめの結果'] ?? {}) };
      if ('generatedFile' in j) now.generatedFile = j.generatedFile;
      if ('generated' in j) now.generated = j.generated;
      // problems は、generated.env の行だけを置き換える
      const keep = (Array.isArray(now.problems) ? now.problems : []).filter((p) => !String(p).includes('generated.env'));
      now.problems = [...keep, ...(Array.isArray(j.problems) ? j.problems : [])];
      c.set('利用者の確かめの結果', now);
    },
    next: { 0: '7-14', 5: '7-13' },
  },
  '7-14': {
    script: '../../共通/scripts/shared/順に動かす.mjs', name: '順に動かす.mjs check-prep-passwords',
    args: (c) => ['check-prep-passwords', c.e2e],
    read: (c, r) => { if (r.status === 1) c.set('準備の確かめの違反', lines(r.stdout)); },
    next: { 0: '7-16', 1: '7-15' },
  },
  '7-16': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-e2e-doctor',
    args: (c) => [TABLE, 'run-e2e-doctor', c.e2e],
    read: (c, r, j) => { if (j) { c.set('ブラウザの入れ方', j['ブラウザの入れ方']); c.set('doctor の終了コード', j['doctor の終了コード']); } },
    next: { 0: '7-18', 5: '7-17' },
  },
  '7-18': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-login-setup',
    args: (c) => [TABLE, 'run-login-setup', c.e2e, ...c.browsersPath],
    read: (c, r, j) => { if (j) c.set('setup の終了コード', j['setup の終了コード']); },
    next: { 0: '7-19', 5: '7-19' },
  },
  '7-19': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-prep-check-and-mask-reports',
    args: (c) => [TABLE, 'run-prep-check-and-mask-reports', c.e2e, '--stage', c.stage, ...c.browsersPath],
    read: (c, r) => {
      const j = tryJson(firstLine(r.stdout));
      if (j) c.set('prep:check の終了コード', j['prep:check の終了コード']);
      const all = String(r.stdout).split('\n');
      const at = all.findIndex((l) => l.startsWith('伏せて読んだ setup と prep:check の報告:'));
      if (at >= 0) c.set('伏せて読んだ setup と prep:check の報告', all.slice(at + 1).join('\n'));
    },
    next: { 0: '7-20' },
  },
  '7-26': {
    script: '../../共通/scripts/build-preparation-info.mjs', name: 'build-preparation-info.mjs',
    args: (c) => ['--checked', c.file('準備情報.json', '7-25'), c.e2e, c.stage, c.casesAbs, ...(c.values['戻った元'] === '8-6' ? ['--after-try-fix'] : [])],
    read: (c, r, j) => {
      if (!j) return;
      if (Array.isArray(j['警告']) && j['警告'].length) c.append('手順書で進められなかった点', j['警告']);
      for (const x of j[RESULTS] ?? []) c.merge(x.パス, x.結果, x.この実行で書いた === true);
      if (r.status === 1) c.set('準備情報の形の違反', j['準備情報の形の違反'] ?? []);
      if (r.status === 6) c.set('準備の確かめの違反', j['準備の確かめの違反'] ?? []);
    },
    next: { 0: '8-1', 5: '8-2', 1: '7-27', 6: '7-28' },
  },
  '8-2': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-try-tests',
    args: (c) => [TABLE, 'run-try-tests', c.e2e, c.stage, ...(c.values['戻った元'] === '8-6' ? ['--last-failed'] : ['--from', c.file('行ごとの種類と扱いの決定.json', '8-1')])],
    read: (c, r) => {
      const text = unmask(r.stdout);
      const j = tryJson(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      const results = Array.isArray(j?.run?.results) ? j.run.results : [];
      c.set('試しの実行の結果', {
        試し: results.map((x) => ({ 題名: Array.isArray(x.titlePath) ? x.titlePath.join(' ') : x.title ?? '', 合否: x.status ?? '', 'trace.md': findTrace(x) })),
        '伏せた report.json': r.stdout,
      });
      // step 8-6 から戻ったときの --last-failed は 1 回だけ使うので、使ったあとに外す
      if (c.values['戻った元'] === '8-6' && r.status === 0) c.set('戻った元', null);
    },
    next: { 0: '8-3' },
  },
  '8-4': {
    script: '../../共通/scripts/read-masked.mjs', name: 'read-masked.mjs',
    args: (c) => ['--secrets', c.e2e, c.need('いま処理している落ちた試しの trace.md のパス')],
    read: (c, r) => { if (r.status === 0) c.set('伏せて読んだ落ちた試しの trace.md', r.stdout); },
    next: { 0: '8-5' },
  },
  '8-7': {
    script: 'test-data.mjs',
    args: (c) => ['finish-try', c.e2e, c.stage, ...c.writtenKeys().filter((k) => k.startsWith('work/.e2e/try-files/')).flatMap((k) => ['--written', k])],
    read: (c, r, j) => {
      if (!j) return;
      for (const x of j['比べた結果'] ?? []) c.merge(x.パス, x.結果);
      for (const p of j['書いた'] ?? []) c.merge(p, 'この実行で書いた');
      if (r.status === 4) c.set('上書きするファイルの一覧', j['上書きするファイル'] ?? []);
    },
    next: { 0: '8-10', 4: '8-8' },
  },
  '8-9': {
    script: 'test-data.mjs',
    args: (c) => ['finish-try', c.e2e, c.stage, '--write'],
    read: (c, r, j) => {
      if (!j) return;
      for (const x of j['比べた結果'] ?? []) c.merge(x.パス, x.結果);
      for (const p of j['書いた'] ?? []) c.merge(p, 'この実行で書いた');
    },
    next: { 0: '8-10' },
  },
  '8-14': {
    script: 'test-data.mjs',
    args: (c) => ['matching', c.e2e, c.stage, c.file('突き合わせの決定.json', '8-13'), c.casesAbs, ...(c.writtenKeys().includes(`cases/${c.stage}/突き合わせ.json`) ? ['--written'] : [])],
    read: (c, r, j) => {
      if (!j) return;
      const rel = j['パス'] ?? `cases/${c.stage}/突き合わせ.json`;
      if (decide({ 段: '比べた結果', 値: j['比べた結果'] ?? null }).記録) c.merge(rel, j['比べた結果'], j['書いた'] === true);
      if (typeof j['中身'] === 'string') c.set('突き合わせの中身', j['中身']);
    },
    next: { 0: '9-1', 4: '8-15' },
  },
  '8-16': {
    script: 'test-data.mjs',
    args: (c) => ['matching', c.e2e, c.stage, c.file('突き合わせの決定.json', '8-13'), c.casesAbs, '--yes'],
    read: (c, r, j) => {
      const rel = j?.['パス'] ?? `cases/${c.stage}/突き合わせ.json`;
      c.merge(rel, j?.['比べた結果'], true);
      if (typeof j?.['中身'] === 'string') c.set('突き合わせの中身', j['中身']);
    },
    next: { 0: '9-1' },
  },
  '9-1': {
    script: '../../共通/scripts/shared/e2eを動かす.mjs', name: 'e2eを動かす.mjs run-prep-checks',
    args: (c) => [TABLE, 'run-prep-checks', c.e2e, c.stage, c.casesAbs],
    read: (c, r, j) => { if (j) c.set('準備の検査のコマンドの終了コード', j); },
    next: { 0: '9-2', 5: '9-2' },
  },
  '9-5': {
    script: null,
    command: (c) => ['-e', "require('fs').rmSync(process.argv[1],{recursive:true,force:true})", c.tmp],
    removesTmp: true,
    next: { 0: '10-1' },
    stopText: (c) => [`理由: ${c.tmp} を消せない。`, `ユーザーが次にすること: ${c.tmp} を自分で消してから、もう一度実行する。`],
  },
};

// 「書く先の比べた結果」で「この実行で書いた」の印を持つパスに --written を付ける
function writtenFlags(c, keys, absolute) {
  const done = c.writtenKeys();
  return keys.filter((k) => done.includes(k)).flatMap((k) => ['--written', absolute ? c.absOf(k) : k]);
}

// ---- 中止の文 ----

if (直接か(import.meta.url)) {
  process.exitCode = runFlow(process.argv.slice(2), { STEPS, makeCtx, s, overwriteLines });
}
