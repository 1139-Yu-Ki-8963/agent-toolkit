#!/usr/bin/env node
// 目的: 選んだ指摘から、直しの案の JSON と直しの組の json の下書きを作る。値が 1 つに決まる欄(フォルダ、選んだ案の前の文と後の文、変更の組のすべての変更、直したあとの見た目、直さない指摘の規則と理由)を写し、画面のファイルを決められない指摘と、変更のファイルを読めない指摘を unresolved に分ける(step 3-2)
// 引数: "<一時フォルダのパス>" "<指摘の一覧のフォルダ>" "<プロジェクトのフォルダ>"
// 読むもの: <一時フォルダのパス>/選んだ指摘.json と 選んだ指摘の中身.json、直すファイルと変更のファイル(読めるかだけ)。形の確かめのための references/ の 選んだ指摘.schema.json、選んだ指摘の中身.schema.json、直しの組.schema.json、直しの案.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)。部品の checked-json.js
// 書くもの: <一時フォルダのパス>/直しの組-<直すファイルの何件目>.json と <一時フォルダのパス>/直しの案.json(同じ名前のファイルは書き換える。書いた直後に形を確かめる)。下書きの status は「書く」、fixes の line は指摘の行(2 件目からの変更だけを持つファイルでは 0)、change は指摘の fix_reason で、実行者が直す。標準出力に {"直しの案": "<パス>", "直すファイル": [{"path", "edits", "numbers"}], "画面のファイルを決められない指摘": [<番号>]} の 1 行の JSON。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は下書きを書いた。1 は直す指摘も直さない指摘もないか、推し量っていない画面のファイルを読めない。2 は呼び出しの誤りか、読む JSON を読めないか形に合わないか、書けないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Trouble, onUnexpected, readChecked, stop, writeChecked } from './checked-json.js';

const blank = (s) => typeof s !== 'string' || s.trim() === '';
const readable = (file) => { try { fs.readFileSync(file); return true; } catch { return false; } };

export function draft(tmp, folder, project) {
  const again = { next: 'step 3-1 から、もう一度返事をする。' };
  const sel = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘', again);
  const byNumber = new Map(readChecked(path.join(tmp, '選んだ指摘の中身.json'), '選んだ指摘の中身', again).map((x) => [x.number, x]));
  if (!sel.fix.length && !sel.skip.length) throw new Trouble(1, '直す指摘も直さない指摘もない。', '指摘の一覧にある番号か「全部直して」を書いて、もう一度返事をする。');
  const item = (n) => {
    if (!byNumber.has(n)) throw new Trouble(2, `選んだ指摘の中身.json に、番号 ${n} の指摘がない。`, again.next);
    return byNumber.get(n);
  };
  const full = (file) => path.resolve(project, file);
  const unresolved = [];
  // 画面の指摘は URL と写真の中の場所で、コードの指摘はファイル:行で、人が見る場所を指す
  const setAside = (x, reason) => unresolved.push(x.url && reason !== '直す前の文も直した後の文もファイルにない'
    ? { number: x.number, url: x.url, width: x.width ?? [], where: x.photo_area || x.selector || x.url, guessed_file: x.file || 'なし', reason }
    : { number: x.number, url: '', width: [], where: `${x.file}:${x.line}`, guessed_file: 'なし', reason });

  const files = new Map();
  const add = (file, guessed, edit, line, change) => {
    const p = full(file);
    if (!files.has(p)) files.set(p, { path: p, file, guessed: false, edits: [], fixes: [] });
    const f = files.get(p);
    f.guessed ||= guessed;
    f.edits.push(edit);
    // 1 件目の直しと 2 件目からの変更が同じファイルにあるときも、番号は 1 回だけ入れる
    if (!f.fixes.some((y) => y.number === edit.numbers[0])) f.fixes.push({ number: edit.numbers[0], line, change });
  };
  for (const n of sel.fix) {
    const x = item(n), insert = x.kind === 'insert';
    if (x.url && blank(x.file)) { setAside(x, 'file が空'); continue; }
    if (x.url && !insert && (blank(x.quote) || blank(x.fix_before))) { setAside(x, 'quote か fix_before が空'); continue; }
    if (!readable(full(x.file))) {
      if (x.file_guessed) { setAside(x, '推し量ったファイルを読めない'); continue; }
      throw new Trouble(1, `${full(x.file)} を読めない(指摘 ${n})。`, 'プロジェクトのフォルダを確かめ、checking-ui-against-design-md で調べ直してから、もう一度返事をする。');
    }
    const changes = sel.changes?.[n] ?? [];
    // 1 件でも書けない変更があるときに、片方のファイルだけを書き換えないため、指摘ごと外す
    if (changes.some((c) => !readable(full(c.file)))) { setAside(x, '直す前の文も直した後の文もファイルにない'); continue; }
    const after = Array.isArray(x.fix_after) ? x.fix_after[(sel.plans[n] ?? 1) - 1] : x.fix_after;
    add(x.file, x.file_guessed === true, insert
      ? { numbers: [n], kind: 'insert', insert_after: x.insert_after, after }
      : { numbers: [n], kind: 'replace', quote: x.quote, occurrence: x.occurrence, before: x.fix_before, after }, x.line, x.fix_reason);
    for (const c of changes) add(c.file, false, { numbers: [n], kind: 'replace', quote: c.before, occurrence: c.occurrence, before: c.before, after: c.after }, 0, x.fix_reason);
  }

  const list = [...files.values()].map((f, i) => ({ ...f, editsPath: path.join(tmp, `直しの組-${i + 1}.json`) }));
  for (const f of list) writeChecked(f.editsPath, f.edits, '直しの組');
  const plan = {
    folder: path.resolve(folder),
    project: path.resolve(project),
    files: list.map((f) => ({ path: f.path, file: f.file, guessed: f.guessed, status: '書く', edits: f.editsPath, fixes: f.fixes })),
    unresolved,
    looks: sel.looks ?? {},
    skip: sel.skip.map((s) => s.number),
    no_recommended: sel.no_recommended ?? [],
    skip_rows: sel.skip.flatMap((s) => [item(s.number).rule_id, ...(item(s.number).related_rules ?? []).map((r) => r.rule_id)]
      .map((rule) => ({ number: s.number, rule, reason: blank(s.reason) ? 'ユーザーの返事に理由がない' : s.reason }))),
  };
  const planPath = path.join(tmp, '直しの案.json');
  writeChecked(planPath, plan, '直しの案');
  return { 直しの案: planPath, 直すファイル: list.map((f) => ({ path: f.path, edits: f.editsPath, numbers: f.fixes.map((x) => x.number) })), 画面のファイルを決められない指摘: unresolved.map((u) => u.number) };
}

// リンク越しに実行したときも、直接の実行と見分けるため、リンクをたどった先のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('make-fix-draft.mjs');
  const args = process.argv.slice(2);
  if (args.length !== 3 || args.some((a) => !a)) stop(2, 'make-fix-draft.mjs の引数が、一時フォルダのパス、指摘の一覧のフォルダ、プロジェクトのフォルダの 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-fix-draft.mjs" "<一時フォルダのパス>" "<指摘の一覧のフォルダ>" "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  console.log(JSON.stringify(draft(...args)));
}
