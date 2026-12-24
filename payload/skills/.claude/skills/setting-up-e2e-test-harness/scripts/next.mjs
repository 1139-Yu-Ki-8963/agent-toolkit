#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、assets/手順の進め方/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む)。テストのときだけ、環境変数 SETTING_UP_E2E_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、references/手順の進め方の値.schema.json と Ajv 一式、一時フォルダの決める手順の結果の JSON(準備情報.json、利用者の確かめ方.json、追加する利用者とデータの決定.json、ログインの手段.json、依存と e2e の入れ方.json、準備のファイルの決定.json、ブラウザの置き場.json、実行の方法の確認の決定.json)、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値かファイルが足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { formErrors } from './form-errors.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.SETTING_UP_E2E_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '手順の進め方の値.json';
const RESULTS = '書く先の比べた結果';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 28 個なので、やり直しで同じ step を何度か通る分を見込んだ 100 を超えたら、終了コードの行き先が輪になっていると見て止める
const MAX_STEPS = 100;
// 比べた結果の状態。write-prep-templates.mjs は、プロジェクトが持つファイルに「(プロジェクトが持つ。書かない)」を添えて出し、step 5-28 がその添え書きで行き先を分けるので、添え書きつきの値もそのまま残す
const STATES = ['同じ', '違う', 'ない'];
const isState = (s) => typeof s === 'string' && STATES.some((x) => s === x || s.startsWith(`${x}(`));

// 値かファイルが足りないときに、終了コード 2 で止めるための誤り
class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);
const needFile = (file, step) => new Missing([`足りないファイル: ${file}。渡し方: step ${step} でこのファイルを書いてから、もう一度実行する。`]);

// ---- 値を読む部品 ----

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const tryJson = (text) => {
  const t = String(text ?? '').trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch { /* 1 行目だけの JSON を試す */ }
  try { return JSON.parse(t.split('\n')[0]); } catch { return null; }
};
const lines = (s) => String(s ?? '').split('\n').filter((l) => l !== '');
const firstLine = (s) => lines(s)[0] ?? '出力なし';

function makeCtx(tmp, values) {
  const tmpFile = (name) => path.join(tmp, name);
  const ctx = {
    tmp,
    values,
    tmpFile,
    get app() {
      const v = values['アプリのリポジトリのパス'];
      if (!v) throw needValue('アプリのリポジトリのパス');
      return v;
    },
    get e2e() { return values.e2e ?? path.join(ctx.app, 'e2e'); },
    need(name) {
      const v = values[name];
      if (v === undefined || v === null || v === '') throw needValue(name);
      return v;
    },
    file(name, step) {
      const p = tmpFile(name);
      if (!fs.existsSync(p)) throw needFile(p, step);
      return p;
    },
    get prepInfo() {
      const p = ctx.file('準備情報.json', '4-1');
      try { return readJson(p).categories ?? {}; } catch { throw new Missing([`読めないファイル: ${p}。渡し方: step 4-1 で JSON の形で書き直してから、もう一度実行する。`]); }
    },
    get shape() {
      const v = ctx.prepInfo.環境?.shape?.shape?.value;
      if (!v) throw new Missing([`足りない値: 「準備情報の中身」の 環境.shape.shape。渡し方: step 4-1 で ${tmpFile('準備情報.json')} に書いてから、もう一度実行する。`]);
      return v;
    },
    get dbKind() {
      const v = ctx.prepInfo.データ?.db?.kind?.value;
      if (!v) throw new Missing([`足りない値: 「準備情報の中身」の データ.db.kind。渡し方: step 5-8 で ${tmpFile('準備情報.json')} に書いてから、もう一度実行する。`]);
      return v;
    },
    // 環境.facts の行「使う node のパスと版」の値から node のフォルダを取る。パスを持たない(既定の node)ときは、このスクリプトを実行している node のフォルダとする
    get nodeDir() {
      const facts = ctx.prepInfo.環境?.facts;
      const fact = Array.isArray(facts) ? facts.find((f) => f?.name === '使う node のパスと版') : undefined;
      if (!fact) throw new Missing([`足りない値: 「準備情報の中身」の 環境.facts の行「使う node のパスと版」。渡し方: step 4-1 で ${tmpFile('準備情報.json')} に書いてから、もう一度実行する。`]);
      // 版の文の中から、node の絶対パス(/ かドライブの字で始まる字)を取り出すため
      const m = /(?:^|[\s:(（「])((?:\/|[A-Za-z]:[\\/])[^\s、。,()（）「」]+)/u.exec(String(fact.value ?? ''));
      if (!m) return path.dirname(process.execPath);
      const p = m[1];
      // 取り出したパスが node の実行ファイルを指すかを見分け、そのときは親のフォルダを返すため
      if (/^node(\.exe)?$/i.test(path.basename(p))) return path.dirname(p);
      try { if (fs.statSync(p).isDirectory()) return p; } catch { /* ないパスは、実行ファイルのパスとみなす */ }
      return path.dirname(p);
    },
    get browsersPath() {
      const v = String(values['ブラウザの入れ方'] ?? '');
      const head = '環境の置き場を使う: ';
      return v.startsWith(head) ? ['--browsers-path', v.slice(head.length)] : [];
    },
    // 書く先のパスを、<e2e> の中なら <e2e> からの / 区切りの相対パスに、外なら絶対パスにそろえる
    key(p) {
      const s = String(p);
      if (!path.isAbsolute(s)) return s.split(path.sep).join('/');
      const bases = [path.resolve(ctx.e2e)];
      try { bases.push(fs.realpathSync(ctx.e2e)); } catch { /* まだないフォルダ */ }
      for (const b of bases) {
        const rel = path.relative(b, path.resolve(s));
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
      }
      return path.resolve(s);
    },
    // 同じパスの「同じ」「違う」「ない」は置き換え、「この実行で書いた」の印は残す
    merge(p, state, wrote = false) {
      const all = values[RESULTS] && typeof values[RESULTS] === 'object' && !Array.isArray(values[RESULTS]) ? { ...values[RESULTS] } : {};
      const k = ctx.key(p);
      const now = { 結果: null, この実行で書いた: false, ...(all[k] ?? {}) };
      if (isState(state)) now.結果 = state;
      if (state === 'この実行で書いた' || wrote === true) now.この実行で書いた = true;
      all[k] = now;
      ctx.set(RESULTS, all);
    },
    writtenKeys() {
      const all = values[RESULTS] ?? {};
      return Object.entries(all).filter(([, x]) => x?.この実行で書いた === true).map(([k]) => k);
    },
    absOf(k) { return path.isAbsolute(k) ? k : path.join(ctx.e2e, k); },
    changed: {},
    display: [],
    set(name, v) { values[name] = v; ctx.changed[name] = v; },
    append(name, items) {
      const now = Array.isArray(values[name]) ? values[name] : [];
      ctx.set(name, [...now, ...items]);
    },
  };
  return ctx;
}

const s = (name) => path.join(skillDir(), 'scripts', name);
// 上書きを聞く step の前に見せる行を、スクリプトの出力から集める
const overwriteLines = (stdout, json) => {
  const out = lines(stdout).filter((l) => /^(上書き|上書きするファイル|上書きするパス): /.test(l));
  if (json && Array.isArray(json['上書きするファイル'])) for (const p of json['上書きするファイル']) out.push(`上書きするファイル: ${p}`);
  return out;
};
const compareLines = (ctx, stdout) => {
  for (const l of lines(stdout)) {
    // 比べた結果と書いた結果の行を、種類とパスに分けるため
    const m = /^(同じ|違う|ない|書いた|上書き|上書きするパス|上書きするファイル): (.+)$/.exec(l);
    if (m) ctx.merge(m[2], m[1] === '書いた' ? 'この実行で書いた' : m[1].startsWith('上書き') ? '違う' : m[1]);
  }
};
const mergeObject = (ctx, json, stdout) => {
  if (!json) { compareLines(ctx, stdout); return; }
  for (const [p, st] of Object.entries(json?.compared ?? {})) ctx.merge(p, st);
  for (const p of json?.written ?? []) ctx.merge(p, 'この実行で書いた');
};

// ---- step の定義(assets/手順の進め方/流れ.md の 28 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

// 前の版の lib/data.ts の移し方を step 5-13 が決めたときだけ、書くスクリプトに渡す
const migration = (c) => { const f = c.tmpFile('前の版の data.ts の移し方.json'); return fs.existsSync(f) ? ['--migration', f] : []; };
const readTemplates = (c, r, j) => { if (j) { c.set('雛形から書いた準備のファイルの結果', j); mergeObject(c, j); } else compareLines(c, r.stdout); };

export const STEPS = {
  '3-3': {
    script: 'prepare-e2e-workspace.mjs',
    args: (c) => ['--write', c.app, `phase 2 入力の確定=${c.need('phase 2 を始めた時刻')}=${c.need('phase 2 を終えた時刻')}`],
    read: (c, r, j) => { for (const x of j?.[RESULTS] ?? []) c.merge(x.パス, x.結果, x.この実行で書いた === true); },
    next: { 0: '4-1' },
  },
  '4-6': { script: 'check-node-version.mjs', args: (c) => [c.nodeDir], next: { 0: '4-7' } },
  '4-7': {
    script: 'check-preparation-users-and-env.mjs',
    args: (c) => [c.e2e, c.file('準備情報.json', '4-1')],
    read: (c, r, j) => {
      if (!j) return;
      c.set('利用者の確かめの結果', j.users);
      if (j.running) c.append('手で立てた結果', [{ '応答を確かめた URL': j.running.url, 終了コード: j.running.exitCode }]);
    },
    next: { 0: '4-8', 5: '4-10' },
  },
  '4-11': {
    script: 'find-and-add-users.mjs',
    args: (c) => ['find', c.file('利用者の確かめ方.json', '4-10'), c.e2e],
    // やり直しで 2 回目に来たときに、前の回の追加の結果を step 4-22 が読まないように、前の結果を空にする
    read: (c, r, j) => { c.set('テスト用の環境にない利用者とデータ', j?.ない利用者 ?? []); for (const k of ['追加した結果', '追加できない利用者とデータ', '追加したあとも環境にない利用者とデータ']) c.set(k, []); },
    next: { 0: '4-12' },
  },
  '4-13': {
    script: 'find-and-add-users.mjs',
    args: (c) => ['add', c.file('追加する利用者とデータの決定.json', '4-12'), c.e2e],
    read: (c, r, j) => { c.set('追加した結果', j?.追加した結果 ?? []); c.set('追加できない利用者とデータ', j?.追加できない利用者 ?? []); },
    next: { 0: '4-14' },
  },
  '4-14': {
    script: 'find-and-add-users.mjs',
    args: (c) => ['find', c.file('利用者の確かめ方.json', '4-10'), c.e2e],
    read: (c, r, j) => {
      const cannot = (c.values['追加できない利用者とデータ'] ?? []).map((x) => x.名前);
      c.set('追加したあとも環境にない利用者とデータ', (j?.ない利用者 ?? []).filter((n) => !cannot.includes(n)));
    },
    next: { 0: '4-15' },
  },
  '4-15': {
    script: 'route-preparation-env.mjs',
    args: (c) => ['login', c.file('準備情報.json', '4-1'), c.e2e],
    // やり直しで 2 回目に来たときに、前の回の件数を step 4-18 が読まないように、前の結果を消す
    read: (c, r) => { c.set('ログインに使う利用者', firstLine(r.stdout)); c.set('ログインの前とあとの件数', null); },
    next: { 0: '4-16', 5: '4-16', 6: '4-18' },
  },
  '4-17': {
    script: 'measure-login-rows.mjs',
    args: (c) => [c.file('準備情報.json', '4-1'), c.file('ログインの手段.json', '4-16'), c.e2e],
    read: (c, r, j) => { c.set('ログインの前とあとの件数', j); },
    next: { 0: '4-18', 5: '4-18' },
  },
  '4-19': {
    script: 'try-long-rows.mjs',
    args: (c) => [c.file('準備情報.json', '4-1'), c.e2e],
    read: (c, r, j) => { c.set('1 万字の行の結果', j); },
    next: { 0: '4-20', 5: '4-20' },
  },
  '4-20': { script: 'route-preparation-env.mjs', args: (c) => ['stop', c.file('準備情報.json', '4-1'), c.e2e], next: { 0: '4-21', 5: '4-22' } },
  '4-23': { script: 'route-preparation-env.mjs', args: (c) => ['ask', c.file('追加する利用者とデータの決定.json', '4-12'), c.values['step 4-24 の回答'] ?? 'なし'], next: { 0: '4-24', 5: '4-25' } },
  '4-25': {
    script: 'write-preparation-info.mjs',
    args: (c) => [...writtenFlags(c, ['info/準備情報.json', 'reports/準備情報.html'], true), c.file('準備情報.json', '4-1'), c.e2e],
    read: (c, r, j) => { if (j) for (const x of j.results ?? []) c.merge(x.path, x.state); else compareLines(c, r.stdout); },
    next: { 0: '5-1', 4: '4-26' },
  },
  '4-27': {
    script: 'write-preparation-info.mjs',
    args: (c) => ['--overwrite', c.file('準備情報.json', '4-1'), c.e2e],
    read: (c, r, j) => { for (const x of j?.results ?? []) c.merge(x.path, x.state); },
    next: { 0: '5-1' },
  },
  '5-1': {
    script: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.tmpFile('この実行で書いたファイル.json')],
    read: readTemplates,
    next: { 0: '5-4', 4: '5-2' },
  },
  '5-3': {
    script: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.tmpFile('この実行で書いたファイル.json'), '--yes'],
    read: readTemplates,
    next: { 0: '5-4' },
  },
  '5-6': {
    script: 'install-e2e-and-deps.mjs',
    args: (c) => [c.file('依存と e2e の入れ方.json', '5-4'), c.e2e, c.nodeDir],
    next: { 0: '5-7' },
  },
  '5-10': {
    script: 'write-prep-info-redraft.mjs',
    args: (c) => [c.file('準備情報.json', '5-9'), c.e2e],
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
    script: 'write-prep-decision-files.mjs',
    args: (c) => [c.file('準備のファイルの決定.json', '5-8'), c.e2e, c.dbKind, c.tmpFile('この実行で書いたファイル.json'), ...migration(c)],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '5-16', 4: '5-14', 6: '5-13' },
  },
  '5-15': {
    script: 'write-prep-decision-files.mjs',
    args: (c) => [c.file('準備のファイルの決定.json', '5-8'), c.e2e, c.dbKind, c.tmpFile('この実行で書いたファイル.json'), '--yes', ...migration(c)],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '5-16' },
  },
  '5-16': {
    script: 'check-prep-passwords.mjs',
    args: (c) => [c.e2e],
    read: (c, r) => { if (r.status === 1) c.set('準備の確かめの違反', lines(r.stdout)); },
    next: { 0: '5-18', 1: '5-17' },
  },
  '5-18': {
    script: 'run-e2e-doctor.mjs',
    args: (c) => [c.e2e],
    read: (c, r, j) => { if (j) { c.set('ブラウザの入れ方', j['ブラウザの入れ方']); c.set('doctor の終了コード', j['doctor の終了コード']); } },
    next: { 0: '5-23', 5: '5-19' },
  },
  '5-20': {
    script: 'run-e2e-doctor.mjs',
    args: (c) => {
      const where = readJson(c.file('ブラウザの置き場.json', '5-19')).置き場;
      return [c.e2e, ...(where === '示さない' ? [] : ['--browsers-path', where])];
    },
    read: (c, r, j) => { if (j) { c.set('ブラウザの入れ方', j['ブラウザの入れ方']); c.set('doctor の終了コード', j['doctor の終了コード']); } },
    next: { 0: '5-23', 5: '5-21' },
  },
  '5-22': {
    script: 'run-e2e-doctor.mjs',
    args: (c) => [c.e2e, '--install'],
    read: (c, r, j) => { if (j) c.set('doctor の終了コード', j['doctor の終了コード']); },
    next: { 0: '5-23' },
  },
  '5-23': {
    script: 'run-login-setup.mjs',
    args: (c) => [c.e2e, ...c.browsersPath],
    read: (c, r, j) => {
      if (!j) return;
      c.set('setup の終了コード', j['setup の終了コード']);
      if (j['実行の方法の確認の結果'] !== null && j['実行の方法の確認の結果'] !== undefined) c.set('実行の方法の確認の結果', j['実行の方法の確認の結果']);
    },
    next: { 0: '5-24', 5: '5-27' },
  },
  '5-25': {
    script: 'run-other-config-trial.mjs',
    args: (c) => [c.e2e, c.file('実行の方法の確認の決定.json', '5-24'), ...c.browsersPath],
    read: (c, r) => { const j = tryJson(firstLine(r.stdout)); if (j) c.set('実行の方法の確認の結果', j['実行の方法の確認の結果']); },
    next: { 0: '5-26' },
  },
  '5-27': {
    script: 'run-prep-check-and-mask-reports.mjs',
    args: (c) => [c.e2e, '--copy-counts', ...c.browsersPath],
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
    script: 'write-checked-preparation-info.mjs',
    args: (c) => [c.file('準備情報.json', '5-33'), c.e2e],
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
    script: 'run-prep-checks.mjs',
    args: (c) => [c.e2e],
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

function stopText(step, def, ctx, r, name) {
  const reason = lines(r.stderr).find((l) => l.startsWith('理由: '));
  const todo = lines(r.stderr).find((l) => l.startsWith('ユーザーが次にすること: '));
  if (reason && todo) return [reason, todo];
  return [
    `理由: step ${step} の ${name} が終了コード ${r.status} で終わった(${firstLine(r.stderr)})。`,
    `ユーザーが次にすること: ${name} の標準エラーを確かめてから、もう一度実行する。`,
  ];
}

// ---- 呼び出し ----

// 空白や記号を持つ引数だけを引用符で囲み、表示したコマンドをそのまま実行できるようにするため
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
      // 値が [ か { で始まるときは JSON として読むため
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2([`呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。`, `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, `渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。`]);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, `渡し方: step 2-3 で作った一時フォルダのパスを渡す。`]);

  const valuesFile = path.join(tmp, VALUES_FILE);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    try { values = readJson(valuesFile); if (formErrors('手順の進め方の値', values).length > 0) throw new Error('形が違う'); } catch { return fail2([`読めないファイル: ${valuesFile}。`, `渡し方: ${valuesFile} を JSON の形に直すか消してから、--set で値を渡し直す。`]); }
  }
  const ctx = makeCtx(tmp, values);
  // 「書く先の比べた結果に加える」は、SKILL.md の step が実行したスクリプトの比べた結果({パス: 「同じ」「違う」「ない」「この実行で書いた」})で、置き換えずに追加する
  for (const [k, v] of sets) {
    if (k === '書く先の比べた結果に加える' && v && typeof v === 'object') for (const [pth, st] of Object.entries(v)) ctx.merge(pth, st);
    else ctx.set(k, v);
  }
  // 一覧にない名前の値を受けて、使われないまま先へ進むのを防ぐため
  const outside = formErrors('手順の進め方の値', values);
  if (outside.length > 0) return fail2([`呼び出しの誤り: --set の値が、手順の進め方の値の形に合わない(${outside.join('、')})。`, '渡し方: 値の名前を、references/手順の進め方の値.schema.json の properties の名前と型に合わせて渡す。']);
  const save = () => { fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n'); };
  const finish = (code, err) => {
    save();
    out.値 = ctx.changed;
    out.表示 = ctx.display;
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    if (err) process.stderr.write(err.join('\n') + '\n');
    return code;
  };

  let step = start;
  // 一時フォルダの JSON を読めないときのような、決めていない誤りも、中止の 2 行で止める
  const unexpected = (e) => {
    out['次の step'] = '中止';
    return finish(1, [`理由: step ${step} の値かファイルを読めない(${String(e?.message ?? e).split('\n')[0]})。`, `ユーザーが次にすること: ${tmp} の、step ${step} が読む JSON のファイルを確かめてから、もう一度実行する。`]);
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
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 } /* step のスクリプトは、伏せた report.json や trace.md の全文を標準出力に出し、Node の既定の 1 MB を超えうる。上限は、step のスクリプトがそれぞれの子のプロセスに使う 64 MB にそろえる */);
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    const json = tryJson(res.stdout);
    const next = def.next[status];
    if (!next) {
      out['次の step'] = '中止';
      return finish(1, stopText(step, def, ctx, res, name));
    }
    // 値は、終了コードが次の step を指すときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
    try {
      if (def.read) def.read(ctx, res, json);
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
    }
    ctx.display = overwriteLines(res.stdout, json);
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
  process.exitCode = main(process.argv.slice(2));
}
