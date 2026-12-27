#!/usr/bin/env node
// 目的: step 3-2 で AI が書いた直しの案の JSON と直しの組の json を、形のファイル(欄の抜け、空の値、status と reason の選択肢)、直しの組の json があるか、fixes の番号が直しの組の numbers にあるか、選んだ指摘との件数と番号の食い違いと、変更の組(選んだ案の 2 件目からの変更)のすべての変更が直しの組にあること(同じ箇所の指摘をまとめた組は、変更の直す前の文を含み、指定の増減か並びが合えばよい)と、直したあとの見た目が plan の looks にあることで確かめ、直しを当てた写しで、まとめた組の前の文、同じイベントの処理の重なり、直しが新しく書く入力の上限(maxlength、minlength、max、min、pattern)の値が、定義の根拠を持つ案の値か、ユーザーが指定した値であること、JavaScript(.js、.cjs、.mjs)の構文が読めて宣言が参照に届くこと、finally に足した呼び出しが try か catch の中の同じ呼び出しと重ならないこと、2 件以上の指摘の直しで同じ class の囲みが入れ子にならないこと、タグと括弧のつり合い(タグのつり合いを見る拡張子は、共通の設定の JSON の「マークアップ」「部品」「テンプレート」の拡張子。テンプレートの拡張子では、テンプレートの区切りの中を空白にしてから数える)、書くだけの名前を確かめる。査読のあとに直しの組の中身を変えた番号(査読/最初の直し.json と比べて決める)は、選んだ案の変更と違ってよい(step 3-2)
// 引数: "<一時フォルダのパス>"(直しの案の JSON の形は、references/直し方の決まりと書く形.md の「直しの案の JSON の形」の章が書く)
// 読むもの: スキルのフォルダの assets/画面のファイルの書き方.json(タグのつり合いを見る拡張子と、テンプレートの区切り)、<一時フォルダのパス>/直しの案.json、<一時フォルダのパス>/選んだ指摘.json、<一時フォルダのパス>/直す前の文.json(あるとき)、選んだ指摘の中身.json(まとめた組を確かめるとき)、<一時フォルダのパス>/査読/最初の直し.json(査読のあとのとき)、スキルのフォルダの .tools の acorn と eslint-scope(JavaScript と TypeScript のファイルを直すとき)、直しの案の JSON の files の edits が指す直しの組の json と、files の path の画面のファイル(直しは、一時フォルダの写しに当てる)、apply-fixes.js の出力(子のプロセスで実行する)。形の確かめのための references/ の 直しの案.schema.json、直しの組.schema.json、選んだ指摘.schema.json、直す前の文.schema.json、選んだ指摘の中身.schema.json、最初の直し.schema.json、残った箇所.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)。部品の check-fix-review.mjs(editKey)、check-scope.mjs、limit-values.js、wrappers.js、checked-json.js
// 書くもの: <一時フォルダのパス>/残った箇所.json(指摘の行の範囲の中に直す前の文が残る箇所。書いた直後に形を確かめる)と、<一時フォルダのパス>/写し-<ファイルの何件目>.<拡張子> と <一時フォルダのパス>/囲みの確かめ-<ファイルの何件目>.json(どちらも確かめたあとに消す)(外れた箇所ごとに、箇所と直し方の行(形の外れは「files[0].status: 」の書き方の場所を持つ)を標準エラーに出す。合格のときは標準出力に「合格: 」で始まる 1 行と、査読のあとに中身を変えた番号があるときの「査読のあとに直しの組を書き直した指摘: 」の行を出す。終了コード 1 と 2 と 5 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は合格。1 は、実行者が書いた直しの案か直しの組に、外れた箇所がある(形の外れを含む)。2 は呼び出しの誤りか、読むファイルか前提ツールを読めないか、スクリプトが書いた JSON が形に合わないか、想定していない誤り。5 は直しの組を書き直す箇所がある(標準エラーの「まとめ直す: 」と「書き直す: 」の行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PLACEHOLDER, addedLimits, evidenceProblem } from './limit-values.js';
import { addedClasses, nestedWrappers, onlyWrappers } from './wrappers.js';
import { editKey } from './check-fix-review.mjs';
import { codeNames, doubledCalls, loadParsers, lostNames } from './check-scope.mjs';
import { misfits, onUnexpected, parseJson, readChecked, stop, writeChecked } from './checked-json.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
onUnexpected('check-fix-plan.mjs');
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'check-fix-plan.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-fix-plan.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const tmp = argv[0];
const SELECT_AGAIN = { next: 'step 3-1 から、もう一度返事をする。' };
const planPath = path.join(tmp, '直しの案.json');
const plan = parseJson(planPath, SELECT_AGAIN);
const sel = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘', SELECT_AGAIN);
// select-findings.js が書く 2 つのファイル。ないときは、使う確かめ(まとめた組の前の文と、案の中身)を行わない
const readIfAny = (name, none) => { const p = path.join(tmp, `${name}.json`); return fs.existsSync(p) ? readChecked(p, name, SELECT_AGAIN) : none; };
const befores = readIfAny('直す前の文', {});
const found = readIfAny('選んだ指摘の中身', []);

const errors = [];
const ng = (where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);
// 直しの案と直しの組は、実行者が書く。形の外れの行の場所「/files/0/status」を、直す欄を見つけやすい「files[0].status」の書き方にする
const fieldLine = (line) => line.replace(/^\/([^:]*):/, (_, p) => `${p.split('/').map((k, i, all) => (/^\d+$/.test(k) && all[i - 1] !== 'looks' ? `[${k}]` : `${i ? '.' : ''}${k}`)).join('') || '直しの案.json の全体'}:`);
const stopIfWrong = () => {
  if (!errors.length) return;
  stop(1, `直しの案.json が確かめに合わない(${errors.length} 件)。`, '標準エラーの行が指す箇所を、選んだ指摘と「直しの案の JSON の形」の章で確かめ、直しの案.json を書き直してから、もう一度実行する。', errors);
};
errors.push(...misfits(planPath, '直しの案').map(fieldLine));
// 報告だけを作る直しの案があるため、形は次の 3 つの欄を必須にしない。step 3-2 の直しの案では必須なので、ここで見る
for (const k of ['skip', 'no_recommended', 'skip_rows']) if (plan && typeof plan === 'object' && plan[k] === undefined) ng(k, `欄「${k}」がない`, `欄「${k}」を配列にする(0 件のときは [])`);
const files = Array.isArray(plan?.files) ? plan.files : [];
// 直しの組の json を、ファイルごとに読んで持つ
const editsOf = new Map();
files.forEach((f, i) => {
  const w = `files[${i}].edits`;
  if (typeof f?.edits !== 'string' || f.edits.trim() === '') return;
  if (!fs.existsSync(f.edits)) { ng(w, `直しの組の json ${f.edits} がない`, '直しの組の json を書いたパスを書く'); return; }
  try { editsOf.set(i, parseJson(f.edits)); } catch (e) { ng(w, e.reason ?? String(e), '直しの組の配列を書く'); return; }
  errors.push(...misfits(f.edits, '直しの組').map((l) => `${w}: 直しの組の json ${f.edits} の ${fieldLine(l)}`));
});
// 形の外れた値でつながりを見ると、原因でない外れの行が増えるので、形の外れだけを先に出す
stopIfWrong();
const { unresolved, skip, no_recommended: noRec, skip_rows: rows } = plan;

const text = (v) => typeof v === 'string' && v.trim() !== '';
// 番号ごとに、files の fixes と unresolved のどちらに何回入ったかを数える
const placed = new Map();
const put = (n, where) => placed.set(n, [...(placed.get(n) || []), where]);
files.forEach((f, i) => {
  f.fixes.forEach((x, j) => {
    // 変更の組が 2 つ以上のファイルにまたがる指摘は、ファイルごとに 1 回ずつ files の fixes に入る。同じファイルに 2 回入ることは認めない。
    put(x.number, `files:${i}`);
    // fixes の番号は、そのファイルの直しの組のどれかの numbers に入っている
    if (!editsOf.get(i).some((e) => e.numbers.includes(x.number))) ng(`files[${i}].fixes[${j}].number`, `番号 ${x.number} が、直しの組の json ${f.edits} のどの組の numbers にもない`, '直しの組の numbers に番号を入れるか、fixes の番号を直しの組の番号にそろえる');
  });
});
unresolved.forEach((u) => put(u.number, 'unresolved'));
rows.forEach((r, i) => { if (!skip.includes(r.number)) ng(`skip_rows[${i}].number`, 'number が skip の番号でない', '直さない指摘の番号を書く'); });

// 選んだ指摘との食い違いを見る
const selFix = sel.fix;
const selSkip = sel.skip.map((s) => s.number);
const selNoRec = sel.no_recommended ?? [];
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
// 改行の種類だけが違う文を、同じ文として比べるために、LF にそろえる
const lf = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/\r$/, '');
const sameFile = (f, file) => f.file === file || path.resolve(plan.project ?? '', file) === f.path;
const unresolvedNumbers = new Set(unresolved.map((u) => u?.number));

// まとめた組の確かめ。文を指定の並びに分ける。style の値と属性の外の文は、宣言の分け方にかける
const declUnits = (s) => {
  const out = [];
  // 「!important」は、値の一部でなく 1 つの指定として数えるために、先に取り出す
  let rest = String(s).replace(/!important/g, () => { out.push('!important'); return ' '; });
  const found = [];
  // 「名前: 値」の組を 1 つの指定として数える。空白の数の違いで別の指定にならないように、値の空白を 1 つにそろえる
  rest = rest.replace(/([\w-]+)\s*:\s*["']?([^;,{}<>"'\n!]+)["']?/g, (_, name, value) => { found.push(`${name}:${value.trim().replace(/\s+/g, ' ')}`); return ' '; });
  // class の語や { } の中の語も、1 つずつ増減を数えるために、残りを語に分ける
  return [...out, ...found, ...rest.split(/[\s;,<>"'{}()[\]]+/).filter(Boolean)];
};
// 属性の指定を先に取り、残りの文を宣言に分ける。指定は文の中の順に並べる。class と className は、値の 1 語ずつを 1 指定にする
function units(s) {
  const src = String(s ?? '');
  const out = [];
  let last = 0;
  // 属性の「名前="値"」を、名前の途中から当たらないように(data-class の class など)、前が語の文字でない所から取り出す
  for (const m of src.matchAll(/(?<![\w-])([\w-]+)=(?:"([^"]*)"|'([^']*)')/g)) {
    out.push(...declUnits(src.slice(last, m.index)));
    const name = m[1], value = m[2] ?? m[3];
    // class の値は空白で並ぶ語なので、語ごとに 1 つの指定にする
    if (name === 'class' || name === 'className') out.push(...value.split(/\s+/).filter(Boolean));
    else if (name === 'style') out.push(...declUnits(value));
    else out.push(`${name}=${value}`);
    last = m.index + m[0].length;
  }
  out.push(...declUnits(src.slice(last)));
  return out;
}
// 指定の「:」か「=」の前を、比べるための名前として取り出す
const unitName = (u) => /^([\w-]+)[:=]/.exec(u)?.[1] ?? '';
// 指定の増減(後の文の個数 - 前の文の個数)
const unitDiff = (before, after) => {
  const d = new Map();
  for (const u of units(after)) d.set(u, (d.get(u) ?? 0) + 1);
  for (const u of units(before)) d.set(u, (d.get(u) ?? 0) - 1);
  return d;
};
const added = (d) => [...d].filter(([, n]) => n > 0).map(([u]) => u);
// 字下げだけの違いを、別の文としないために、行頭の空白を除く
const flat = (s) => lf(s).split('\n').map((l) => l.replace(/^\s+/, '')).join('\n');
const spansOf = (s, q) => { const r = []; for (let i = q ? s.indexOf(q) : -1; i >= 0; i = s.indexOf(q, i + 1)) r.push([i, i + q.length]); return r; };
// ほかの番号の指摘が足す指定(fix_before と、選んだ案の fix_after の差)
const addedByOthers = (numbers) => new Set(numbers.flatMap((m) => {
  const x = found.find((y) => y?.number === m);
  if (!x) return [];
  const fixAfter = Array.isArray(x.fix_after) ? x.fix_after[(sel?.plans?.[m] ?? 1) - 1] : x.fix_after;
  return added(unitDiff(x.fix_before ?? '', fixAfter ?? ''));
}));
// 番号 n の、組 e の範囲に入る変更が 2 件以上あるとき、すべてを当てた文と、組 e の後の文を比べる。
// 行の入れ替えは、片方の変更が消す文を、もう片方の変更が別の位置に足すので、1 件ずつ数えると、正しい組も「消していない」になるため
function mergedTogether(e, n, text, range, file) {
  // 値を書く形の違い(引用符の種類)は、まとめるときに番号の小さい指摘の形にそろえるので、別の指定に数えない
  const same = (s) => s.replace(/['`]/g, '"');
  const parts = planOf(n).filter((p) => sameFile({ path: file }, p.file)).map((p) => ({ at: spansOf(text, flat(p.before))[(p.occurrence ?? 1) - 1], before: flat(p.before), after: flat(p.after) }))
    .filter((p) => p.at && p.at[0] >= range[0] && p.at[1] <= range[1]).sort((a, b) => a.at[0] - b.at[0]);
  if (parts.length < 2 || parts.some((p, i) => i > 0 && p.at[0] < parts[i - 1].at[1])) return false;
  let expected = '', at = range[0];
  for (const p of parts) { expected += text.slice(at, p.at[0]) + p.after; at = p.at[1]; }
  expected += text.slice(at, range[1]);
  const start = same(text.slice(range[0], range[1])), goal = same(expected), end = same(flat(e.after));
  const got = unitDiff(start, end);
  // 増減が合っても順が元のままの組を見つけるため、当てた文の指定が、同じ順で後の文にあることも見る
  let i = 0;
  const order = units(goal);
  for (const u of units(end)) if (u === order[i]) i++;
  // 動かした指定が、元の位置と新しい位置の両方に残る組を見つけるため、変更が触れた指定は、増減なしのときも数を見る
  const touched = new Set(parts.flatMap((p) => [...units(same(p.before)), ...units(same(p.after))]));
  return i === order.length && [...unitDiff(start, goal)].every(([u, v]) => {
    const g = got.get(u) ?? 0;
    if (v === 0) return !touched.has(u) || g === 0;
    return v > 0 ? g >= v : g <= v;
  });
}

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
  if (mergedTogether(e, n, text, range, file)) return true;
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
    // 組の並びだけの違いを、中身の変更としないために、並べ替えてから比べる
    return (n) => JSON.stringify((m.get(n) ?? []).sort());
  };
  const first = keysOf(readChecked(p, '最初の直し', { next: 'step 3-2 から、もう一度返事をする。' }).files.flatMap((f) => f.edits.map((e) => [f.path, e.numbers, e['中身']])));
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

// 囲みの種類と class の有無ごとに数えるため、開くタグを、名前と一緒に取り出す
const openings = (s) => { const c = {}; for (const [tag, name] of lf(s).matchAll(/<(div|section|article)\b[^>]*>/gi)) { const k = `${name.toLowerCase()}${/\sclass(?:Name)?\s*=/i.test(tag) ? '' : ' class なし'}`; c[k] = (c[k] ?? 0) + 1; } return c; };
// 囲みだけを足す変更か。class のない囲みを足す変更と、囲みか class を消す変更は、当たらない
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

// 後始末は 4 つの書き方(try の catch と finally、Promise の .catch と .finally)で同じ動きになるので、どれで書いても見つけられるように、まとめて探す
const CLEANUP_OPEN = /\.(catch|finally)\s*\(\s*(?:async\s*)?(?:function\s*[\w$]*\s*\(([^()]*)\)|\(([^()]*)\)\s*=>|([\w$]+)\s*=>)\s*\{|(?<![\w$.])(?:(catch)\s*(?:\(([^()]*)\))?|(finally))\s*\{/g;
// 後始末(catch か finally)ごとの、種類、受け取る値の名前、中の文と、その位置
const cleanupBlocks = (s) => {
  const src = lf(s), out = [];
  for (const m of src.matchAll(CLEANUP_OPEN)) {
    let depth = 1, i = m.index + m[0].length;
    const start = i;
    for (; i < src.length && depth; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; }
    const end = depth ? i : i - 1;
    // 受け取る値の名前だけを、型の書き方などを除いて取り出すため
    const param = /^\s*([\w$]*)/.exec(m[2] ?? m[3] ?? m[4] ?? m[6] ?? '')[1];
    out.push({ promise: Boolean(m[1]), kind: m[1] ?? m[5] ?? m[7], param, body: src.slice(start, end), start, end });
  }
  return out;
};
const cleanups = (s) => cleanupBlocks(s).map((x) => x.body);
// URL の「//」のような文字列と正規表現の中の記号を、コメントの始まりと取り違えると、後ろの呼び出しまで消えるので、文字列と正規表現を先に読んで残す。割り算の「/」と分けるため、直前が記号か return の「/」だけを正規表現の始まりとする
const STRING_REGEX_OR_COMMENT = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|(?<=(?:^|=>|[=(,:[!&|?{};]|\breturn)[ \t]*)\/(?![/*])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/gm;
// コメントの前後の語がつながらないように、コメントを空白 1 つに換える
const uncomment = (s) => lf(s).replace(STRING_REGEX_OR_COMMENT, (_, kept) => kept ?? ' ');
// after が新しく足した catch。前の文の catch のどれかが、同じ中身で後の文にないときと、前の文に { } のない .catch( があるときは、どの catch が新しいかを決められないので null
const newCatches = (before, after) => {
  // 文を区切りごとに分け、空白の違いを除いて比べるため
  const statements = (b) => b.split(/[;\n]/).map((x) => x.replace(/\s+/g, '')).filter(Boolean);
  const now = cleanupBlocks(after).filter((x) => x.kind === 'catch');
  const old = new Set();
  for (const b of cleanupBlocks(before).filter((x) => x.kind === 'catch')) {
    const want = statements(b.body).join(';');
    const hit = now.find((x) => !old.has(x) && statements(x.body).join(';') === want);
    if (!hit) return null;
    old.add(hit);
  }
  // { } のない .catch( は中の文を比べられないので、数の差で、あるかを見る
  const handlers = lf(before).match(/\.catch\s*\(/g)?.length ?? 0;
  if (handlers > cleanupBlocks(before).filter((x) => x.kind === 'catch' && x.promise).length) return null;
  return now.filter((x) => !old.has(x));
};
// 新しい catch のどれかが、受け取った誤りを投げ直さずに終わり、呼び出し元に伝えないか。最後の文だけを見るのは、途中の投げ直しは条件つきのことがあるため
const swallows = (before, after) => (newCatches(before, after) ?? []).some((x) => !/^throw\b/.test(x.body.split(/[;\n]/).map((l) => l.trim()).filter(Boolean).at(-1) ?? ''));
// after が新しく足した catch の、最後の投げ直し(throw e)を除く。どの catch が新しいかを決められないときは、投げ直しを残す
const dropNewRethrows = (before, after) => {
  let out = after;
  // 前の位置がずれないように、後ろの catch から除く
  for (const x of (newCatches(before, after) ?? []).filter((y) => y.param).reverse()) {
    // 中の文の最後にある「throw <受け取った値の名前>」だけを消し、途中の投げ直しを残すため
    const rethrow = new RegExp(String.raw`(^|[;{}\n])\s*throw\s+${x.param.replace(/[$]/g, '\\$')}\s*;?\s*$`);
    // 条件つきの投げ直し(if (x) の次の行の throw)は、誤りの一部だけを伝える別の動きなので残す
    const body = x.body.replace(rethrow, (all, sep, at) => (/(?:\b(?:if|for|while)\s*\([^;{}]*\)|\belse)\s*$/.test(x.body.slice(0, at + sep.length)) ? all : sep));
    out = out.slice(0, x.start) + body + out.slice(x.end);
  }
  return out;
};
// 「if (x) reset();」の条件の部分を除く。条件の付け方は案ごとに違ってよいので、後ろの文だけを比べるため
const afterCondition = (l) => {
  // 制御の文も「名前(…)」の形なので、呼び出しと取り違えないように、語で見分ける
  if (!/^(?:if|for|while|switch)\(/.test(l)) return l;
  let depth = 0;
  for (let i = l.indexOf('('); i < l.length; i++) { if (l[i] === '(') depth++; else if (l[i] === ')' && --depth === 0) return afterCondition(l.slice(i + 1)); }
  return '';
};
// 後始末がすることは、呼び出しと代入の文で決まるので、その 2 つだけを残す。書き方だけの違いを別の文としないために、空白と引用符の種類をそろえる
const actionsIn = (blocks) => blocks.flatMap((b) => b.split(/[;\n{}]/)).map((l) => afterCondition(l.replace(/\s+/g, '').replace(/['`]/g, '"'))).filter((l) => /^[\w$.?]+\(.*\)$/.test(l) || /^[\w$.?[\]"]+(?:[-+*/%]|\|\||&&|\?\?)?=(?![=>])/.test(l));
// { } のない後始末(.finally(() => hide())、.finally(hide)、両方の処理で同じことをして値と誤りをそのまま渡す .then)は、
// 中の文を比べられないので、{ } のある .finally に書き換える
const braced = (code) => {
  let s = uncomment(code);
  // 文字列と正規表現の中の括弧とカンマを数えないように、同じ長さの _ に換えた文で位置を読む
  const mask = () => s.replace(STRING_REGEX_OR_COMMENT, (m) => '_'.repeat(m.length));
  // 内側の呼び出しから書き換えれば、前の位置がずれないので、後ろから読む
  for (const m of [...mask().matchAll(/\.(finally|then)\s*\(/g)].reverse()) {
    const masked = mask(), args = [];
    let depth = 1, from = m.index + m[0].length, i = from;
    for (; i < masked.length; i++) {
      if ('([{'.includes(masked[i])) depth++;
      else if (')]}'.includes(masked[i])) { if (!--depth) break; }
      else if (masked[i] === ',' && depth === 1) { args.push(s.slice(from, i).trim()); from = i + 1; }
    }
    if (depth) continue;
    const last = s.slice(from, i).trim();
    if (last) args.push(last);
    const [x, y] = args.map((a) => {
      // アロー関数の引数を 1 つ以下に限って取り出し、引数の名前と本体を分ける
      const f = /^(?:async\s*)?(?:\(\s*([\w$]*)\s*(?::[^()]*)?\)|([\w$]+))\s*=>\s*([\s\S]+)$/.exec(a);
      return f && { param: f[1] ?? f[2], body: f[3] };
    });
    const inner = (f) => (f?.body.startsWith('{') && f.body.endsWith('}') ? f.body.slice(1, -1).trim() : null);
    let body = null;
    if (m[1] === 'finally' && args.length === 1) {
      if (x && !x.body.startsWith('{')) body = `${x.body};`;
      // null と undefined を除く名前かプロパティの参照だけの引数は、関数として呼ぶ本体に直す
      else if (/^(?!(?:null|undefined)$)[A-Za-z_$][\w$]*(?:\??\.[\w$]+)*$/.test(args[0])) body = `${args[0]}();`;
    } else if (m[1] === 'then' && args.length === 2 && x?.param && y?.param) {
      // 最後の「return r」「throw e」を除いた残りを返す。その形で終わらない処理は、値か誤りを変えるので null
      const rest = (f, word) => {
        const all = inner(f);
        const end = all === null ? null : new RegExp(String.raw`(^|[;}\n])\s*${word}\s+${f.param.replace(/\$/g, '\\$')}\s*;?$`).exec(all);
        const head = end && all.slice(0, end.index + end[1].length).trim();
        // 条件つきの return と throw は、値か誤りを渡さないことがあるので、後始末の形にしない
        return head === null || /(?:\b(?:if|for|while)\s*\([^;{}]*\)|\belse)$/.test(head) ? null : head;
      };
      // 空白とセミコロンの違いだけの 2 つの本体を、同じ処理とみなして比べる
      const ok = rest(x, 'return'), ng2 = rest(y, 'throw'), same = (t) => t.replace(/[\s;]/g, '');
      if (ok && ng2 && same(ok) === same(ng2)) body = ok;
    }
    if (body !== null) s = `${s.slice(0, m.index)}.finally(() => { ${body} })${s.slice(i + 1)}`;
  }
  return s;
};
const rank = (x) => [x.weight === '直す' ? 0 : 1, x.number];
// 同じ規則の別の指摘の案が、同じ前の文に後始末を違う作りで足すので、書かなくてよい変更か
const coveredCleanup = (c, n) => {
  const mine = found.find((x) => x?.number === n);
  // 直す前から { } のない後始末があるときに、{ } 付きに広げる直しは、書き換えた数だけでは増えないので、元の文の数でも見る
  const adds = (p) => [braced, (s) => s].some((f) => cleanups(f(p.after)).length > cleanups(f(p.before)).length);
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
        // Promise の後始末の形のときだけ、関数の矢印を除く。矢印の「=」と代入の「=」を取り違えると、代入の抜けを見つけられないため
        const promise = /\.(?:catch|finally)\s*\(/.test(braced(c.after));
        // 矢印と前後の語がつながらないように、空白に換える
        const plain = (s) => (promise ? uncomment(s).replace(/=>/g, ' ') : uncomment(s));
        // 後始末の作りの語のほかの、もう片方だけが変える指定。コメントと、新しい catch の投げ直しは、指定に数えない。書いた組の新しい catch が誤りを伝えずに終わるときは、投げ直しの有無で動きが変わるので、指定に数える
        const kin = swallows(braced(e.before), braced(e.after)) ? braced(c.after) : dropNewRethrows(braced(c.before), braced(c.after));
        const before = plain(braced(c.before)), after = plain(kin), mineAfter = plain(braced(e.after));
        const blocks = cleanupBlocks(kin);
        // Promise の後始末の形のときだけ、その形に付く語を、指定の違いに数えないため
        const skipWords = new Set(['try', 'catch', 'finally', ...(promise ? ['.catch', '.finally', 'function'] : []), ...blocks.map((x) => x.param).filter(Boolean)]);
        const want = unitDiff(before, after), base = unitDiff(plain(braced(d.before)), plain(braced(d.after))), got = unitDiff(plain(braced(e.before)), mineAfter), has = new Set(units(mineAfter));
        const kept = [...want].every(([u, v]) => v === 0 || skipWords.has(u) || Math.sign(base.get(u) ?? 0) === Math.sign(v) || (v > 0 ? has.has(u) : (got.get(u) ?? 0) < 0));
        const actions = actionsIn(cleanups(braced(e.after)));
        return kept && actionsIn(cleanups(kin)).every((k) => actions.includes(k));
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

stopIfWrong();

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
  // 行の番号が改行の種類で変わらないように、CRLF と LF の両方で分ける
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
writeChecked(path.join(tmp, '残った箇所.json'), left, '残った箇所', { next: 'step 3-2 から、もう一度返事をする。' });
for (const x of left) console.log(`残る箇所: 指摘 ${x.number} の範囲(${x.line}〜${x.line_end} 行目)の ${x.file} の ${x.rest.join('、')} 行目にも同じ文があり、直しません`);

// 直しの組を書き直す箇所を、「まとめ直す: 」と「書き直す: 」の行で集める
const redo = [];
// 折り返しと字下げの違いを除いて文を比べるために、空白の連続を 1 つにそろえる
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const oneLine = (s) => norm(s).slice(0, 60);
// 同じ処理が 2 回動く直しを見つけるために、イベントの処理(onclick="…"、onClick={…})を、同じ文ごとに数える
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
    // CRLF の文でも行の数が合うように、LF にそろえてから数える
    const end = start ? start + String(e.before ?? '').replace(/\r\n/g, '\n').split('\n').length - 1 : 0;
    const where = `${f.edits} の ${k + 1} 件目(番号 ${e.numbers.join('、')}、${start ? `${start}〜${end} 行目` : '行は決まらない'})`;
    // まとめた組の前の文が、まとめた指摘の直す前の文を含むかを、空白の並びの違いを無視して見る。含まない直す前の文が、組の前の文の行の範囲にあるときだけ外れとする
    if (e.kind !== 'insert') {
      for (const n of e.numbers) {
        const b = befores[n];
        if (!b || typeof b.before !== 'string' || norm(e.before ?? '').includes(norm(b.before))) continue;
        // CRLF の文でも行の数が合うように、LF にそろえてから数える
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
// 設定の区切り(「{{」「<%」など)を、正規表現の記号としてでなく、字のとおりに探すため
const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 設定の JSON の「テンプレートの区切り」のすべてを 1 つの選択肢の並びにまとめ、左から先に合った区切りの開きから閉じまでの中を、改行を残して空白にする
// 区切りの開きから、最も近い閉じまでを、改行をまたいで 1 つの範囲とする
const TEMPLATE_SPAN = new RegExp(FORMS['テンプレートの区切り'].map(([a, b]) => `${escRe(a)}[\\s\\S]*?${escRe(b)}`).join('|'), 'g');
// テンプレートの区切りの中の「<」を、タグとして数えないため。区切りの記号と改行は残す
const blankTemplates = (s) => s.replace(TEMPLATE_SPAN, (m) => {
  const [a, b] = FORMS['テンプレートの区切り'].find(([x, y]) => m.startsWith(x) && m.endsWith(y));
  // 行の番号と文字の位置を変えないために、改行だけを残し、ほかの文字を空白にする
  return a + m.slice(a.length, m.length - b.length).replace(/[^\n]/g, ' ') + b;
});
// タグの開きと閉じの数の差(開き - 閉じ)を、名前ごとに数える。中身のない要素と自分で閉じる要素は数えない
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const tagBalance = (src) => {
  // コメントと、script と style の中の「<」を、タグとして数えないため
  const s = src.replace(/<!--[\s\S]*?-->/g, '').replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3');
  const bal = {};
  let i = 0;
  while ((i = s.indexOf('<', i)) >= 0) {
    // 開きと閉じを名前ごとに数えるために、タグが閉じるタグかと、名前を取り出す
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
// 位置 i の「/」が始める正規表現の、終わりの位置を返す。割り算、閉じるタグ、コメントなどのときは i
const skipSlash = (s, i) => {
  if (s[i + 1] === '*' || s[i + 1] === '/') return i;
  // 値の直後の「/」(割り算)と「<」の直後の「/」(閉じるタグ)を正規表現としないために、直前が記号か return のときだけ読み進める
  if (!/(?:^|=>|[(,=:[!&|?{;]|\breturn)\s*$/.test(s.slice(Math.max(0, i - 20), i))) return i;
  let inClass = false;
  for (let j = i + 1; j < s.length && s[j] !== '\n'; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === '[') inClass = true;
    else if (s[j] === ']') inClass = false;
    else if (s[j] === '/' && !inClass) return j;
  }
  return i;
};
// 名前の直前までの文 pre が、開いたままのタグの中で終わるか(その名前がタグの属性か)を返す
const isAttribute = (pre) => {
  // 宣言と文の始めの名前は、タグの属性に似た並びでも変数なので、属性としない
  if (/(?:\b(?:let|const|var)|[;{(])\s*$/.test(pre)) return false;
  // 属性の値の中にほかのタグがあると、いちばん近いタグだけでは外側のタグの属性だと分からないので、近い順に外側までさかのぼる
  const starts = [...pre.slice(-4000).matchAll(/<[A-Za-z][\w.:-]*(?=\s)/g)].reverse().slice(0, 20);
  return starts.some((m) => {
    const s = pre.slice(-4000).slice(m.index + m[0].length);
    let braces = 0, parens = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '"' || c === "'" || c === '`') { i = s.indexOf(c, i + 1); if (i < 0) return false; }
      // { } の中の正規表現は、中の括弧と引用符を数えないために飛ばす
      else if (c === '/' && braces > 0) i = skipSlash(s, i);
      else if (c === '{') braces++;
      else if (c === '}') braces--;
      // { } の中の ( ) は、タグの属性かの判定に使わない
      else if (c === '(' && braces === 0) parens++;
      else if (c === ')' && braces === 0) parens--;
      else if (c === '>' && braces === 0 && s[i - 1] !== '=') return false;
    }
    return braces === 0 && parens === 0;
  });
};
const readCount = (src, name) => {
  // 名前の「$」を、正規表現の行末の記号としてでなく、字のとおりに探すため
  const esc = name.replace(/[$]/g, '\\$');
  let n = 0;
  // 名前の一部だけに当たらないように、前後が名前の文字でない所だけを探す(前が「.」のときは、別のもののプロパティ)
  for (const m of src.matchAll(new RegExp(`(?<![\\w$.])${esc}(?![\\w$])`, 'g'))) {
    const pre = src.slice(0, m.index), post = src.slice(m.index + name.length);
    // export した宣言は、ほかのファイルが読むので、読む所に数える
    if (/export\s+(?:const|let|var)\s+$/.test(pre)) { n++; continue; }
    // 宣言するだけの所は、値を使わないので、読む所に数えない
    if (/(?:const|let|var)\s+$/.test(pre)) continue;
    // 代入(=、+=、??= など)の左は、値を書くだけなので、読む所に数えない。比べる演算子(==)と矢印(=>)は、代入でないので除く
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
    // 前の文が空の変更は、当てる位置が決まらないので、当てない中身で数える
    if (!list.length || list.some((c) => c.kind !== 'insert' && !c.before)) return before;
    const part = path.join(tmp, `囲みの確かめ-${fi}.json`);
    try { writeChecked(part, list, '直しの組'); const done = applyEdits(f, fi, part); return done ? strip(done.after) : before; } finally { fs.rmSync(part, { force: true }); }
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
  // 括弧の数え方が決まっている拡張子(.js、.ts、.jsx、.tsx、.mjs、.cts など)だけを見る
  if (/^\.[cm]?[jt]sx?$/.test(ext)) {
    try { loadParsers(); } catch (e) { stop(2, `前提ツールを読めないので、直しを確かめられない(${e.message})。`, 'スキルの前提ツールのインストールを行ってから、もう一度返事をする。'); }
  }
  // acorn が構文として読めるのは JavaScript だけなので、.js、.cjs、.mjs だけを見る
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
    // 名前の一部だけに当たらないように、前後が名前の文字でない所だけを探す。名前の「$」は字のとおりに探す
    const wordRe = (name) => new RegExp(`(?<![\\w$.])${name.replace(/[$]/g, '\\$')}(?![\\w$])`, 'g');
    const added = new Set();
    for (const e of R.edits) {
      // 文字列の中の語を、コードの名前として数えないために、文字列を空にする
      const after = stripComments(String(e.after ?? '')).replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
      // コードに出る名前を取り出す(前が「.」のときは、別のもののプロパティなので除く)
      for (const m of after.matchAll(/(?<![\w$.])[A-Za-z_$][\w$]*(?![\w$])/g)) {
        const name = m[0];
        // 名前のすぐ後ろが「:」のときは、オブジェクトのキーなので除く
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
  stop(5, `直しの組を書き直す箇所がある(${redo.length} 件)。`, '標準エラーの「まとめ直す: 」と「書き直す: 」の行が指す直しの組を書き直し、apply-fixes.js と check-fix-plan.mjs をもう一度実行する。', redo);
}
console.log(`合格: 画面のファイル ${files.length} 件、直す指摘 ${selFix.length} 件(決められない ${unresolved.length} 件)、直さない指摘 ${skip.length} 件`);
// 標準出力の行の番号を、読みやすいように小さい順に並べる
const rewrote = [...rewrittenNumbers].filter((n) => !unresolvedNumbers.has(n)).sort((a, b) => a - b);
if (rewrote.length) console.log(`査読のあとに直しの組を書き直した指摘: ${rewrote.join('、')}`);
