#!/usr/bin/env node
// 目的: step 3-2 で AI が書いた直しの案の JSON を、形、status と reason の選択肢、直しの組の json があるか、fixes の番号が直しの組の numbers にあるか、選んだ指摘との件数と番号の食い違いと、変更の組(選んだ案の 2 件目からの変更)のすべての変更が直しの組にあること(同じ箇所の指摘をまとめた組は、変更の直す前の文を含み、指定の増減か並びが合えばよい)と、直したあとの見た目が plan の looks にあることで確かめ、直しを当てた写しで、まとめた組の前の文、同じイベントの処理の重なり、直しが新しく書く入力の上限(maxlength、minlength、max、min、pattern)の値が、定義の根拠を持つ案の値か、利用者が指定した値であること、JavaScript(.js、.cjs、.mjs)の構文が読めて宣言が参照に届くこと、finally に足した呼び出しが try か catch の中の同じ呼び出しと重ならないこと、2 件以上の指摘の直しで同じ class の囲みが入れ子にならないこと、タグと括弧のつり合い(タグのつり合いを見る拡張子は、共通の設定の JSON の「マークアップ」「部品」「テンプレート」の拡張子。テンプレートの拡張子では、テンプレートの区切りの中を空白にしてから数える)、書くだけの名前を確かめる。査読のあとに直しの組の中身を変えた番号(査読/最初の直し.json と比べて決める)は、選んだ案の変更と違ってよい(step 3-2)
// 引数: "<一時フォルダのパス>"(直しの案の JSON の形は、references/直し方の決まりと書く形.md の「直しの案の JSON の形」の章が書く)
// 読むもの: スキルのフォルダの assets/画面のファイルの書き方.json(タグのつり合いを見る拡張子と、テンプレートの区切り)、<一時フォルダのパス>/直しの案.json、<一時フォルダのパス>/選んだ指摘.json、<一時フォルダのパス>/直す前の文.json(あるとき)、選んだ指摘の中身.json(まとめた組を確かめるとき)、<一時フォルダのパス>/査読/最初の直し.json(査読のあとのとき)、スキルのフォルダの .tools の acorn と eslint-scope(JavaScript と TypeScript のファイルを直すとき)、直しの案の JSON の files の edits が指す直しの組の json と、files の path の画面のファイル(直しは、一時フォルダの写しに当てる)
// 書くもの: <一時フォルダのパス>/残った箇所.json(指摘の行の範囲の中に直す前の文が残る箇所)と、<一時フォルダのパス>/写し-<ファイルの何件目>.<拡張子>(確かめたあとに消す)(外れた箇所ごとに、箇所と直し方の行を標準エラーに出す。合格のときは標準出力に「合格: 」で始まる 1 行と、査読のあとに中身を変えた番号があるときの「査読のあとに直しの組を書き直した指摘: 」の行を出す。終了コード 1 と 2 と 3 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は合格。1 は外れた箇所がある。2 は呼び出しの誤りか、読むファイルか前提ツールを読めない。3 は直しの組を書き直す箇所がある(標準エラーの「まとめ直す: 」と「書き直す: 」の行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PLACEHOLDER, addedLimits, evidenceProblem } from './limit-values.js';
import { addedClasses, nestedWrappers, onlyWrappers } from './wrappers.js';
import { editKey } from './check-fix-review.mjs';
import { codeNames, doubledCalls, loadParsers, lostNames } from './check-scope.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'check-fix-plan.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-fix-plan.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const tmp = argv[0];
const read = (name) => { const p = path.join(tmp, name); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return stop(2, `${p} を読めないか、JSON として読めない。`, 'step 3-1 から、もう一度返事をする。'); } };
const plan = read('直しの案.json');
const sel = read('選んだ指摘.json');
// 直す前の文.json は、select-findings.js が書く。ないときは、まとめた組の前の文を比べない
const befores = (() => { try { return JSON.parse(fs.readFileSync(path.join(tmp, '直す前の文.json'), 'utf8')); } catch { return {}; } })();

const errors = [];
const ng = (where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);
const text = (v) => typeof v === 'string' && v.trim() !== '';
const int = (v) => Number.isInteger(v);
const arr = (o, name) => {
  if (Array.isArray(o?.[name])) return o[name];
  ng(name, `欄「${name}」が配列でない`, `欄「${name}」を配列にする(0 件のときは [])`);
  return [];
};
// unresolved の reason は、この 8 つの閉じた選択肢から選ぶ
const REASONS = ['file が空', 'quote か fix_before が空', '推し量ったファイルを読めない', '推し量ったファイルに前の文も後の文もない', '直す前の文も直した後の文もファイルにない', '直した後の文がつり合いを崩す', '入力の上限の値は人が決める', '査読で見つかった問題を直せない'];

if (!plan || typeof plan !== 'object' || Array.isArray(plan)) stop(1, '直しの案.json がオブジェクトでない。', '「直しの案の JSON の形」の章の形で直しの案.json を書き直してから、もう一度実行する。');
for (const k of ['folder', 'project']) if (!text(plan[k])) ng(k, `欄「${k}」が空でない文字の値でない`, `欄「${k}」に絶対パスを書く`);
const files = arr(plan, 'files'), unresolved = arr(plan, 'unresolved'), skip = arr(plan, 'skip'), noRec = arr(plan, 'no_recommended'), rows = arr(plan, 'skip_rows');

// 番号ごとに、files の fixes と unresolved のどちらに何回入ったかを数える
const placed = new Map();
const put = (n, where) => placed.set(n, [...(placed.get(n) || []), where]);
// 直しの組の json を、ファイルごとに読んで持つ(読めないときは null)
const editsOf = new Map();
files.forEach((f, i) => {
  const w = `files[${i}]`;
  if (!text(f?.path)) ng(`${w}.path`, 'path が空でない文字の値でない', '直すファイルの絶対パスを書く');
  if (typeof f?.file !== 'string') ng(`${w}.file`, 'file が文字の値でない', '指摘の file の値を写す');
  if (typeof f?.guessed !== 'boolean') ng(`${w}.guessed`, 'guessed が true か false でない', '要素の file_guessed が true なら true、ほかは false にする');
  if (!['書く', '変更なし'].includes(f?.status)) ng(`${w}.status`, `status「${f?.status}」が「書く」か「変更なし」でない`, 'apply-fixes.js の出力の edits の status から決める');
  if (!text(f?.edits)) ng(`${w}.edits`, 'edits が空でない文字の値でない', '直しの組の json のパスを書く');
  else if (!fs.existsSync(f.edits)) ng(`${w}.edits`, `直しの組の json ${f.edits} がない`, '直しの組の json を書いたパスを書く');
  else {
    try { const e = JSON.parse(fs.readFileSync(f.edits, 'utf8')); if (Array.isArray(e)) editsOf.set(i, e); else ng(`${w}.edits`, `直しの組の json ${f.edits} が配列でない`, '直しの組の配列を書く'); } catch { ng(`${w}.edits`, `直しの組の json ${f.edits} を JSON として読めない`, '直しの組の配列を書く'); }
  }
  const fixes = Array.isArray(f?.fixes) ? f.fixes : (ng(`${w}.fixes`, 'fixes が配列でない', '直す指摘ごとの {number, line, change} の配列にする'), []);
  if (Array.isArray(f?.fixes) && fixes.length === 0) ng(`${w}.fixes`, 'fixes が 0 件', '直しの組が 0 件になったファイルは files に入れない');
  fixes.forEach((x, j) => {
    if (!int(x?.number)) ng(`${w}.fixes[${j}].number`, 'number が整数でない', '指摘の番号を書く');
    else {
      // 変更の組が 2 つ以上のファイルにまたがる指摘は、ファイルごとに 1 回ずつ files の fixes に入る。同じファイルに 2 回入ることは認めない。
      put(x.number, `files:${i}`);
      // fixes の番号は、そのファイルの直しの組のどれかの numbers に入っている
      const list = editsOf.get(i);
      if (list && !list.some((e) => Array.isArray(e?.numbers) && e.numbers.includes(x.number))) ng(`${w}.fixes[${j}].number`, `番号 ${x.number} が、直しの組の json ${f.edits} のどの組の numbers にもない`, '直しの組の numbers に番号を入れるか、fixes の番号を直しの組の番号にそろえる');
    }
    if (!int(x?.line) || x.line < 0) ng(`${w}.fixes[${j}].line`, 'line が 0 以上の整数でない', 'edits の line_after(変更なしの組は要素の line)を書く');
    if (!text(x?.change)) ng(`${w}.fixes[${j}].change`, 'change が空でない文字の値でない', '変えたことを書く');
  });
});
unresolved.forEach((u, i) => {
  const w = `unresolved[${i}]`;
  if (!int(u?.number)) ng(`${w}.number`, 'number が整数でない', '指摘の番号を書く');
  else put(u.number, 'unresolved');
  if (!REASONS.includes(u?.reason)) ng(`${w}.reason`, `reason「${u?.reason}」が決めた ${REASONS.length} つのどれでもない`, `reason を ${REASONS.map((r) => `「${r}」`).join('、')} のどれかにする`);
  for (const k of ['url', 'where', 'guessed_file']) if (typeof u?.[k] !== 'string') ng(`${w}.${k}`, `${k} が文字の値でない`, `${k} を書く`);
  if (!Array.isArray(u?.width)) ng(`${w}.width`, 'width が配列でない', '要素の width を写す');
});
skip.forEach((n, i) => { if (!int(n)) ng(`skip[${i}]`, 'skip の要素が整数でない', '直さない指摘の番号を書く'); });
noRec.forEach((n, i) => { if (!int(n)) ng(`no_recommended[${i}]`, 'no_recommended の要素が整数でない', '勧める案がなく案 1 にした番号を書く'); });
rows.forEach((r, i) => {
  const w = `skip_rows[${i}]`;
  if (!int(r?.number) || !skip.includes(r.number)) ng(`${w}.number`, 'number が skip の番号でない', '直さない指摘の番号を書く');
  for (const k of ['rule', 'reason']) if (!text(r?.[k])) ng(`${w}.${k}`, `${k} が空でない文字の値でない`, `${k} を書く`);
});

// 選んだ指摘との食い違いを見る
const selFix = Array.isArray(sel?.fix) ? sel.fix : [];
const selSkip = Array.isArray(sel?.skip) ? sel.skip.map((s) => s?.number) : [];
const selNoRec = Array.isArray(sel?.no_recommended) ? sel.no_recommended : [];
for (const n of selFix) {
  const at = placed.get(n) || [];
  // files の fixes は、変更の組のファイルごとに 1 回(ファイルが違えば 2 回以上)、unresolved は、files の fixes と一緒に入れずに 1 回だけ入れる。
  if (at.length === 0 || new Set(at).size !== at.length || (at.includes('unresolved') && at.length > 1)) ng(`番号 ${n}`, `選んだ指摘の直す番号が、files の fixes(${at.filter((x) => x !== 'unresolved').length} 回)と unresolved(${at.filter((x) => x === 'unresolved').length} 回)に入った回数が決まりと違う`, '直す番号を、files の fixes にファイルごとに 1 回ずつ入れるか、unresolved に 1 回だけ入れる(両方には入れない)');
}
for (const n of placed.keys()) if (!selFix.includes(n)) ng(`番号 ${n}`, '選んだ指摘の直す番号にない番号が、files の fixes か unresolved にある', '選んだ指摘の直す番号だけを入れる');
// skip は、related_rules を持つ指摘で同じ番号を 2 回以上持つことがあるので、番号の集まりで比べる
const same = (a, b) => JSON.stringify([...new Set(a)].sort((x, y) => x - y)) === JSON.stringify([...new Set(b)].sort((x, y) => x - y));
if (!same(skip, selSkip)) ng('skip', `skip(${skip.join('、') || 'なし'})が、選んだ指摘の直さない番号(${selSkip.join('、') || 'なし'})と違う`, 'skip を、選んだ指摘の直さない番号にする');
if (!same(noRec, selNoRec)) ng('no_recommended', `no_recommended(${noRec.join('、') || 'なし'})が、選んだ指摘の no_recommended(${selNoRec.join('、') || 'なし'})と違う`, 'no_recommended を、選んだ指摘の no_recommended にする');
for (const n of selSkip) if (!rows.some((r) => r?.number === n)) ng(`skip_rows`, `直さない番号 ${n} の行がない`, '直さない指摘ごとに、番号、規則、理由の行を入れる');

// 変更の組のすべての変更を 1 つの直しとして書く。選んだ案が 2 件目からの変更(sel.changes)を持つ指摘は、その変更のすべてが、変更の file の直しの組に、同じ番号で入っている。1 件でも書けない指摘は、どのファイルにも書かず、unresolved に入れる。
const lf = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/\r$/, '');
const sameFile = (f, file) => f.file === file || path.resolve(plan.project ?? '', file) === f.path;
const unresolvedNumbers = new Set(unresolved.map((u) => u?.number));

// まとめた組の確かめ。文を指定の並びに分ける。style の値と属性の外の文は、宣言の分け方にかける
const declUnits = (s) => {
  const out = [];
  let rest = String(s).replace(/!important/g, () => { out.push('!important'); return ' '; });
  const found = [];
  rest = rest.replace(/([\w-]+)\s*:\s*["']?([^;,{}<>"'\n!]+)["']?/g, (_, name, value) => { found.push(`${name}:${value.trim().replace(/\s+/g, ' ')}`); return ' '; });
  return [...out, ...found, ...rest.split(/[\s;,<>"'{}()[\]]+/).filter(Boolean)];
};
// 属性の指定を先に取り、残りの文を宣言に分ける。指定は文の中の順に並べる。class と className は、値の 1 語ずつを 1 指定にする
function units(s) {
  const src = String(s ?? '');
  const out = [];
  let last = 0;
  for (const m of src.matchAll(/(?<![\w-])([\w-]+)=(?:"([^"]*)"|'([^']*)')/g)) {
    out.push(...declUnits(src.slice(last, m.index)));
    const name = m[1], value = m[2] ?? m[3];
    if (name === 'class' || name === 'className') out.push(...value.split(/\s+/).filter(Boolean));
    else if (name === 'style') out.push(...declUnits(value));
    else out.push(`${name}=${value}`);
    last = m.index + m[0].length;
  }
  out.push(...declUnits(src.slice(last)));
  return out;
}
const unitName = (u) => /^([\w-]+)[:=]/.exec(u)?.[1] ?? '';
// 指定の増減(後の文の個数 - 前の文の個数)
const unitDiff = (before, after) => {
  const d = new Map();
  for (const u of units(after)) d.set(u, (d.get(u) ?? 0) + 1);
  for (const u of units(before)) d.set(u, (d.get(u) ?? 0) - 1);
  return d;
};
const added = (d) => [...d].filter(([, n]) => n > 0).map(([u]) => u);
const flat = (s) => lf(s).split('\n').map((l) => l.replace(/^\s+/, '')).join('\n');
const spansOf = (s, q) => { const r = []; for (let i = q ? s.indexOf(q) : -1; i >= 0; i = s.indexOf(q, i + 1)) r.push([i, i + q.length]); return r; };
const found = (() => { try { const v = JSON.parse(fs.readFileSync(path.join(tmp, '選んだ指摘の中身.json'), 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; } })();
// ほかの番号の指摘が足す指定(fix_before と、選んだ案の fix_after の差)
const addedByOthers = (numbers) => new Set(numbers.flatMap((m) => {
  const x = found.find((y) => y?.number === m);
  if (!x) return [];
  const fixAfter = Array.isArray(x.fix_after) ? x.fix_after[(sel?.plans?.[m] ?? 1) - 1] : x.fix_after;
  return added(unitDiff(x.fix_before ?? '', fixAfter ?? ''));
}));
// 組 e(番号を 2 つ以上持つ)が、番号 n の変更 c を含むかを返す
function merged(e, c, n, file) {
  const others = e.numbers.filter((m) => m !== n);
  if (e.kind === 'insert' || others.length === 0) return false;
  let text;
  try { text = flat(fs.readFileSync(file, 'utf8')); } catch { return false; }
  const before = flat(e.before), quote = flat(e.quote);
  const q = spansOf(text, quote)[(e.occurrence ?? 1) - 1];
  const range = q && spansOf(text, before).find(([a, b]) => a < q[1] && q[0] < b);
  const change = spansOf(text, flat(c.before))[(c.occurrence ?? 1) - 1];
  if (!range || !change || change[0] < range[0] || change[1] > range[1]) return false;
  const want = unitDiff(c.before, c.after), got = unitDiff(e.before, e.after);
  const after = units(e.after);
  if ([...want.values()].every((v) => v === 0)) {
    let i = 0;
    const order = units(c.after);
    for (const u of after) if (u === order[i]) i++;
    return i === order.length;
  }
  const byOthers = addedByOthers(others);
  return [...want].every(([u, v]) => {
    const g = got.get(u) ?? 0;
    if (v > 0) return g >= v || (unitName(u) !== '' && [...byOthers].some((o) => unitName(o) === unitName(u) && after.includes(o)));
    if (v < 0) return g <= v || byOthers.has(u);
    return true;
  });
}
files.forEach((f, i) => {
  for (const e of editsOf.get(i) ?? []) {
    for (const n of Array.isArray(e?.numbers) ? e.numbers : []) {
      if (unresolvedNumbers.has(n)) ng(`files[${i}].edits`, `番号 ${n} は unresolved に入っているのに、直しの組の json ${f.edits} に書いてある`, '変更の組を書けない指摘は、どのファイルの直しの組にも入れない(unresolved の指摘は、直しの組から除く)');
      // 直しの組の番号は、そのファイルの fixes にある(直した行.json と直しの報告が、変更の組のファイルをすべて持つため)。
      else if (!(f.fixes ?? []).some((x) => x?.number === n)) ng(`files[${i}].fixes`, `直しの組の json ${f.edits} の番号 ${n} が、そのファイルの fixes にない`, 'そのファイルで直した番号ごとに、fixes に {number, line, change} を 1 件入れる');
    }
  }
});
// 査読のあとに中身を変えた番号。番号を持つ直しの組の、ファイルと中身の並びを、1 回目の査読の前の並びと比べる
const rewrittenNumbers = (() => {
  const p = path.join(tmp, '査読', '最初の直し.json');
  if (!fs.existsSync(p)) return new Set();
  const keysOf = (list) => {
    const m = new Map();
    for (const [file, numbers, key] of list) for (const n of numbers) m.set(n, [...(m.get(n) ?? []), `${file}\n${key}`]);
    return (n) => JSON.stringify((m.get(n) ?? []).sort());
  };
  let first;
  try { first = keysOf(JSON.parse(fs.readFileSync(p, 'utf8')).files.flatMap((f) => f.edits.map((e) => [f.path, e.numbers, e['中身']]))); } catch { return stop(2, `${p} を読めないか、決めた形でない。`, 'step 3-2 から、もう一度返事をする。'); }
  const now = keysOf(files.flatMap((f, i) => (editsOf.get(i) ?? []).map((e) => [f.path, Array.isArray(e?.numbers) ? e.numbers : [], editKey(e)])));
  return new Set(selFix.filter((n) => first(n) !== now(n)));
})();

// 変更 c が、番号 n を持つ直しの組に書かれているか(そのままの組か、ほかの番号とまとめた組)
const editsFor = (file) => { const at = files.findIndex((f) => sameFile(f, file)); return at < 0 ? [] : (editsOf.get(at) ?? []).filter((e) => Array.isArray(e?.numbers)).map((e) => ({ e, page: files[at].path })); };
const samePlace = (a, b) => lf(a.before) === lf(b.before) && (a.occurrence ?? 1) === (b.occurrence ?? 1);
const written = (c, n) => editsFor(c.file).some(({ e, page }) => e.numbers.includes(n) && ((e.kind !== 'insert' && lf(e.quote) === lf(c.before) && samePlace(e, c) && lf(e.after) === lf(c.after)) || merged(e, c, n, page)));
// 番号 n の選んだ案の変更のすべて(1 件目の直しと、2 件目からの変更)
const planAfter = (n) => { const x = found.find((y) => y?.number === n); return (Array.isArray(x?.fix_after) ? x.fix_after[(sel?.plans?.[n] ?? 1) - 1] : x?.fix_after) ?? ''; };
const planOf = (n) => {
  const x = found.find((y) => y?.number === n);
  return [...(x && x.kind !== 'insert' ? [{ file: x.file, before: x.fix_before ?? '', occurrence: x.occurrence ?? 1, after: planAfter(n) }] : []), ...(sel?.changes?.[n] ?? [])];
};

// 囲みだけを足す変更か。class のない囲みを足す変更と、囲みか class を消す変更は、当たらない
const openings = (s) => { const c = {}; for (const [tag, name] of lf(s).matchAll(/<(div|section|article)\b[^>]*>/gi)) { const k = `${name.toLowerCase()}${/\sclass(?:Name)?\s*=/i.test(tag) ? '' : ' class なし'}`; c[k] = (c[k] ?? 0) + 1; } return c; };
const addsOnlyWrappers = (c) => {
  if (lf(c.before) === lf(c.after) || !onlyWrappers(c.before, c.after) || addedClasses(c.after, c.before).length) return false;
  const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const b = openings(c.before), a = openings(c.after);
  return total(a) >= total(b) && Object.keys(a).every((k) => !k.endsWith('class なし') || a[k] <= (b[k] ?? 0));
};
// 番号 m の選んだ案が、1 件目の直しも含めて、すべて直しの組に書かれているか。査読のあとに中身を変えた番号は、案と違ってよい
const allWritten = (m) => {
  if (rewrittenNumbers.has(m)) return true;
  const x = found.find((y) => y?.number === m);
  const first = !x || editsFor(x.file).some(({ e, page }) => e.numbers.includes(m) && (x.kind === 'insert'
    ? e.kind === 'insert' && lf(e.insert_after ?? '') === lf(x.insert_after ?? '') && lf(e.after) === lf(planAfter(m))
    : e.kind !== 'insert' && ((lf(e.before) === lf(x.fix_before) && lf(e.after) === lf(planAfter(m))) || merged(e, planOf(m)[0], m, page))));
  return first && (sel?.changes?.[m] ?? []).every((d) => written(d, m));
};
// ほかの番号が同じ class の囲みを足すので、書かなくてよい変更か
const coveredWrapper = (c, n) => {
  if (!addsOnlyWrappers(c)) return false;
  // 囲みの閉じるタグだけを足す変更は、同じ番号の、開くタグを足す変更の class で見る
  const own = addedClasses(c.before, c.after);
  const classes = own.length ? own : planOf(n).filter(addsOnlyWrappers).flatMap((p) => addedClasses(p.before, p.after));
  if (!classes.length) return false;
  return editsFor(c.file).some(({ e }) => e.numbers.includes(n) && classes.every((k) => addedClasses(e.before ?? '', e.after ?? '').includes(k)) && e.numbers.some((m) => m !== n && !unresolvedNumbers.has(m)
    && classes.every((k) => planOf(m).some((p) => addedClasses(p.before, p.after).includes(k))) && allWritten(m)));
};

// 後始末(catch か finally)の中の文を、空白と引用符の違いを除いて返す。後始末がないときは空の配列
const cleanups = (s) => {
  const src = lf(s), out = [];
  for (const m of src.matchAll(/\b(?:catch\s*(?:\([^)]*\))?|finally)\s*\{/g)) {
    let depth = 1, i = m.index + m[0].length;
    const start = i;
    for (; i < src.length && depth; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; }
    out.push(src.slice(start, depth ? i : i - 1));
  }
  return out;
};
const callsIn = (blocks) => blocks.flatMap((b) => b.split(/[;\n{}]/)).map((l) => l.replace(/\s+/g, '').replace(/['`]/g, '"')).filter((l) => /^[\w$.?]+\(.*\)$/.test(l) && !/^(?:if|for|while|switch)\(/.test(l));
const rank = (x) => [x.weight === '直す' ? 0 : 1, x.number];
// 同じ規則の別の指摘の案が、同じ前の文に後始末を違う作りで足すので、書かなくてよい変更か
const coveredCleanup = (c, n) => {
  const mine = found.find((x) => x?.number === n);
  const adds = (p) => cleanups(p.after).length > cleanups(p.before).length;
  if (!mine || !adds(c)) return false;
  return found.some((other) => {
    if (other?.number === n || !selFix.includes(other?.number) || unresolvedNumbers.has(other.number) || other.rule_id !== mine.rule_id) return false;
    // 使う案は、重さが「直す」の指摘、同じ重さなら番号の小さい指摘
    const [a, b] = [rank(other), rank(mine)];
    if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) return false;
    return planOf(other.number).some((d) => {
      if (d.file !== c.file || !samePlace(d, c) || lf(d.after) === lf(c.after) || !adds(d) || !written(d, other.number)) return false;
      return editsFor(c.file).some(({ e }) => {
        if (!e.numbers.includes(n) || !e.numbers.includes(other.number) || !flat(e.before).includes(flat(c.before))) return false;
        // 後始末の作りの語のほかの、もう片方だけが変える指定
        const skipWords = new Set(['try', 'catch', 'finally', ...[...lf(c.after).matchAll(/catch\s*\(\s*([\w$]+)/g)].map((m) => m[1])]);
        const want = unitDiff(c.before, c.after), base = unitDiff(d.before, d.after), got = unitDiff(e.before, e.after), has = new Set(units(e.after));
        const kept = [...want].every(([u, v]) => v === 0 || skipWords.has(u) || Math.sign(base.get(u) ?? 0) === Math.sign(v) || (v > 0 ? has.has(u) : (got.get(u) ?? 0) < 0));
        const calls = callsIn(cleanups(e.after));
        return kept && callsIn(cleanups(c.after)).every((k) => calls.includes(k));
      });
    });
  });
};
for (const n of selFix) {
  const wanted = sel?.changes?.[n];
  if (!Array.isArray(wanted) || unresolvedNumbers.has(n) || rewrittenNumbers.has(n)) continue;
  for (const c of wanted) {
    if (!written(c, n) && !coveredWrapper(c, n) && !coveredCleanup(c, n)) ng(`番号 ${n}`, `変更の組の ${c.file} の変更(直す前「${lf(c.before).slice(0, 40)}」)が、files の直しの組に書かれていない`, `${c.file} の直しの組に、numbers に ${n} を持ち、quote と before が変更の before、occurrence が変更の occurrence、after が変更の after の置き換えの組を追加する。書けない変更があるときは、この指摘を unresolved に入れ、どのファイルの直しの組にも入れない。同じ箇所をほかの指摘も直すときは、numbers に番号をまとめた組の before に変更の before を含め、after に変更が追加する指定をすべて持たせ、変更が消す指定を残さない。`);
  }
}
// 直したあとの見た目(sel.looks)は、plan の looks に、番号ごとに同じ文で持つ(写真の確かめが読むため)。
for (const n of selFix) {
  const want = sel?.looks?.[n];
  if (typeof want !== 'string' || unresolvedNumbers.has(n)) continue;
  // 査読のあとに中身を変えた番号は、変えた直しに合わせた文を持つ
  if (rewrittenNumbers.has(n) ? !text(plan?.looks?.[n]) : plan?.looks?.[n] !== want) ng(`looks.${n}`, `直したあとの見た目が、選んだ指摘の looks と違うか、直しの案にない`, `直しの案の looks に、番号 ${n} の見た目として「${want}」を書く`);
}

if (errors.length) {
  for (const e of errors) console.error(e);
  stop(1, `直しの案.json が確かめに合わない(${errors.length} 件)。`, '標準エラーの行が指す箇所を、選んだ指摘と「直しの案の JSON の形」の章で確かめ、直しの案.json を書き直してから、もう一度実行する。');
}

// ファイルごとに、直しを一時フォルダの写しに当てて、当てる前と後の中身と、apply-fixes.js の出力を持つ(直しの組が 0 件か、画面のファイルがないときは null)
const applied = new Map();
const applyEdits = (f, i, editsPath) => {
  const copy = path.join(tmp, `写し-${i}${path.extname(f.path)}`);
  try {
    fs.copyFileSync(f.path, copy);
    const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), copy, editsPath, '--write'], { encoding: 'utf8' });
    let out = null;
    try { out = JSON.parse(r.stdout.trim().split('\n').at(-1)); } catch { out = null; }
    return { status: r.status, out, edits: editsOf.get(i), before: fs.readFileSync(f.path, 'utf8'), after: fs.readFileSync(copy, 'utf8') };
  } catch { return null; } finally { fs.rmSync(copy, { force: true }); }
};
const applyCopy = (f, i) => {
  if (applied.has(i)) return applied.get(i);
  const edits = editsOf.get(i);
  const res = Array.isArray(edits) && edits.length && fs.existsSync(f.path) ? applyEdits(f, i, f.edits) : null;
  applied.set(i, res);
  return res;
};

// 指摘の行の範囲の中に直す前の文があるのに直さない行を、書き換える前の中身で見つけて 残った箇所.json に書く。1 か所だけを直すと不具合が入ることがあるので、ユーザーに見せる。
const trimmed = (s) => s.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).join('\n').trim();
const left = [];
files.forEach((f, fi) => {
  const wanted = (f.fixes ?? []).map((x) => x.number).filter((n) => sel?.places?.[n]);
  if (!wanted.length) return;
  const R = applyCopy(f, fi);
  const ap = R?.out?.edits;
  if (!ap) stop(2, `${f.path} の直す行を確かめられない(apply-fixes.js の終了コード ${R?.status ?? 'なし'})。`, 'step 3-2 から、もう一度返事をする。');
  const lines = R.before.split(/\r?\n/);
  const edits = R.edits;
  const replaced = ap.map((a, i) => (a.status === '書く' && edits[i].kind !== 'insert' ? [a.line, a.line + trimmed(edits[i].before).split('\n').length - 1] : null)).filter(Boolean);
  for (const n of wanted) {
    const p = sel.places[n];
    const before = trimmed(p.before);
    const k = before.split('\n').length;
    const rest = [];
    for (let s = p.line; s <= p.line_end && s + k - 1 <= lines.length; s++) {
      const hit = trimmed(lines.slice(s - 1, s - 1 + k).join('\n')).includes(before) && lines[s - 1].trim().includes(before.split('\n')[0]);
      if (hit && !replaced.some(([a, b]) => s <= b && a <= s + k - 1)) rest.push(s);
    }
    if (rest.length) left.push({ number: n, file: f.file, line: p.line, line_end: p.line_end, rest });
  }
});
fs.writeFileSync(path.join(tmp, '残った箇所.json'), JSON.stringify(left));
for (const x of left) console.log(`残る箇所: 指摘 ${x.number} の範囲(${x.line}〜${x.line_end} 行目)の ${x.file} の ${x.rest.join('、')} 行目にも同じ文があり、直しません`);

// 直しの組を書き直す箇所を、「まとめ直す: 」と「書き直す: 」の行で集める
const redo = [];
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const oneLine = (s) => norm(s).slice(0, 60);
// イベントの処理(onclick="…"、onClick={…})を、同じ文ごとに数える
const handlers = (s) => { const m = {}; for (const x of String(s).matchAll(/\bon[A-Za-z]+\s*=\s*(?:"[^"]*"|'[^']*'|\{[^{}]*\})/g)) { const k = x[0].replace(/\s+/g, ' '); m[k] = (m[k] || 0) + 1; } return m; };
// 番号ごとに書いてよい上限。指摘の案と 2 件目からの変更が足す上限のうち、指定された値か、定義の根拠を持つ値
const allowedLimits = (n) => {
  const x = found.find((y) => y?.number === n);
  if (!x) return [];
  const afters = Array.isArray(x.fix_after) ? x.fix_after : [x.fix_after];
  const pairs = [...afters.map((after) => [x.fix_before ?? '', after]), ...(x.other_changes ?? []).flat().map((c) => [c.before, c.after])];
  return pairs.flatMap(([before, after]) => addedLimits(before, after))
    .filter((l) => l.value === String(x.user_value) || (x.limit_basis ?? []).some((e) => evidenceProblem(e, l.value, plan.project) === null))
    .map((l) => `${l.name} ${l.value}`);
};
const holesIn = (s) => String(s ?? '').split(PLACEHOLDER).length - 1;
files.forEach((f, fi) => {
  (editsOf.get(fi) ?? []).forEach((e, k) => {
    const numbers = e?.numbers ?? [];
    const where = `書き直す: ${f.edits} の ${k + 1} 件目(番号 ${numbers.join('、')})が`;
    if (holesIn(e?.after) > holesIn(e?.before)) {
      redo.push(`${where}、値の決まっていない ${PLACEHOLDER} を書く(直し方: 指定された値を書くか、直しの組から除く)`);
      return;
    }
    const allowed = new Set(numbers.flatMap(allowedLimits));
    for (const { name, value } of addedLimits(e?.before, e?.after)) {
      if (!allowed.has(`${name} ${value}`)) redo.push(`${where}、根拠のある値でも指定された値でもない ${name} ${value} を書く(直し方: 選んだ指摘の案にある値だけを書き、ほかの上限は直しの組から除く。上限を足すことが目的で値がない番号は、unresolved に理由「入力の上限の値は人が決める」で入れる)`);
    }
  });
});

files.forEach((f, fi) => {
  const list = editsOf.get(fi);
  if (!Array.isArray(list)) return;
  const R = applyCopy(f, fi);
  list.forEach((e, k) => {
    if (!Array.isArray(e?.numbers) || e.numbers.length < 2) return;
    const a = R?.out?.edits?.[k];
    const start = a && a.status === '書く' ? a.line : 0;
    const end = start ? start + String(e.before ?? '').replace(/\r\n/g, '\n').split('\n').length - 1 : 0;
    const where = `${f.edits} の ${k + 1} 件目(番号 ${e.numbers.join('、')}、${start ? `${start}〜${end} 行目` : '行は決まらない'})`;
    // まとめた組の前の文が、まとめた指摘の直す前の文を含むかを、空白の並びの違いを無視して見る。含まない直す前の文が、組の前の文の行の範囲にあるときだけ外れとする
    if (e.kind !== 'insert') {
      for (const n of e.numbers) {
        const b = befores[n];
        if (!b || typeof b.before !== 'string' || norm(e.before ?? '').includes(norm(b.before))) continue;
        const bEnd = b.line + b.before.replace(/\r\n/g, '\n').split('\n').length - 1;
        if (start && b.line > 0 && b.line <= end && bEnd >= start) redo.push(`まとめ直す: ${where}の前の文が、指摘 ${n} の直す前の文「${oneLine(b.before)}」を含まない(直し方: 前の文を、指摘 ${n} の直す前の文を含む範囲に広げ、後の文にその指摘の直しを入れる)`);
      }
    }
    // 後の文が同じイベントの処理を 2 か所以上に持ち、前の文より多いときは外れとする(0 か所から 1 か所に追加するのは外れにしない)
    const hb = handlers(e.before), ha = handlers(e.after);
    for (const [key, n] of Object.entries(ha)) if (n >= 2 && n > (hb[key] || 0)) redo.push(`まとめ直す: ${where}の後の文が、同じイベントの処理 ${key} を ${n} か所に持つ(直し方: そのイベントの処理を 1 か所だけに書く)`);
  });
});

// タグのつり合いを見る拡張子と、括弧のつり合いでコメントの書き方を CSS とする拡張子は、どの案件でも同じに扱うため、共通の設定の JSON(assets/画面のファイルの書き方.json)の拡張子の分類から作る
const FORMS = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'assets', '画面のファイルの書き方.json'), 'utf8'));
const extsOf = (...kinds) => new Set(kinds.flatMap((k) => FORMS['画面のファイルの拡張子'][k]).map((e) => e.toLowerCase()));
const TAG_EXTS = extsOf('マークアップ', '部品', 'テンプレート');
const TEMPLATE_EXTS = extsOf('テンプレート');
const STYLE_EXTS = extsOf('スタイル');
const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 設定の JSON の「テンプレートの区切り」のすべてを 1 つの選択肢の並びにまとめ、左から先に合った区切りの開きから閉じまでの中を、改行を残して空白にする
const TEMPLATE_SPAN = new RegExp(FORMS['テンプレートの区切り'].map(([a, b]) => `${escRe(a)}[\\s\\S]*?${escRe(b)}`).join('|'), 'g');
const blankTemplates = (s) => s.replace(TEMPLATE_SPAN, (m) => {
  const [a, b] = FORMS['テンプレートの区切り'].find(([x, y]) => m.startsWith(x) && m.endsWith(y));
  return a + m.slice(a.length, m.length - b.length).replace(/[^\n]/g, ' ') + b;
});
// タグの開きと閉じの数の差(開き - 閉じ)を、名前ごとに数える。中身のない要素と自分で閉じる要素は数えない
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const tagBalance = (src) => {
  const s = src.replace(/<!--[\s\S]*?-->/g, '').replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3');
  const bal = {};
  let i = 0;
  while ((i = s.indexOf('<', i)) >= 0) {
    const m = /^<(\/?)([A-Za-z][\w.:-]*)/.exec(s.slice(i, i + 100));
    if (!m) { i++; continue; }
    const name = m[2];
    if (m[1]) { bal[name] = (bal[name] || 0) - 1; i += m[0].length; continue; }
    // 開きタグの終わりの「>」を、引用符の中と波括弧の中を飛ばして探す
    let j = i + m[0].length, q = null, depth = 0;
    for (; j < s.length; j++) {
      const c = s[j];
      if (q) { if (c === q) q = null; continue; }
      if (c === '"' || c === "'") q = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth <= 0) break;
    }
    if (s[j - 1] !== '/' && !VOID.has(name.toLowerCase())) bal[name] = (bal[name] || 0) + 1;
    i = j + 1;
  }
  return bal;
};
// { } ( ) [ ] の開きと閉じの数の差(開き - 閉じ)を数える。コメントと文字列の中は数えない
const bracketBalance = (src, css) => {
  const bal = { '{}': 0, '()': 0, '[]': 0 };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); if (i < 0) break; i++; continue; }
    if (!css && c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < src.length && src[j] !== c && (c === '`' || src[j] !== '\n')) j += src[j] === '\\' ? 2 : 1; i = j; continue; }
    // 開きの { ( [ と閉じの } ) ] を、同じ並びの添字で組の名前に引く
    const open = '{(['.indexOf(c), close = '})]'.indexOf(c);
    if (open >= 0) bal[['{}', '()', '[]'][open]] += 1;
    else if (close >= 0) bal[['{}', '()', '[]'][close]] -= 1;
  }
  return bal;
};
// 書くだけの名前を見つけるために、名前を読む場所(宣言と代入の左辺を除く場所)の数を数える
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static async await of undefined NaN Infinity interface type implements package private protected public as from get set'.split(' '));
// 名前の直前までの文 pre が、開いたままのタグの中で終わるか(その名前がタグの属性か)を返す
const isAttribute = (pre) => {
  if (/(?:\b(?:let|const|var)|[;{(])\s*$/.test(pre)) return false;
  // 近い順に、タグの始まりごとに見る。属性の値の中にほかのタグがあるときは、外側のタグまでさかのぼる
  const starts = [...pre.slice(-4000).matchAll(/<[A-Za-z][\w.:-]*(?=\s)/g)].reverse().slice(0, 20);
  return starts.some((m) => {
    const s = pre.slice(-4000).slice(m.index + m[0].length);
    let braces = 0, parens = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '"' || c === "'" || c === '`') { i = s.indexOf(c, i + 1); if (i < 0) return false; }
      else if (c === '{') braces++;
      else if (c === '}') braces--;
      else if (c === '(') parens++;
      else if (c === ')') parens--;
      else if (c === '>' && braces === 0 && s[i - 1] !== '=') return false;
    }
    return braces === 0 && parens === 0;
  });
};
const readCount = (src, name) => {
  const esc = name.replace(/[$]/g, '\\$');
  let n = 0;
  for (const m of src.matchAll(new RegExp(`(?<![\\w$.])${esc}(?![\\w$])`, 'g'))) {
    const pre = src.slice(0, m.index), post = src.slice(m.index + name.length);
    if (/export\s+(?:const|let|var)\s+$/.test(pre)) { n++; continue; }
    if (/(?:const|let|var)\s+$/.test(pre)) continue;
    if (/^\s*(?:=(?![=>])|(?:\+|-|\*|\/|%|\|\||&&|\?\?)=)/.test(post)) continue;
    n++;
  }
  return n;
};
// class k の囲みの中にある、同じ class の囲みの数。wrappers.js は増えた class だけを返すので、入れ子を m 個持つ文と比べて数える
const nestedCount = (s, k) => {
  const q = k.includes('"') ? "'" : '"';
  const pair = `<div class=${q}${k}${q}><div class=${q}${k}${q}></div></div>`;
  let m = 0;
  while (nestedWrappers(pair.repeat(m), s).includes(k)) m++;
  return m;
};
// 2 件以上の指摘の直しにより、同じ class の囲みが入れ子になる class を返す。指摘 1 件の直しだけを当ててもできる入れ子は、案のとおりなので数から除く
const nestedByMany = (f, fi, strip) => {
  const R = applyCopy(f, fi);
  const before = strip(R.before), after = strip(R.after);
  const names = nestedWrappers(before, after);
  const numbers = [...new Set(R.edits.flatMap((e) => e.numbers ?? []))];
  if (!names.length || numbers.length < 2) return [];
  const alone = numbers.map((n) => {
    // ほかの番号とまとめた組に入る指摘は、選んだ案の、このファイルの変更だけを当てる
    const mine = R.edits.filter((e) => e.numbers?.includes(n));
    const single = mine.every((e) => e.numbers.length === 1) || rewrittenNumbers.has(n) || !found.some((x) => x?.number === n);
    const list = single ? mine.filter((e) => e.numbers.length === 1) : planOf(n).filter((c) => sameFile(f, c.file)).map((c) => ({ numbers: [n], quote: c.before, occurrence: c.occurrence ?? 1, before: c.before, after: c.after }));
    if (!list.length) return before;
    const part = path.join(tmp, `囲みの確かめ-${fi}.json`);
    try { fs.writeFileSync(part, JSON.stringify(list)); const done = applyEdits(f, fi, part); return done ? strip(done.after) : before; } finally { fs.rmSync(part, { force: true }); }
  });
  return names.filter((k) => {
    const base = nestedCount(before, k);
    return nestedCount(after, k) - base > alone.reduce((sum, s) => sum + Math.max(0, nestedCount(s, k) - base), 0);
  });
};
files.forEach((f, fi) => {
  const R = applyCopy(f, fi);
  if (!R || R.out?.written !== true) return;
  const ext = path.extname(f.path).toLowerCase();
  const diff = (b, a) => [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => (b[k] || 0) !== (a[k] || 0)).map((k) => ({ k, b: b[k] || 0, a: a[k] || 0 }));
  if (/^\.[cm]?[jt]sx?$/.test(ext)) {
    try { loadParsers(); } catch (e) { stop(2, `前提ツールを読めないので、直しを確かめられない(${e.message})。`, 'スキルの前提ツールのインストールを行ってから、もう一度返事をする。'); }
  }
  if (/^\.[cm]?js$/.test(ext)) {
    const { broken, names } = lostNames(R.before, R.after);
    if (broken) redo.push(`書き直す: ${f.edits} の直しを当てると、${f.file} を JavaScript の構文として読めなくなる(直し方: 直しの組の前の文と後の文を、当てたあとの文がつながる形に書き直す)`);
    for (const name of names) redo.push(`書き直す: ${f.edits} の直しを当てると、${f.file} で、${name} の宣言が、${name} を使う行に届かなくなる(直し方: ${name} を try などのブロックの前で宣言し、ブロックの中では代入だけをする。使う行のすべてを、宣言と同じブロックに入れてもよい)`);
    for (const call of doubledCalls(R.before, R.after)) redo.push(`書き直す: ${f.edits} の直しを当てると、${f.file} で、同じ呼び出し ${oneLine(call)} が try か catch の中と finally の両方にあり、2 回実行される(直し方: finally の 1 か所だけに残し、try と catch の中の同じ呼び出しを消す)`);
  }
  if (TAG_EXTS.has(ext)) {
    // テンプレートの拡張子のファイルは、テンプレートの区切りの中(<%= "<div>" %> など)をタグに数えないため、区切りの中を空白にしてから数える
    const strip = TEMPLATE_EXTS.has(ext) ? blankTemplates : (s) => s;
    for (const d of diff(tagBalance(strip(R.before)), tagBalance(strip(R.after)))) redo.push(`書き直す: ${f.edits} の直しを当てると、${f.file} のタグの開きと閉じのつり合いが変わる: ${d.k}(前 ${d.b}、後 ${d.a})`);
    for (const name of nestedByMany(f, fi, strip)) redo.push(`書き直す: ${f.edits} の直しを当てると、${f.file} で、2 件以上の指摘の直しにより、同じ class の囲み ${name} が入れ子になる(直し方: 重さが「直す」の指摘、同じ重さなら番号の小さい指摘の囲みだけを書き、ほかの番号をその直しの組の numbers に足して、ほかの指摘の囲みを足す変更は書かない)`);
  } else {
    for (const d of diff(bracketBalance(R.before, STYLE_EXTS.has(ext)), bracketBalance(R.after, STYLE_EXTS.has(ext)))) redo.push(`書き直す: ${f.edits} の直しを当てると、${f.file} の括弧の開きと閉じのつり合いが変わる: ${d.k}(前 ${d.b}、後 ${d.a})`);
  }
  // JavaScript と TypeScript のファイルで、直しの後の文に出て直す前のファイルにない名前のうち、書くだけで一度も読まない名前を見つける
  if (/^\.(?:[cm]?[jt]sx?)$/.test(ext)) {
    // コードに出る名前。構文として読めないファイル(JSX、TypeScript)は null
    const inCode = codeNames(R.after);
    const body = stripComments(R.after);
    const wordRe = (name) => new RegExp(`(?<![\\w$.])${name.replace(/[$]/g, '\\$')}(?![\\w$])`, 'g');
    const added = new Set();
    for (const e of R.edits) {
      const after = stripComments(String(e.after ?? '')).replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
      for (const m of after.matchAll(/(?<![\w$.])[A-Za-z_$][\w$]*(?![\w$])/g)) {
        const name = m[0];
        if (RESERVED.has(name) || /^\s*:/.test(after.slice(m.index + name.length))) continue;
        if (wordRe(name).test(R.before)) continue;
        // 文字列の中の属性の名前と、タグの属性の名前(<input autoFocus={true}> の autoFocus)は、数えない
        if (inCode ? inCode.has(name) : [...body.matchAll(wordRe(name))].some((x) => !isAttribute(body.slice(0, x.index)))) added.add(name);
      }
    }
    for (const name of added) {
      if (body.match(wordRe(name)) && readCount(body, name) === 0) redo.push(`書き直す: ${f.edits} の直しを当てると、${f.file} で、直しが新しく持ち込んだ名前 ${name} を書く(代入する)だけで、一度も読まない(直し方: 同じ印や値を、別の直しと同じ名前で書く。名前を宣言して使う)`);
    }
  }
});

if (redo.length) {
  for (const x of redo) console.error(x);
  stop(3, `直しの組を書き直す箇所がある(${redo.length} 件)。`, '標準エラーの「まとめ直す: 」と「書き直す: 」の行が指す直しの組を書き直し、apply-fixes.js と check-fix-plan.mjs をもう一度実行する。');
}
console.log(`合格: 画面のファイル ${files.length} 件、直す指摘 ${selFix.length} 件(決められない ${unresolved.length} 件)、直さない指摘 ${skip.length} 件`);
const rewrote = [...rewrittenNumbers].filter((n) => !unresolvedNumbers.has(n)).sort((a, b) => a - b);
if (rewrote.length) console.log(`査読のあとに直しの組を書き直した指摘: ${rewrote.join('、')}`);
