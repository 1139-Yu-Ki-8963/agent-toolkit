#!/usr/bin/env node
// 目的: 実行者が書いた 直しの記入.json を確かめ、DESIGN.md の決まりと両立しない指摘を人が決める件に移し、残りの直しをファイルごとの直しの組と直しの案にする。直しは一時フォルダの写しに当てて、位置が決まるかと、点検のスキルが組み込んだ切り替えが残るかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/選んだ指摘.json、選んだ指摘の中身.json、直しの記入.json、直すファイル、DESIGN.md。部品の apply-fixes.js(子のプロセスで実行する)
// 書くもの: <一時フォルダのパス>/直しの案.json、直しの組-<連番>.json、人が決める件.json、承認する直し.json、写し/。標準出力に、書き換えの確認で見せる行
// 終了コード: 0 は書いた。1 は 直しの記入.json の外れ(標準エラーの行が、直す欄と直し方を持つ)。2 は引数か読む JSON の誤りか、想定していない誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Trouble, failure, misfits, onUnexpected, parseJson, readChecked, stop, writeBytes, writeChecked } from './checked-json.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const shaOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const AGAIN = { next: '直す番号を書いて、もう一度依頼する。' };
// DESIGN.md の引用を、改行と空白の違いを除いて比べるために、空白の並びを 1 つにそろえる
const oneLine = (s) => s.replace(/\s+/g, ' ').trim();
const inside = (dir, file) => { const r = path.relative(dir, file); return r !== '' && r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };

export function build(tmp) {
  const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘', AGAIN);
  const items = new Map(readChecked(path.join(tmp, '選んだ指摘の中身.json'), '選んだ指摘の中身', AGAIN).map((x) => [x.number, x]));
  const formPath = path.join(tmp, '直しの記入.json');
  const form = parseJson(formPath, { code: 1, next: '直しの記入.json を、リファレンスの形で書いてから、もう一度実行する。' });
  const FIX = '上の行の直し方に沿って 直しの記入.json を直し、もう一度実行する。';
  const shape = misfits(formPath, '直しの記入');
  if (shape.length) throw new Trouble(1, '直しの記入.json が形のファイルに合わない。', FIX, shape);
  const wrong = [];
  const rows = [...form.fixes, ...form.human];
  for (const n of items.keys()) { const k = rows.filter((x) => x.number === n).length; if (k !== 1) wrong.push(`番号 ${n} が、fixes と human に合わせて ${k} 件ある。直し方: どちらかに 1 件だけ書く`); }
  for (const x of rows) if (!items.has(x.number)) wrong.push(`番号 ${x.number} は、直す指摘にない。直し方: 選んだ指摘の中身.json の番号にする`);
  const designText = chosen.design ? oneLine(fs.readFileSync(chosen.design, 'utf8')) : null;
  for (const x of form.fixes) {
    if ((x.design.result === 'DESIGN.md がない') !== (designText === null)) wrong.push(`番号 ${x.number} の design.result が、DESIGN.md の有無(${chosen.design ?? 'ない'})と合わない。直し方: DESIGN.md を読んで「合う」か「合わない」を書く。ないときは「DESIGN.md がない」にする`);
    if (x.design.result === '合わない' && designText !== null && (x.design.quote.trim() === '' || !designText.includes(oneLine(x.design.quote)))) wrong.push(`番号 ${x.number} の design.quote が、DESIGN.md の文にない。直し方: 反する決まりの文を、DESIGN.md からそのまま写す`);
    for (const c of x.changes) {
      const full = path.resolve(chosen.project, c.file);
      if (!inside(chosen.project, full) || !fs.existsSync(full)) wrong.push(`番号 ${x.number} の変更のファイル ${c.file} が、プロジェクトのフォルダの中にない。直し方: ${chosen.project} からの相対パスで書く`);
      if (chosen.embedded.some((e) => e.own && path.resolve(chosen.project, e.path) === full)) wrong.push(`番号 ${x.number} の変更のファイル ${c.file} は、点検のスキルが書いた点検用のファイルである。直し方: 元の画面のファイルを直す`);
    }
  }
  if (wrong.length) throw new Trouble(1, '直しの記入.json が確かめに外れた。', FIX, wrong);

  // 両立しない直しは、実行者の判断によらず書かない
  const human = [...chosen.human, ...form.human.map((x) => ({ number: x.number, name: items.get(x.number).name, problem: items.get(x.number).problem, reason: x.reason, candidates: x.candidates })),
    // 直しの報告で読みやすいように、人が決める件を番号の小さい順に並べる
    ...form.fixes.filter((x) => x.design.result === '合わない').map((x) => ({ number: x.number, name: items.get(x.number).name, problem: items.get(x.number).problem, reason: `直し方の案が DESIGN.md の決まりと両立しない(決まり: 「${oneLine(x.design.quote)}」。${x.design.reason})`, candidates: `直し方の案: ${x.change}` }))].sort((a, b) => a.number - b.number);
  const fixes = form.fixes.filter((x) => x.design.result !== '合わない');
  const files = new Map();
  for (const x of fixes) for (const c of x.changes) {
    const full = path.resolve(chosen.project, c.file);
    if (!files.has(full)) files.set(full, { path: full, file: path.relative(chosen.project, full).split(path.sep).join('/'), edits: [], fixes: [] });
    const f = files.get(full);
    // 2 件の崩れを 1 つの変更で直すときは、同じ変更が番号ごとに書かれる。別々の組にすると位置が重なるので、1 つの組に番号を並べる
    const same = f.edits.find((e) => e.before === c.before && e.occurrence === c.occurrence && e.after === c.after);
    if (same) { if (!same.numbers.includes(x.number)) same.numbers.push(x.number); }
    else f.edits.push({ numbers: [x.number], kind: 'replace', quote: c.before, occurrence: c.occurrence, before: c.before, after: c.after });
    if (!f.fixes.some((y) => y.number === x.number)) f.fixes.push({ number: x.number, change: x.change });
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
    const now = fs.readFileSync(f.path, 'utf8'), next = fs.readFileSync(copy, 'utf8');
    for (const e of chosen.embedded.filter((x) => path.resolve(chosen.project, x.path) === f.path)) for (const p of e.pieces) if (now.includes(p) && !next.includes(p)) wrong.push(`${f.file} の直しが、点検のスキルが組み込んだ切り替えの文字を変える。直し方: 切り替えの行を残す。調べ直しが、この行を使う`);
    made.push({ path: f.path, file: f.file, guessed: false, status: out.written ? '書く' : '変更なし', edits, fixes: f.fixes.map((x) => ({ number: x.number, line: Math.min(...out.edits.flatMap((e, k) => (f.edits[k].numbers.includes(x.number) && Number.isInteger(e.line_after) ? [e.line_after] : [])), Infinity), change: x.change })).map((x) => ({ ...x, line: Number.isFinite(x.line) ? x.line : 0 })) });
  }
  if (wrong.length) throw new Trouble(1, '直しの記入.json の変更を当てられない。', FIX, wrong);
  const draft = { folder: path.dirname(chosen.list), project: chosen.project, files: made, unresolved: [], looks: Object.fromEntries(fixes.map((x) => [x.number, items.get(x.number).expected])), skip: chosen.skip.map((x) => x.number), same_look: true };
  writeChecked(path.join(tmp, '直しの案.json'), draft, '直しの案');
  writeChecked(path.join(tmp, '人が決める件.json'), human, '人が決める件');
  writeChecked(path.join(tmp, '承認する直し.json'), made.filter((f) => f.status === '書く').map((f) => ({ path: f.path, before: shaOf(f.path), edits: shaOf(f.edits) })), '承認する直し');
  const lines = made.flatMap((f) => [`- ${f.file}: ${f.fixes.map((x) => `${x.number}(${x.change})`).join('、')}${f.status === '変更なし' ? '(直し済み。書き換えない)' : ''}`]);
  lines.push(`- 直さないと決めた崩れの一覧に入れる番号: ${chosen.skip.map((x) => x.number).join('、') || 'なし'}`);
  for (const x of human) lines.push(`- 人が決める件: ${x.number}. ${x.problem}。理由: ${x.reason}。候補: ${x.candidates}`);
  // 書き換える中身を見て決められるように、変更ごとの前と後の文を出す
  const changes = made.filter((f) => f.status === '書く').flatMap((f) => files.get(f.path).edits.map((e) => `${f.file}(${e.numbers.join('、')})\n${e.before.split('\n').map((l) => `- ${l}`).join('\n')}\n${e.after.split('\n').map((l) => `+ ${l}`).join('\n')}`));
  return { lines, changes };
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('build-fix-plan.mjs');
  if (process.argv.length !== 3) stop(2, 'build-fix-plan.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-fix-plan.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  try {
    const { lines, changes } = build(process.argv[2]);
    console.log(['**次のとおり書き換えます**', ...lines, ...(changes.length ? ['', '```diff', changes.join('\n\n'), '```'] : [])].join('\n'));
  } catch (e) { const t = failure(e, 'build-fix-plan.mjs'); stop(t.code, t.reason, t.next, t.lines); }
}
