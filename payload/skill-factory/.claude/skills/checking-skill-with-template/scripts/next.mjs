#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、assets/手順の進め方/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる)。テストのときだけ、環境変数 CHECKING_SKILL_WITH_TEMPLATE_SKILL_DIR で、スクリプトと SKILL.md を読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、このスキルの SKILL.md の章「## 使用するスクリプト」の表(step 3-5)、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json、<一時フォルダのパス>/写しの指摘.md(step 3-4)、<一時フォルダのパス>/スクリプトの指摘.md(step 3-5)、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値が足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { contentHash } from './content-hash.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.CHECKING_SKILL_WITH_TEMPLATE_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '手順の進め方の値.json';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 4 個なので、その 3 倍を超えたら、行き先が輪になっていると見て止める
const MAX_STEPS = 12;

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
    show(text) { ctx.display.push(...lines(text)); },
  };
  return ctx;
}

const scriptPath = (name) => path.join(skillDir(), 'scripts', name);
const real = (c) => c.need('対象のスキルの実体のパス');
// 標準出力の行を 1 行ずつそのまま、一時フォルダの中間成果物に書く(0 行のときは空のファイル)
const writeRows = (c, name, rows) => fs.writeFileSync(c.file(name), rows.length > 0 ? `${rows.join('\n')}\n` : '');

// SKILL.md の章「## 使用するスクリプト」の表のうち、列「使う step」が step の番号と同じ行の、列「パス」の scripts/ の後ろの名前を、表の上から順に並べる。
// コードブロックの中の行は、表の行として読まない
export function scriptsOfStep(skillMd, step) {
  const all = fs.readFileSync(skillMd, 'utf8').replace(/\r\n/g, '\n').split('\n');
  let fence = '';
  const text = all.map((l) => {
    const f = l.match(/^\s*(`{3,}|~{3,})/);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = ''; return ''; }
    if (f) { fence = f[1]; return ''; }
    return l;
  });
  const at = text.findIndex((l) => l.trim() === '## 使用するスクリプト');
  if (at < 0) return [];
  const end = text.findIndex((l, i) => i > at && /^#{1,2} /.test(l));
  const rows = text.slice(at + 1, end < 0 ? text.length : end).filter((l) => /^\|.*\|\s*$/.test(l.trim()));
  if (rows.length < 3) return [];
  const cells = (l) => l.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
  const head = cells(rows[0]);
  const pi = head.indexOf('パス');
  const si = head.indexOf('使う step');
  if (pi < 0 || si < 0) return [];
  return rows.slice(2).map(cells).filter((c) => c[si] === step).map((c) => c[pi].replace(/`/g, '').replace(/^scripts\//, ''));
}

// ---- step の定義(assets/手順の進め方/流れ.md の 4 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力と終了コードから値を決める。next: 終了コードごとの次の step(ない終了コードは中止)。
// stop: スクリプトが標準エラーに「理由: 」の行を出さないときの中止の 2 行。run: 2 本以上のスクリプトを実行する step の中身

export const STEPS = {
  '3-2': {
    script: 'resolve-real-path.mjs',
    args: (c) => [c.need('対象のスキルのフォルダ'), '--skill-folder'],
    read: (c, r) => {
      const [link, realPath] = lines(r.stdout);
      c.set('対象のスキルのリンクのままの絶対パス', link);
      c.set('対象のスキルの実体のパス', realPath);
      // 照合の間にスキルが変わっても、始めたときの中身と結果を結び付けられるように、ここで計算する。計算できないときは、結果の JSON を書く step 3-9 が止まる
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      c.set('照合を始めた日時', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`);
      try { c.set('スキルの中身のハッシュ値', contentHash(realPath)); } catch { c.set('スキルの中身のハッシュ値', null); }
    },
    next: { 0: '3-3' },
  },
  '3-3': {
    // 検証者が対象のファイルを依頼のパスの側で読み、そのパスに当たる規約集が文脈に入るように、この step だけは、リンクのままの絶対パスを使う
    script: 'list-target-files.mjs',
    args: (c) => [c.need('対象のスキルのリンクのままの絶対パス')],
    read: (c, r) => c.set('対象のファイルの一覧', lines(r.stdout)),
    stop: (c, r) => [
      `理由: ${c.values['対象のスキルのリンクのままの絶対パス']} の下のファイルの一覧を作れない(${firstLine(r.stderr)})。`,
      `ユーザーが次にすること: ${c.values['対象のスキルのリンクのままの絶対パス']} の権限を確かめてから、もう一度実行する。`,
    ],
    next: { 0: '3-4' },
  },
  '3-4': {
    script: 'compare-common-rules.mjs',
    // 雛形は、このスキルのフォルダの 2 つ上の rules/ の下から読む(step 3-5 の check-fixed-phases.mjs も、同じ雛形を同じ場所から読む)
    args: (c) => [path.join(skillDir(), '..', '..', 'rules', 'skill-writing', 'skill-template', 'skill-template.md'), real(c)],
    // 終了コード 1 は、写しが雛形の章と違うという指摘があることで、中止ではない
    read: (c, r) => writeRows(c, '写しの指摘.md', r.status === 1 ? lines(r.stdout) : []),
    stop: (c, r) => [
      `理由: 全スキル共通の決まりとスクリプトの写しの比較を終えられない(${firstLine(r.stderr)})。`,
      'ユーザーが次にすること: このスキルのフォルダの 2 つ上に `rules/skill-writing/skill-template/skill-template.md` があり、読めるファイルかと、雛形に 3 つの章とコードブロックがあるかを確かめてから、もう一度実行する。',
    ],
    next: { 0: '3-5', 1: '3-5' },
  },
  '3-5': {
    // SKILL.md の「使用するスクリプト」の表で使う step が 3-5 の行(11 行)のスクリプトを、表の上から順に 1 本ずつ実行し、指摘の行を集める
    run: (c, runScript) => {
      const names = scriptsOfStep(path.join(skillDir(), 'SKILL.md'), '3-5');
      if (names.length === 0) {
        return { stop: ['理由: SKILL.md の章「## 使用するスクリプト」の表に、使う step が 3-5 の行がない。', 'ユーザーが次にすること: スキルを入れ直してから、もう一度実行する。'] };
      }
      const rows = [];
      for (const name of names) {
        const r = runScript(name, [path.join(real(c), 'SKILL.md')]);
        // 終了コード 0 は指摘なし(0 行)、1 は指摘あり(標準出力のすべての行)。ほかは中止
        if (r.status === 1) rows.push(...lines(r.stdout));
        else if (r.status !== 0) {
          return {
            stop: [
              `理由: scripts/${name} の実行を終えられない(${firstLine(r.stderr)})。`,
              `ユーザーが次にすること: ${scriptPath(name)} が読めるファイルかと、${path.join(real(c), 'SKILL.md')} が読めるファイルかと、スクリプトが check-fixed-phases.mjs ならこのスキルのフォルダの 2 つ上に \`rules/skill-writing/skill-template/skill-template.md\` があるかを確かめてから、もう一度実行する。`,
            ],
          };
        }
      }
      writeRows(c, 'スクリプトの指摘.md', rows);
      return { next: '3-6' };
    },
  },
};

// ---- 中止の文 ----

function stopText(step, r, name, def, c) {
  const reason = lines(r.stderr).find((l) => l.startsWith('理由: '));
  const todo = lines(r.stderr).find((l) => l.startsWith('ユーザーが次にすること: '));
  if (reason && todo) return [reason, todo];
  if (def.stop) return def.stop(c, r);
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
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 3-1 で作った一時フォルダのパスを渡す。']);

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
  // 決めていない誤り(スクリプトの出力の形が違うとき、中間成果物を書けないときなど)も、中止の 2 行で止める
  const unexpected = (e) => {
    out['次の step'] = '中止';
    return finish(1, [`理由: step ${step} の値かファイルを読めないか書けない(${String(e?.message ?? e).split('\n')[0]})。`, `ユーザーが次にすること: ${tmp} に書けるかと、step ${step} が読む値を確かめてから、もう一度実行する。`]);
  };
  const cwd = process.cwd();
  const runScript = (name, args) => {
    const full = [scriptPath(name), ...args];
    const r = spawnSync(process.execPath, full, { encoding: 'utf8', cwd });
    const status = r.status ?? (r.error ? -1 : 1);
    out.実行したコマンド.push({ step, フォルダ: cwd, コマンド: ['node', ...full].map(quote).join(' '), 終了コード: status });
    return { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
  };
  for (let n = 0; n < MAX_STEPS; n++) {
    const def = STEPS[step];
    let next;
    try {
      if (def.run) {
        const res = def.run(ctx, runScript);
        if (res.stop) {
          out['次の step'] = '中止';
          return finish(1, res.stop);
        }
        next = res.next;
      } else {
        const args = def.args(ctx);
        const res = runScript(def.script, args);
        next = def.next[res.status];
        if (!next) {
          out['次の step'] = '中止';
          return finish(1, stopText(step, res, def.script, def, ctx));
        }
        // 値は、行き先が決まったときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
        if (def.read) def.read(ctx, res);
      }
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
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
