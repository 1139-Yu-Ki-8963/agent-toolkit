#!/usr/bin/env node
// 目的: step 4-2 で、ルールの場所 1 件が、デジタル庁デザインシステムの ZIP のファイル、ZIP を展開したフォルダ、トップの URL のどれかかを見分け、雛形を使うか、作り直さないか、使わない(ほかのルールの文書と同じに読む)かを決めて、一時フォルダの source-<番号>.json に書く。ZIP のファイルは名前と sha256 が雛形の元の ZIP と同じかを、展開したフォルダは名前の日付が同じかを、トップの URL はリソースのページの最新の ZIP の名前が同じかを比べる。雛形を使うときは、既にある DESIGN.md の出典の行に、場所と version が雛形の元の ZIP と同じ行があるかで、使うか作り直さないかを決める
// 引数: "<ルールの場所のファイルかフォルダの絶対パスか URL>" "<一時フォルダのパス>" <ルールの文書の番号>
// 読むもの: ルールの場所(ZIP のときはファイルのバイト)、<一時フォルダのパス>/既にある DESIGN.md.json、トップの URL のときはリソースのページ
// 書くもの: <一時フォルダのパス>/source-<番号>.json({"番号", "場所", "種類", "雛形"、雛形を使うか作り直さないときは "題名", "出典の場所", "version", "状態"})。標準出力に同じ JSON の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はルールの文書として読む(雛形は「使わない」)。3 は雛形を使うか作り直さないので、ルールの文書を読まない。1 は雛形の元と違う ZIP かトップの URL、ネットワークにつながらない、場所がない。2 は呼び出しの誤りか、書けない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findLatest } from './find-latest-zip.mjs';
import { EXISTING_NAME } from './read-existing-design.mjs';

// 雛形の元の ZIP の行。generating-design-md-and-system-html の雛形の `## Sources` の ZIP の行と同じ値にする。
export const TEMPLATE = {
  title: 'デジタル庁デザインシステム',
  zipName: 'dads-markdown-20261127.zip',
  location: 'https://design.digital.go.jp/dads/dads-markdown-20261127.zip',
  version: 'a615792d1ddcf0f27e21e0a744e92436329f41db8ecf1c5d47365fb5b58d01f9',
  topUrl: 'https://design.digital.go.jp/dads/',
  resourceUrl: 'https://design.digital.go.jp/dads/resources/',
};

export class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}

const dateOf = (name) => name.match(/dads-markdown-(\d{8})/)?.[1] ?? '';

// 種類を決める。パスは、実在する名前だけを見る。
export function kindOf(location, exists = fs.existsSync, isDir = (p) => fs.statSync(p).isDirectory()) {
  if (/^https?:\/\//i.test(location)) return /^https:\/\/design\.digital\.go\.jp\/dads\/?$/.test(location) ? 'トップの URL' : 'URL';
  if (!exists(location)) throw new Stop(1, `ルールの場所 ${location} がない。`, 'ルールの場所を書き直して、もう一度依頼する。');
  const base = path.basename(location);
  if (!isDir(location) && /^dads-markdown-\d{8}\.zip$/.test(base)) return 'ZIP のファイル';
  if (isDir(location) && /^dads-markdown-\d{8}$/.test(base)) return 'ZIP を展開したフォルダ';
  return isDir(location) ? 'フォルダ' : 'ファイル';
}

export async function decide(location, existing, deps = {}) {
  const sha = deps.sha ?? ((p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'));
  const latest = deps.latest ?? ((url) => findLatest(url));
  const kind = kindOf(location);
  const plain = { 場所: location, 種類: kind, 雛形: '使わない' };
  if (!['ZIP のファイル', 'ZIP を展開したフォルダ', 'トップの URL'].includes(kind)) return plain;
  const NEXT_FOLDER = 'ZIP のファイルを展開し、展開したフォルダの場所を書いて、もう一度依頼する。';
  if (kind === 'ZIP のファイル') {
    const name = path.basename(location);
    let hash;
    try { hash = sha(location); } catch (e) { throw new Stop(1, `ZIP のファイル ${location} を読めない(${e.code ?? e.message})。`, 'ZIP のファイルの場所と権限を確かめてから、もう一度依頼する。'); }
    if (name !== TEMPLATE.zipName || hash !== TEMPLATE.version) throw new Stop(1, `ZIP のファイル ${name} が、雛形の元の ZIP ${TEMPLATE.zipName}(sha256 ${TEMPLATE.version})と違う。`, NEXT_FOLDER);
  } else if (kind === 'ZIP を展開したフォルダ') {
    // 日付が違うフォルダは、雛形を使わず、ほかのルールの文書と同じに読む。
    if (dateOf(path.basename(location)) !== dateOf(TEMPLATE.zipName)) return plain;
  } else {
    let name = null;
    try { name = await latest(TEMPLATE.resourceUrl); } catch { name = null; }
    if (!name) throw new Stop(1, `デジタル庁デザインシステムのリソースのページ ${TEMPLATE.resourceUrl} を読めないか、ページに dads-markdown-<8 桁の日付>.zip の名前がない。`, 'ネットワークにつながるかを確かめてから、もう一度依頼する。ネットワークにつながらないときは、つながる場所でリソースのページから最新の ZIP を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。');
    if (name !== TEMPLATE.zipName) throw new Stop(1, `デジタル庁デザインシステムの最新の ZIP ${name} が、雛形の元の ZIP ${TEMPLATE.zipName} と違う。`, `${TEMPLATE.resourceUrl} から ${name} を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。`);
  }
  const same = (existing?.出典 ?? []).some((s) => s.location === TEMPLATE.location && s.version === TEMPLATE.version);
  return { ...plain, 雛形: same ? '作り直さない' : '使う', 題名: TEMPLATE.title, 出典の場所: TEMPLATE.location, version: TEMPLATE.version, 状態: same ? '作り直さない' : '雛形を使う' };
}

export const sourceFile = (tmp, number) => path.join(tmp, `source-${number}.json`);

async function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 3 || argv.some((a) => !a) || !/^\d+$/.test(argv[2])) return stop(2, 'decide-rule-source.mjs の引数が、場所、一時フォルダ、番号の 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/decide-rule-source.mjs" "<ルールの場所>" "<一時フォルダのパス>" <番号> の形で、もう一度実行する。');
  const [location, tmp, number] = argv;
  let existing;
  try { existing = JSON.parse(fs.readFileSync(path.join(tmp, EXISTING_NAME), 'utf8')); } catch (e) { return stop(2, `${path.join(tmp, EXISTING_NAME)} を読めない(${e.code ?? 'JSON の形でない'})。`, '決定の記録を作るスキルをもう一度依頼する。'); }
  let r;
  try { r = await decide(location, existing); } catch (e) { if (e instanceof Stop) return stop(e.code, e.reason, e.next); throw e; }
  const out = { 番号: Number(number), ...r };
  try { fs.writeFileSync(sourceFile(tmp, number), JSON.stringify(out, null, 2) + '\n'); } catch (e) { return stop(2, `${sourceFile(tmp, number)} を書けない(${e.code ?? e.message})。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify(out) + '\n');
  return r.雛形 === '使わない' ? 0 : 3;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
