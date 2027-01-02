#!/usr/bin/env node
// 目的: 準備情報の下書きを build-preparation-info.mjs --compare で形(references/準備情報.schema.json)に照らして確かめ、準備情報と E2E テスト準備情報を今の中身と比べた結果と、根拠のパスの「警告:」の行を JSON で出し、警告を直したかどうかで行き先を分ける。
// 引数: "<準備情報の下書きの JSON>" "<e2e のフォルダ>" "<根拠のパスの警告を控える JSON>"
// 読むもの: <準備情報の下書きの JSON>、<e2e のフォルダ>/info/準備情報.json と reports/準備情報.html(build-preparation-info.mjs が読む)、<根拠のパスの警告を控える JSON>(あるときだけ。形は references/根拠のパスの警告.schema.json)、アプリのリポジトリのファイル(役割の名前を探す)。合否の決まりの shared/下書き.sql
// 書くもの: <準備情報の下書きの JSON>(アカウント.roles を書き直したとき)、<根拠のパスの警告を控える JSON>(警告を初めて出したときだけ。警告の行の配列)。標準出力に {"compared": [{"state", "path"}], "warnings": [<警告の行>]} の JSON(欄 shape は、下書きの 環境.shape.shape の値。値が「許す文がない」のときは、形と警告を確かめず、{"compared": [], "warnings": [], "shape": "許す文がない", "runningUrl": <環境.shape.runningUrl の値>} を出して 0 で終わる)
// 終了コード: 0 は形に合い、警告がないか、直したあとに一部の警告が消えた(残った警告は JSON の warnings)か、環境.shape.shape が「許す文がない」(JSON の shape で見分ける)。1 は下書きが形に合わない。2 は呼び出しの誤りか、build-preparation-info.mjs を実行できない。5 は警告があり、まだ直していない。6 は直したあとも、前と同じ警告がすべて残る
// 下書きの アカウント.roles(役割の一覧)は、secrets/users.env の _ROLE の値の一覧に合わせて書き直す(users.env の順に並べ、id を role-1 から振り直し、users.env にない行を消す)。users.env の役割の行が下書きにないときは、終了コード 1 で止める。
// 役割の名前がアプリのリポジトリ(<e2e のフォルダ>の 1 つ上)のファイルに書かれているのに、できる仕事が「リポジトリに書かれていない」の役割は、ファイルと行の番号を付けた「警告:」の行にする。
// 役割の名前を探すときは、名前が .env で始まるファイルと .pgpass で終わるファイル、「パスワード」か password の字を持つファイルを飛ばす(出力にもファイルの中身を出さない)。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectSecrets } from './check-users-env.mjs';
import { formErrors } from './form-errors.mjs';
import { judgeSync } from './shared/確かめる.mjs';

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [draft, e2e, warnedFile, ...extra] = process.argv.slice(2);
if (!draft || !e2e || !warnedFile || extra.length > 0) {
  stop(2, 'check-preparation-draft.mjs の引数の数が違う', 'node check-preparation-draft.mjs "<準備情報の下書きの JSON>" "<e2e のフォルダ>" "<根拠のパスの警告を控える JSON>" の形で実行し直す。');
}
// 環境.shape.shape の「許す文がない」は、形のファイルの選択肢にないので、形と警告を確かめる前に見分け、起動済みの環境の答えを先に聞く(答えで決め直した下書きを、次の呼び出しで確かめる)
let shapeValue = null;
try { shapeValue = JSON.parse(fs.readFileSync(draft, 'utf8'))?.categories?.環境?.shape ?? null; } catch { /* 読めない下書きは、build-preparation-info.mjs が終了コード 1 で知らせる */ }
if (shapeValue?.shape?.value === '許す文がない') {
  console.log(JSON.stringify({ compared: [], warnings: [], shape: '許す文がない', runningUrl: shapeValue.runningUrl?.value ?? 'なし' }, null, 2));
  process.exit(0);
}
// ── 役割の一覧(アカウント.roles)の書き直しと、役割の警告 ──
const NOT_WRITTEN = 'リポジトリに書かれていない';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'e2e', '.claude', '.tools', '.npm-cache']);
const MAX_HITS = 5;
// 大文字と小文字を問わず、パスワードのことを書いた字を見つけるため
const SECRET_WORD = /パスワード|password/i;

// アプリのリポジトリのファイルを、パスの順に集める(飛ばす名前のファイルと、10 MB 以上のファイルは入れない)。
function repoFiles(root) {
  const out = [];
  const go = (d) => {
    let names;
    // 調べる順を実行する環境によらず同じにするため、名前の順に並べる
    try { names = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); } catch { return; }
    for (const e of names) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) go(p); continue; }
      if (!e.isFile() || e.name.startsWith('.env') || e.name.endsWith('.pgpass')) continue;
      try { if (fs.statSync(p).size >= 10_000_000) continue; } catch { continue; }
      out.push(p);
    }
  };
  go(root);
  return out;
}

// 役割の名前を持つ行を、ファイルと行の番号の「<リポジトリの根からのパス>:<行>」の配列で返す(1 つの役割で MAX_HITS 件まで)。
function roleHits(root, names) {
  const hits = new Map(names.map((n) => [n, []]));
  for (const f of repoFiles(root)) {
    let text;
    try { text = fs.readFileSync(f); } catch { continue; }
    // バイナリのファイルは読まない
    if (text.includes(0)) continue;
    text = text.toString('utf8');
    if (SECRET_WORD.test(text)) continue;
    const lines = text.split('\n');
    for (const n of names) {
      const h = hits.get(n);
      for (let i = 0; i < lines.length && h.length < MAX_HITS; i++) if (lines[i].includes(n)) h.push(`${path.relative(root, f).split(path.sep).join('/')}:${i + 1}`);
    }
  }
  return hits;
}

// 合否と警告は shared/下書き.sql が決める。このスクリプトは事実を集めて渡す
const judge = (facts) => judgeSync({ rules: path.join(here, 'shared', '下書き.sql'), inputs: { 中身: { 中身: facts } } });
const stopFirst = (problem) => { if (problem && problem.理由) stop(problem.終了, problem.理由, problem.直し方); };
let roleHitRows = [];
{
  let found = null;
  try { found = fs.existsSync(path.join(e2e, 'secrets', 'users.env')) ? inspectSecrets(e2e) : null; } catch { /* 読めない secrets は、ほかの確かめが知らせる */ }
  let data = null;
  try { data = JSON.parse(fs.readFileSync(draft, 'utf8')); } catch { /* 読めない下書きは、build-preparation-info.mjs が終了コード 1 で知らせる */ }
  const account = data?.categories?.アカウント;
  if (found && account && typeof account === 'object') {
    const rows = Array.isArray(account.roles) ? account.roles : [];
    const roles = judge({ 段: 1, 役割: found.roles, 行: rows.map((x) => ({ 名: x?.name ?? null, 仕事: typeof x?.description === 'string' ? x.description : null })) });
    stopFirst(roles.問題[0]);
    const sorted = found.roles.map((role, i) => ({ ...rows.find((x) => x?.name === role), id: `role-${i + 1}` }));
    if (JSON.stringify(sorted) !== JSON.stringify(rows)) {
      account.roles = sorted;
      fs.writeFileSync(draft, `${JSON.stringify(data, null, 2)}\n`);
    }
    const unwritten = roles.出す物.未記入;
    if (unwritten.length > 0) {
      const hits = roleHits(path.dirname(path.resolve(e2e)), unwritten);
      roleHitRows = unwritten.map((n) => ({ 名: n, 所: hits.get(n) }));
    }
  }
}
const r = spawnSync(process.execPath, [path.join(here, 'build-preparation-info.mjs'), '--compare', '--from', draft, e2e], { encoding: 'utf8' });
const outLines = (r.stdout || '').split('\n').filter((l) => l !== '');
const errLines = (r.stderr || '').split('\n').filter((l) => l !== '');
// 比べた結果の行は「同じ: <パス>」の形なので、頭の語とパスに分ける
const compared = outLines.filter((l) => /^(同じ|違う|ない): /.test(l)).map((l) => ({ state: l.slice(0, 2), path: l.slice(4) }));
// 控えの形(Ajv)は、警告があるときだけ確かめる
const warned = outLines.some((l) => l.startsWith('警告:')) || roleHitRows.some((x) => x.所.length > 0);
const exists = fs.existsSync(warnedFile);
let previous = null;
let formOk = false;
if (r.status === 0 && warned && exists) {
  try { previous = JSON.parse(fs.readFileSync(warnedFile, 'utf8')); } catch { previous = null; }
  formOk = formErrors('根拠のパスの警告', previous).length === 0;
}
const result = judge({ 段: 2, 終了: r.status, 出力: outLines, 失敗: errLines, 起動の失敗: r.error?.message ?? null, 役割の当たり: roleHitRows, 控えあり: exists, 控えの形が合う: formOk, 控えのパス: warnedFile, 前: formOk ? previous : null });
const problem = result.問題[0];
stopFirst(problem);
const warnings = result.出す物.警告;
if (problem?.終了 === 5) fs.writeFileSync(warnedFile, JSON.stringify(warnings, null, 2) + '\n');
console.log(JSON.stringify({ compared, warnings, shape: shapeValue?.shape?.value ?? null }, null, 2));
process.exit(problem?.終了 ?? 0);
