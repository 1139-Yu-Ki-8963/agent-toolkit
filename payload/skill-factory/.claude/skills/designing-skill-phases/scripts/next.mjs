#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、assets/手順の進め方/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる)。テストのときだけ、環境変数 DESIGNING_SKILL_PHASES_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトの出力、このスクリプトの 1 つ上の references/ の 手順の進め方の値.schema.jsonと、共通の 確かめる.mjs
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json(書いた直後に形を確かめる)、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値が足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.DESIGNING_SKILL_PHASES_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '手順の進め方の値.json';
const VALUES_SCHEMA = path.join(HERE, '..', 'references', '手順の進め方の値.schema.json');
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 3 個なので、その 3 倍を超えたら、行き先が輪になっていると見て止める
const MAX_STEPS = 9;

// 値が足りないときに、終了コード 2 で止めるための誤り
class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// 標準出力と標準エラーを 1 行ずつ見るために、空の行を除いて分ける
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
    // 一時フォルダの中のファイルのパス。このスキルのスクリプトは、引数のパスだけを読み書きする
    file(name) { return path.join(tmp, name); },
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

const s = (name) => path.join(skillDir(), 'scripts', name);

// ---- step の定義(assets/手順の進め方/流れ.md の 3 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力と終了コードから値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

// 実行者が --set で渡す 2 つの値は、step 9-1 が使うので、最初の呼び出し(step 8-3)で渡されているかを、ここで確かめる
const needSetValues = (c) => { c.need('構成の案のパス'); c.need('上書きを受けた'); };

export const STEPS = {
  '8-3': {
    script: 'make-union.mjs',
    args: (c) => { needSetValues(c); return [c.file('レビュアーの返り値-1.json'), c.file('レビュアーの返り値-2.json'), c.file('写す値の一覧.json')]; },
    // 終了コード 5 は、返り値の外れなので、外れの行を渡して、レビュアーを起動する step へ戻す
    read: (c, r) => {
      if (r.status === 5) { c.set('返り値の外れの行', lines(r.stderr)[0] ?? ''); return; }
      c.set('返り値の外れの行', '');
      c.set('指摘の和集合', String(r.stdout).trim());
    },
    next: { 0: '8-4', 1: '8-4', 5: '8-2' },
  },
  '9-1': {
    script: 'write-structure-plan.mjs',
    // 上書きの確認は step 3-2 で受けている。この実行で既に書いたファイルを、却下のあとに書き直すときも、聞かずに上書きする
    args: (c) => {
      needSetValues(c);
      const overwrite = c.values['上書きを受けた'] === 'はい' || c.values['この実行で書いた'] === 'はい';
      return [c.need('構成の案のパス'), c.file('構成の案の下書き.md'), c.tmp, ...(overwrite ? ['--overwrite'] : [])];
    },
    read: (c, r) => {
      if (r.status === 0) { c.set('書き換えの有無', '書く'); c.set('この実行で書いた', 'はい'); }
      if (r.status === 3) c.set('書き換えの有無', '変更なし');
      // 書く一覧は、SKILL.md の step 9-2 で、実行者がファイルを書くツールで書く、書くパスと一時フォルダの中のパスの組の一覧(終了コード 4 のときは読まない)
      if (r.status === 0 || r.status === 3) c.set('書く一覧', JSON.parse(r.stdout)['書く一覧']);
    },
    next: { 0: '9-2', 3: '9-4', 4: '3-1' },
  },
  '9-3': {
    script: 'check-written-files.mjs',
    args: (c) => [c.file('書く一覧.json')],
    next: { 0: '9-4' },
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

// 実行したコマンドを、そのまま貼って流せるように、空白や日本語を持つ引数だけを引用符で囲む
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
      // [ か { で始まる値だけを JSON として読み、ほかの値は、渡された文字のまま使う
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2(['呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。', `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, '渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。']);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 2-4 で作った一時フォルダのパスを渡す。']);

  const valuesFile = path.join(tmp, VALUES_FILE);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    const shape = checkShape(VALUES_SCHEMA, valuesFile);
    if (shape.code !== 0) return fail2([`読めないファイル: ${valuesFile}(${shape.lines.join('。')})。`, `渡し方: ${valuesFile} を外れの行のとおりに直すか消してから、--set で値を渡し直す。`]);
    values = readJson(valuesFile);
  }
  const ctx = makeCtx(tmp, values);
  for (const [k, v] of sets) ctx.set(k, v);
  const save = () => {
    fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n');
    return checkShape(VALUES_SCHEMA, valuesFile);
  };
  // --set の値の名前か中身の誤りを、スクリプトを実行する前に見つける
  const before = fs.existsSync(valuesFile) ? fs.readFileSync(valuesFile) : null;
  const first = save();
  if (first.code !== 0) {
    // 誤った値を残さずに、前の呼び出しまでの値へ戻す
    if (before === null) fs.rmSync(valuesFile, { force: true }); else fs.writeFileSync(valuesFile, before);
    return fail2([`呼び出しの誤り: --set で渡した値が、決めた形と違う(${first.lines.join('。')})。`, `渡し方: ${usage}`]);
  }
  const finish = (code, err) => {
    const saved = save();
    if (saved.code !== 0) { out['次の step'] = '中止'; code = 1; err = [`理由: ${valuesFile} が形と違う(${saved.lines.join('。')})。`, 'ユーザーが次にすること: 外れの行を確かめてから、もう一度実行する。']; }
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
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', cwd });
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

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
