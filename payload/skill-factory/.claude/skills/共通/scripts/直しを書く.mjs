#!/usr/bin/env node
// 目的: 画面の直しのスキル(fixing-ui-against-design-md、fixing-ui-alignment、fixing-ui-breakage)の直しを書く、ただ 1 本のプログラム。3 つのスキルが同じ中身の写しを持つ
//   指摘の書く(fixing-ui-against-design-md): 直しの査読の合格の記録と今の中身が同じ直しだけを書き、書く前のファイルを一時フォルダに写し、直した指摘と直した行を <指摘の一覧のフォルダ>/直した行.json に記録する。形とつながりは、書く前と書いた直後に確かめる。中身が今と同じファイルは書かない
//   案: 実行者が書いた 直しの記入.json を確かめ、DESIGN.md の決まりと両立しない指摘を人が決める件に移し、残りの直しをファイルごとの直しの組と直しの案にする。直しは一時フォルダの写しに当てて、位置が決まるかを確かめる。整列は、変えてはいけない指定と、共有の変数を使うほかのファイルを調べる。崩れは、点検のスキルが組み込んだ切り替えが残るかを確かめる
//   書く: 承認を得た直しだけを、画面のファイルに書く。承認のあとにファイルか直しの組が変わっていれば、1 つも書かない。書く前のファイルを一時フォルダに写す。整列は、書く前に承認の記録を追記し、直さないと決めたずれを動作「直さない」で一覧に追加する
//   直さない(整列と崩れ): 直さないと決めた件が 1 件以上のときだけ、<プロジェクトのフォルダ>/ui-check-results/ の直さないと決めた一覧に追加する
//   確かめる(整列だけ): 書いた画面のファイルが書いた直後のハッシュと同じで、直さないと決めたずれの一覧と、直しの承認の記録が、形のファイルに合い、この回の件を持つかを確かめる
// 引数: <整列|崩れ|指摘> <案|書く|直さない|確かめる|報告> "<一時フォルダのパス>"(報告は、続けて --checks '<確かめのコマンドの結果の JSON の配列>')。報告の行の決まりは、指摘は assets/手順の進め方/直しの報告.md。指摘の報告の終了コード 5 は、表示を出したが、結果のフォルダの直下に、スキルの出力でないものがある
// 2 つ以上の step が使う理由: 引数の違い
// 読むもの: <一時フォルダのパス>/選んだ指摘.json、選んだ指摘の中身.json、直しの記入.json、直しの案.json、承認する直し.json、直しの組-<連番>.json、元のファイルの一覧.json、直すファイル、DESIGN.md。整列は、プロジェクトの画面のファイル(変数を使う所を探すとき)と ui-check-results/ の一覧と承認の記録も読む。部品の apply-fixes.js(子のプロセスで実行する)。まとめ.sql/受け渡しの止め.sql(読み書きする JSON の合否と止まるときの文。確かめる.mjs が動かす)
// 書くもの: 案は <一時フォルダのパス>/直しの案.json、直しの組-<連番>.json、人が決める件.json、承認する直し.json、写し/。書くは、直しの案の「書く」のファイル、<一時フォルダのパス>/元のファイル/ と 元のファイルの一覧.json、整列は <プロジェクトのフォルダ>/ui-check-results/ の承認の記録と一覧。確かめるは、なし
// 終了コード: 0 は終わった(確かめるは、同じ)。案の 1 は 直しの記入.json の外れ、6(整列だけ)は書いたが、書き換える画面のファイルも、直さないと決めたずれもない。書くと確かめるの 1 は、承認のあとか書いたあとに中身が変わったか、書けないか、この回の件がない。2 は呼び出しの誤りか読む JSON の誤りか、整列の答えが「決まらない」の指摘があるか、想定していない誤り
import スキル from './スキル.js';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sarif from './sarif-findings.js';
import { judgeSync, 字を替える } from './shared/確かめる.mjs';
import { Trouble, failure, misfits, mustFit, onUnexpected, parseJson, readChecked, stop, writeBytes } from './shared/受け渡しを止める.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';

const require = createRequire(import.meta.url);
const { findTarget, identitiesOf } = sarif;

const HERE = path.dirname(fileURLToPath(import.meta.url));

// JSON を書き、書いた直後に形を確かめる
function writeChecked(file, value, schema, options) {
  const wrote = writeBytes(file, `${JSON.stringify(value, null, 2)}\n`);
  mustFit(file, schema, options);
  return wrote;
}

const shaOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const AGAIN = { next: '直す番号を書いて、もう一度依頼する。' };
// DESIGN.md の引用を、改行と空白の違いを除いて比べるために、空白の並びを 1 つにそろえる
const oneLine = (s) => s.replace(/\s+/g, ' ').trim();
const inside = (dir, file) => { const r = path.relative(dir, file); return r !== '' && r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };
const run = (name, ...args) => spawnSync(process.execPath, [path.join(HERE, name), ...args], { encoding: 'utf8' });

// ---- 整列の直しで変えてはいけない指定と、共有の変数。名前の取り出しと決まりは、決まり/まとめ.sql/直しを書くの確かめ.sql の表「変えた名」が持つ
const changedIn = (before, after) => judgeFix('変えた名', { pairs: [{ before, after }] }).出す物;
export const forbiddenIn = (before, after) => changedIn(before, after).禁止;
export const variablesIn = (before, after) => changedIn(before, after).変数;

// 変数を使う所を探すファイルを、拡張子で画面のファイルだけに絞る
const SCREEN_FILE = /\.(?:html?|css|scss|sass|less|m?jsx?|tsx?|vue|svelte|astro)$/;
const OUTSIDE = new Set(['node_modules', 'e2e', 'dist', 'build', 'coverage']);
export function usersOf(project, name, self) {
  const found = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || OUTSIDE.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      // 名前の後ろに語が続く別の変数(--gap と --gap-lg)を、同じ変数としないため、後ろの文字を見る
      else if (SCREEN_FILE.test(e.name) && full !== self && fs.readFileSync(full, 'utf8').split(name).slice(1).some((rest) => !/^[\w-]/.test(rest))) found.push(path.relative(project, full).split(path.sep).join('/'));
    }
  };
  walk(project);
  // ファイルの並びが OS で変わっても、同じ結果を返す
  return found.sort();
}

// ---- 整列の直しの承認の記録(ユーザーが承認した直しを、承認した中身のハッシュと一緒に 1 件追記する)
const NAME = '整列の直しの承認の記録';
export const approvalFile = (project) => path.join(project, 'ui-check-results', `${NAME}.json`);
export const readRecord = (file) => readChecked(file, NAME, { next: `${file} の外れの行の欄を直してから、もう一度依頼する。` });

export function appendApproval(tmp, draft, approved) {
  const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘');
  const file = approvalFile(chosen.project);
  const rows = fs.existsSync(file) ? readRecord(file).記録 : [];
  const body = {
    画面のパス: chosen.screen,
    直す番号: [...new Set(draft.files.filter((f) => f.status === '書く').flatMap((f) => f.fixes.map((x) => x.number)))].sort((a, b) => a - b),
    直さない番号: chosen.skip.map((x) => x.number),
    ファイル: approved.map((a) => ({ ファイル: path.relative(chosen.project, a.path).split(path.sep).join('/'), 直す前のハッシュ: a.before, 直しの組のハッシュ: a.edits })),
  };
  // 前の件は書き換えず、番号は最後の件の次にする。識別は、同じ承認なら同じ値になるように、承認した中身だけから作る
  const row = { 番号: `B${String(rows.length + 1).padStart(3, '0')}`, 識別: crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex'), 承認した日: sarif.today(), ...body };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeChecked(file, { 記録: [...rows, row] }, NAME);
  return file;
}

// ---- 案
// 直しの記入の、番号、DESIGN.md の引用、ファイル、変えてはいけない指定の外れを、直し方の付いた行で返す
// SQL は NUL で字が切れ、片方だけのサロゲートが別の字になるので、事実にない私用領域の字に替えて渡し、返った文で戻す
const judgeFix = (段, facts) => {
  const { 替える, 戻す } = 字を替える(facts);
  const sent = 替える(facts);
  const got = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/直しを書くの確かめ.sql'), inputs: { 段: { 値: 段 }, 事実: { 中身: sent } } });
  return 戻す(got);
};
function wrongIn(align, form, chosen, items, designText) {
  const changeOf = (c) => {
    const full = path.resolve(chosen.project, c.file);
    const 中にある = inside(chosen.project, full) && fs.existsSync(full);
    return {
      file: c.file, 中にある,
      // 消す直しは、直す前の文がないと「直し済み」に見えるので、書き写しの誤りをここで見つける
      消す文がない: 中にある && align && c.after.trim() === '' && !fs.readFileSync(full, 'utf8').includes(c.before),
      own: !align && chosen.embedded.some((e) => e.own && path.resolve(chosen.project, e.path) === full),
      ...(align ? { before: c.before, after: c.after } : {}),
    };
  };
  return judgeFix('記入', {
    align, project: chosen.project, design: chosen.design ?? 'ない', text: designText,
    items: [...items.keys()],
    rows: [...form.fixes, ...form.human, ...(align ? form.undecided : [])].map((x) => x.number),
    fixes: form.fixes.map((x) => ({ number: x.number, result: x.design.result, ...(x.design.result === '合わない' ? { quote: oneLine(x.design.quote), quoteEmpty: x.design.quote.trim() === '' } : {}), changes: x.changes.map(changeOf) })),
  }).出す物.外れ;
}

function build(align, tmp) {
  const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘', AGAIN);
  const items = new Map(readChecked(path.join(tmp, '選んだ指摘の中身.json'), '選んだ指摘の中身', AGAIN).map((x) => [x.number, x]));
  const formPath = path.join(tmp, '直しの記入.json');
  const form = parseJson(formPath, { code: 1, next: '直しの記入.json を、リファレンスの形で書いてから、もう一度実行する。' });
  const FIX = '上の行の直し方に沿って 直しの記入.json を直し、もう一度実行する。';
  const shape = misfits(formPath, '直しの記入');
  if (shape.length) throw new Trouble(1, '直しの記入.json が形のファイルに合わない。', FIX, shape);
  const designText = chosen.design ? oneLine(fs.readFileSync(chosen.design, 'utf8')) : null;
  const wrong = wrongIn(align, form, chosen, items, designText);
  if (wrong.length) throw new Trouble(1, '直しの記入.json が確かめに外れた。', FIX, wrong);

  // 決まらないまま書き換えると、頼まれていない見た目になるので、1 件でもあれば、書く前に止まる
  const [stuck] = judgeFix('決まらない', { undecided: align ? form.undecided.map((x) => ({ number: `${x.number}`, reason: `${x.reason}` })) : [] }).問題;
  if (stuck) throw new Trouble(stuck.終了, stuck.理由, stuck.直し方);

  const rowOf = (n) => ({ number: n, name: items.get(n).name, problem: items.get(n).problem });
  // 両立しない直しは、実行者の判断によらず書かない。報告で読みやすいように、番号の小さい順に並べる
  const human = [...chosen.human, ...form.human.map((x) => ({ ...rowOf(x.number), reason: x.reason, candidates: x.candidates })),
    ...form.fixes.filter((x) => x.design.result === '合わない').map((x) => ({ ...rowOf(x.number), reason: `直し方の案が DESIGN.md の決まりと両立しない(決まり: 「${oneLine(x.design.quote)}」。${x.design.reason})`, candidates: `直し方の案: ${x.change}` }))].sort((a, b) => a.number - b.number);
  const fixes = form.fixes.filter((x) => x.design.result !== '合わない');
  const files = new Map();
  const shared = new Map();
  for (const x of fixes) for (const c of x.changes) {
    const full = path.resolve(chosen.project, c.file);
    if (!files.has(full)) files.set(full, { path: full, file: path.relative(chosen.project, full).split(path.sep).join('/'), edits: [], fixes: [] });
    const f = files.get(full);
    // 崩れは、2 件を 1 つの変更で直すと、同じ変更が番号ごとに書かれる。別々の組にすると位置が重なるので、1 つの組に番号を並べる
    const same = align ? undefined : f.edits.find((e) => e.before === c.before && e.occurrence === c.occurrence && e.after === c.after);
    if (same) { if (!same.numbers.includes(x.number)) same.numbers.push(x.number); }
    else f.edits.push({ numbers: [x.number], kind: 'replace', quote: c.before, occurrence: c.occurrence, before: c.before, after: c.after });
    if (!f.fixes.some((y) => y.number === x.number)) f.fixes.push({ number: x.number, change: x.change });
    for (const name of align ? variablesIn(c.before, c.after) : []) shared.set(name, { numbers: [...new Set([...(shared.get(name)?.numbers ?? []), x.number])], users: usersOf(chosen.project, name, full) });
  }
  const made = [];
  for (const [i, f] of [...files.values()].entries()) {
    const edits = path.join(tmp, `直しの組-${i + 1}.json`);
    writeChecked(edits, f.edits, '直しの組');
    const copy = path.join(tmp, '写し', String(i + 1), path.basename(f.path));
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.copyFileSync(f.path, copy);
    const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), copy, edits, '--write'], { encoding: 'utf8' });
    // 終了コード 2 は、結果の JSON がないことがある
    const out = r.status === 2 ? null : JSON.parse(r.stdout.trim().split('\n').at(-1));
    let pieces = [];
    if (!align && r.status === 0) {
      const now = fs.readFileSync(f.path, 'utf8'), next = fs.readFileSync(copy, 'utf8');
      pieces = chosen.embedded.filter((x) => path.resolve(chosen.project, x.path) === f.path).flatMap((e) => e.pieces).map((p) => ({ inNow: now.includes(p), inNext: next.includes(p) }));
    }
    const judged = judgeFix('当てた', {
      applied: [{ status: r.status, path: f.path, file: f.file, conflicts: `${JSON.stringify(out?.conflicts)}` }],
      places: (r.status === 0 || !out ? [] : out.edits).map((e, k) => ({ status: e.status, numbers: e.status === 'ない' ? f.edits[k].numbers : [] })),
      pieces,
    });
    const [unsure] = judged.問題;
    if (unsure) throw new Trouble(unsure.終了, unsure.理由, unsure.直し方, r.stderr.split('\n').filter(Boolean));
    wrong.push(...judged.出す物.外れ);
    if (r.status !== 0) continue;
    const lineFor = (n) => { const at = out.edits.flatMap((e, k) => (f.edits[k].numbers.includes(n) && Number.isInteger(e.line_after) ? [e.line_after] : [])); return at.length ? Math.min(...at) : 0; };
    made.push({ path: f.path, file: f.file, guessed: false, status: out.written ? '書く' : '変更なし', edits, fixes: f.fixes.map((x) => ({ number: x.number, line: lineFor(x.number), change: x.change })) });
  }
  const [failed] = judgeFix('当てられない', { wrong }).問題;
  if (failed) throw new Trouble(failed.終了, failed.理由, FIX, wrong);
  // 崩れの直しは、ふだんのデータの画面の見た目を変えないので same_look を true にする。整列の直しはの画面の見た目を変えるので、変わった画面がないことを、反映されていない疑いにする
  writeChecked(path.join(tmp, '直しの案.json'), { folder: path.dirname(chosen.list), project: chosen.project, files: made, unresolved: [], looks: Object.fromEntries(fixes.map((x) => [x.number, items.get(x.number).expected])), skip: chosen.skip.map((x) => x.number), same_look: !align }, '直しの案');
  writeChecked(path.join(tmp, '人が決める件.json'), human, '人が決める件');
  writeChecked(path.join(tmp, '承認する直し.json'), made.filter((f) => f.status === '書く').map((f) => ({ path: f.path, before: shaOf(f.path), edits: shaOf(f.edits) })), '承認する直し');

  const lines = made.map((f) => `- ${f.file}: ${f.fixes.map((x) => `${x.number}(${x.change})`).join('、')}${f.status === '変更なし' ? '(直し済み。書き換えない)' : ''}`);
  for (const [name, x] of shared) lines.push(`- 値を変える共有の変数: ${name}(番号 ${x.numbers.join('、')})。この変数を使うほかのファイル: ${x.users.join('、') || 'なし'}`);
  lines.push(`- 直さないと決めた${align ? 'ずれ' : '崩れ'}の一覧に入れる番号: ${chosen.skip.map((x) => x.number).join('、') || 'なし'}`);
  for (const x of human) lines.push(`- 人が決める件: ${x.number}. ${align ? x.name : x.problem}。理由: ${x.reason}。候補: ${x.candidates}`);
  // 書き換える中身を見て決められるように、変更ごとの前と後の文を出す
  const mark = (s, m) => s.split('\n').map((l) => `${m} ${l}`).join('\n');
  const changes = made.filter((f) => f.status === '書く').flatMap((f) => files.get(f.path).edits.map((e) => `${f.file}(${e.numbers.join('、')})\n${mark(e.before, '-')}\n${mark(e.after, '+')}`));
  return { lines, changes, nothing: { align, changes: changes.length, skip: chosen.skip.length } };
}

function plan(align, tmp) {
  try {
    const { lines, changes, nothing } = build(align, tmp);
    console.log(['**次のとおり書き換えます**', ...lines, ...(changes.length ? ['', '```diff', changes.join('\n\n'), '```'] : [])].join('\n'));
    const [none] = judgeFix('書き換えなし', { nothing: [nothing] }).問題;
    if (none) stop(none.終了, none.理由, none.直し方);
  } catch (e) { const t = failure(e, '直しを書く.mjs'); stop(t.code, t.reason, t.next, t.lines); }
}

// ---- 書く
function write(align, tmp) {
  const draft = readChecked(path.join(tmp, '直しの案.json'), '直しの案', AGAIN);
  const approved = new Map(readChecked(path.join(tmp, '承認する直し.json'), '承認する直し', AGAIN).map((x) => [x.path, x]));
  const targets = draft.files.filter((f) => f.status === '書く');
  // 読めないときの誤りは取っておき、決まりがその件を最初の外れとしたときに投げる
  const errors = [];
  const sha = (i, key, file) => { try { return shaOf(file); } catch (e) { errors[i] = { ...errors[i], [key]: e }; return null; } };
  const approvals = targets.map((f, i) => {
    const a = approved.get(f.path), exists = Boolean(a) && fs.existsSync(f.path);
    return { path: f.path, approved: Boolean(a), exists, before: a?.before, edits: a?.edits, now: exists ? sha(i, 'now', f.path) : null, nowEdits: exists ? sha(i, 'nowEdits', f.edits) : null };
  });
  const judged = judgeFix('承認', { approvals });
  const [p] = judged.問題;
  if (p) stop(p.終了, p.理由, p.直し方);
  const unread = judged.出す物.読めない;
  if (unread) throw errors[unread[0]][unread[1]];
  const written = [];
  if (align) {
    const record = appendApproval(tmp, draft, targets.map((f) => approved.get(f.path)));
    written.push(record);
    console.log(`承認を記録した: ${record}`);
    const added = run('直しを書く.mjs', '整列', '直さない', tmp);
    if (added.status !== 0) { process.stderr.write(added.stderr); process.exit(added.status ?? 2); }
    // 「書いた: 」の行は、直した画面のファイルだけを指すので、一覧の行は別の語で出す
    const listed = /^書いた: (.*)$/m.exec(added.stdout)?.[1];
    if (listed) { written.push(listed); console.log(`一覧に追加した: ${listed}`); }
  }
  const backups = targets.map((f, i) => ({ path: f.path, backup: path.join(tmp, '元のファイル', String(i + 1)) }));
  if (backups.length) {
    fs.mkdirSync(path.join(tmp, '元のファイル'), { recursive: true });
    for (const b of backups) writeBytes(b.backup, fs.readFileSync(b.path));
    writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
  }
  for (const f of targets) {
    const r = run('apply-fixes.js', f.path, f.edits, '--write');
    if (r.status !== 0) stop(1, `${f.path} を書けない(それまでに書いたファイル: ${written.join('、') || 'なし'})。`, 'ファイルの権限を確かめてから、もう一度依頼する。', r.stderr.split('\n').filter(Boolean));
    written.push(f.path);
    // 元に戻す処理が、あとで人が直した中身を消さないように、書いた直後の中身のハッシュを残す
    backups.find((b) => b.path === f.path).written = shaOf(f.path);
    writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
    console.log(`書いた: ${f.path}`);
  }
}

// ---- 書く(指摘の直し。fixing-ui-against-design-md)。査読に合格した直しだけを書き、直した行.json に記録する
async function writeRecorded(tmp) {
  const { reviewKey } = await import(new URL('./make-fix-review.mjs', スキル.anchor()).href);
  const AGAIN = { next: 'step 3-2 から、もう一度返事をする。' };
  const planPath = path.join(tmp, '直しの案.json');
  const plan = readChecked(planPath, '直しの案', AGAIN);
  // 査読に合格した直しだけを書くために、書く前に 1 回だけ、合格の記録の「直し」と今の中身の値を比べる(1 つ書くと、値が変わるため)
  const review = { writes: plan.files.some((f) => f.status === '書く') };
  if (review.writes) {
    const passPath = path.join(tmp, '査読', '合格.json');
    review.exists = fs.existsSync(passPath);
    if (review.exists) {
      // 読めないファイルがあるときも、合格した中身と同じと言えないので、書かない
      let lines = [];
      try { lines = misfits(passPath, '査読の合格'); } catch (e) { lines = e.lines ?? [String(e.message)]; }
      for (const l of lines) console.error(l);
      review.outside = lines.length;
      if (!lines.length) try { Object.assign(review, { got: JSON.parse(fs.readFileSync(passPath, 'utf8')).直し, want: reviewKey(plan), read: true }); } catch { review.read = false; }
    }
  }
  const [unpassed] = judgeFix('査読', { review: [review] }).問題;
  if (unpassed) stop(unpassed.終了, unpassed.理由, unpassed.直し方);
  // target は、直す対象の一覧の JSON(回の数が最も大きい調べ直しの結果.json、なければ 指摘の一覧.json)の絶対パスとする
  const folder = path.resolve(plan.folder);
  const target = findTarget(folder);
  const record = path.join(folder, '直した行.json');
  // 形に外れた直しの組か前の記録で、画面のファイルを書いたあとに止まらないように、書く前にすべて確かめる
  const targets = plan.files.filter((f) => f.status === '書く');
  const editsOf = new Map(targets.map((f) => [f, readChecked(f.edits, '直しの組', AGAIN)]));
  // 直した行.json の番号のつながり。記録に書く番号(直しの組の numbers)が、直しの案のそのファイルの fixes にあることを、書く前に確かめる
  const numbersOf = (f) => editsOf.get(f).flatMap((e) => e.numbers).map(String);
  const stopLoose = (段, facts) => {
    const judged = judgeFix(段, facts), [p] = judged.問題;
    if (p) stop(p.終了, p.理由, p.直し方, judged.出す物.外れ);
  };
  stopLoose('組と案', { loose: targets.map((f) => ({ edits: f.edits, path: f.path, numbers: numbersOf(f), fixes: f.fixes.map((x) => String(x.number)) })) });
  const prev = targets.length && fs.existsSync(record) ? readChecked(record, '直した行', { code: 1, next: `${record} の外れの行の欄を直すか、別の名前に退避してから、もう一度返事をする。` }) : null;
  // 直した行の件が、target の一覧の同じ 1 件の指摘を指すかの、外れの行を返す。確かめを実行できないときは、誤りを投げる
  const mustLink = (rec, file, candidate) => {
    const r = sarif.fixedLinks(rec);
    const [p] = judgeFix('記録とつながり', { linked: [{ code: r.code, file, target: `${rec.target}`, candidate }] }).問題;
    if (p) throw new Trouble(p.終了, p.理由, p.直し方, r.lines);
  };
  // 直した行.json は、番号だけでなく指紋と規則でも指摘を指すので、画面のファイルを書く前に、直す対象の一覧から 2 つを引けることを確かめる
  const identityOf = new Map(targets.length ? identitiesOf(readChecked(target, '指摘の一覧', { next: 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。' })).map((x) => [x.number, x]) : []);
  stopLoose('組と一覧', { target, listed: [...identityOf.keys()].map(String), unlisted: targets.map((f) => ({ edits: f.edits, numbers: numbersOf(f) })) });
  if (prev && prev.target === target) mustLink(prev, record, false);
  // 行を、字下げと行末の空白を除いて比べる
  const key = (l) => l.trim();
  // 前の文の行と後の文の行を、最長の共通の部分の並びで比べ、後の文の行のうち、共通の並びに入らず、空でなく、前の文の行を中身を変えずに別の位置へ移しただけでもない行の番号(0 から)を返す
  const changedIndexes = (beforeLines, afterLines) => {
    const b = beforeLines.map(key), a = afterLines.map(key);
    const dp = Array.from({ length: b.length + 1 }, () => new Array(a.length + 1).fill(0));
    for (let i = b.length - 1; i >= 0; i--) for (let j = a.length - 1; j >= 0; j--) dp[i][j] = b[i] === a[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const common = new Set();
    const left = new Map();
    b.forEach((l) => left.set(l, (left.get(l) || 0) + 1));
    for (let i = 0, j = 0; i < b.length && j < a.length;) {
      if (b[i] === a[j]) { common.add(j); left.set(b[i], left.get(b[i]) - 1); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
    }
    const out = [];
    a.forEach((l, j) => {
      if (common.has(j) || l === '') return;
      // 前の文にあった行が、共通の並びに入らずに残っているときは、別の位置へ移しただけの行とする
      if ((left.get(l) || 0) > 0) { left.set(l, left.get(l) - 1); return; }
      out.push(j);
    });
    return out;
  };
  // 直した番号と直した行を集める
  const fixedNumbers = new Set();
  const recordFiles = [];
  // 途中のファイルで止まったときに、中止の表示の「中止までの成果物」に書けるように、それまでに書いたファイルを覚える
  const written = [];
  const sofar = () => `それまでに書いたファイル: ${written.join('、') || 'なし'}`;
  // 写真の確かめで「崩れている」となった直しを元に戻せるように、書く前の画面のファイルを一時フォルダに取っておく
  const backups = [];
  for (const f of targets) {
    try {
      const backup = path.join(tmp, '元のファイル', String(backups.length + 1));
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      writeBytes(backup, fs.readFileSync(f.path));
      backups.push({ path: f.path, backup });
      writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
    } catch (e) { const t = failure(e, '直しを書く.mjs'); stop(1, `${f.path} の元のファイルを一時フォルダに取っておけない(${t.reason}${sofar()})。`, '一時フォルダに書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', t.lines); }
    const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), f.path, f.edits, '--write'], { encoding: 'utf8' });
    let out = null;
    // apply-fixes.js は、標準出力の 1 行に結果の JSON を出す
    try { out = JSON.parse((r.stdout || '').trim().split('\n').at(-1)); } catch { out = null; }
    if (r.status === 1) stop(1, `${f.path} を書けない。step 3-2 のあとにファイルの中身が変わり、直しの組の位置が決まらない(${sofar()})。`, 'step 3-2 から、もう一度返事をする。');
    if (r.status !== 0 || !out) {
      // 終了コード 2 の原因と直し方は、apply-fixes.js の 2 行が持つ
      const line = (head) => (r.stderr || '').split('\n').find((l) => l.startsWith(head))?.slice(head.length);
      stop(1, `${f.path} を書けない(apply-fixes.js の終了コード ${r.status}: ${line('理由: ') ?? '理由の行がない'}${sofar()})。`, line('ユーザーが次にすること: ') ?? 'ファイルの権限と中身を確かめてから、もう一度返事をする。');
    }
    backups[backups.length - 1].written = crypto.createHash('sha256').update(fs.readFileSync(f.path)).digest('hex');
    writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
    // 「書く」の組を当てた中身が今と同じファイルは、apply-fixes.js が書かない
    if (!out.written) { console.log(`変更がない: ${f.path}(直した中身が今と同じなので、書かなかった)`); continue; }
    written.push(f.path);
    console.log(`書いた: ${f.path}`);
    // 書いた組の番号と、直した後の中身での、変わった行を、組ごとに集める
    const edits = editsOf.get(f);
    const lines = new Set();
    out.edits.forEach((a, i) => {
      const e = edits[i];
      if (!e || a.status !== '書く') return;
      (e.numbers || []).forEach((n) => fixedNumbers.add(n));
      // CRLF の文でも行の数が合うように、LF にそろえ、末尾の改行が作る空の 1 行を除く
      const after = String(e.after ?? '').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
      // 改行の種類だけの違いを、変わった行に数えないために、前の文も LF にそろえる
      const idx = e.kind === 'insert' ? after.map((_, j) => j) : changedIndexes(String(e.before ?? '').replace(/\r\n/g, '\n').split('\n'), after);
      idx.forEach((j) => lines.add(a.line_after + j));
    });
    // 続く行を 1 つの範囲にして、小さい順に並べる
    const ranges = [];
    // 続く行をまとめるために、小さい順に見る
    for (const n of [...lines].sort((x, y) => x - y)) { const last = ranges.at(-1); if (last && n === last[1] + 1) last[1] = n; else ranges.push([n, n]); }
    // 形が、行の範囲を 1 件以上持つ画面のファイルだけを求めるので、変わった行が 0 件のファイルは記録に入れない
    if (ranges.length) recordFiles.push({ path: f.path, file: f.file || f.path, lines: ranges });
  }
  // 1 件以上書いたときだけ、直した行.json を直しの案の folder に書く
  if (written.length) {
    // 同じ直す対象の一覧を直した記録が既にあるときは、前に直した番号と、今回書いていない画面のファイルの行を残す(直した番号を失うと、調べ直しが直した指摘を「残っている」にするため)。ほかの一覧の記録は引き継がない
    if (prev && prev.target === target) {
      prev.fixed_numbers.forEach((x) => fixedNumbers.add(typeof x === 'object' ? x.number : x));
      for (const pf of prev.files) if (!recordFiles.some((x) => x.path === pf.path)) recordFiles.push(pf);
    }
    // 直した番号を、記録の形の決まりのとおり小さい順に並べる
    const next = { target, fixed_numbers: [...fixedNumbers].sort((x, y) => x - y).map((n) => identityOf.get(n) ?? n), files: recordFiles };
    const body = JSON.stringify(next, null, 2) + '\n';
    // 外れた記録で、前の記録を置き換えないために、一時フォルダの候補を形とつながりで確かめてから書き、書いた中身を読み直して確かめる
    let wrote = false;
    try {
      const candidate = path.join(tmp, '直した行の候補.json');
      writeBytes(candidate, body);
      mustFit(candidate, '直した行');
      mustLink(next, candidate, true);
      wrote = writeBytes(record, body);
    } catch (e) { const t = failure(e, '直しを書く.mjs'); stop(1, `直した行の記録 ${record} を書けない(${t.reason}${sofar()})。`, t.next, t.lines); }
    console.log(`直した行の記録: ${record}${wrote ? '' : '(変更がない。中身が今と同じなので、書かなかった)'}`);
  }
}

// ---- 直さない(直さないと決めた件を、理由と指紋を付けて一覧に追加する)。整列は同じ画面の同じ指紋の件の番号と識別を残し、崩れは同じ部品の同じ指紋の件を新しい理由に置き換える
async function skipList(align, tmp) {
  const SKIP_LIST = path.join('ui-check-results', align ? '直さないと決めたずれの一覧.json' : '直さないと決めた崩れの一覧.json');
  if (align) {
    const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘');
    if (chosen.skip.length === 0) { console.log('書かなかった: 追加する件が 0 件'); return; }
    const file = path.join(chosen.project, SKIP_LIST);
    const rows = fs.existsSync(file) ? readChecked(file, '直さないと決めたずれの一覧', { next: `${file} の外れの行の欄を直してから、もう一度依頼する。` }).記録 : [];
    const day = sarif.today();
    let last = Math.max(0, ...rows.map((x) => Number(x.番号.slice(1))));
    for (const x of chosen.skip) {
      const old = rows.find((y) => y.画面のパス === chosen.screen && y.指紋 === x.fingerprint);
      if (old) Object.assign(old, { 呼び名: x.name, 理由: x.reason, 決めた日: day });
      // 識別は、作り直しても同じ値になるように、画面と指紋だけから作る
      else rows.push({ 番号: `A${String(++last).padStart(3, '0')}`, 識別: crypto.createHash('sha256').update(`${chosen.screen}\n${x.fingerprint}`).digest('hex'), 画面のパス: chosen.screen, 指紋: x.fingerprint, 呼び名: x.name, 理由: x.reason, 決めた日: day });
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeChecked(file, { 記録: rows }, '直さないと決めたずれの一覧');
    console.log(`書いた: ${file}`);
  } else {
    const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘');
    if (chosen.skip.length === 0) { console.log('書かなかった: 追加する件が 0 件'); return; }
    const file = path.join(chosen.project, SKIP_LIST);
    const old = fs.existsSync(file) ? readChecked(file, '直さないと決めた崩れの一覧', { next: `${file} の外れの行の欄を直してから、もう一度依頼する。` }).記録 : [];
    const d = new Date(), two = (n) => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    const added = chosen.skip.map((x) => ({ 部品の名前: chosen.part, 種類: x.kind, 問題: x.problem, 理由: x.reason, 指紋: x.fingerprint, 決めた日: day }));
    const same = (a) => added.some((b) => a.部品の名前 === b.部品の名前 && a.指紋 === b.指紋);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeChecked(file, { 記録: [...old.filter((x) => !same(x)), ...added] }, '直さないと決めた崩れの一覧');
    console.log(`書いた: ${file}`);
  }
}

// ---- 報告(直しの報告の表示)
// --checks の値の形の合否と、止まるときの文は、決まり/まとめ.sql/直しを書くの確かめ.sql が決める
const stopBadChecks = (段, facts) => {
  const [p] = judgeFix(段, facts).問題;
  if (p) stop(p.終了, p.理由, p.直し方);
};
// 整列と崩れの報告の、基準によらず同じ並び。config.words は基準ごとの文。そのほかの関数は、基準ごとに違う行を作る
const join = (xs) => (xs.length ? xs.join('、') : 'なし');
function showFixReport(config, tmp, checksText) {  const { words } = config;
  let checks = null;
  try { checks = JSON.parse(checksText); } catch { checks = null; }
  stopBadChecks('checks', { array: Array.isArray(checks) });
  const read = (name) => readChecked(path.join(tmp, `${name}.json`), name);
  const maybe = (name) => (fs.existsSync(path.join(tmp, `${name}.json`)) ? read(name) : null);
  const draft = read('直しの案'), chosen = read('選んだ指摘'), human = read('人が決める件');
  const extra = config.readExtra?.(read);
  const photos = maybe('写真の一覧'), judged = maybe('写真の判定')?.判定 ?? [];
  const show = (p) => (config.path ? config.path(p, chosen) : p);
  const back = new Set(photos?.元に戻した番号 ?? []);
  const fixes = draft.files.flatMap((f) => f.fixes.map((x) => ({ ...x, file: f.file }))).filter((x) => !back.has(x.number));
  const numbers = [...new Set(fixes.map((x) => x.number))];
  if (config.sortNumbers) numbers.sort((a, b) => a - b);
  const wrote = draft.files.some((f) => f.status === '書く');
  const checked = wrote && photos?.確かめる === true;
  const undecided = judged.filter((j) => j.判定 === '決まらない');
  const note = !wrote ? '' : !checked ? '(写真で確かめていない)' : undecided.length ? '(写真で決まらなかった画面がある)' : photos.開けなかった画面.length ? '(写真で確かめていない画面がある)' : '';
  const at = (s) => `${s.画面のパス}(幅 ${s.幅})`;
  const out = [fixes.length ? `${join(numbers)} を直しました${note}。` : words.none];
  for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}`);
  if (wrote && !checked) out.push(`直しは書いたが、${words.unchecked}を写真で確かめていない(完了ではない)。理由: ${photos?.理由 ?? '写真の確かめの準備をしていない'}`);
  if (checked) {
    const ok = judged.filter((j) => j.判定 === '直したあとの見た目のとおり');
    if (ok.length) out.push(`写真で確かめた画面(${words.ok}): ${join(ok.map(at))}`);
    if (back.size) out.push(`${words.reverted}: ${join([...back])}。戻したファイル: ${join(photos.元に戻したファイル)}`);
    for (const j of judged.filter((x) => x.判定 === '崩れている')) out.push(`${words.broken}: ${at(j)}。理由: ${j.理由}`);
    for (const j of undecided) out.push(`写真で決まらなかった画面(人に確かめてもらう): ${at(j)}。理由: ${j.理由}`);
    for (const s of [...photos.直したあとに開けなかった画面, ...photos.開けなかった画面]) out.push(`写真で確かめていない画面: ${s.画面のパス}。理由: ${s.理由}`);
    if (photos.反映されていない疑い) out.push(`直しが画面に反映されていない疑いがある。反映の方法: ${photos.反映の方法 ?? '未記入'}`);
    if (photos.レポート) out.push(`直す前と直したあとのレポート: ${show(photos.レポート)}`);
    if (photos.戻したあとの記録?.レポート) out.push(`元に戻したあとのレポート: ${show(photos.戻したあとの記録.レポート)}`);
    if (photos.戻したあとの記録?.理由) out.push(`元に戻したあとの画面を記録できなかった。理由: ${photos.戻したあとの記録.理由}`);
  }
  out.push(`確かめのコマンド: ${join(checks.map((c) => `\`${c.command}\`(終了コード ${c.code})`))}`);
  out.push(`${words.skipped}: ${join(draft.skip)}`);
  if (chosen.left.length) out.push(`${words.left}: ${join(chosen.left)}`);
  if (human.length) {
    out.push('人が決める件があります。直していません。');
    for (const x of human) out.push(config.humanLine(x));
  }
  out.push(...config.tail({ draft, chosen, fixes, numbers, extra, show }));
  console.log(out.join('\n'));
}
// プロジェクトのフォルダの中のパスは、そのフォルダからの相対パスで出す
const short = (p, chosen) => { const r = path.relative(chosen.project, p); return !r || r.startsWith('..') || path.isAbsolute(r) ? p : r.split(path.sep).join('/'); };
const REPORT_CONFIGS = {
  整列: {
  words: {
    none: '直したずれは 0 件です。',
    unchecked: 'ほかのところが変わっていないか',
    ok: '頼まれた項目が動き、ほかのところが前と同じ',
    reverted: '意図しない変化があったため、元に戻したずれ',
    broken: '意図しない変化がある',
    skipped: '直さないと決めたずれの一覧に入れたずれ',
    left: '前に直さないと決めたため、直していないずれ',
  },
  path: short,
  // 報告を毎回同じ並びにするため、番号の小さい順にする
  sortNumbers: true,
  readExtra: (read) => new Map(read('選んだ指摘の中身').map((x) => [x.number, x])),
  humanLine: (x) => `${x.number}. ${x.name}: ${x.problem}。理由: ${x.reason}。候補: ${x.candidates}`,
  tail: ({ chosen, fixes, numbers, extra, show }) => {
    const out = [];
    // 同じ組の線を次から DESIGN.md で決められるように、人が選んだ線だけを、決まりの文の形で出す
    const lines = numbers.map((n) => extra.get(n)).filter((x) => x?.line);
    if (lines.length) out.push('DESIGN.md に入れる線の案(DESIGN.md は書き換えていません):', ...lines.map((x) => `- 画面 ${chosen.screen} の ${x.container} の「${x.group}」は、${x.line.label} にそろえる(番号 ${x.number})`));
    // 呼び出し元の checking-ui-alignment が、調べ直しをするかと、比べる線を、次の 3 行で決める
    const picked = join(lines.map((x) => `${x.number} は案 ${x.line.plan}`));
    out.push(`直したファイル: ${join([...new Set(fixes.map((x) => x.file))])}`, `直した番号: ${join(numbers)}`, `選んだ線: ${picked}`);
    if (numbers.length) out.push('ずれが消えたかは、まだ確かめていません。調べ直すときは、次の文で頼んでください。', `${show(chosen.list)} のずれが、直ったかを調べ直して。${lines.length ? `選んだ線: ${picked}` : ''}`);
    return out;
  },
},
  崩れ: {
  words: {
    none: '直した指摘は 0 件です。',
    unchecked: 'ふだんの画面が変わっていないか',
    ok: 'ふだんの画面に、意図しない変化がない',
    reverted: 'ふだんの画面が崩れたため、元に戻した指摘',
    broken: '崩れている',
    skipped: '直さないと決めた崩れの一覧に入れた指摘',
    left: '前に直さないと決めたため、直していない指摘',
  },
  humanLine: (x) => `${x.number}. ${x.problem}。理由: ${x.reason}。候補: ${x.candidates}`,
  // 呼び出し元のチェックのスキルが、調べ直しをするかを、「直したファイル: 」の行で決める
  tail: ({ chosen, fixes }) => [
    `直したファイル: ${join([...new Set(fixes.map((x) => x.file))])}`,
    ...(fixes.length ? ['崩れが消えたかは、まだ確かめていません。調べ直すときは、次の文で頼んでください。', `${chosen.list} の崩れが、直ったかを調べ直して。`] : []),
  ],
},
};
// 指摘の直しの報告。表示を出したあとに、結果のフォルダの直下が、決まった名前だけを持つことを確かめる
function reportAgainst(tmp, checksText) {
  let checks;
  try { checks = JSON.parse(checksText); } catch { checks = null; }
  const array = Array.isArray(checks);
  stopBadChecks('checks の要素', { array, elements: array ? Array.from(checks, (c) => ({ command: typeof c?.command, integer: Number.isInteger(c?.code) })) : [] });
  const planPath = path.join(tmp, '直しの案.json');
  const p = readChecked(planPath, '直しの案', { next: 'step 3-2 から、もう一度返事をする。' });
  const arr = (x) => (Array.isArray(x) ? x : []);
  // 一覧の値は、読点で区切り、0 件のときは「なし」と書く(全スキル共通の決まりの「2. チャットへの表示の書式」)。
  const join = (xs) => (xs.length ? xs.join('、') : 'なし');
  // 写真の確かめの状態。写真の一覧.json がないときは、写真の確かめの準備をしていない
  const readOpt = (name, next) => { const file = path.join(tmp, `${name}.json`); return fs.existsSync(file) ? readChecked(file, name, { next }) : null; };
  const photos = readOpt('写真の一覧', 'もう一度返事をする。');
  const judged = readOpt('写真の判定', 'step 3-12 の写真の判定から、もう一度実行する。');
  const reverted = new Set(arr(photos?.元に戻した番号));
  const revertedFiles = arr(photos?.元に戻したファイル);
  const allFixes = p.files.flatMap((f) => arr(f.fixes).map((x) => ({ ...x, file: f.file, guessed: f.guessed === true })));
  // 元に戻した指摘は、直した指摘に数えない
  const fixes = allFixes.filter((x) => !reverted.has(x.number));
  const wrote = p.files.some((f) => f.status === '書く');
  const checked = wrote && photos !== null && photos.確かめる === true;
  const unchecked = wrote && !checked;
  const out = [];
  // 変更の組が 2 つ以上のファイルにまたがる指摘は、ファイルごとに fixes に入るので、番号は 1 回ずつ並べる。
  const fixedNumbers = new Set(fixes.map((x) => x.number));
  const fixedList = [...fixedNumbers].join('、');
  // 1 行目だけを読んだ人が、見た目まで確かめ終わったと読まないように、写真で決まらなかった画面があることを 1 行目に出す
  const undecided = checked && arr(judged?.判定).some((j) => j.判定 === '決まらない');
  const unopened = checked && photos.開けなかった画面.length > 0;
  out.push(fixes.length ? `${fixedList} を直しました${unchecked ? '(写真で確かめていない)' : undecided ? '(写真で決まらなかった画面がある)' : unopened ? '(写真で確かめていない画面がある)' : ''}。` : '直した指摘は 0 件です。');
  for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}${x.guessed ? '(推し量ったファイル)' : ''}`);
  // 画面の写真の確かめの結果を出す。
  if (unchecked) out.push(`直しは書いたが、画面の写真で確かめていない(完了ではない)。理由: ${photos === null ? '写真の確かめの準備をしていない' : photos.理由 ?? '理由不明'}`);
  if (checked) {
    // 写真を撮った組を、画面ごとに 1 つにまとめて「<画面のパス>(幅 <幅>、<幅>)」の形にする
    const grouped = (rows) => join([...new Set(rows.map((r) => r.画面のパス))].map((s) => `${s}(幅 ${join([...new Set(rows.filter((r) => r.画面のパス === s).map((r) => r.幅))])})`));
    const shotsOf = (match) => join(photos.画面.filter(match).flatMap((s) => [s.前の写真, s.後の写真]).filter(Boolean));
    const at = (j) => shotsOf((s) => s.画面のパス === j.画面のパス && s.幅 === j.幅);
    const rows = arr(judged?.判定);
    const ok = rows.filter((j) => j.判定 === '直したあとの見た目のとおり');
    // 写真を撮っていない画面も確かめたように読めないように、撮った画面を先に出す
    out.push(`写真を撮った画面: ${grouped(photos.画面)}。ほかの画面の写真は撮っていない。`);
    if (ok.length) out.push(`写真で確かめた画面(直したあとの見た目のとおり): ${grouped(ok)}`);
    if (reverted.size) out.push(`写真で崩れていたため、元に戻した指摘: ${join([...reverted])}。戻したファイル: ${join(revertedFiles)}`);
    for (const j of rows.filter((x) => x.判定 === '崩れている')) out.push(`崩れている: ${j.画面のパス}(幅 ${j.幅}。${j.比べた所})。理由: ${j.理由}。写真: ${at(j)}`);
    for (const s of photos.直したあとに開けなかった画面) out.push(`崩れている: ${s.画面のパス}。理由: ${s.理由}。写真: ${shotsOf((x) => x.画面のパス === s.画面のパス)}`);
    for (const j of rows.filter((x) => x.判定 === '決まらない')) out.push(`写真で決まらなかった画面(人に確かめてもらう): ${j.画面のパス}(幅 ${j.幅}。${j.比べた所})。理由: ${j.理由}。写真: ${at(j)}`);
    for (const s of photos.開けなかった画面) out.push(`写真で確かめていない画面: ${s.画面のパス}。理由: ${s.理由}`);
    const outside = photos.写真で確かめない番号.filter((n) => fixedNumbers.has(n));
    if (outside.length) out.push(`写真で確かめていない指摘: ${join(outside)}`);
    if (photos.反映されていない疑い) out.push(`直しが画面に反映されていない疑いがある。反映の方法: ${photos.反映の方法 ?? '未記入'}`);
    const again = photos.戻したあとの記録;
    if (again?.理由) out.push(`元に戻したあとの画面を記録できなかった。理由: ${again.理由}`);
    for (const s of arr(again?.開けない画面)) out.push(`元に戻したあとも開けない画面(人に確かめてもらう): ${s.画面のパス}。理由: ${s.理由}`);
    if (photos.レポート) out.push(`直す前と直したあとのレポート: ${photos.レポート}`);
    if (again?.レポート) out.push(`元に戻したあとのレポート: ${again.レポート}`);
  }
  if (photos?.証跡のフォルダ) out.push(`写真の置き場: ${photos.証跡のフォルダ}`);
  // 指摘の行の範囲の中に直していない同じ文があるときは、ユーザーに決めてもらう。直した番号だけを出す(元に戻した番号は出さない)。
  const left = readOpt('残った箇所', 'step 3-2 から、もう一度返事をする。') ?? [];
  for (const x of left.filter((y) => fixedNumbers.has(y.number))) out.push(`指摘 ${x.number} は 1 か所だけを直しました。範囲(直す前の ${x.line}〜${x.line_end} 行目)の ${x.file} の ${join(x.rest)} 行目(直す前の行の番号)に同じ文が残っています。直すかどうかを決めてください。`);
  const firstPlan = arr(p.no_recommended).filter((n) => fixedNumbers.has(n));
  if (firstPlan.length) out.push(`勧める案が指摘の一覧にないため案 1 で直した指摘: ${join(firstPlan)}`);
  out.push(`変更なし(直し済み)のファイル: ${join(p.files.filter((f) => f.status === '変更なし').map((f) => f.path))}`);
  out.push(`確かめのコマンド: ${join(checks.map((c) => `\`${c.command}\`(終了コード ${c.code})`))}`);
  out.push(`直さないと決めた箇所の一覧に入れた指摘: ${join(arr(p.skip))}`);
  // 調べ直しを頼む 4 行は、checking-ui-against-design-md が読む依頼の文なので、直したファイルが 0 件のときも出す。
  out.push('調べ直すときは、次の文で頼んでください。');
  out.push(`${p.folder} を調べ直して。`);
  out.push(`プロジェクトのフォルダ: ${p.project}`);
  out.push(`直したファイル: ${join(p.files.filter((f) => f.status === '書く' && !revertedFiles.includes(f.path)).map((f) => f.path))}`);
  // 直す前の文が見つからない指摘は、画面のファイルは決まっているので、画面のファイルを決められない指摘と分けて出す。
  const NOT_FOUND = '直す前の文も直した後の文もファイルにない';
  const LIMIT_REASON = '入力の上限の値は人が決める';
  // 案のとおりに書くと崩れるか壊れる指摘も、画面のファイルは決まっているので、分けて出す。
  const BREAK_REASONS = ['直した後の文がつり合いを崩す', '査読で見つかった問題を直せない'];
  const stale = p.unresolved.filter((u) => u.reason === NOT_FOUND);
  const limited = p.unresolved.filter((u) => u.reason === LIMIT_REASON);
  const breaking = p.unresolved.filter((u) => BREAK_REASONS.includes(u.reason));
  const unknown = p.unresolved.filter((u) => u.reason !== NOT_FOUND && u.reason !== LIMIT_REASON && !BREAK_REASONS.includes(u.reason));
  const skipHow = (us) => `直さないときは、「${Math.min(...us.map((u) => u.number))} は直さない(理由)」の形で、番号と理由を返事に書いてください。`;
  const selected = readOpt('選んだ指摘', 'step 3-1 から、もう一度返事をする。');
  const valueNeeded = arr(selected?.value_needed);
  if (valueNeeded.length) {
    out.push(`入力の上限の値が要るため、直していない指摘: ${join(valueNeeded)}`);
    out.push(`直すときは、値を決めて「${valueNeeded[0]} は (値) で直して」の形で返事をしてください。`);
  }
  if (arr(selected?.manual_needed).length) out.push(`値の決まらない箇所を手で直すため、直していない指摘: ${join(selected.manual_needed)}`);
  if (stale.length) {
    out.push('直す前の文がファイルに見つからず、直していない指摘があります。');
    for (const u of stale) out.push(`${u.number}. ${u.where}。理由: ${u.reason}`);
    out.push(`直すときは、上の文で調べ直してから、調べ直しの結果の番号で返事をしてください。${skipHow(stale)}`);
  }
  if (limited.length) {
    out.push('入力の上限は値を人が決めるため、直していない指摘があります。');
    for (const u of limited) out.push(`${u.number}. ${u.where}。理由: ${u.reason}`);
    out.push(`直すときは、上限の値を決めて直してください。${skipHow(limited)}`);
  }
  if (breaking.length) {
    out.push('案のとおりに書くと崩れるか壊れるため、直していない指摘があります。');
    for (const u of breaking) out.push(`${u.number}. ${u.where}。理由: ${u.reason}`);
    out.push(`直すときは、直し方を決めて、画面のファイルを手で直してください。${skipHow(breaking)}`);
  }
  if (unknown.length) {
    out.push('画面のファイルを決められず、直していない指摘があります。');
    for (const u of unknown) out.push(`${u.number}. ${u.url}(幅 ${join(arr(u.width))})の ${u.where}。推し量ったファイル: ${u.guessed_file}。理由: ${u.reason}`);
    out.push(`直すときは、画面のファイルを決めて直してください。${skipHow(unknown)}`);
  }
  console.log(out.join('\n'));
  // 最終出力の表は、ほかのスキルのファイルと並ぶ結果のフォルダの直下を、共通の確かめの対象の外とする。このスキルが置いた余分なファイルを見つけるため、ここで直下の名前を確かめる
  const direct = { folder: p.folder, exists: fs.existsSync(p.folder), entries: [] };
  // フォルダの読み取りの順は環境で変わるので、理由の行の並びがいつも同じになるように並べる
  if (direct.exists) try { direct.entries = fs.readdirSync(p.folder).sort(); } catch (e) { direct.error = e.message; }
  const [odd] = judgeFix('直下', direct).問題;
  if (odd) stop(odd.終了, odd.理由, odd.直し方);
}

// ---- 確かめる
async function verify(tmp) {
  const SKIP_LIST = path.join('ui-check-results', '直さないと決めたずれの一覧.json');
  // 読めないときの誤りは取っておき、決まりがその件を最初の外れとしたときに投げる
  const errors = [];
  const sha = (i, file) => { try { return shaOf(file); } catch (e) { errors[i] = e; return null; } };
  const decide = (facts) => {
    const judged = judgeFix('確かめる', facts), [p] = judged.問題;
    if (p) stop(1, p.理由, p.直し方);
    if (judged.出す物.読めない) throw errors[judged.出す物.読めない[0]];
  };
  const read = (name) => readChecked(path.join(tmp, `${name}.json`), name);
  const targets = read('直しの案').files.filter((f) => f.status === '書く'), chosen = read('選んだ指摘');
  const wrote = targets.length ? read('元のファイルの一覧') : [];
  decide({ targets: targets.map((f, i) => { const exists = fs.existsSync(f.path); return { path: f.path, exists, now: exists ? sha(i, f.path) : null, written: wrote.find((x) => x.path === f.path)?.written }; }) });
  if (chosen.skip.length) {
    const file = path.join(chosen.project, SKIP_LIST);
    decide({ skipFile: file, screen: chosen.screen, skip: chosen.skip, skipRows: readChecked(file, '直さないと決めたずれの一覧').記録 });
  }
  const file = approvalFile(chosen.project);
  decide({ recordFile: file, hashes: readRecord(file).記録.at(-1).ファイル.map((x) => x.直しの組のハッシュ), approved: read('承認する直し').map((x) => x.edits) });
}

const KINDS = { 整列: true, 崩れ: false, 指摘: null };
// スキルのフォルダがリンク越しに呼ばれても本体が動くように、実体のパスで比べる
if (直接か(import.meta.url)) {
  onUnexpected('直しを書く.mjs');
  const [kind, action, tmp, ...rest] = process.argv.slice(2);
  const align = KINDS[kind];
  const report = (a, t, c) => showFixReport(REPORT_CONFIGS[a ? "整列" : "崩れ"], t, c);
  const act = align === null ? { 書く: (_, t) => writeRecorded(t), 報告: (_, t, c) => reportAgainst(t, c) } : { 案: plan, 書く: write, 直さない: skipList, 報告: report, ...(align ? { 確かめる: (_, t) => verify(t) } : {}) };
  const args = action === "報告" ? rest.length === 2 && rest[0] === "--checks" : rest.length === 0;
  if (align === undefined || !Object.hasOwn(act, action ?? "") || !tmp || !args) stop(2, "直しを書く.mjs の引数が、基準(整列、崩れ、指摘)、動作(案、書く、直さない、確かめる、報告。案と直さないは整列と崩れ、確かめるは整列だけ)、一時フォルダのパス(報告は、続けて --checks の値)の形でない。", 'node "<SKILL.md があるフォルダ>/../共通/scripts/直しを書く.mjs" --スキル "<SKILL.md があるフォルダ>" <整列|崩れ|指摘> <案|書く|直さない|確かめる|報告> "<一時フォルダのパス>" の形で、もう一度実行する(報告は、続けて --checks を付ける)。');
  await act[action](align, tmp, rest[1]);
}
