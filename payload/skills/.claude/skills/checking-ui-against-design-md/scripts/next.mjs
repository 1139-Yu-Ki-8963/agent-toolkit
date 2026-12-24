#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、`assets/手順の進め方/流れ.md` の step を、渡された番号の step から順に実行し、`SKILL.md` にある step で止まる
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる)。テストのときだけ、環境変数 CHECKING_UI_AGAINST_DESIGN_MD_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/確定した入力.json(step 2-4 が書く)、<一時フォルダのパス>/画面のファイルと当てる節の組.json(step 5-2 が書く)、<一時フォルダのパス>/手順の進め方の値.json、<一時フォルダのパス>/照合/ の返り値のファイルの一覧、<一時フォルダのパス>/CSSの変数.json(置く先の CSS のファイル)、各 step のスクリプトの出力、references/ の形のファイル(確定した入力.schema.json、画面のファイルと当てる節の組.schema.json、手順の進め方の値.schema.json、CSSの変数.schema.json)
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値が足りない、--set の値の名前か値が、手順の進め方の値の形に合わない。標準エラーに、足りない値の名前と渡し方)
// 流れ.md の step は、スクリプトを実行して終了コードで次へ進むだけの step とする。SKILL.md にある step のほかに、中止でも止まる。止まったときに、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { StopError, joinProblems, readShaped, reportStop, shapeProblems, writeShaped } from './json-files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.CHECKING_UI_AGAINST_DESIGN_MD_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '手順の進め方の値.json';
const INPUT_FILE = '確定した入力.json';
const PAIRS_FILE = '画面のファイルと当てる節の組.json';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 14 個なので、その 3 倍を超えたら、行き先が輪になっていると見て止める
const MAX_STEPS = 42;

// 値が足りないときに、終了コード 2 で止めるための誤り
class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
const needValue = (name, how) => new Missing([`足りない値: ${name}。渡し方: ${how}`]);

const tryJson = (text) => {
  const t = String(text ?? '').trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch { return null; }
};
const lines = (s) => String(s ?? '').split('\n').filter((l) => l !== '');
const firstLine = (s) => lines(s)[0] ?? '出力なし';
// このスキルのスクリプトは、標準出力の最後の行に要約の JSON を出す
const lastJson = (s) => tryJson(lines(s).at(-1));

function makeCtx(tmp, values) {
  // 確定した入力は、1 回の呼び出しの間に変わらないので、読むのと形の確かめを 1 回だけ行う
  let inputs = null;
  const ctx = {
    tmp,
    values,
    // 確定した入力の値は、step 2-4 が書いた 確定した入力.json から読む。--set で渡した同じ名前の値があるときは、その値を使う
    input(name) {
      if (values[name] !== undefined && values[name] !== null && values[name] !== '') return values[name];
      const file = path.join(tmp, INPUT_FILE);
      if (!fs.existsSync(file)) throw needValue(name, `step 2-4 で ${file} を書くか、--set ${name}=<値> を付けて、もう一度実行する。`);
      inputs ??= readShaped(file, '確定した入力', 'step 2-4 の resolve-inputs.mjs');
      const v = inputs[name];
      if (v === undefined) throw needValue(name, `${file} に「${name}」を書くか、--set ${name}=<値> を付けて、もう一度実行する。`);
      return v;
    },
    need(name) {
      const v = values[name];
      if (v === undefined || v === null || v === '') throw needValue(name, `--set ${name}=<値> を付けて、もう一度実行する。`);
      return v;
    },
    // step 5-2 が書く、画面のファイルと当てる節の組の JSON の、画面のファイルのパスの一覧
    pairFiles() {
      const file = path.join(tmp, PAIRS_FILE);
      if (!fs.existsSync(file)) throw needValue('画面のファイルと当てる節の組', `step 5-2 で ${file} を書いてから、もう一度実行する。`);
      return readShaped(file, '画面のファイルと当てる節の組', 'step 5-2').map((p) => p.file);
    },
    // レビュアーの返り値のファイルは、step 6-2 の指示文が決めた <一時フォルダのパス>/照合/<束の番号>-<レビュアーの番号>.json
    returnFiles() {
      const dir = path.join(tmp, '照合');
      // 返り値のファイルを、束とレビュアーの番号の名前の順に渡すため、並べ替える。
      return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort().map((n) => path.join(dir, n)) : [];
    },
    recheck() { return ctx.input('調べ直しか') === '調べ直し'; },
    listJson() {
      return ctx.recheck() ? path.join(ctx.input('書く先のフォルダ'), '調べ直しの結果.json') : path.join(ctx.input('結果のフォルダ'), '指摘の一覧.json');
    },
    changed: {},
    display: [],
    set(name, v) {
      if (v === null || v === '') delete values[name]; else values[name] = v;
      ctx.changed[name] = v === '' ? null : v;
    },
    show(text) { ctx.display.push(...lines(text)); },
  };
  return ctx;
}

// check-findings.js の標準エラーの「<パス>.json: <理由>」の行から、形の崩れたレビュアーを取り出す(「理由: 」と「ユーザーが次にすること: 」の行は除く)
const brokenOf = (stderr) => lines(stderr).filter((l) => !l.startsWith('理由: ') && !l.startsWith('ユーザーが次にすること: ')).map((l) => l.match(/^(.+?\.json): (.*)$/)).filter(Boolean).map((m) => ({ ファイル: m[1], 理由: m[2] }));

const s = (name) => path.join(skillDir(), 'scripts', name);
const t = (c, name) => path.join(c.tmp, name);

// ---- step の定義(assets/手順の進め方/流れ.md の 14 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step か、(ctx, 結果, 最後の行の JSON) から次の step を返す関数(undefined は中止。中止の 2 行は、スクリプトの標準エラーから写す)

export const STEPS = {
  '3-1': {
    script: 'make-result-folder.mjs',
    args: (c) => [c.input('書く先のフォルダ'), c.input('結果のフォルダ')],
    next: { 0: '4-1' },
  },
  '5-1': {
    script: 'list-ui-files.js',
    args: (c) => {
      const range = c.input('調べる範囲');
      // 確定した入力.json は、調べ直しのときに、前の回に突き合わせた画面のファイルを列挙に足すために、いつも渡す
      return ['--root', c.input('プロジェクトのフォルダ'), ...(range === '変えたファイルだけ' ? ['--changed'] : ['--range', range]), '--inputs', t(c, INPUT_FILE)];
    },
    read: (c, r) => c.set('画面のファイルの一覧', lines(r.stdout)),
    // 列挙したファイルが 0 件のときは、list-ui-files.js が終了コード 1 と中止の 2 行を出す
    next: { 0: '5-2' },
  },
  '5-3': {
    script: 'search-violation-examples.js',
    args: (c) => ['--design', c.input('DESIGN.md のパス'), '--out', t(c, '下調べで当たった箇所.json'), ...c.pairFiles()],
    next: { 0: '5-4' },
  },
  '5-4': {
    script: 'list-css-vars.js',
    args: (c) => ['--root', c.input('プロジェクトのフォルダ'), '--out', t(c, 'CSSの変数.json')],
    read: (c) => c.set('置く先の CSS のファイル', readShaped(t(c, 'CSSの変数.json'), 'CSSの変数', 'step 5-4 の list-css-vars.js').insert_target || 'なし'),
    next: { 0: '5-5' },
  },
  '6-4': {
    script: 'check-findings.js',
    args: (c) => ['--root', c.input('プロジェクトのフォルダ'), '--css-vars', t(c, 'CSSの変数.json'), '--bundles', t(c, '照合の束の一覧.json'), ...c.returnFiles()],
    // 終了コード 1 と 5 の標準エラーの「<パス>: <理由>」の行のファイルを書いたレビュアーを、形の崩れたレビュアーにする
    read: (c, r) => c.set('形の崩れたレビュアー', r.status === 0 ? [] : brokenOf(r.stderr)),
    next: { 0: '6-7', 1: '6-5', 5: '6-5' },
  },
  '6-6': {
    script: 'check-findings.js',
    args: (c) => {
      const broken = c.need('形の崩れたレビュアー');
      // --retried を付けると、終了コード 1 のときに、check-findings.js が中止の 2 行を出す
      return ['--root', c.input('プロジェクトのフォルダ'), '--css-vars', t(c, 'CSSの変数.json'), '--bundles', t(c, '照合の束の一覧.json'), '--retried', ...broken.map((x) => x.ファイル)];
    },
    // 終了コード 5 は、定義のない CSS の変数を書く案だけで、step 6-7 の merge-findings.js が外す。終了コード 1 は、起動し直して直させるのを 2 回までとし、3 回目の外れで中止する(1 回目の起動し直しは、step 6-4 の外れのあと)
    next: (c, r) => {
      if (r.status === 0 || r.status === 5) return '6-7';
      if (r.status !== 1) return undefined;
      const n = (Number(c.values['起動し直した回数']) || 0) + 1;
      c.set('起動し直した回数', n);
      return n < 2 ? '6-5' : undefined;
    },
    read: (c, r) => c.set('形の崩れたレビュアー', r.status === 1 ? brokenOf(r.stderr) : []),
  },
  '6-7': {
    script: 'merge-findings.js',
    args: (c) => ['--design', c.input('DESIGN.md のパス'), '--root', c.input('プロジェクトのフォルダ'), '--css-vars', t(c, 'CSSの変数.json'), '--out', t(c, 'まとめた指摘.json'), '--dropped', t(c, '外した指摘.json'), '--scope', t(c, '部品の規則の対象.json'), '--out-of-scope', t(c, '対象の外の指摘.json'), '--undecided', t(c, '決まらなかった箇所.json'), ...c.returnFiles()],
    read: (c, r, j) => c.set('まとめた指摘', j ?? null),
    next: { 0: '7-1' },
  },
  '7-1': {
    script: 'compare-findings.mjs',
    args: (c) => [c.tmp],
    read: (c, r, j) => c.set('突き合わせた結果', j ?? null),
    next: { 0: '8-1' },
  },
  '8-1': {
    script: 'write-list-json.mjs',
    args: (c) => [c.tmp],
    read: (c) => c.set('一覧の JSON のパス', c.listJson()),
    next: { 0: '8-2' },
  },
  '8-2': {
    script: 'rank-options.js',
    args: (c) => {
      const measured = t(c, '測った値.json');
      const withMeasured = c.input('画面のパスの一覧').length > 0 && fs.existsSync(measured);
      return ['--findings', t(c, '一覧の指摘.json'), '--design', c.input('DESIGN.md のパス'), '--css-vars', t(c, 'CSSの変数.json'), ...(withMeasured ? ['--measured', measured] : []), '--out', t(c, '勧める案.json')];
    },
    next: { 0: '8-3' },
  },
  '8-3': {
    script: 'write-recommendations.mjs',
    args: (c) => [c.tmp],
    next: { 0: '8-4' },
  },
  '8-4': {
    script: 'write-list-files.mjs',
    args: (c) => [c.tmp],
    // 標準出力の「書いた: <パス>」の行のパス(HTML)を、調べ終わりの文が示す一覧のファイルにする
    read: (c, r) => {
      // write-list-files.mjs の標準出力の「書いた: <パス>」の行から、パスを読む。
      const wrote = lines(r.stdout).map((l) => l.match(/^書いた: (.+)$/)).filter(Boolean).map((m) => m[1]);
      if (wrote.length === 0) throw new Error('標準出力に「書いた: <パス>」の行がない');
      c.set('一覧のファイル', wrote.at(-1));
    },
    next: { 0: '8-5' },
  },
  '8-5': {
    script: 'check-written-files.mjs',
    args: (c) => [c.tmp],
    next: { 0: '8-6' },
  },
  '8-7': {
    script: 'decide-next.mjs',
    args: (c) => [c.tmp],
    read: (c, r, j) => { c.set('次に行うこと', j.次に行うこと); c.set('直した行の番号', j.直した行の番号); },
    // どの行き先も SKILL.md の step(指摘を直すスキルを呼ぶ、直した行だけを直す、一時フォルダを消して終える)なので、ここで止まる
    next: (c, r, j) => (r.status === 0 ? { 指摘を直す: '9-1', 直した行を直す: '9-7', 終える: '9-10' }[j?.次に行うこと] : undefined),
  },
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

// 空白や記号を持つ引数だけを引用符で囲み、そのまま写して実行できるコマンドを出すため見分ける。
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
      // 「1」や「true」のような答えの文まで数や真偽に変わらないように、[ か { で始まる値だけを JSON として読む
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2(['呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。', `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, '渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。']);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 2-2 で作った一時フォルダのパスを渡す。']);

  const valuesFile = path.join(tmp, VALUES_FILE);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    try { values = readShaped(valuesFile, '手順の進め方の値', '1 つ前の step から始める next.mjs'); } catch (e) { return fail2([`読めないファイル: ${valuesFile}(${e.reason ?? e.message})。`, `渡し方: ${valuesFile} を決めた形に直すか消してから、--set で値を渡し直す。`]); }
  }
  const ctx = makeCtx(tmp, values);
  for (const [k, v] of sets) ctx.set(k, v);
  // --set の名前の書き違いと、決めた形と違う値を、step を実行する前に見つける
  let badSets;
  try { badSets = shapeProblems('手順の進め方の値', values); } catch (e) { return fail2([`理由: ${e.reason ?? e.message}。`, `ユーザーが次にすること: ${e.next ?? usage}`]); }
  if (badSets.length > 0) return fail2([`呼び出しの誤り: --set で渡した値が、決めた形と違う(${joinProblems(badSets)})。`, `渡し方: 値の名前は、確定した入力.json の欄の名前か、手順の進め方の値.json の欄の名前とし、${usage}`]);
  const finish = (code, err) => {
    try { writeShaped(valuesFile, '手順の進め方の値', values, 'next.mjs'); } catch (e) {
      out['次の step'] = '中止';
      code = e.code ?? 2;
      err = [`理由: ${e.reason ?? e.message}。`, `ユーザーが次にすること: ${e.next ?? `${valuesFile} に書けるかを確かめてから、もう一度実行する。`}`];
    }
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
    return finish(1, [`理由: step ${step} の値かファイルを読めない(${String(e?.message ?? e).split('\n')[0]})。`, `ユーザーが次にすること: ${e instanceof StopError ? e.next : `${tmp} の、step ${step} が読む値を確かめてから、もう一度実行する。`}`]);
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
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    const json = lastJson(res.stdout);
    let next;
    try {
      next = typeof def.next === 'function' ? def.next(ctx, res, json) : def.next[status];
    } catch (e) {
      return unexpected(e);
    }
    if (!next) {
      out['次の step'] = '中止';
      let text;
      try { text = stopText(step, res, name); } catch (e) { return unexpected(e); }
      return finish(1, text);
    }
    // 値は、行き先が決まったときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
    try {
      if (def.read) def.read(ctx, res, json);
      const bad = shapeProblems('手順の進め方の値', values);
      if (bad.length > 0) throw new StopError(1, `${name} の出力から決めた値が、決めた形と違う(${joinProblems(bad)})`, `${name} の標準出力を確かめてから、もう一度実行する。`);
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

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { process.exitCode = reportStop(e, 'next.mjs'); }
}
