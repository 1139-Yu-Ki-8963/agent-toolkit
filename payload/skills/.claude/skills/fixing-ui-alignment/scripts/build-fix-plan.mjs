#!/usr/bin/env node
// 目的: 実行者が書いた 直しの記入.json を確かめ、DESIGN.md の決まりと両立しない指摘を人が決める件に移し、残りの直しをファイルごとの直しの組と直しの案にする。直しは一時フォルダの写しに当てて位置が決まるかを確かめ、整列の直しで変えてはいけない指定と、共有の変数を使うほかのファイルを調べる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/選んだ指摘.json、選んだ指摘の中身.json、直しの記入.json、直すファイル、DESIGN.md、プロジェクトの画面のファイル(変数を使う所を探すとき)。部品の apply-fixes.js(子のプロセスで実行する)と check-changed-values.mjs
// 書くもの: <一時フォルダのパス>/直しの案.json、直しの組-<連番>.json、人が決める件.json、承認する直し.json、写し/。標準出力に、書き換えの確認で見せる行
// 終了コード: 0 は書いた。1 は 直しの記入.json の外れ(標準エラーの行が、直す欄と直し方を持つ)。2 は引数か読む JSON の誤りか、答えが「決まらない」の指摘があるか、想定していない誤り。6 は書いたが、書き換える画面のファイルも、直さないと決めたずれもない
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { forbiddenIn, usersOf, variablesIn } from './check-changed-values.mjs';
import { Trouble, failure, misfits, onUnexpected, parseJson, readChecked, stop, writeChecked } from './checked-json.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const shaOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const AGAIN = { next: '直す番号を書いて、もう一度依頼する。' };
// DESIGN.md の引用を、改行と空白の違いを除いて比べるために、空白の並びを 1 つにそろえる
const oneLine = (s) => s.replace(/\s+/g, ' ').trim();
const inside = (dir, file) => { const r = path.relative(dir, file); return r !== '' && r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };

// 直しの記入の、番号、DESIGN.md の引用、ファイル、変えてはいけない指定の外れを、直し方の付いた行で返す
function wrongIn(form, chosen, items, designText) {
  const wrong = [];
  const rows = [...form.fixes, ...form.human, ...form.undecided];
  for (const n of items.keys()) { const k = rows.filter((x) => x.number === n).length; if (k !== 1) wrong.push(`番号 ${n} が、fixes と human と undecided に合わせて ${k} 件ある。直し方: どれか 1 つに 1 件だけ書く`); }
  for (const x of rows) if (!items.has(x.number)) wrong.push(`番号 ${x.number} は、直す指摘にない。直し方: 選んだ指摘の中身.json の番号にする`);
  for (const x of form.fixes) {
    if ((x.design.result === 'DESIGN.md がない') !== (designText === null)) wrong.push(`番号 ${x.number} の design.result が、DESIGN.md の有無(${chosen.design ?? 'ない'})と合わない。直し方: DESIGN.md を読んで「合う」か「合わない」を書く。ないときは「DESIGN.md がない」にする`);
    if (x.design.result === '合わない' && designText !== null && (x.design.quote.trim() === '' || !designText.includes(oneLine(x.design.quote)))) wrong.push(`番号 ${x.number} の design.quote が、DESIGN.md の文にない。直し方: 反する決まりの文を、DESIGN.md からそのまま写す`);
    for (const c of x.changes) {
      const full = path.resolve(chosen.project, c.file);
      if (!inside(chosen.project, full) || !fs.existsSync(full)) wrong.push(`番号 ${x.number} の変更のファイル ${c.file} が、プロジェクトのフォルダの中にない。直し方: ${chosen.project} からの相対パスで書く`);
      // 消す直しは、直す前の文がないと「直し済み」に見えるので、書き写しの誤りをここで見つける
      else if (c.after.trim() === '' && !fs.readFileSync(full, 'utf8').includes(c.before)) wrong.push(`番号 ${x.number} の before が、${c.file} にない。直し方: 消す文を、今のファイルの文字のとおりに書く`);
      const names = forbiddenIn(c.before, c.after);
      if (names.length) wrong.push(`番号 ${x.number} の変更が、整列の直しで変えない指定(${names.join('、')})を変えている。直し方: 余白か位置の指定だけで直す。直せないときは、human に移して、変える指定を candidates に書く`);
    }
  }
  return wrong;
}

export function build(tmp) {
  const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘', AGAIN);
  const items = new Map(readChecked(path.join(tmp, '選んだ指摘の中身.json'), '選んだ指摘の中身', AGAIN).map((x) => [x.number, x]));
  const formPath = path.join(tmp, '直しの記入.json');
  const form = parseJson(formPath, { code: 1, next: '直しの記入.json を、リファレンスの形で書いてから、もう一度実行する。' });
  const FIX = '上の行の直し方に沿って 直しの記入.json を直し、もう一度実行する。';
  const shape = misfits(formPath, '直しの記入');
  if (shape.length) throw new Trouble(1, '直しの記入.json が形のファイルに合わない。', FIX, shape);
  const designText = chosen.design ? oneLine(fs.readFileSync(chosen.design, 'utf8')) : null;
  const wrong = wrongIn(form, chosen, items, designText);
  if (wrong.length) throw new Trouble(1, '直しの記入.json が確かめに外れた。', FIX, wrong);

  // 決まらないまま書き換えると、頼まれていない見た目になるので、1 件でもあれば、書く前に止まる
  if (form.undecided.length) throw new Trouble(2, `直し方か、DESIGN.md との突き合わせが決まらないずれがある(${form.undecided.map((x) => `${x.number}: ${x.reason}`).join('、')})。`, '決まらない理由を確かめて、その番号を除くか、直し方を書いて、もう一度依頼する。');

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
    f.edits.push({ numbers: [x.number], kind: 'replace', quote: c.before, occurrence: c.occurrence, before: c.before, after: c.after });
    if (!f.fixes.some((y) => y.number === x.number)) f.fixes.push({ number: x.number, change: x.change });
    for (const name of variablesIn(c.before, c.after)) shared.set(name, { numbers: [...new Set([...(shared.get(name)?.numbers ?? []), x.number])], users: usersOf(chosen.project, name, full) });
  }
  const made = [];
  for (const [i, f] of [...files.values()].entries()) {
    const edits = path.join(tmp, `直しの組-${i + 1}.json`);
    writeChecked(edits, f.edits, '直しの組');
    const copy = path.join(tmp, '写し', String(i + 1), path.basename(f.path));
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.copyFileSync(f.path, copy);
    const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), copy, edits, '--write'], { encoding: 'utf8' });
    if (r.status === 2) throw new Trouble(2, `${f.path} の直しを確かめられない。`, AGAIN.next, r.stderr.split('\n').filter(Boolean));
    const out = JSON.parse(r.stdout.trim().split('\n').at(-1));
    if (r.status !== 0) { wrong.push(`${f.file} の直しの位置が決まらないか重なる(${JSON.stringify(out.conflicts)}。位置が決まらない番号: ${out.edits.flatMap((e, k) => (e.status === 'ない' ? f.edits[k].numbers : [])).join('、') || 'なし'})。直し方: before を今のファイルの文字のとおりに書き、同じ箇所の 2 件は 1 つの変更にまとめる`); continue; }
    const lineFor = (n) => { const at = out.edits.flatMap((e, k) => (f.edits[k].numbers.includes(n) && Number.isInteger(e.line_after) ? [e.line_after] : [])); return at.length ? Math.min(...at) : 0; };
    made.push({ path: f.path, file: f.file, guessed: false, status: out.written ? '書く' : '変更なし', edits, fixes: f.fixes.map((x) => ({ number: x.number, line: lineFor(x.number), change: x.change })) });
  }
  if (wrong.length) throw new Trouble(1, '直しの記入.json の変更を当てられない。', FIX, wrong);
  // 整列の直しは、ふだんのデータの画面の見た目を変えるので、変わった画面がないことを、反映されていない疑いにする
  writeChecked(path.join(tmp, '直しの案.json'), { folder: path.dirname(chosen.list), project: chosen.project, files: made, unresolved: [], looks: Object.fromEntries(fixes.map((x) => [x.number, items.get(x.number).expected])), skip: chosen.skip.map((x) => x.number), same_look: false }, '直しの案');
  writeChecked(path.join(tmp, '人が決める件.json'), human, '人が決める件');
  writeChecked(path.join(tmp, '承認する直し.json'), made.filter((f) => f.status === '書く').map((f) => ({ path: f.path, before: shaOf(f.path), edits: shaOf(f.edits) })), '承認する直し');

  const lines = made.map((f) => `- ${f.file}: ${f.fixes.map((x) => `${x.number}(${x.change})`).join('、')}${f.status === '変更なし' ? '(直し済み。書き換えない)' : ''}`);
  for (const [name, x] of shared) lines.push(`- 値を変える共有の変数: ${name}(番号 ${x.numbers.join('、')})。この変数を使うほかのファイル: ${x.users.join('、') || 'なし'}`);
  lines.push(`- 直さないと決めたずれの一覧に入れる番号: ${chosen.skip.map((x) => x.number).join('、') || 'なし'}`);
  for (const x of human) lines.push(`- 人が決める件: ${x.number}. ${x.name}。理由: ${x.reason}。候補: ${x.candidates}`);
  // 書き換える中身を見て決められるように、変更ごとの前と後の文を出す
  const mark = (s, m) => s.split('\n').map((l) => `${m} ${l}`).join('\n');
  const changes = made.filter((f) => f.status === '書く').flatMap((f) => files.get(f.path).edits.map((e) => `${f.file}(${e.numbers.join('、')})\n${mark(e.before, '-')}\n${mark(e.after, '+')}`));
  return { lines, changes, nothing: changes.length === 0 && chosen.skip.length === 0 };
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('build-fix-plan.mjs');
  if (process.argv.length !== 3) stop(2, 'build-fix-plan.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-fix-plan.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  try {
    const { lines, changes, nothing } = build(process.argv[2]);
    console.log(['**次のとおり書き換えます**', ...lines, ...(changes.length ? ['', '```diff', changes.join('\n\n'), '```'] : [])].join('\n'));
    if (nothing) stop(6, '書き換える画面のファイルも、直さないと決めたずれもない。', '直しの報告の「人が決める件」の候補から選んで、もう一度依頼する。');
  } catch (e) { const t = failure(e, 'build-fix-plan.mjs'); stop(t.code, t.reason, t.next, t.lines); }
}
