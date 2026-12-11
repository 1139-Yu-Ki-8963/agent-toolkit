#!/usr/bin/env node
// 目的: 進め役として、assets/進め役/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む)。テストのときだけ、環境変数 SETTING_UP_E2E_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/進め役の値.json、一時フォルダの決める手順の結果の JSON(調べた結果.json、準備情報.json、足す利用者とデータの決定.json)、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/進め役の値.json(step 9-5 で一時フォルダを消したあとは書かない)、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値かファイルが足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.SETTING_UP_E2E_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '進め役の値.json';
const RESULTS = '書く先の比べた結果';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 33 個なので、その約 3 倍を超えたら、終了コードの行き先が輪になっていると見て止める
const MAX_STEPS = 100;
// 比べた結果の状態。write-prep-templates.mjs は、プロジェクトが持つファイルに「(プロジェクトが持つ。書かない)」を添えて出し、step 7-30 がその添え書きで行き先を分けるので、添え書きつきの値もそのまま残す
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
  let survey;
  const readSurvey = () => {
    if (survey === undefined) survey = fs.existsSync(tmpFile('調べた結果.json')) ? readJson(tmpFile('調べた結果.json')) : null;
    return survey;
  };
  const fromValuesOrSurvey = (name) => values[name] ?? readSurvey()?.[name];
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
    get isBase() {
      const kind = fromValuesOrSurvey('実行の種類');
      if (kind) return kind === '土台の実行';
      const stage = fromValuesOrSurvey('工程');
      if (stage) return stage === '土台';
      throw needValue('実行の種類');
    },
    get stage() {
      if (ctx.isBase) return '土台';
      const v = fromValuesOrSurvey('工程');
      if (!v) throw needValue('工程');
      return v;
    },
    get mdAbs() {
      const v = fromValuesOrSurvey('元の md の絶対パス');
      if (!v || v === 'なし') throw needValue('元の md の絶対パス');
      return v;
    },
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
      const p = ctx.file('準備情報.json', '5-1');
      try { return readJson(p).categories ?? {}; } catch { throw new Missing([`読めないファイル: ${p}。渡し方: step 5-1 で JSON の形で書き直してから、もう一度実行する。`]); }
    },
    get shape() {
      const v = ctx.prepInfo.環境?.shape?.shape?.value;
      if (!v) throw new Missing([`足りない値: 「準備情報の中身」の 環境.shape.shape。渡し方: step 5-1 で ${tmpFile('準備情報.json')} に書いてから、もう一度実行する。`]);
      return v;
    },
    get dbKind() {
      const v = ctx.prepInfo.データ?.db?.kind?.value;
      if (!v) throw new Missing([`足りない値: 「準備情報の中身」の データ.db.kind。渡し方: step 7-8 で ${tmpFile('準備情報.json')} に書いてから、もう一度実行する。`]);
      return v;
    },
    // 環境.facts の行「使う node のパスと版」の値から node のフォルダを取る。パスを持たない(既定の node)ときは、このスクリプトを実行している node のフォルダとする
    get nodeDir() {
      const facts = ctx.prepInfo.環境?.facts;
      const fact = Array.isArray(facts) ? facts.find((f) => f?.name === '使う node のパスと版') : undefined;
      if (!fact) throw new Missing([`足りない値: 「準備情報の中身」の 環境.facts の行「使う node のパスと版」。渡し方: step 5-1 で ${tmpFile('準備情報.json')} に書いてから、もう一度実行する。`]);
      const m = /(?:^|[\s:(（「])((?:\/|[A-Za-z]:[\\/])[^\s、。,()（）「」]+)/u.exec(String(fact.value ?? ''));
      if (!m) return path.dirname(process.execPath);
      const p = m[1];
      if (/^node(\.exe)?$/i.test(path.basename(p))) return path.dirname(p);
      try { if (fs.statSync(p).isDirectory()) return p; } catch { /* ないパスは、実行ファイルのパスとみなす */ }
      return path.dirname(p);
    },
    get browsersPath() {
      const v = String(values['ブラウザの入れ方'] ?? '');
      const head = '環境の置き場を使う: ';
      return v.startsWith(head) ? ['--browsers-path', v.slice(head.length)] : [];
    },
    get addUserNames() {
      let v = values['足す利用者の一覧'];
      if (v === undefined) {
        const p = tmpFile('足す利用者とデータの決定.json');
        if (!fs.existsSync(p)) throw needValue('足す利用者の一覧');
        v = readJson(p);
      }
      if (v && !Array.isArray(v) && typeof v === 'object') v = v['足す利用者'] ?? [];
      if (typeof v === 'string') v = v.split(/[\s、,]+/).filter(Boolean);
      if (!Array.isArray(v)) throw needValue('足す利用者の一覧');
      return v.map((x) => (typeof x === 'string' ? x : x?.名前)).filter(Boolean);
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
// read-masked.mjs の出力から、行の番号と見出しと「伏せた行:」の行を外して、元の字に戻す
const unmask = (text) => lines(text).map((l) => /^\s*\d+\t(.*)$/.exec(l)?.[1]).filter((l) => l !== undefined).join('\n');
const findTrace = (o) => {
  if (typeof o === 'string') return /trace\.md$/.test(o) ? o : null;
  if (o && typeof o === 'object') for (const x of Object.values(o)) { const t = findTrace(x); if (t) return t; }
  return null;
};
const placeFile = (ctx) => path.join(ctx.e2e, 'cases', ctx.stage, 'テストケースの場所.txt');
const compareLines = (ctx, stdout) => {
  for (const l of lines(stdout)) {
    const m = /^(同じ|違う|ない|書いた|上書き|上書きするパス|上書きするファイル): (.+)$/.exec(l);
    if (m) ctx.merge(m[2], m[1] === '書いた' ? 'この実行で書いた' : m[1].startsWith('上書き') ? '違う' : m[1]);
  }
};
const mergeObject = (ctx, json, stdout) => {
  if (!json) { compareLines(ctx, stdout); return; }
  for (const [p, st] of Object.entries(json?.compared ?? {})) ctx.merge(p, st);
  for (const p of json?.written ?? []) ctx.merge(p, 'この実行で書いた');
};

// ---- step の定義(assets/進め役/流れ.md の 33 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

export const STEPS = {
  '3-3': {
    script: 'prepare-e2e-workspace.mjs',
    args: (c) => ['--write', c.app, c.stage, c.isBase ? 'なし' : c.need('テストケースの md のパス'),
      c.values['読まなかった範囲'] ?? (() => { const r = makeSurveyRange(c); if (r === undefined) throw needValue('読まなかった範囲'); return r; })(),
      `phase 2 入力の確定=${c.need('phase 2 を始めた時刻')}=${c.need('phase 2 を終えた時刻')}`],
    read: (c, r, j) => { for (const x of j?.[RESULTS] ?? []) c.merge(x.パス, x.結果, x.この実行で書いた === true); },
    next: { 0: '4-1', 3: '5-1' },
  },
  '4-2': {
    script: 'write-test-case-place.mjs',
    args: (c) => ['--ask', c.mdAbs, c.e2e],
    read: (c, r) => {
      const p = lines(r.stdout).filter((l) => l.startsWith('提案: '));
      c.set('形に合わない前提条件の行', p.length ? p : 'なし');
      compareLines(c, r.stdout);
    },
    next: { 0: '5-1', 3: '4-3' },
  },
  '4-4': {
    script: 'write-test-case-place.mjs',
    args: (c) => [c.mdAbs, c.e2e],
    read: (c) => c.merge(placeFile(c), 'この実行で書いた'),
    next: { 0: '5-1' },
  },
  '5-7': {
    script: 'check-preparation-users-and-env.mjs',
    args: (c) => [c.e2e, c.file('準備情報.json', '5-1'), ...(c.isBase ? [] : [c.mdAbs])],
    read: (c, r, j) => {
      if (!j) return;
      c.set('利用者の確かめの結果', j.users);
      if (j.running) c.append('手で立てた結果', [{ '応答を確かめた URL': j.running.url, 終了コード: j.running.exitCode }]);
    },
    next: { 0: '5-8', 3: '5-10' },
  },
  '5-15': { script: 'route-preparation-env.mjs', args: (c) => ['login', c.file('準備情報.json', '5-1'), c.e2e], next: { 0: '5-16', 3: '5-17', 4: '5-18' } },
  '5-20': { script: 'route-preparation-env.mjs', args: (c) => ['stop', c.file('準備情報.json', '5-1'), c.e2e], next: { 0: '5-21', 3: '5-22' } },
  '5-25': {
    script: 'write-preparation-info.mjs',
    args: (c) => [...writtenFlags(c, ['info/準備情報.json', 'reports/準備情報.html'], true), c.file('準備情報.json', '5-1'), c.e2e, c.stage],
    read: (c, r, j) => { if (j) for (const x of j.results ?? []) c.merge(x.path, x.state); else compareLines(c, r.stdout); },
    next: { 0: '6-1', 3: '7-1', 4: '5-26' },
  },
  '5-27': {
    script: 'write-preparation-info.mjs',
    args: (c) => ['--overwrite', c.file('準備情報.json', '5-1'), c.e2e, c.stage],
    read: (c, r, j) => { for (const x of j?.results ?? []) c.merge(x.path, x.state); },
    next: { 0: '6-1', 3: '7-1' },
  },
  '6-5': {
    script: 'write-test-data-plan.mjs',
    args: (c) => [c.file('テストデータの計画.md', '6-4'), c.e2e, c.stage, c.tmpFile('この実行で書いたファイル.json')],
    read: (c, r) => compareLines(c, r.stdout),
    next: { 0: '7-1', 3: '6-6' },
  },
  '6-7': {
    script: 'write-test-data-plan.mjs',
    args: (c) => [c.file('テストデータの計画.md', '6-4'), c.e2e, c.stage, c.tmpFile('この実行で書いたファイル.json'), '--yes'],
    read: (c, r) => compareLines(c, r.stdout),
    next: { 0: '7-1' },
  },
  '7-1': {
    script: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.stage, c.tmpFile('この実行で書いたファイル.json')],
    read: (c, r, j) => { if (j) { c.set('雛形から書いた準備のファイルの結果', j); mergeObject(c, j); } else compareLines(c, r.stdout); },
    next: { 0: '7-4', 3: '7-2' },
  },
  '7-3': {
    script: 'write-prep-templates.mjs',
    args: (c) => [c.e2e, c.shape, c.stage, c.tmpFile('この実行で書いたファイル.json'), '--yes'],
    read: (c, r, j) => { if (j) { c.set('雛形から書いた準備のファイルの結果', j); mergeObject(c, j); } else compareLines(c, r.stdout); },
    next: { 0: '7-4' },
  },
  '7-6': {
    script: 'install-e2e-and-deps.mjs',
    args: (c) => [c.file('依存と e2e の入れ方.json', '7-4'), c.e2e, c.nodeDir],
    next: { 0: '7-7' },
  },
  '7-10': {
    script: 'write-prep-info-redraft.mjs',
    args: (c) => [c.file('準備情報.json', '7-9'), c.e2e],
    read: (c, r, j) => {
      // 形に合わないときの欄ごとの行は、step 7-11 が「準備の確かめの違反」にする
      if (r.status === 1) { c.set('準備の確かめの違反', lines(r.stdout)); return; }
      if (!j) return;
      mergeObject(c, j);
      if (Array.isArray(j.warnings) && j.warnings.length) c.append('手順書で進められなかった点', j.warnings);
    },
    next: { 0: '7-12', 1: '7-11' },
  },
  '7-12': {
    script: 'write-prep-decision-files.mjs',
    args: (c) => [c.file('準備のファイルの決定.json', '7-8'), c.e2e, c.dbKind, c.tmpFile('この実行で書いたファイル.json')],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '7-17', 3: '7-13', 4: '7-15' },
  },
  '7-14': {
    script: 'write-prep-decision-files.mjs',
    args: (c) => [c.file('準備のファイルの決定.json', '7-8'), c.e2e, c.dbKind, c.tmpFile('この実行で書いたファイル.json'), '--yes'],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '7-17', 4: '7-15' },
  },
  '7-16': {
    script: 'write-prep-decision-files.mjs',
    args: (c) => [c.file('準備のファイルの決定.json', '7-8'), c.e2e, c.dbKind, c.tmpFile('この実行で書いたファイル.json'), '--yes', '--after-migration'],
    read: (c, r, j) => mergeObject(c, j, r.stdout),
    next: { 0: '7-17' },
  },
  '7-17': {
    script: 'check-generated-users.mjs',
    args: (c) => [c.e2e, ...c.addUserNames],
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
    next: { 0: '7-19', 3: '7-18' },
  },
  '7-19': {
    script: 'check-prep-passwords.mjs',
    args: (c) => [c.e2e],
    read: (c, r) => { if (r.status === 1) c.set('準備の確かめの違反', lines(r.stdout)); },
    next: { 0: '7-21', 1: '7-20' },
  },
  '7-21': {
    script: 'run-e2e-doctor.mjs',
    args: (c) => [c.e2e],
    read: (c, r, j) => { if (j) { c.set('ブラウザの入れ方', j['ブラウザの入れ方']); c.set('doctor の終了コード', j['doctor の終了コード']); } },
    next: { 0: '7-25', 3: '7-22' },
  },
  '7-24': {
    script: 'run-e2e-doctor.mjs',
    args: (c) => [c.e2e, '--install'],
    read: (c, r, j) => { if (j) c.set('doctor の終了コード', j['doctor の終了コード']); },
    next: { 0: '7-25' },
  },
  '7-25': {
    script: 'run-login-setup.mjs',
    args: (c) => [c.e2e, ...c.browsersPath],
    read: (c, r, j) => {
      if (!j) return;
      c.set('setup の終了コード', j['setup の終了コード']);
      if (j['実行の方法の確認の結果'] !== null && j['実行の方法の確認の結果'] !== undefined) c.set('実行の方法の確認の結果', j['実行の方法の確認の結果']);
    },
    next: { 0: '7-26', 3: '7-29' },
  },
  '7-27': {
    script: 'run-other-config-trial.mjs',
    args: (c) => [c.e2e, ...c.browsersPath],
    read: (c, r) => { const j = tryJson(firstLine(r.stdout)); if (j) c.set('実行の方法の確認の結果', j['実行の方法の確認の結果']); },
    next: { 0: '7-28' },
  },
  '7-29': {
    script: 'run-prep-check-and-mask-reports.mjs',
    args: (c) => [c.e2e, c.stage, ...c.browsersPath],
    read: (c, r) => {
      const j = tryJson(firstLine(r.stdout));
      if (j) c.set('prep:check の終了コード', j['prep:check の終了コード']);
      const all = String(r.stdout).split('\n');
      const at = all.findIndex((l) => l.startsWith('伏せて読んだ setup と prep:check の報告:'));
      if (at >= 0) c.set('伏せて読んだ setup と prep:check の報告', all.slice(at + 1).join('\n'));
    },
    next: { 0: '7-30' },
  },
  '7-36': {
    script: 'write-checked-preparation-info.mjs',
    args: (c) => [c.file('準備情報.json', '7-35'), c.e2e, c.stage, ...(c.isBase ? [] : [c.mdAbs]), ...(c.values['戻った元'] === '8-6' ? ['--after-try-fix'] : [])],
    read: (c, r, j) => {
      if (!j) return;
      if (Array.isArray(j['警告']) && j['警告'].length) c.append('手順書で進められなかった点', j['警告']);
      for (const x of j[RESULTS] ?? []) c.merge(x.パス, x.結果, x.この実行で書いた === true);
      if (r.status === 1) c.set('準備情報の形の違反', j['準備情報の形の違反'] ?? []);
      if (r.status === 3) c.set('準備の確かめの違反', j['準備の確かめの違反'] ?? []);
    },
    next: { 0: '8-1', 4: '9-1', 5: '8-2', 1: '7-37', 3: '7-38' },
  },
  '8-2': {
    script: 'run-try-tests.mjs',
    args: (c) => [c.e2e, c.stage, ...(c.values['戻った元'] === '8-6' ? ['--last-failed'] : ['--from', c.file('行ごとの種類と扱いの決定.json', '8-1')])],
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
    script: 'read-masked.mjs',
    args: (c) => ['--secrets', c.e2e, c.need('いま処理している落ちた試しの trace.md のパス')],
    read: (c, r) => { if (r.status === 0) c.set('伏せて読んだ落ちた試しの trace.md', r.stdout); },
    next: { 0: '8-5' },
    stopText: (c, r) => [`理由: いま処理している落ちた試しの trace.md を伏せて読めない(${firstLine(r.stdout || r.stderr)})。`, `ユーザーが次にすること: ${c.values['いま処理している落ちた試しの trace.md のパス']} があり、読めるかを確かめてから、もう一度依頼する。`],
  },
  '8-7': {
    script: 'finish-try-tests.mjs',
    args: (c) => [c.e2e, c.stage, ...c.writtenKeys().filter((k) => k.startsWith('work/.e2e/try-files/')).flatMap((k) => ['--written', k])],
    read: (c, r, j) => {
      if (!j) return;
      for (const x of j['比べた結果'] ?? []) c.merge(x.パス, x.結果);
      for (const p of j['書いた'] ?? []) c.merge(p, 'この実行で書いた');
      if (r.status === 3) c.set('上書きするファイルの一覧', j['上書きするファイル'] ?? []);
    },
    next: { 0: '8-10', 3: '8-8' },
  },
  '8-9': {
    script: 'finish-try-tests.mjs',
    args: (c) => [c.e2e, c.stage, '--write'],
    read: (c, r, j) => {
      if (!j) return;
      for (const x of j['比べた結果'] ?? []) c.merge(x.パス, x.結果);
      for (const p of j['書いた'] ?? []) c.merge(p, 'この実行で書いた');
    },
    next: { 0: '8-10' },
  },
  '8-14': {
    script: 'write-matching.mjs',
    args: (c) => [c.e2e, c.stage, c.file('突き合わせの決定.json', '8-13'), c.mdAbs, ...(c.writtenKeys().includes(`cases/${c.stage}/突き合わせ.md`) ? ['--written'] : [])],
    read: (c, r, j) => {
      if (!j) return;
      const rel = j['パス'] ?? `cases/${c.stage}/突き合わせ.md`;
      if (isState(j['比べた結果'])) c.merge(rel, j['比べた結果'], j['書いた'] === true);
      if (typeof j['中身'] === 'string') c.set('突き合わせの中身', j['中身']);
    },
    next: { 0: '9-1', 3: '8-15' },
  },
  '8-16': {
    script: 'write-matching.mjs',
    args: (c) => [c.e2e, c.stage, c.file('突き合わせの決定.json', '8-13'), c.mdAbs, '--yes'],
    read: (c, r, j) => {
      const rel = j?.['パス'] ?? `cases/${c.stage}/突き合わせ.md`;
      c.merge(rel, j?.['比べた結果'], true);
      if (typeof j?.['中身'] === 'string') c.set('突き合わせの中身', j['中身']);
    },
    next: { 0: '9-1' },
  },
  '9-1': {
    script: 'run-prep-checks.mjs',
    args: (c) => [c.e2e, c.stage, c.isBase ? '-' : c.mdAbs],
    read: (c, r, j) => { if (j) c.set('準備の検査のコマンドの終了コード', j); },
    next: { 0: '9-2', 3: '9-2' },
  },
  '9-5': {
    script: null,
    command: (c) => ['-e', "require('fs').rmSync(process.argv[1],{recursive:true,force:true})", c.tmp],
    removesTmp: true,
    next: { 0: '10-1' },
    stopText: (c) => [`理由: ${c.tmp} を消せない。`, `ユーザーが次にすること: ${c.tmp} を自分で消してから、もう一度実行する。`],
  },
};

// 調べた結果.json の欄「読まなかった範囲」(配列のときは読点で並べる)
function makeSurveyRange(c) {
  const p = c.tmpFile('調べた結果.json');
  if (!fs.existsSync(p)) return undefined;
  const v = readJson(p)['読まなかった範囲'];
  if (v === undefined || v === null) return undefined;
  return Array.isArray(v) ? (v.length ? v.join('、') : 'なし') : String(v);
}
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
  if (def.stopText) return def.stopText(ctx, r);
  return [
    `理由: step ${step} の ${name} が終了コード ${r.status} で終わった(${firstLine(r.stderr)})。`,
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
  if (!tmp || !start || pos.length > 2) return fail2([`呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。`, `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、進め役が行う step(assets/進め役/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, `渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。`]);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, `渡し方: step 2-3 で作った一時フォルダのパスを渡す。`]);

  const valuesFile = path.join(tmp, VALUES_FILE);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    try { values = readJson(valuesFile); } catch { return fail2([`読めないファイル: ${valuesFile}。`, `渡し方: ${valuesFile} を JSON の形に直すか消してから、--set で値を渡し直す。`]); }
  }
  const ctx = makeCtx(tmp, values);
  // 「書く先の比べた結果に加える」は、SKILL.md の step が実行したスクリプトの比べた結果({パス: 「同じ」「違う」「ない」「この実行で書いた」})で、置き換えずに足す
  for (const [k, v] of sets) {
    if (k === '書く先の比べた結果に加える' && v && typeof v === 'object') for (const [pth, st] of Object.entries(v)) ctx.merge(pth, st);
    else ctx.set(k, v);
  }
  let tmpRemoved = false;
  const save = () => { if (!tmpRemoved) fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n'); };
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
      args = def.script ? [s(def.script), ...def.args(ctx)] : def.command(ctx);
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
    }
    const name = def.script ?? 'node -e';
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 } /* step のスクリプトは、伏せた report.json や trace.md の全文を標準出力に出し、Node の既定の 1 MB を超えうる。上限は、step のスクリプトがそれぞれの子のプロセスに使う 64 MB にそろえる */);
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    if (def.removesTmp && status === 0) tmpRemoved = true;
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
  return finish(1, [`理由: 進め役が 1 回の呼び出しで ${MAX_STEPS} 個の step を実行しても、SKILL.md の step に止まらなかった(最後の step ${step})。`, 'ユーザーが次にすること: 標準出力の「実行したコマンド」の繰り返しを確かめてから、もう一度実行する。']);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
