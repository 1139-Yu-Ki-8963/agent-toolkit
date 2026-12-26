#!/usr/bin/env node
// 目的: 返事の文から直す番号、選んだ候補、直さない番号と理由を読み、崩れの指摘の一覧から、直す指摘の中身と、直さない指摘と、人が決める件を分けて書く
// 引数: "<崩れの指摘の一覧のパス>" "<一時フォルダのパス>" [--design "<DESIGN.md のパス>"] [--screen "<画面のパス>"]
// 読むもの: 崩れの指摘の一覧、<一時フォルダのパス>/返事.txt、一覧の「直す場所」の画面のファイル、<プロジェクトのフォルダ>/DESIGN.md(あるかだけ)、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた崩れの一覧.json(あるとき)
// 書くもの: <一時フォルダのパス>/選んだ指摘.json と 選んだ指摘の中身.json。標準出力に 1 行の JSON。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行
// 終了コード: 0 は書いた。1 は返事を読み取れないか、一覧にない番号がある。2 は引数か一覧の誤りか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Trouble, failure, onUnexpected, parseJson, readChecked, stop, writeChecked } from './checked-json.js';

export const SKIP_LIST = path.join('ui-check-results', '直さないと決めた崩れの一覧.json');
const RECHECK = 'checking-ui-breakage で点検し直してから、もう一度依頼する。';
const LIST_NAME = '崩れの指摘の一覧.json';

export function readList(file) {
  const v = parseJson(file, { next: `一覧のパスを確かめるか、${RECHECK}` });
  const run = v?.runs?.[0];
  if (v?.version !== '2.1.0' || run?.tool?.driver?.name !== 'checking-ui-breakage' || !Array.isArray(run.results)) throw new Trouble(2, `${file} が、checking-ui-breakage の崩れの指摘の一覧でない。`, `名前が ${LIST_NAME} で終わる一覧のパスを渡して、もう一度依頼する。`);
  return run;
}

// 一覧の場所のパスは、点検を実行したフォルダからの相対パスなので、一覧の置き場からそのフォルダを求める
export function projectOf(file, place) {
  if (path.isAbsolute(place)) return process.cwd();
  const tail = path.normalize(place).replace(/[\\/]+$/, '');
  for (let d = path.dirname(path.resolve(file)); d !== path.dirname(d); d = path.dirname(d)) {
    if (d.endsWith(path.sep + tail)) return d.slice(0, -tail.length - 1) || path.sep;
  }
  throw new Trouble(2, `${file} が、レポートの置き場 ${place} の下にない。`, `一覧を、点検のスキルが書いた場所に戻すか、${RECHECK}`);
}

const nums = (s) => [...s.matchAll(/(\d+)(?:\s*[~〜-]\s*(\d+))?/g)].flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => Number(m[1]) + i) : [Number(m[1])]));

// 返事を読む。「決めてほしいこと 1」は、一覧の番号(直すところの件数 + 1)に替えて読む
export function parseReply(text, fixCount) {
  let s = text.replace(/^\uFEFF/, '').normalize('NFKC').replace(/\r/g, '');
  // パスの中の数字を番号として読まないため、頭の行を先に除く
  s = s.replace(/^[^\n]*\.json\s*の(?:崩れ|指摘)?を?\s*(?:直して)?[。,、]?/gm, '').replace(/^\s*(?:画面のパス|DESIGN\.md)\s*:.*$/gm, '');
  s = s.replace(/決めてほしいこと\s*(\d+)/g, (_, n) => String(fixCount + Number(n))).replace(/直すところ\s*(\d+)/g, '$1');
  const out = { fix: new Set(), skip: new Map(), chosen: {}, all: false, recommended: false, bad: [] };
  s = s.replace(/([\d\s,、~〜-]*\d)\s*は?\s*直さない\s*(?:\(([^()]*)\))?/g, (_, list, reason) => { nums(list).forEach((n) => out.skip.set(n, (reason ?? '').trim())); return ''; });
  s = s.replace(/(\d+)\s*は?\s*候補\s*(\d+|「[^」]*」)\s*で?/g, (_, n, k) => { out.fix.add(Number(n)); out.chosen[n] = k.startsWith('「') ? k.slice(1, -1) : `候補 ${k}`; return ''; });
  s = s.replace(/(\d+)\s*は?\s*勧める候補\s*で?/g, (_, n) => { out.fix.add(Number(n)); out.chosen[n] = '勧める候補'; return ''; });
  s = s.replace(/(?:決めてほしいこと|決める件)?\s*は?[、,]?\s*勧める候補\s*で/g, () => { out.recommended = true; return ''; });
  for (const part of s.split(/[。\n]/)) {
    if (/全部|すべて|全て/.test(part) && /直/.test(part)) out.all = true;
    else if (/直/.test(part) || /^[\d\s,、~〜-]+$/.test(part)) nums(part).forEach((n) => out.fix.add(n));
    else if (/\d/.test(part)) out.bad.push(part.trim());
  }
  out.skip.forEach((_, n) => out.fix.delete(n));
  return out;
}

// 点検のあとに行が動いていても直せるように、引用と同じ行のうち、元の行番号に最も近い行を返す。ないときは 0
export function lineOf(file, line, quote) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return 0; }
  const at = text.split(/\r?\n/).flatMap((l, i) => (l === quote ? [i + 1] : []));
  return at.reduce((best, n) => (best === 0 || Math.abs(n - line) < Math.abs(best - line) ? n : best), 0);
}

export function select(listPath, tmp, { design = null, screen = null } = {}) {
  const run = readList(listPath);
  const props = run.properties;
  const project = projectOf(listPath, props.レポートの置き場);
  const byNumber = new Map(run.results.map((r) => [r.properties.number, r]));
  const fixCount = run.results.filter((r) => !r.properties.decision_needed).length;
  const reply = parseReply(fs.readFileSync(path.join(tmp, '返事.txt'), 'utf8'), fixCount);
  const kept = path.join(project, SKIP_LIST);
  const skipped = new Set((fs.existsSync(kept) ? readChecked(kept, '直さないと決めた崩れの一覧', { next: `${kept} の外れの行の欄を直してから、もう一度依頼する。` }).記録 : []).filter((x) => x.部品の名前 === props.部品の名前).map((x) => x.指紋));
  const print = (r) => r.partialFingerprints['uiBreakage/v1'];
  const asked = new Set(reply.fix);
  if (reply.all) for (const [n, r] of byNumber) if (!reply.skip.has(n) && !skipped.has(print(r))) reply.fix.add(n);
  const unknown = [...reply.fix, ...reply.skip.keys()].filter((n) => !byNumber.has(n));
  if (unknown.length || reply.bad.length || (reply.fix.size === 0 && reply.skip.size === 0)) {
    const why = [unknown.length ? `一覧にない番号: ${unknown.join('、')}` : '', reply.bad.length ? `読み取れない返事: ${reply.bad.join('、')}` : ''].filter(Boolean).join('。');
    throw new Trouble(1, `返事から、直す番号も直さない番号も決められない(${why || '番号がない'})。`, '「全部直して」「1、3 を直して」「決めてほしいこと 1 は候補 2」「4 は直さない(理由)」のどれかの形で、もう一度返事をする。');
  }
  const designPath = design ? path.resolve(design) : path.join(project, 'DESIGN.md');
  if (design && !fs.existsSync(designPath)) throw new Trouble(2, `DESIGN.md ${designPath} がない。`, 'DESIGN.md のパスを確かめてから、もう一度依頼する。');
  const human = [];
  const fix = [];
  const contents = [];
  for (const n of [...reply.fix].sort((a, b) => a - b)) {
    const r = byNumber.get(n), p = r.properties;
    const chosen = reply.chosen[n] ?? (p.decision_needed && reply.recommended ? '勧める候補' : '');
    const places = r.locations.map((l) => {
      const { artifactLocation: { uri }, region } = l.physicalLocation;
      return { file: uri, line: lineOf(path.resolve(project, uri), region.startLine, region.snippet.text), quote: region.snippet.text };
    });
    // 調べ直しで新しく出た崩れは、直したあとの見た目の文と場所を持たない
    const item = { number: n, name: p.呼び名, kind: r.ruleId, weight: p.重さ, problem: r.message.text, actual: p.実際の表示, expected: p.after_look || `「${r.message.text}」の崩れがなくなる`, how: p.直し方, candidates: p.候補, recommend: p.勧め, chosen, element: p.要素, places, ...(screen ? { url: screen } : {}) };
    if (p.decision_needed && !chosen) human.push({ number: n, name: item.name, problem: item.problem, reason: '見せ方の候補が選ばれていない', candidates: `${p.候補}。勧める候補: ${p.勧め}` });
    else if (places.some((x) => x.line === 0)) human.push({ number: n, name: item.name, problem: item.problem, reason: '直す場所の行が、今のファイルにない(点検のあとに変わった)', candidates: '点検し直してから直す' });
    else { fix.push(n); contents.push(item); }
  }
  const skip = [...reply.skip].sort((a, b) => a[0] - b[0]).map(([number, reason]) => { const r = byNumber.get(number); return { number, reason: reason || 'ユーザーの返事に理由がない', fingerprint: print(r), kind: r.ruleId, problem: r.message.text }; });
  const out = {
    list: path.resolve(listPath), project, part: props.部品の名前, design: fs.existsSync(designPath) ? designPath : null, fix, skip, human,
    left: reply.all ? [...byNumber.keys()].filter((n) => !asked.has(n) && !reply.skip.has(n) && skipped.has(print(byNumber.get(n)))) : [],
    embedded: props.組み込み.map((x) => ({ path: x.パス, own: x.種類 !== '書き換え', pieces: (x.断片 ?? []).map((e) => e.後) })),
  };
  writeChecked(path.join(tmp, '選んだ指摘.json'), out, '選んだ指摘');
  writeChecked(path.join(tmp, '選んだ指摘の中身.json'), contents, '選んだ指摘の中身');
  return out;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('select-breaks.mjs');
  const [list, tmp, ...rest] = process.argv.slice(2);
  const options = {};
  for (let i = 0; i < rest.length; i += 2) options[{ '--design': 'design', '--screen': 'screen' }[rest[i]] ?? 'bad'] = rest[i + 1];
  if (!list || !tmp || 'bad' in options || Object.values(options).some((v) => !v)) stop(2, 'select-breaks.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/select-breaks.mjs" "<崩れの指摘の一覧のパス>" "<一時フォルダのパス>" [--design "<パス>"] [--screen "<画面のパス>"] の形で、もう一度実行する。');
  try { console.log(JSON.stringify(select(list, tmp, options))); } catch (e) { const t = failure(e, 'select-breaks.mjs'); stop(t.code, t.reason, t.next, t.lines); }
}
