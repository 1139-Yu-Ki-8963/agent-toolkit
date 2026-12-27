#!/usr/bin/env node
// 目的: 返事の文から直す番号、選んだ線の案、直さない番号と理由を読み、整列の指摘の一覧から、直す指摘の中身と、直さない指摘と、人が決める件を分けて書く
// 引数: "<整列の指摘の一覧のパス>" "<一時フォルダのパス>" [--design "<DESIGN.md のパス>"] [--project "<プロジェクトのフォルダ>"]
// 読むもの: 部品の parse-reply.js と checked-json.js。整列の指摘の一覧か調べ直しの結果.json、<一時フォルダのパス>/返事.txt、一覧の「直す場所」の画面のファイル、DESIGN.md(あるかだけ)、<プロジェクトのフォルダ>/ui-check-results/直さないと決めたずれの一覧.json(あるとき)
// 書くもの: <一時フォルダのパス>/選んだ指摘.json と 選んだ指摘の中身.json。標準出力に 1 行の JSON。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行
// 終了コード: 0 は書いた。1 は返事を読み取れないか、一覧にない番号がある。2 は引数か一覧の誤りか、想定していない誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Trouble, failure, onUnexpected, readChecked, stop, writeChecked } from './checked-json.js';
import replies from './parse-reply.js';

export const SKIP_LIST = path.join('ui-check-results', '直さないと決めたずれの一覧.json');
export const PRINT = 'uiAlignment/v1';
const AGAIN = 'checking-ui-alignment で画面を調べ直してから、できた一覧のパスを渡して、もう一度依頼する。';
const closed = (p) => (p.状態 === 'なくなった' ? '直っている' : p.測れなかった ? '調べ直しで測れなかった' : null);

// 調べたあとに行が動いていても直せるように、引用と同じ行のうち、元の行番号に最も近い行を返す。ないときは 0
export function lineOf(file, line, quote) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return 0; }
  // Windows の改行(CRLF)で保存したファイルでも、行の末尾に余分な文字を残さないため、2 つの改行の形で分ける
  const at = text.split(/\r?\n/).flatMap((l, i) => (l.trim() === quote.trim() ? [i + 1] : []));
  return at.reduce((best, n) => (best === 0 || Math.abs(n - line) < Math.abs(best - line) ? n : best), 0);
}

export function select(listPath, tmp, { design = null, project: given = null } = {}) {
  const file = path.resolve(listPath);
  const run = readChecked(file, '整列の指摘の一覧', { next: AGAIN }).runs[0];
  const props = run.properties;
  // 一覧は、自分の置き場からの相対の場所で、プロジェクトと DESIGN.md を指す
  const at = (rel) => path.resolve(path.dirname(file), rel);
  const project = given ? path.resolve(given) : at(props.プロジェクトの場所);
  if (given && !fs.existsSync(project)) throw new Trouble(2, `プロジェクトのフォルダ ${project} がない。`, 'プロジェクトのフォルダのパスを確かめてから、もう一度依頼する。');
  if (!fs.existsSync(project)) throw new Trouble(2, `一覧 ${file} が指すプロジェクトのフォルダ ${project} がない。`, `一覧を、checking-ui-alignment が書いた場所に戻すか、${AGAIN}`);
  const designPath = design ? path.resolve(design) : props.DESIGNの場所 ? at(props.DESIGNの場所) : path.join(project, 'DESIGN.md');
  if (design && !fs.existsSync(designPath)) throw new Trouble(2, `DESIGN.md ${designPath} がない。`, 'DESIGN.md のパスを確かめてから、もう一度依頼する。');
  const keptFile = path.join(project, SKIP_LIST);
  const kept = new Map((fs.existsSync(keptFile) ? readChecked(keptFile, '直さないと決めたずれの一覧', { next: `${keptFile} の外れの行の欄を直してから、もう一度依頼する。` }).記録 : []).filter((x) => x.画面のパス === props.画面のパス).map((x) => [x.指紋, x.理由]));

  const byNumber = new Map(run.results.map((r) => [r.properties.number, r]));
  const print = (r) => r.partialFingerprints[PRINT];
  const undecided = (p) => p.decision_needed && p.選んだ案 === null;
  const open = run.results.filter((r) => closed(r.properties) === null);
  // 「全部直して」に、前に直さないと決めたずれと、直す場所が決まらない件を入れないため、選べる件だけを渡す
  const text = fs.readFileSync(path.join(tmp, '返事.txt'), 'utf8');
  const version = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const itemsOf = (rows) => rows.map((r) => ({ number: r.properties.number, weight: '直す', decision_needed: undecided(r.properties), options: undecided(r.properties) ? r.properties.候補.length : 0, recommended: r.properties.勧め }));
  const free = open.filter((r) => !kept.has(print(r)));
  let got = replies.parseAnswer(text, itemsOf(free), version);
  // 番号を名指しされたときは、前に直さないと決めたずれも直す
  if (!got.ok && got.unknown.length > 0) got = replies.parseAnswer(text, itemsOf(open), version);
  if (got.stale) throw new Trouble(1, `${got.stale}。`, '今の整列のレポート(調べ直したあとは、最新の 調べ直しの結果.html)で直すずれを選び直し、「チャットに貼る文をコピー」でできた文をチャットに貼る。');
  if (!got.ok) {
    const shut = got.unknown.filter((n) => byNumber.has(n)).map((n) => `${n} は${closed(byNumber.get(n).properties)}`);
    const none = got.unknown.filter((n) => !byNumber.has(n));
    const why = [none.length ? `一覧にない番号: ${none.join('、')}` : '', shut.join('、'), got.bad.length ? `読み取れない返事: ${got.bad.join('、')}` : ''].filter(Boolean).join('。');
    throw new Trouble(1, `返事から、直す番号も直さない番号も決められない(${why || '番号がない'})。`, '整列のレポートで選んで作った文を貼るか、「全部直して」「1、3 を直して」「5 は案 2」「4 は直さない(理由)」のどれかの形で、もう一度返事をする。');
  }

  const human = [], fix = [], contents = [];
  // 答えに書かれた順によらず、毎回同じ順で書くため、番号の小さい順にする
  for (const { number, plan } of [...got.fix].sort((a, b) => a.number - b.number)) {
    const r = byNumber.get(number), p = r.properties;
    const chosen = plan ?? p.選んだ案;
    const where = r.locations.filter((l) => l.physicalLocation).map(({ physicalLocation: { artifactLocation: { uri }, region } }) => ({ file: uri, line: lineOf(path.resolve(project, uri), region.startLine, region.snippet.text), quote: region.snippet.text }));
    const row = { number, name: p.呼び名, problem: p.実際の表示 };
    if (p.直せない理由) { human.push({ ...row, reason: p.直せない理由, candidates: p.直し方 }); continue; }
    if (where.some((x) => x.line === 0)) { human.push({ ...row, reason: '直す場所の行が、今のファイルにない(調べたあとに変わった)', candidates: '画面を調べ直してから直す' }); continue; }
    fix.push(number);
    contents.push({
      ...row, kind: r.ruleId, weight: p.重さ, how: p.直し方, element: p.要素, container: p.容器.セレクタ, group: p.組, opened: p.開いた部品,
      expected: chosen === null ? p.after_look : `組「${p.組}」の項目が、案 ${chosen} の線(${p.候補[chosen - 1]})に乗る`,
      line: chosen === null ? null : { plan: chosen, label: p.候補[chosen - 1] }, places: where, url: props.画面のパス,
    });
  }
  const skip = got.skip.map(({ number, reason }) => ({ number, reason, fingerprint: print(byNumber.get(number)), name: byNumber.get(number).properties.呼び名 }));
  const out = { list: file, project, screen: props.画面のパス, design: fs.existsSync(designPath) ? designPath : null, fix, skip, human, left: open.filter((r) => kept.has(print(r)) && !got.fix.some((x) => x.number === r.properties.number) && !got.skip.some((x) => x.number === r.properties.number)).map((r) => r.properties.number) };
  writeChecked(path.join(tmp, '選んだ指摘.json'), out, '選んだ指摘');
  writeChecked(path.join(tmp, '選んだ指摘の中身.json'), contents, '選んだ指摘の中身');
  return out;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('select-misalignments.mjs');
  const [list, tmp, ...rest] = process.argv.slice(2);
  const options = {};
  while (['--design', '--project'].includes(rest[0]) && rest[1]) { const [name, value] = rest.splice(0, 2); options[name.slice(2)] = value; }
  if (!list || !tmp || rest.length !== 0) stop(2, 'select-misalignments.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/select-misalignments.mjs" "<整列の指摘の一覧のパス>" "<一時フォルダのパス>" [--design "<パス>"] [--project "<プロジェクトのフォルダ>"] の形で、もう一度実行する。');
  try { console.log(JSON.stringify(select(list, tmp, options))); } catch (e) { const t = failure(e, 'select-misalignments.mjs'); stop(t.code, t.reason, t.next, t.lines); }
}
