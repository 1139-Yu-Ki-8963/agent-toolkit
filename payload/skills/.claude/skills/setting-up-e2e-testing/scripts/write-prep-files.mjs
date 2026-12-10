#!/usr/bin/env node
// 目的: assets/ の雛形から、e2e のフォルダの準備のファイルを書く。スキルが作り直してよいファイルは毎回書き直し、プロジェクトが持つファイルは、ないときだけ頭の 2 行(雛形の名前と版、持ち主)を付けて書き、あるときは上書きせずに、雛形の版が新しければ差分と直す提案を出す。--only のときは、書くファイルを 1 本に絞る。--compare のときは、何も書かずに、ファイルごとに今の中身と比べた結果だけを出す
// 引数: [--compare] "<e2e のフォルダ>" <実行のたびに立てて止める か 起動済みのテスト専用の環境を使う> [--case <工程>] [--only <e2e のフォルダからのパス>](--only の値は、--compare の出力の行のパスと同じ字。--compare とは組み合わせない)
// 読むもの: このスクリプトの 1 つ上の assets/ の雛形、assets/e2e-layout.json(scripts/e2e-layout.mjs から)、<e2e のフォルダ> の書く先の今の中身
// 書くもの: <e2e のフォルダ> の package.json、.npmrc、e2e.config.ts、lib/run-e2e.mjs、lib/準備の確かめ-土台.e2e.ts、lib/users.mjs、lib/auth.setup.e2e.ts、lib/fixtures.ts、lib/services/db.ts、lib/services/state.ts、lib/services/app-data.ts、--case のときは cases/<工程>/準備の確かめ.e2e.ts(--compare のときは書かず、ファイルごとに「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 1 行を標準出力に出す。プロジェクトが持つファイルがあるときは、書かないので「同じ」とする)
// 終了コード: 0 は書けた(プロジェクトが持つファイルを残したときも 0)。2 は呼び出しの誤りか、雛形を読めないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layout, e2ePath } from './e2e-layout.mjs';

const PREP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
// データベースの用意の形ごとに、lib/services/db.ts に写す雛形を決めるため
const SHAPES = { '実行のたびに立てて止める': 'db-start-stop.ts', '起動済みのテスト専用の環境を使う': 'db-running.ts' };
// 雛形ごとの版。雛形の中身を変えたときは、その雛形の版を上げる(プロジェクトが持つファイルに、差分と直す提案を出すため)。
export const TEMPLATES = [
  { src: 'package.json', to: 'package.json', version: '1.0.0' },
  { src: 'npmrc', to: '.npmrc', version: '1.0.0' },
  { src: 'e2e.config.ts', to: 'e2e.config.ts', version: '1.0.0' },
  { src: 'run-e2e.mjs', to: 'lib/run-e2e.mjs', version: '1.0.0' },
  { src: '準備の確かめ-土台.e2e.ts', to: 'lib/準備の確かめ-土台.e2e.ts', version: '1.0.0' },
  { src: 'users.mjs', to: 'lib/users.mjs', version: '1.0.0' },
  { src: 'auth.setup.e2e.ts', to: 'lib/auth.setup.e2e.ts', version: '1.0.0' },
  { src: 'fixtures.ts', to: 'lib/fixtures.ts', version: '1.0.0' },
  { src: 'shape', to: 'lib/services/db.ts', place: 'lib/services/**', version: '1.0.0' },
  { src: 'state.ts', to: 'lib/services/state.ts', place: 'lib/services/**', version: '1.0.0' },
  { src: 'app-data.ts', to: 'lib/services/app-data.ts', place: 'lib/services/**', version: '1.0.0' },
  { src: 'cases-準備の確かめ.e2e.ts', to: 'cases/<工程>/準備の確かめ.e2e.ts', version: '1.0.0', caseOnly: true },
];
const PROJECT_LINE = layout.projectHeader[1];
// 雛形の名前と版を頭の 1 行目に入れ、2 行目に持ち主の行を置くため
const headOf = (name, version) => [layout.projectHeader[0].replace('<雛形の名前> <版>', `${name} ${version}`), PROJECT_LINE];
const ownerOf = (t) => layout.places.find((p) => p.path === (t.place ?? t.to)).owner;
// 版の大小を、数の組で比べる(1.10.0 は 1.9.0 より新しい)。
const newer = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

export function main(args) {
  // --compare は、書く前に比べる step が、書かずに比べた結果だけを得るため
  const compare = args[0] === '--compare';
  const argv = compare ? args.slice(1) : args;
  const usage = (m) => { console.error(`呼び出しの誤り: ${m}。node write-prep-files.mjs [--compare] "<e2e のフォルダ>" <${Object.keys(SHAPES).join(' か ')}> [--case <工程>] [--only <e2e のフォルダからのパス>] の形で実行する`); return 2; };
  const [dir, shape, ...opts] = argv;
  let step;
  // --only は、書く step が、書くファイルごとに 1 件ずつ回して、中身が同じファイルを飛ばすため
  let only = null;
  for (let i = 0; i < opts.length; i += 2) {
    if (opts[i] === '--case' && opts[i + 1] && step === undefined) step = opts[i + 1];
    else if (opts[i] === '--only' && opts[i + 1] && only === null && !compare) only = opts[i + 1];
    else return usage('引数の形が違う');
  }
  if (!dir || !SHAPES[shape]) return usage('引数の形が違う');
  if (!fs.existsSync(dir)) return usage(`e2e のフォルダがない: ${dir}`);
  const app = path.basename(path.resolve(dir, '..'));
  let matched = false;
  for (const t of TEMPLATES) {
    if (t.caseOnly && !step) continue;
    const src = path.join(PREP, t.src === 'shape' ? SHAPES[shape] : t.src);
    let body;
    try { body = fs.readFileSync(src, 'utf8'); } catch { return usage(`雛形を読めない: ${src}(スキルを入れ直す)`); }
    // 置き場が「lib/services/**」のファイルは、置き場を定義で確かめてから、その下のファイルの名前を足す。
    const target = t.place ? path.join(e2ePath(dir, t.place), path.basename(t.to)) : e2ePath(dir, t.to, step ? { 工程: step } : {});
    const rel = path.relative(dir, target).split(path.sep).join('/');
    if (only !== null && rel !== only) continue;
    matched = true;
    const name = `${t.to} の雛形`;
    const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    // package.json の <アプリの名前> だけを、アプリのリポジトリのフォルダの名前で埋めるため
    const after = t.src === 'package.json' ? body.replace('<アプリの名前>', app) : body;
    if (compare) {
      const project = ownerOf(t) === 'プロジェクト';
      console.log(`${before === null ? 'ない' : project || before === after ? '同じ' : '違う'}: ${rel}${project && before !== null ? '(プロジェクトが持つ。書かない)' : ''}`);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (ownerOf(t) === 'プロジェクト') {
        console.log(`部品: ${JSON.stringify({ file: rel, template: name, version: t.version })}`);
        if (before === null) { fs.writeFileSync(target, [...headOf(name, t.version), body].join('\n')); console.log(`書いた: ${rel}(プロジェクトが持つ。初回だけ雛形から書いた。<…> を、調べた中身で埋める)`); continue; }
        // 頭の行から、書いたときの雛形の版を読む。頭の行がないファイルは、雛形より前に書かれたものとして版 0.0.0 とする。
        const m = before.match(/^\/\/ 雛形: .* ([0-9]+\.[0-9]+\.[0-9]+)$/m);
        const had = m ? m[1] : '0.0.0';
        if (!newer(t.version, had)) { console.log(`そのまま: ${rel}(プロジェクトが持つ。上書きしない)`); continue; }
        // 差分は、雛形にあってファイルにない行(+)と、ファイルにあって雛形にない行(-)の一覧で出す。中身は改造されているので、行の対応は取らない。
        const now = new Set(before.split('\n'));
        const tpl = new Set(body.split('\n'));
        console.log(`雛形が新しい: ${rel}(書いたときの版 ${had}、今の雛形の版 ${t.version})。上書きしない。直す提案は、次の + の行を、このファイルの改造を残して入れること`);
        for (const l of body.split('\n')) if (l.trim() && !now.has(l)) console.log(`+ ${l}`);
        for (const l of before.split('\n')) if (l.trim() && !tpl.has(l) && !l.startsWith('// 雛形: ') && l !== PROJECT_LINE) console.log(`- ${l}`);
        continue;
      }
      if (before === after) { console.log(`変更なし: ${rel}`); continue; }
      fs.writeFileSync(target, after);
      // 改行を含まない山かっこがあるかで、埋める所が残るかを知らせるため
      console.log(`書いた: ${rel}(スキルが作り直してよい。${/<[^<>\n]+>/.test(after) ? '<…> を、準備情報の値で埋める' : '埋める所はない'})`);
    } catch (e) {
      return usage(`${rel} を書けない(${e.message})`);
    }
  }
  if (only !== null && !matched) return usage(`--only のパス「${only}」が、書くファイルのどれでもない(--compare の出力の行のパスを渡す)`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
