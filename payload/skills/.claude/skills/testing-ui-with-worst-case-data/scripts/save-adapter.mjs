#!/usr/bin/env node
// 目的: 点検の道が「DB」で作る範囲が「すべての流れ」のときに、合格したあとのアダプタと調べて合わせた記録と合わせ方と、画面を開けた役割と根拠(開く役割.json。画面を開く利用者が役割の名前のときだけ、このスクリプトが screen-user.js の関数 roleRecord の中身で一時フォルダに作る)を screens/<部品の名前>/ のファイルと比べ、プロジェクトが持つ部品の記録を準備情報の今の中身と比べ(project-parts.mjs record-preview)、中身の違うものがなければ、書く先にないファイルを写してから、準備の一式の work/worst-case/ を消す(make-db-tests.js --clean)。中身の違うものがあるときは、何も書かずに上書きするファイルの一覧を出す。--answer overwrite は、違うファイルも写して記録を書き、--answer keep は、何も写さず記録も書かない。--answer unasked(使う人に聞けなかったとき)は、keep と同じく何も写さず記録も書かずに、準備情報にアダプタの記録を足す方法の塊を一時フォルダの adapter-unasked.txt に書く。どれも最後に work/worst-case/ を消す。点検の道が「DB」で作る範囲が「点検用のデータと切り替えだけ」のときは work/worst-case/ を消すだけにし、点検の道が「DB」でないときは何もしない。
// 引数: --tmp <一時フォルダのパス> [--answer overwrite か keep か unasked]
// 読むもの: <一時フォルダ>/confirmed-input.json、adapter-notes.json、adjust.json、kit.json、target.json、<準備の一式のフォルダ>/work/worst-case/adapter.ts、<準備の一式のフォルダ>/screens/<部品の名前>/ のファイル、info/準備情報.json(project-parts.mjs が読む)、assets/e2e-layout.json(e2e-layout.mjs が読む)
// 書くもの: <準備の一式のフォルダ>/screens/<部品の名前>/ の adapter.ts、adapter-notes.json、adjust.json、開く役割.json と、info/準備情報.json の欄「プロジェクトが持つ部品」(project-parts.mjs record が書く)。--answer unasked のときは <一時フォルダ>/adapter-unasked.txt(show-results.js が読む)。<準備の一式のフォルダ>/work/worst-case/ を消す(make-db-tests.js --clean)
// 終了コード: 0 は済んだ(標準出力に「写した: <書く先>」「記録した: …」「書いた: <adapter-unasked.txt のパス>」と、make-db-tests.js --clean の行か「対象外: …」の行)。3 は上書きするファイルがある(標準出力に見出し「上書きするアダプタと記録と準備情報」と「- <パス>: …」の行。書かず、消さない)。2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { e2ePath } from './e2e-layout.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const screenUser = createRequire(import.meta.url)('./screen-user.js');
const FULL = 'すべての流れ';
const NOTHING = '雛形の何もしない形から作った';
// 使う人に聞けなかったときに書く、準備情報にアダプタの記録を足す方法の塊のファイルの名前(一時フォルダの中)。
const UNASKED = 'adapter-unasked.txt';
// 画面を開けた役割と根拠のファイルの名前(一時フォルダにも screens/<画面>/ にも同じ名前で置く)。
const ROLE_FILE = '開く役割.json';

class Stop extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
}

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if ((k !== '--tmp' && k !== '--answer') || argv[i + 1] === undefined) throw new Stop(`引数が「--tmp <一時フォルダのパス> [--answer overwrite か keep か unasked]」の形でない(${k})。`, 'SKILL.md の step の引数のとおりに、もう一度実行する。');
    a[k.slice(2)] = argv[++i];
  }
  if (!a.tmp) throw new Stop('引数 --tmp <一時フォルダのパス> がない。', 'SKILL.md の step の引数のとおりに、もう一度実行する。');
  if (a.answer !== undefined && !['overwrite', 'keep', 'unasked'].includes(a.answer)) throw new Stop(`--answer の値が overwrite か keep か unasked でない(${a.answer})。`, 'SKILL.md の step の引数のとおりに、もう一度実行する。');
  return a;
}

// 標準エラーの最初の行を、中止の理由の括弧に入れるため。
const firstLine = (s) => String(s || '').split('\n').find((l) => l.trim()) || '標準エラーなし';
// チャットに出すパスを、作業フォルダからの / 区切りの相対パスにそろえるため。
const rel = (p) => (path.relative(process.cwd(), path.resolve(p)) || '.').split(path.sep).join('/');

function readInput(tmp) {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8')); }
  catch (e) { throw new Stop(`${path.join(tmp, 'confirmed-input.json')} を読めない(${firstLine(e.message)})。`, 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'); }
}

// 一時フォルダの adapter-notes.json の hooks の、差し込み口の名前と what の組を読点で並べた 1 行。ないときは決まった 1 行。
function wroteOf(tmp) {
  const f = path.join(tmp, 'adapter-notes.json');
  if (!fs.existsSync(f)) return NOTHING;
  try {
    const hooks = JSON.parse(fs.readFileSync(f, 'utf8')).hooks;
    const line = (Array.isArray(hooks) ? hooks : []).map((h) => `${h.name}: ${h.what}`).join('、');
    return line || NOTHING;
  } catch (e) { throw new Stop(`${f} を読めない(${firstLine(e.message)})。`, 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'); }
}

// 写すファイルの組と、書く先と比べた結果(なし、同じ、違う)を決める。
function pairsOf(tmp, kit, screen) {
  const at = (n) => e2ePath(kit, 'screens/<画面>/' + n, { 画面: screen });
  const pairs = [];
  const notes = fs.existsSync(path.join(tmp, 'adapter-notes.json'));
  if (notes || !fs.existsSync(at('adapter.ts'))) pairs.push([path.join(e2ePath(kit, 'work/worst-case/**'), 'adapter.ts'), at('adapter.ts')]);
  if (notes) pairs.push([path.join(tmp, 'adapter-notes.json'), at('adapter-notes.json')]);
  if (fs.existsSync(path.join(tmp, 'adjust.json'))) pairs.push([path.join(tmp, 'adjust.json'), at('adjust.json')]);
  if (fs.existsSync(path.join(tmp, ROLE_FILE))) pairs.push([path.join(tmp, ROLE_FILE), at(ROLE_FILE)]);
  try {
    return pairs.map(([from, to]) => ({ from, to, result: fs.existsSync(to) ? (fs.readFileSync(to).equals(fs.readFileSync(from)) ? '同じ' : '違う') : 'なし' }));
  } catch (e) {
    throw new Stop(`写すアダプタと記録を、${rel(at(''))} のファイルと比べられない(${firstLine(e.message)})。`, `標準エラーの理由を確かめ、${rel(at(''))} のフォルダの権限を確かめてから、もう一度実行する。`);
  }
}

function node(args) { return spawnSync(process.execPath, args, { encoding: 'utf8' }); }

function clean(kit) {
  const r = node([path.join(HERE, 'make-db-tests.js'), '--clean', '--kit', kit]);
  if (r.status !== 0) throw new Stop(`${kit}/work/worst-case/ を消せない。`, 'そのフォルダを自分で消す。');
  return r.stdout;
}

// すべての流れが合格したので、画面を開けた役割と根拠を、一時フォルダに 開く役割.json として作る(次の実行の初めの値になる。ほかのファイルと同じく、比べてから写す)。画面を開く利用者が役割の名前のときだけ作る。一時フォルダに kit.json と target.json があるときだけ。
function makeRoleFile(tmp, kit, place) {
  fs.rmSync(path.join(tmp, ROLE_FILE), { force: true });
  if (!fs.existsSync(path.join(tmp, 'kit.json')) || !fs.existsSync(path.join(tmp, 'target.json'))) return;
  let record;
  try {
    record = screenUser.roleRecord(path.resolve(kit), path.resolve(tmp));
    if (record) fs.writeFileSync(path.join(tmp, ROLE_FILE), JSON.stringify(record, null, 2) + '\n');
  } catch (e) { throw new Stop(`画面を開けた役割を作れない(${firstLine(e.message)})。`, `一時フォルダの kit.json と target.json を読めるかと、${place} のフォルダの権限を確かめてから、もう一度実行する。`); }
}

function run(argv) {
  const a = parseArgs(argv);
  const inp = readInput(a.tmp);
  if (inp['点検の道'] !== 'DB') return { code: 0, out: '対象外: 点検の道が「DB」でない\n' };
  const kit = inp['準備の一式のフォルダ'];
  if (inp['作る範囲'] !== FULL) return { code: 0, out: clean(kit) };
  const screen = inp['部品の名前'];
  const place = rel(e2ePath(kit, 'screens/<画面>/', { 画面: screen }));
  makeRoleFile(a.tmp, kit, place);
  const pairs = pairsOf(a.tmp, kit, screen);
  const wrote = wroteOf(a.tmp);
  const adapterSrc = path.join(e2ePath(kit, 'work/worst-case/**'), 'adapter.ts');
  const pv = node([path.join(HERE, 'project-parts.mjs'), 'record-preview', '--kit', kit, '--screen', screen, '--adapter', adapterSrc, '--wrote', wrote, '--check', '合格']);
  if (pv.status !== 0) throw new Stop(`プロジェクトが持つ部品の記録を、準備情報の今の中身と比べられない(${firstLine(pv.stderr)})。`, `標準エラーの理由を確かめ、${kit}/info/準備情報.json を読めるかを確かめてから、もう一度実行する。`);
  const preview = pv.stdout.trim();
  const recordDiff = preview.startsWith('違う:');
  const diff = pairs.filter((p) => p.result === '違う');
  if (a.answer === undefined && (diff.length || recordDiff)) {
    const lines = ['**上書きするアダプタと記録と準備情報**'].concat(diff.map((p) => `- ${rel(p.to)}: 中身が違う`));
    if (recordDiff) lines.push(`- ${rel(preview.slice('違う:'.length).trim())}: 欄「プロジェクトが持つ部品」の screens/${screen}/adapter.ts の件を足すか直す`);
    return { code: 3, out: lines.join('\n') + '\n' };
  }
  const out = [];
  // 使う人に聞けなかったときは、何も写さず記録も書かずに、足さなかったものと足す方法の塊を、step 8-11 の表示のために一時フォルダに書く。
  const unwritten = pairs.filter((p) => p.result !== '同じ');
  if (a.answer === 'unasked' && (unwritten.length || recordDiff)) {
    const kept = unwritten.map((p) => rel(p.to)).concat(recordDiff ? [`${rel(preview.slice('違う:'.length).trim())} の欄「プロジェクトが持つ部品」の screens/${screen}/adapter.ts の件`] : []);
    const block = ['**準備情報にアダプタの記録を足す方法**', `- 足さなかったもの: ${kept.join('、')}`, '- 足す方法: 依頼の文に「既にあるアダプタと記録と準備情報を上書きする」と書いて、同じ依頼をもう一度実行する'].join('\n') + '\n';
    try { fs.writeFileSync(path.join(a.tmp, UNASKED), block); }
    catch (e) { throw new Stop(`${path.join(a.tmp, UNASKED)} を書けない(${firstLine(e.message)})。`, 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
    out.push(`書いた: ${path.join(a.tmp, UNASKED)}`);
  }
  if (a.answer !== 'keep' && a.answer !== 'unasked') {
    for (const p of pairs) {
      if (p.result === '同じ') continue;
      try {
        fs.mkdirSync(path.dirname(p.to), { recursive: true });
        fs.copyFileSync(p.from, p.to);
      } catch (e) { throw new Stop(`${rel(p.to)} を書けない。`, `${place} のフォルダの権限を確かめてから、もう一度実行する。`); }
      out.push(`写した: ${rel(p.to)}`);
    }
    if (recordDiff) {
      const rc = node([path.join(HERE, 'project-parts.mjs'), 'record', '--kit', kit, '--screen', screen, '--wrote', wrote, '--check', '合格']);
      if (rc.status !== 0) throw new Stop(`${kit} の準備情報に、プロジェクトが持つ部品の記録を書けない(${firstLine(rc.stderr)})。`, `${kit}/info/準備情報.json の権限を確かめてから、もう一度実行する。`);
      out.push(`記録した: ${rc.stdout.trim()}`);
    }
  }
  return { code: 0, out: (out.length ? out.join('\n') + '\n' : '') + clean(kit) };
}

function main(argv) {
  try {
    const r = run(argv);
    process.stdout.write(r.out);
    return r.code;
  } catch (e) {
    const next = e instanceof Stop ? e.next : '標準エラーの理由を確かめてから、もう一度実行する。';
    process.stderr.write(`理由: ${e.message}\nユーザーが次にすること: ${next}\n`);
    return 2;
  }
}

process.exit(main(process.argv.slice(2)));
