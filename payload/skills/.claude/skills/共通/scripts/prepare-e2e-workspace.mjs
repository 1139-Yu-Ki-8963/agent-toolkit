#!/usr/bin/env node
// 目的: 作業のフォルダの用意の書く先(作業のフォルダ work/.e2e/、git の除外のファイル、前の突き合わせの写し、工程を渡したときだけ記録 cases/<工程>/記録.json)を集め、今の中身と比べる。--write のときは、比べた結果が「同じ」でない書く先だけを書く。このファイルの prepareFolder は、e2e/work/.e2e/、git の除外のファイル、前の突き合わせの写しを書く(決まり/e2eを動かす.json の行 prepare-e2e-folder が呼ぶ。argv は [--compare か --only <work か exclude か prev>] "<アプリのリポジトリのパス>" ["<工程>"]。--only は書く先を 1 つに絞り、--compare は何も書かずに書く先ごとに比べた結果を出す。0 は書けた、2 は呼び出しの誤りか git のコマンドか書き込みの失敗。harness は工程と prev を受け取らない)
// 引数: なし(決まり/e2eを動かす.json の行 prepare-e2e-workspace が prepareWorkspace を呼ぶ)。argv は <--compare か --write> "<アプリのリポジトリのパス>" と、data は ["<工程>"]、harness は ["<phase の名前>=<始めた時刻>=<終えた時刻>"...]
// 読むもの: このスキルの 決まり/e2eを動かす.json の行 find-legacy-kit と test-cases.mjs が読むもの、1 つ上の assets/記録の初め.json、<アプリのリポジトリのパス>/e2e/cases/<工程>/記録.json、git のコマンドの出力
// 書くもの: --compare のときはなし。--write のときは、prepareFolder の --only が書く e2e/work/.e2e/、git の除外のファイルの追加する行、前の突き合わせの写しと、記録 cases/<工程>/記録.json(ないときだけ、欄「節」が空の雛形を書く。今の記録.json が記録の形に合うときは「同じ」として書かない)。どちらも、書く先の一覧と比べた結果の JSON を標準出力に出し、中止するときは「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す
// 終了コード: --compare は、0 は書く先がすべて「同じ」、5 は「違う」か「ない」の書く先がある。--write は、0 は書けた。1 は中止(見分けられない、比べられない、書けない)。2 は呼び出しの誤り
// 前の形の一式と古い名前のファイル(assets/e2e-layout.json の renamed の from)は、止めずに、find-legacy-kit.mjs が出す移す手順を、出力の JSON の欄「移す手順」に入れる。
// 2 つ以上の step が使う理由: 引数の違い
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { gitLinePrefix } from './git-line-prefix.mjs';
import { validateRecord } from './test-cases.mjs';
import { judgeSync } from './shared/確かめる.mjs';
import { 止まる文 } from './shared/止まる文.mjs';

// e2e/ の秘密の値と、作業のファイルと、入れた部品を git に載せず、e2e/node_modules は末尾に / を付けずに環境の node_modules へのリンクも除くため
const E2E_LINES = ['e2e/secrets/', 'e2e/work/', 'e2e/node_modules', 'e2e/.npm-cache/', 'e2e/.config/'];
// 突き合わせがまだないときの前の写しを、行と提案が 0 件の突き合わせの JSON で作るため
const headOf = (step) => `${JSON.stringify({ 工程: step, 行: [], テストケースの修正の提案: [] }, null, 2)}\n`;
// harness は、工程を持たないスキル(setting-up-e2e-test-harness)のとき真
export function prepareFolder(argv, { harness = false } = {}) {
  // --compare は、書く前に比べる step が、書かずに比べた結果だけを得るため
  const compare = argv[0] === '--compare';
  // --only は、書く step が、書く先ごとに 1 件ずつ回して、中身が同じ書く先を飛ばすため
  const ONLY = harness ? ['work', 'exclude'] : ['work', 'exclude', 'prev'];
  const onlyGiven = argv[0] === '--only';
  const only = onlyGiven ? argv[1] : null;
  const [appPath, ...rest] = argv.slice(compare ? 1 : onlyGiven ? 2 : 0);
  const stage = harness ? undefined : rest[0];
  const extra = harness ? rest : rest.slice(1);
  const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
  if (!appPath || stage === '' || extra.length > 0) stop('引数が足りないか多い', `node scripts/shared/e2eを動かす.mjs scripts/決まり/e2eを動かす.json prepare-e2e-folder [--compare か --only <${ONLY.join(' か ')}>] "<アプリのリポジトリのパス>"${harness ? '' : ' [<工程>]'} の形で実行し直す`);
  if (onlyGiven && !ONLY.includes(only)) stop(`--only の値「${only ?? ''}」が ${ONLY.join('、')} のどれでもない`, `--only のあとに ${ONLY.join('か')} を渡して実行し直す`);
  if (only === 'prev' && stage === undefined) stop('工程を渡さずに --only prev を渡した', '前の突き合わせの写しは工程ごとに書くので、工程を渡すか、--only prev を渡さずに実行し直す');
  const doing = (k) => only === null || only === k;
  const git = spawnSync('git', ['-C', appPath, 'rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8' });
  if (git.status !== 0) stop(`git の除外のファイルのパスを決められない(${git.stderr.trim()})`, 'アプリのリポジトリのパスが git のリポジトリのフォルダを指すかを確かめ、直して実行し直す');
  const excludePath = path.resolve(appPath, git.stdout.trim());
  // git の除外のファイルの行は、git のルートからのパスとして読まれるので、アプリのリポジトリが git のルートの下のフォルダのときは、ルートからのパス(git のルートのときは空)を行の前に付けるため
  const prefix = spawnSync('git', ['-C', appPath, 'rev-parse', '--show-prefix'], { encoding: 'utf8' });
  if (prefix.status !== 0) stop(`git のルートからのパスを決められない(${prefix.stderr.trim()})`, 'アプリのリポジトリのパスが git の作業ツリーの中のフォルダを指すかを確かめ、直して実行し直す');
  const linePrefix = gitLinePrefix(prefix.stdout);
  const LINES = E2E_LINES.map((l) => `${linePrefix}${l}`);
  // 行の末尾の空白は git が読まないので除き、先頭の空白は git がフォルダの名前の字として読むので残して、今ある行と比べるため
  const linesOf = (text) => new Set(text.split('\n').map((s) => s.trimEnd()));
  // 前の写しに書く中身を、書くときと比べるときで同じにするため
  const prevOf = () => {
    const match = path.join(appPath, 'e2e', 'cases', stage, '突き合わせ.json');
    return { match, prev: path.join(appPath, 'e2e', 'work', '.e2e', `突き合わせ-${stage}.前.json`), body: fs.existsSync(match) ? fs.readFileSync(match, 'utf8') : headOf(stage) };
  };
  if (compare) {
    try {
      const work = path.join(appPath, 'e2e', 'work', '.e2e');
      console.log(`${fs.existsSync(work) ? '同じ' : 'ない'}: ${work}`);
      const now = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : null;
      const have = linesOf(now ?? '');
      const add = LINES.filter((l) => !have.has(l));
      console.log(`${now === null ? 'ない' : add.length === 0 ? '同じ' : '違う'}: ${excludePath}`);
      for (const l of add) console.log(`追加する行: ${l}`);
      if (stage !== undefined) {
        const { prev, body } = prevOf();
        console.log(`${!fs.existsSync(prev) ? 'ない' : fs.readFileSync(prev, 'utf8') === body ? '同じ' : '違う'}: ${prev}`);
      }
    } catch (e) {
      stop(`読めない(${e.message})`, 'アプリのリポジトリの .git/info と e2e/ の読み取りの権限を確かめ、直して実行し直す');
    }
    process.exit(0);
  }
  try {
    // 前の写しは work/.e2e/ の下に書くので、--only prev のときも、フォルダを作る
    if (doing('work') || doing('prev')) fs.mkdirSync(path.join(appPath, 'e2e', 'work', '.e2e'), { recursive: true });
    if (doing('work')) console.log(`作業のフォルダ: ${path.join(appPath, 'e2e', 'work', '.e2e')}`);
    if (doing('exclude')) {
      fs.mkdirSync(path.dirname(excludePath), { recursive: true });
      const now = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : '';
      const have = linesOf(now);
      const add = LINES.filter((l) => !have.has(l));
      if (add.length > 0) fs.appendFileSync(excludePath, (now === '' || now.endsWith('\n') ? '' : '\n') + add.join('\n') + '\n');
      console.log(`git の除外のファイル: ${excludePath}`);
      for (const l of add) console.log(`追加した行: ${l}`);
      console.log(`追加した行の数: ${add.length}`);
    }
    if (harness || !doing('prev')) process.exit(0);
    // 突き合わせを書く前の写し。phase 8 に戻るやり直しでは、この step を通らないので、写しを取り直さない(準備の検査 6 の proposals が、人の承認と比べる)。
    // 工程を渡さないとき(テストケースの JSON を受け取らない呼び出し)は、突き合わせを作らないので、写しも作らない。
    if (stage === undefined) { console.log('前の突き合わせの写し: 作らない(工程がない)'); process.exit(0); }
    const { match, prev, body } = prevOf();
    if (fs.existsSync(prev) && fs.readFileSync(prev, 'utf8') === body) console.log(`変更なし: ${prev}`);
    else if (fs.existsSync(match)) { fs.copyFileSync(match, prev); console.log(`前の突き合わせの写し: ${prev}(写した)`); }
    else { fs.writeFileSync(prev, headOf(stage)); console.log(`前の突き合わせの写し: ${prev}(行と提案が 0 件の JSON で作った)`); }
  } catch (e) {
    stop(`書けない(${e.message})`, 'アプリのリポジトリの .git/info と e2e/work/.e2e/ の書き込みの権限を確かめ、直して実行し直す');
  }
}

// argv は呼び出しの引数。skillDir はスキルのフォルダ。harness は、工程を持たず、記録を info/記録.json に書くスキル(setting-up-e2e-test-harness)のとき真
export async function prepareWorkspace(argv, { skillDir, harness = false }) {
let mode, appPath, stage;
let times = [];
if (harness) {
  const rest = argv.slice(1);
  mode = argv[0];
  const usage = () => { console.error(止まる文('呼び出しの誤り: 引数が足りないか違う。', 'node scripts/shared/e2eを動かす.mjs scripts/決まり/e2eを動かす.json prepare-e2e-workspace <--compare か --write> "<アプリのリポジトリのパス>" ["<phase の名前>=<始めた時刻>=<終えた時刻>"...] の形で実行し直す')); process.exit(2); };
  // 「=」を 2 つ持つ引数を時刻の引数とし、ほかを位置の引数とする。時刻の引数は、位置の引数のあとにだけ置ける
  const isTime = (a) => a.split('=').length === 3;
  const firstTime = rest.findIndex(isTime);
  const plain = firstTime < 0 ? rest : rest.slice(0, firstTime);
  times = firstTime < 0 ? [] : rest.slice(firstTime);
  if (!['--compare', '--write'].includes(mode) || plain.length !== 1 || plain.some((a) => !a) || times.some((t) => !isTime(t))) usage();
  [appPath] = plain;
} else {
  const [m, ...rest] = argv;
  mode = m;
  const usage = () => { console.error(止まる文('呼び出しの誤り: 引数が足りないか違う。', 'node scripts/shared/e2eを動かす.mjs scripts/決まり/e2eを動かす.json prepare-e2e-workspace <--compare か --write> "<アプリのリポジトリのパス>" ["<工程>"] の形で実行し直す')); process.exit(2); };
  if (!['--compare', '--write'].includes(mode) || ![1, 2].includes(rest.length) || rest.some((a) => !a)) usage();
  [appPath, stage] = rest;
}
const abort = (reason, next, code = 1) => { console.error(止まる文(reason, next)); process.exit(code); };
// 記録を JSON として読めないかと、記録の形に合わないかの合否は、決まり/まとめ.sql/記録の形の外れ.sql が決める。返すのは、止めるときの問題(理由、直し方、終了)。欄の名前と工程の NUL と片方だけのサロゲートを元の字で出し、比べるため、事実は字を守る
const badRecordOf = (事実) => judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/記録の形の外れ.sql', import.meta.url)), inputs: { 事実: { 中身: 事実 } }, 守る: ['事実'] }).問題[0];
const firstLine = (r) => `${r.stderr || ''}${r.stdout || ''}`.split('\n').find((l) => l.trim()) ?? '';
const table = path.join(skillDir, 'scripts', '決まり/e2eを動かす.json');
  // 共通の部品は、スキルにあればそれを、共通/ に移っていればこのファイルの隣の物を使う
  const part = (file) => (fs.existsSync(path.join(skillDir, 'scripts', file)) ? path.join(skillDir, 'scripts', file) : path.join(path.dirname(fileURLToPath(import.meta.url)), file));
  const node = (script, args) => spawnSync(process.execPath, [part(script), ...(script === 'shared/e2eを動かす.mjs' ? [table] : []), ...args], { encoding: 'utf8' });
const git = (args) => spawnSync('git', ['-C', appPath, ...args], { encoding: 'utf8' });
const e2e = path.join(appPath, 'e2e');
const stageArgs = stage === undefined ? [] : [stage];

// 前の形の一式と古い名前のファイルの移す手順と、置き場ごとの扱い(上書き、上書きしない、新しく作る)を得るため
const legacy = node('shared/e2eを動かす.mjs', ['find-legacy-kit', e2e, '--places', ...stageArgs]);
if (legacy.status !== 0) abort(`前の形の一式を見分けられない(${firstLine(legacy)})。`, 'スキルのフォルダに scripts/決まり/e2eを動かす.json と assets/e2e-layout.json があるかを確かめてから、もう一度依頼する。');
const lout = legacy.stdout.split('\n');
const legacyKit = lout.includes('前の形の一式: ある') ? 'ある' : 'ない';
const renamed = lout.includes('古い名前のファイル: ある') ? 'ある' : 'ない';
const moves = lout.filter((l) => l.startsWith('移す手順: ')).map((l) => l.slice('移す手順: '.length));
// 「書く先: <扱い>: <パス>」の行から、扱いとパスを取り出すため
const places = lout.filter((l) => l.startsWith('書く先: ')).map((l) => { const [, how, p] = l.match(/^書く先: ([^:]+): (.*)$/); return { 扱い: how, パス: p }; });

const ex = git(['rev-parse', '--git-path', 'info/exclude']);
if (ex.status !== 0) abort(`git の除外のファイルのパスを決められない(${firstLine(ex)})。`, `${appPath} で git のコマンドが実行されるかを確かめてから、もう一度依頼する。`);
// 出力が相対のパスのときは、アプリのリポジトリのパスからのパスにするため
const excludePath = path.resolve(appPath, ex.stdout.trim());
const dirs = git(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
if (dirs.status !== 0) abort(`git の除外のファイルが効く範囲を決められない(${firstLine(dirs)})。`, `${appPath} で git のコマンドが実行されるかを確かめてから、もう一度依頼する。`);
const [gitDir, commonDir] = dirs.stdout.trim().split('\n').map((s) => s.trim());
// 2 行が違うときは worktree で、除外のファイルは本体のリポジトリにあり、本体とすべての worktree に効くため
const scope = gitDir === commonDir ? 'このリポジトリだけ' : `本体のリポジトリ ${path.dirname(commonDir)} の作業のフォルダと、そのすべての worktree`;

const cmp = node('shared/e2eを動かす.mjs', ['prepare-e2e-folder', '--compare', appPath, ...stageArgs]);
if (cmp.status !== 0) abort(`作業のフォルダか git の除外のファイルを今の中身と比べられない(${firstLine(cmp)})。`, `${appPath} と git の除外のファイルを読めるかを確かめてから、もう一度依頼する。`);
const cout = cmp.stdout.split('\n');
const addLines = cout.filter((l) => l.startsWith('追加する行: ')).map((l) => l.slice('追加する行: '.length));
const names = harness ? ['work', 'exclude'] : ['work', 'exclude', 'prev'];
// 「同じ」「違う」「ない」で始まる行を選び、比べた結果とパスを取り出すため
const results = cout.filter((l) => /^(同じ|違う|ない): /.test(l)).map((l, i) => { const [, r, p] = l.match(/^(同じ|違う|ない): (.*)$/); return { 書く先の名前: names[i], 結果: r, パス: p }; });

let record;
let recordPath;
if (harness) {
  // 記録の初めの中身は、このスキルの assets/記録の初め.json の時刻の行を phase の時刻で埋めたもの(時刻がないときは「なし」)。記録は工程を持たないので、いつも e2e/info/記録.json に書き、書く前に shared/まとめ.sql/記録.sql と同じ検査を通す
  recordPath = path.join(e2e, 'info', '記録.json');
  const template = JSON.parse(fs.readFileSync(path.join(skillDir, 'assets', '記録の初め.json'), 'utf8'));
  const timeRows = times.length > 0 ? times.map((t) => { const [n, s, e] = t.split('='); return { 段: n, 始めた時刻: s, 終えた時刻: e }; }) : [{ 段: 'なし', 始めた時刻: 'なし', 終えた時刻: 'なし' }];
  const first = timeRows[0].始めた時刻;
  const section = template.節[0];
  section.手順ごとの時刻 = timeRows;
  section.実行したコマンド = section.実行したコマンド.map((c) => ({ ...c, 時刻: first, コマンド: c.コマンド.replace('<アプリのリポジトリのパス>', () => appPath).replaceAll('<SKILL.md があるフォルダ>', () => skillDir) }));
  const badRecord = badRecordOf({ bad: validateRecord(template, 'ファイル') })?.理由;
  if (badRecord) abort(`記録の初めが記録の形に合わない(${badRecord})。`, 'スキルの assets/記録の初め.json を直してから、もう一度依頼する。');
  record = `${JSON.stringify(template, null, 2)}\n`;
  let recordNow = null;
  if (fs.existsSync(recordPath)) {
    try { recordNow = fs.readFileSync(recordPath, 'utf8'); } catch { abort(`${recordPath} を読めない。`, `${recordPath} の読み取りの権限を確かめてから、もう一度依頼する。`); }
  }
  results.push({ 書く先の名前: 'record', 結果: recordNow === null ? 'ない' : recordNow === record ? '同じ' : '違う', パス: recordPath });
} else {
  // 記録の初めの中身は、このスキルの assets/記録の初め.json の山かっこを工程で埋めたもの。今の記録.json が記録の形に合い、欄「工程」が渡した工程と同じときは、前の節を残すので「同じ」とする。工程を渡さないときは、記録を持たない。
  recordPath = stage === undefined ? undefined : path.join(e2e, 'cases', stage, '記録.json');
  if (recordPath !== undefined) {
    record = `${JSON.stringify(JSON.parse(fs.readFileSync(path.join(skillDir, 'assets', '記録の初め.json'), 'utf8').replace('<工程>', () => stage)), null, 2)}\n`;
    let state = 'ない';
    if (fs.existsSync(recordPath)) {
      let now;
      // 読めなかったことを事実として渡し、止めるかは SQL が決めるため
      let unreadable = false;
      try { now = JSON.parse(fs.readFileSync(recordPath, 'utf8')); } catch { unreadable = true; }
      const bad = badRecordOf(unreadable ? { 読めない: true, 道: recordPath } : { bad: validateRecord(now), 記録: now, stage, 道: recordPath });
      if (bad) abort(bad.理由, bad.直し方, bad.終了);
      state = '同じ';
    }
    results.push({ 書く先の名前: 'record', 結果: state, パス: recordPath });
  }
}
for (const r of results) r.前からあった = r.結果 !== 'ない';

const out = () => console.log(JSON.stringify({ 作業のフォルダのパス: e2e, 'git の除外のファイルのパス': excludePath, 'git の除外のファイルが効く範囲': scope, 書く先: places, 前の形の一式: legacyKit, 古い名前のファイル: renamed, 移す手順: moves, 追加する行: addLines, ...(harness ? { 記録のパス: recordPath } : {}), 書く先の比べた結果: results }, null, 2));
if (mode === '--compare') {
  out();
  process.exit(results.some((r) => r.結果 !== '同じ') ? 5 : 0);
}
for (const r of results) {
  if (r.結果 === '同じ') continue;
  if (r.書く先の名前 === 'record') {
    try { fs.mkdirSync(path.dirname(recordPath), { recursive: true }); fs.writeFileSync(recordPath, record); } catch { abort(`${recordPath} を書けない。`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`); }
  } else {
    const w = node('shared/e2eを動かす.mjs', ['prepare-e2e-folder', '--only', r.書く先の名前, appPath, ...stageArgs]);
    if (w.status !== 0) abort(`作業のフォルダか git の除外のファイル${harness ? '' : 'か前の突き合わせの写し'}を書けない(${firstLine(w)})。`, `${appPath} と git の除外のファイルに書けるかを確かめてから、もう一度依頼する。`);
  }
  r.この実行で書いた = true;
}
out();
process.exit(0);
}
