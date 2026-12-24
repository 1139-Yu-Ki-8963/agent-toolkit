#!/usr/bin/env node
// 目的: step 4-1 で、ルールの場所 1 件が、雛形の一覧(assets/雛形の一覧.json)にある雛形の ZIP のファイル、ZIP を展開したフォルダ、トップの URL のどれかかを、一覧の行の ZIP の名前の形とトップの URL の形で見分け、雛形を使うか、作り直さないか、使わない(ほかのルールの文書と同じに読む)かを決めて、一時フォルダの source-<番号>.json に書く。ZIP のファイルは名前と sha256 が雛形の元の ZIP と同じかを、展開したフォルダは名前が雛形の元の ZIP の名前から .zip を除いた名前と同じかを、トップの URL はリソースのページの最新の ZIP の名前が同じかを比べる。雛形を使うときは、既にある DESIGN.md の出典の行に、場所と version が雛形の元の ZIP と同じ行があるかで、使うか作り直さないかを決める。一覧の行の数によらずに動く
// 引数: "<ルールの場所のファイルかフォルダの絶対パスか URL>" "<一時フォルダのパス>" <ルールの文書の番号>
// 読むもの: assets/雛形の一覧.json、references/ の 雛形の一覧.schema.json と 既にあるDESIGN.md.schema.json と ルールの文書の出典.schema.json(template-list.mjs と check-data.mjs 経由)、ルールの場所(ZIP のときはファイルのバイト)、<一時フォルダのパス>/既にある DESIGN.md.json、トップの URL のときはリソースのページ
// 書くもの: <一時フォルダのパス>/source-<番号>.json({"番号", "場所", "種類", "雛形"、雛形を使うか作り直さないときは "題名", "出典の場所", "version", "状態"})。標準出力に同じ JSON の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はルールの文書として読む(雛形は「使わない」)。5 は雛形を使うか作り直さないので、ルールの文書を読まない。1 は雛形の元と違う ZIP かトップの URL、ネットワークにつながらない、場所がない。2 は呼び出しの誤りか、雛形の一覧を読めないか、書けない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMS, readChecked, writeChecked } from './check-data.mjs';
import { findLatest } from './find-latest-zip.mjs';
import { EXISTING_NAME } from './read-existing-design.mjs';
import { folderRe, readTemplates, topRe, zipRe } from './template-list.mjs';

export class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}

// 種類と、当たった雛形の一覧の行を決める。パスは、実在する名前だけを見る。templates は雛形の一覧の行の配列。
export function kindOf(location, templates, exists = fs.existsSync, isDir = (p) => fs.statSync(p).isDirectory()) {
  // http か https で始まる場所だけを、ウェブのページとする
  if (/^https?:\/\//i.test(location)) {
    const row = templates.find((t) => topRe(t).test(location));
    return row ? { kind: 'トップの URL', row } : { kind: 'URL', row: null };
  }
  if (!exists(location)) throw new Stop(1, `ルールの場所 ${location} がない。`, 'ルールの場所を書き直して、もう一度依頼する。');
  const base = path.basename(location);
  const dir = isDir(location);
  const row = templates.find((t) => (dir ? folderRe(t) : zipRe(t, true)).test(base));
  if (row) return { kind: dir ? 'ZIP を展開したフォルダ' : 'ZIP のファイル', row };
  return { kind: dir ? 'フォルダ' : 'ファイル', row: null };
}

export async function decide(location, existing, deps = {}) {
  const sha = deps.sha ?? ((p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'));
  const latest = deps.latest ?? ((url, row) => findLatest(url, row));
  const templates = deps.templates ?? readTemplates();
  const { kind, row: t } = kindOf(location, templates);
  const plain = { 場所: location, 種類: kind, 雛形: '使わない' };
  if (!t) return plain;
  const NEXT_FOLDER = 'ZIP のファイルを展開し、展開したフォルダの場所を書いて、もう一度依頼する。';
  if (kind === 'ZIP のファイル') {
    const name = path.basename(location);
    let hash;
    try { hash = sha(location); } catch (e) { throw new Stop(1, `ZIP のファイル ${location} を読めない(${e.code ?? e.message})。`, 'ZIP のファイルの場所と権限を確かめてから、もう一度依頼する。'); }
    if (name !== t['ZIP の名前'] || hash !== t.sha256) throw new Stop(1, `ZIP のファイル ${name} が、雛形の元の ZIP ${t['ZIP の名前']}(sha256 ${t.sha256})と違う。`, NEXT_FOLDER);
  } else if (kind === 'ZIP を展開したフォルダ') {
    // 名前が雛形の元の ZIP と違うフォルダ(版の違う ZIP を展開したもの)は、雛形を使わず、ほかのルールの文書と同じに読む。
    if (`${path.basename(location)}.zip` !== t['ZIP の名前']) return plain;
  } else {
    const url = t['リソースの URL'];
    let name = null;
    try { name = await latest(url, t); } catch { name = null; }
    if (!name) throw new Stop(1, `${t.題名}のリソースのページ ${url} を読めないか、ページに ZIP の名前の形(${t['ZIP の名前の形']})に合う名前がない。`, 'ネットワークにつながるかを確かめてから、もう一度依頼する。ネットワークにつながらないときは、つながる場所でリソースのページから最新の ZIP を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。');
    if (name !== t['ZIP の名前']) throw new Stop(1, `${t.題名}の最新の ZIP ${name} が、雛形の元の ZIP ${t['ZIP の名前']} と違う。`, `${url} から ${name} を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。`);
  }
  const same = (existing?.出典 ?? []).some((s) => s.location === t['ZIP の場所'] && s.version === t.sha256);
  return { ...plain, 雛形: same ? '作り直さない' : '使う', 題名: t.題名, 出典の場所: t['ZIP の場所'], version: t.sha256, 状態: same ? '作り直さない' : '雛形を使う' };
}

export const sourceFile = (tmp, number) => path.join(tmp, `source-${number}.json`);

async function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  // 番号の引数は、数字だけの形に限る
  if (argv.length !== 3 || argv.some((a) => !a) || !/^\d+$/.test(argv[2])) return stop(2, 'decide-rule-source.mjs の引数が、場所、一時フォルダ、番号の 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/decide-rule-source.mjs" "<ルールの場所>" "<一時フォルダのパス>" <番号> の形で、もう一度実行する。');
  const [location, tmp, number] = argv;
  let existing;
  try { existing = readChecked(path.join(tmp, EXISTING_NAME), FORMS.existing); } catch (e) { return stop(2, `${path.join(tmp, EXISTING_NAME)} を読めない(${e.message})。`, '決定の記録を作るスキルをもう一度依頼する。'); }
  let templates;
  try { templates = readTemplates(); } catch (e) { return stop(2, `雛形の一覧 assets/雛形の一覧.json を読めない(${e.message})。`, 'スキルを入れ直してから、もう一度依頼する。'); }
  let r;
  try { r = await decide(location, existing, { templates }); } catch (e) { if (e instanceof Stop) return stop(e.code, e.reason, e.next); throw e; }
  const out = { 番号: Number(number), ...r };
  try { writeChecked(sourceFile(tmp, number), FORMS.source, out); } catch (e) { return stop(2, `${sourceFile(tmp, number)} を書けない(${e.code ?? e.message})。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify(out) + '\n');
  return r.雛形 === '使わない' ? 0 : 5;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
