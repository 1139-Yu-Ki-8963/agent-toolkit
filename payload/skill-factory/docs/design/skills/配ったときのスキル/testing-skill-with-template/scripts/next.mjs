#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、assets/手順の進め方/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる)。テスト計画書のパスの先頭の「~」は、ホームのフォルダにしてスクリプトに渡す。テストのときだけ、環境変数 TESTING_SKILL_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json(step 5-4、6-4、6-10、6-14 の標準出力の欄「書く一覧」を値「書く一覧」にする)、<一時フォルダのパス>/値を比べたケースの合否.json(step 6-1 の標準出力)、<一時フォルダのパス>/判定の結果.json(step 6-7 と 6-13 の標準出力)、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値が足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expandHome } from './read-test-plan.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.TESTING_SKILL_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '手順の進め方の値.json';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 19 個なので、その 3 倍を超えたら、行き先が輪になっていると見て止める
const MAX_STEPS = 57;

// 値が足りないときに、終了コード 2 で止めるための誤り
class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const lines = (s) => String(s ?? '').split('\n').filter((l) => l !== '');
const firstLine = (s) => lines(s)[0] ?? '出力なし';

function makeCtx(tmp, values) {
  const ctx = {
    tmp,
    values,
    need(name) {
      const v = values[name];
      if (v === undefined || v === null || v === '') throw needValue(name);
      return v;
    },
    file(name) { return path.join(tmp, name); },
    changed: {},
    display: [],
    set(name, v) {
      if (v === null || v === '') delete values[name]; else values[name] = v;
      ctx.changed[name] = v === '' ? null : v;
    },
    show(text) { ctx.display.push(...String(text ?? '').replace(/\n$/, '').split('\n')); },
  };
  return ctx;
}

const s = (name) => path.join(skillDir(), 'scripts', name);

// ---- step の定義(assets/手順の進め方/流れ.md の 19 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力と終了コードから値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

const runDir = (c) => c.need('実行日時のフォルダのパス');
// 「~」で始まるパスは、シェルを通さずにスクリプトへ渡すので、ここでホームのフォルダにする
const plan = (c) => expandHome(c.need('テスト計画書のパス'));
const answer = (c, n) => path.join(runDir(c), `判定者の返り値-${n}.json`);
// 標準出力を、一時フォルダのファイルに書く
const saveStdout = (name) => (c, r) => fs.writeFileSync(c.file(name), r.stdout);
// 書く一覧は、SKILL.md の step 5-5、6-5、6-11、6-15 で、実行者がファイルを書くツールで書く、書くパスと一時フォルダの中のパスの組の一覧
const writeList = (c, r) => c.set('書く一覧', JSON.parse(r.stdout)['書く一覧']);
// --set で JSON として受け取った値は、スクリプトへ JSON の文字列で渡す
const asText = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

export const STEPS = {
  '2-4': { script: 'read-test-plan.mjs', args: (c) => [plan(c), c.need('流すシナリオの番号の一覧'), c.tmp], next: { 0: '3-1' } },
  '3-1': {
    script: 'make-run-list.mjs',
    args: (c) => [c.tmp, c.need('出力先のフォルダ')],
    read: (c, r) => c.set('実行日時のフォルダのパス', r.stdout.trim()),
    next: { 0: '3-2' },
  },
  '3-2': { script: 'place-preconditions.mjs', args: (c) => [c.tmp], next: { 0: '3-3' } },
  '3-4': { script: 'copy-skill.mjs', args: (c) => [c.tmp], next: { 0: '4-1' } },
  '4-2': { script: 'record-script-results.mjs', args: (c) => [c.tmp, asText(c.need('スクリプトの終了コード'))], next: { 0: '5-1', 3: '6-1' } },
  '5-1': { script: 'make-prompts.mjs', args: (c) => ['runner', c.tmp], next: { 0: '5-2', 3: '6-1' } },
  '5-4': { script: 'record-run.mjs', args: (c) => [c.tmp, c.need('いま処理している実行')], read: writeList, next: { 0: '5-5', 3: '5-5' } },
  '5-6': { script: 'check-written-files.mjs', args: (c) => [c.file('書く一覧.json'), '5-6'], next: { 0: '5-2', 3: '6-1' } },
  '6-1': { script: 'compare-expected-values.mjs', args: (c) => [plan(c), runDir(c)], read: saveStdout('値を比べたケースの合否.json'), next: { 0: '6-2' } },
  '6-2': { script: 'make-prompts.mjs', args: (c) => ['judge', c.tmp], next: { 0: '6-3', 3: '6-4' } },
  '6-4': { script: 'save-answers.mjs', args: (c) => [c.tmp, '1', '2'], read: writeList, next: { 0: '6-5' } },
  '6-6': { script: 'check-written-files.mjs', args: (c) => [c.file('書く一覧.json'), '6-6'], next: { 0: '6-7' } },
  '6-7': { script: 'check-judgments.mjs', args: (c) => [plan(c), runDir(c), answer(c, 1), answer(c, 2)], read: saveStdout('判定の結果.json'), next: { 0: '6-14', 3: '6-8' } },
  '6-8': { script: 'make-prompts.mjs', args: (c) => ['third', c.tmp], next: { 0: '6-9' } },
  '6-10': { script: 'save-answers.mjs', args: (c) => [c.tmp, '3'], read: writeList, next: { 0: '6-11' } },
  '6-12': { script: 'check-written-files.mjs', args: (c) => [c.file('書く一覧.json'), '6-12'], next: { 0: '6-13' } },
  '6-13': { script: 'check-judgments.mjs', args: (c) => [plan(c), runDir(c), answer(c, 1), answer(c, 2), answer(c, 3)], read: saveStdout('判定の結果.json'), next: { 0: '6-14' } },
  '6-14': { script: 'write-judgment-record.mjs', args: (c) => [c.tmp], read: writeList, next: { 0: '6-15' } },
  '6-16': { script: 'check-written-files.mjs', args: (c) => [c.file('書く一覧.json'), '6-16'], next: { 0: '6-17' } },
};

// ---- 中止の文 ----

function stopText(step, r, name) {
  const reason = lines(r.stderr).find((l) => l.startsWith('理由: '));
  const todo = lines(r.stderr).find((l) => l.startsWith('ユーザーが次にすること: '));
  if (reason && todo) return [reason, todo];
  return [
    `理由: step ${step} の ${name} が終了コード ${r.status} で終わった(${firstLine(r.stderr === '' ? r.stdout : r.stderr)})。`,
    `ユーザーが次にすること: ${name} の標準エラーを確かめてから、もう一度実行する。`,
  ];
}

// ---- 呼び出し ----

const quote = (a) => (/^[\w./=-]+$/u.test(a) ? a : `"${a}"`);

function main(argv) {
  const out = { '次の step': null, 値: {}, 実行したコマンド: [], 表示: [] };
  const usage = 'node "<SKILL.md があるフォルダ>/scripts/next.mjs" "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]... の形で実行し直す。';
  const fail2 = (msgs) => { process.stderr.write(msgs.join('\n') + '\n'); return 2; };
  const pos = [];
  const sets = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--set') {
      const kv = argv[++i];
      const at = kv === undefined ? -1 : kv.indexOf('=');
      if (at <= 0) return fail2([`呼び出しの誤り: --set のあとが「<値の名前>=<値>」の形でない(${kv ?? 'なし'})。`, `渡し方: ${usage}`]);
      const name = kv.slice(0, at);
      let v = kv.slice(at + 1);
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2(['呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。', `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, '渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。']);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 2-3 で作った一時フォルダのパスを渡す。']);

  const valuesFile = path.join(tmp, VALUES_FILE);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    try { values = readJson(valuesFile); } catch { return fail2([`読めないファイル: ${valuesFile}。`, `渡し方: ${valuesFile} を JSON の形に直すか消してから、--set で値を渡し直す。`]); }
  }
  const ctx = makeCtx(tmp, values);
  for (const [k, v] of sets) ctx.set(k, v);
  const save = () => fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n');
  const finish = (code, err) => {
    save();
    out.値 = ctx.changed;
    out.表示 = ctx.display;
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    if (err) process.stderr.write(err.join('\n') + '\n');
    return code;
  };

  let step = start;
  // 決めていない誤り(スクリプトの出力の形が違うときなど)も、中止の 2 行で止める
  const unexpected = (e) => {
    out['次の step'] = '中止';
    return finish(1, [`理由: step ${step} の値かファイルを読めない(${String(e?.message ?? e).split('\n')[0]})。`, `ユーザーが次にすること: ${tmp} の、step ${step} が読む値を確かめてから、もう一度実行する。`]);
  };
  for (let n = 0; n < MAX_STEPS; n++) {
    const def = STEPS[step];
    let args;
    try {
      args = [s(def.script), ...def.args(ctx)];
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
    }
    const name = def.script;
    const cwd = process.cwd();
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', cwd, maxBuffer: 64 * 1024 * 1024 });
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, フォルダ: cwd, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    const next = def.next[status];
    if (!next) {
      out['次の step'] = '中止';
      return finish(1, stopText(step, res, name));
    }
    // 値は、行き先が決まったときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
    try {
      if (def.read) def.read(ctx, res);
    } catch (e) {
      return unexpected(e);
    }
    if (!STEPS[next]) {
      out['次の step'] = next;
      return finish(0);
    }
    step = next;
  }
  out['次の step'] = step;
  return finish(1, [`理由: 手順の進め方のスクリプトが 1 回の呼び出しで ${MAX_STEPS} 個の step を実行しても、SKILL.md の step に止まらなかった(最後の step ${step})。`, 'ユーザーが次にすること: 標準出力の「実行したコマンド」の繰り返しを確かめてから、もう一度実行する。']);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
