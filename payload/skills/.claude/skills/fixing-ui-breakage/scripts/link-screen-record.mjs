#!/usr/bin/env node
// 目的: 画面の記録のスキル recording-screen-changes に渡す依頼の JSON を作り、そのスキルが証跡のフォルダに書いた記録を、画面と幅の組ごとの 写真の一覧.json に変える。4 つの動作を持つ。前の依頼は、写真で確かめられるか(書くファイル、画面のパス、e2e/ の仕組み)を確かめて、直す前の記録の依頼を作り、書き換えの確認で見せる 2 行を出す。前の結果は、直す前の記録を読む。後の依頼は、直した指摘(元に戻した番号を除く)を画面ごとに分けて、直したあとの記録の依頼を作る。後の結果は、頼む前にはなかった 後-<番号> の記録を読む。元に戻したファイルがあるときの後の結果は、欄「戻したあとの記録」だけを書き、判定の材料を変えない。記録のスキルが中止したときは、理由を 写真の一覧.json に残す
// 引数: 前の依頼 "<一時フォルダのパス>" ["<画面のパス>"]... / 前の結果 "<一時フォルダのパス>" "<証跡のフォルダ>" / 後の依頼 "<一時フォルダのパス>" / 後の結果 "<一時フォルダのパス>"。前の結果と後の結果は、記録のスキルが中止したときに、証跡のフォルダの代わりに --stopped "<中止の理由>" を受け取る
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘の中身.json、写真の一覧.json。直しの案の folder の直す対象の一覧(run の properties「画面の利用者」)。<直しの案の project>/e2e/ の lib/run-e2e.mjs と e2e.config.ts があるかと、info/作業の前後の設定.json の「反映の方法」。証跡のフォルダの 前の記録.json と 後-<番号>/結果.json。形の確かめのための references/ の 直しの案、選んだ指摘の中身、写真の一覧、記録の依頼、記録の前の記録、記録の結果 の .schema.json。部品の checked-json.js、sarif-findings.js、check-photo-judgement.mjs(fixedNumbers)
// 書くもの: <一時フォルダのパス>/写真の一覧.json、記録の依頼-前.json、記録の依頼-後.json。標準出力に、依頼のファイルのパスか、見せる行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は進んでよい。5 は写真の確かめをしない(理由は 写真の一覧.json の欄「理由」)。6 は直す前に開けた画面が、直したあとに開けない。7 は反映されていない疑いがあり、反映し直して後をもう 1 回だけ頼む。2 は呼び出しの誤りか、読む JSON が形に合わないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fixedNumbers } from './check-photo-judgement.mjs';
import { Trouble, failure, onUnexpected, parseJson, readChecked, stop, writeChecked } from './checked-json.js';

const { findTarget, readSarif } = createRequire(import.meta.url)('./sarif-findings.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const slash = (p) => p.split(path.sep).join('/');
const AGAIN = 'もう一度返事をする。';
// 記録のスキルの設定で、反映の方法が書かれていないことを表す文
const NOT_SET = '未記入';
const listFile = (tmp) => path.join(tmp, '写真の一覧.json');
const readList = (tmp) => readChecked(listFile(tmp), '写真の一覧', { next: AGAIN });
const writeList = (tmp, list) => writeChecked(listFile(tmp), list, '写真の一覧', { next: AGAIN });
const readPlan = (tmp) => readChecked(path.join(tmp, '直しの案.json'), '直しの案', { next: AGAIN });
const notChecked = (tmp, list, reason) => { writeList(tmp, { ...list, 確かめる: false, 理由: reason }); return { code: 5, reason }; };

// 記録のスキルの設定の「反映の方法」。設定がないとき、読めないとき、未記入のときは null
function reflectMethod(project) {
  const file = path.join(project, 'e2e', 'info', '作業の前後の設定.json');
  if (!fs.existsSync(file)) return null;
  let v;
  try { v = parseJson(file)?.反映の方法; } catch { return null; }
  return typeof v === 'string' && v.trim() !== '' && v.trim() !== NOT_SET ? v.trim() : null;
}

// 直す対象の一覧が持つ、画面のパスごとの利用者の名前。欄がない古い一覧では空
function usersOf(folder) {
  const target = fs.existsSync(folder) ? findTarget(folder) : null;
  const rows = target ? readSarif(target)?.runs?.[0]?.properties?.画面の利用者 : null;
  return new Map((Array.isArray(rows) ? rows : []).map((r) => [r.画面, r.利用者]));
}

export function requestBefore(tmp, screens) {
  const draft = readPlan(tmp);
  const e2e = path.join(draft.project, 'e2e');
  const paths = [...new Set(screens)];
  const list = {
    確かめる: false, 理由: null, 画面のパス: paths.filter((x) => x.startsWith('/')), 反映の方法: reflectMethod(draft.project), 証跡のフォルダ: null, 画面: [], 開けなかった画面: [], 直したあとに開けなかった画面: [],
    反映されていない疑い: false, 後を頼んだ回数: 0, 頼む前の後の番号: 0, 写真で確かめない番号: [], 元に戻した番号: [], 元に戻したファイル: [], レポート: null, 戻したあとの記録: null,
  };
  const wrong = paths.filter((x) => !x.startsWith('/'));
  let reason = null;
  if (fixedNumbers(draft).length === 0) reason = '書き換えるファイルがない';
  else if (paths.length === 0) reason = '画面のパスが、依頼の文にない';
  else if (wrong.length > 0) reason = `画面のパス ${wrong.join('、')} が、/ で始まらない(URL でなく、/app/orders/search の形のパスで書く)`;
  else if (!['lib/run-e2e.mjs', 'e2e.config.ts'].every((f) => fs.existsSync(path.join(e2e, f)))) reason = `${slash(e2e)} に lib/run-e2e.mjs か e2e.config.ts がない(e2e/ の仕組みがない)`;
  if (reason !== null) return notChecked(tmp, list, reason);
  const users = usersOf(draft.folder);
  const file = path.join(tmp, '記録の依頼-前.json');
  writeChecked(file, { 動作: '前', アプリのリポジトリ: slash(path.resolve(draft.project)), 画面: paths.map((p) => ({ パス: p, ...(users.has(p) ? { 利用者の候補: [users.get(p)] } : {}) })) }, '記録の依頼', { next: AGAIN });
  writeList(tmp, { ...list, 確かめる: true });
  return { code: 0, file, method: list.反映の方法, paths };
}

export function resultBefore(tmp, evidence, stopped) {
  const list = readList(tmp);
  if (!list.確かめる) return { code: 5, reason: list.理由 };
  if (stopped) return notChecked(tmp, list, `直す前の画面を記録できなかった(${stopped})`);
  const record = readChecked(path.join(evidence, '前の記録.json'), '記録の前の記録', { next: AGAIN });
  // 別の作業の証跡を読まないように、頼んだ画面と同じかを見る
  const missing = list.画面のパス.filter((p) => !record.画面.some((s) => s.パス === p));
  if (missing.length > 0) throw new Trouble(2, `証跡のフォルダ ${evidence} に、頼んだ画面 ${missing.join('、')} の記録がない。`, `記録のスキルが返した証跡のフォルダを渡して、${AGAIN}`);
  list.証跡のフォルダ = slash(path.resolve(evidence));
  list.画面 = record.画面.filter((s) => s.状態 !== '開けない').flatMap((s) => s.写真.map((w) => ({
    画面のパス: s.パス, 幅: w.幅, 利用者: s.利用者, 前の写真: slash(path.resolve(evidence, w.ファイル)), 後の写真: null, 画面の結果: null, 幅の結果: null, 比べられない理由: null,
  })));
  list.開けなかった画面 = record.画面.filter((s) => s.状態 === '開けない').map((s) => ({ 画面のパス: s.パス, 理由: `直す前に開けなかった(${s.理由 ?? '理由の記録がない'})` }));
  if (list.画面.length === 0) return notChecked(tmp, list, `直す前に開けた画面がない(${list.開けなかった画面.map((m) => `${m.画面のパス}: ${m.理由}`).join('。')})`);
  writeList(tmp, list);
  return { code: 0 };
}

// 指摘の url を、画面のパスと比べられる形にする。古い一覧の url は、http で始まる URL を持つ
const screenOf = (url) => (/^https?:/.test(url ?? '') ? new URL(url).pathname : url ?? null);

// 証跡のフォルダの 後-<番号> の、最も大きい番号。ないときは 0
const lastAfter = (evidence) => Math.max(0, ...fs.readdirSync(evidence).map((n) => Number(/^後-(\d+)$/.exec(n)?.[1] ?? 0)));

export function requestAfter(tmp) {
  const list = readList(tmp);
  if (!list.確かめる) return { code: 5, reason: list.理由 };
  const draft = readPlan(tmp);
  const items = new Map(readChecked(path.join(tmp, '選んだ指摘の中身.json'), '選んだ指摘の中身', { next: AGAIN }).map((x) => [x.number, x]));
  const wrote = draft.files.filter((f) => f.status === '書く' && !list.元に戻したファイル.includes(f.path));
  const opened = new Set(list.画面.map((s) => s.画面のパス));
  const closed = new Set(list.開けなかった画面.map((s) => s.画面のパス));
  const byScreen = new Map();
  const loose = [];
  const outside = [];
  for (const number of fixedNumbers(draft).filter((n) => !list.元に戻した番号.includes(n))) {
    const own = wrote.flatMap((f) => f.fixes.filter((x) => x.number === number).map((x) => ({ file: f.file || f.path, change: x.change })));
    const fix = { 番号: number, 文: [...new Set(own.map((x) => x.change))].join('、'), ファイル: [...new Set(own.map((x) => x.file))] };
    const url = screenOf(items.get(number)?.url);
    if (opened.has(url) || closed.has(url)) byScreen.set(url, [...(byScreen.get(url) ?? []), fix]);
    else loose.push(fix);
    if (closed.has(url)) outside.push(number);
  }
  const file = path.join(tmp, '記録の依頼-後.json');
  // 呼んだスキルの名前は、このスクリプトを持つスキルのフォルダの名前とする
  writeChecked(file, {
    動作: '後', 証跡のフォルダ: list.証跡のフォルダ, 呼び出し元: path.basename(path.resolve(HERE, '..')),
    修正の一覧: [...byScreen].map(([p, fixes]) => ({ パス: p, 修正: fixes })), 画面が決まらない修正: loose,
  }, '記録の依頼', { next: AGAIN });
  list.頼む前の後の番号 = lastAfter(list.証跡のフォルダ);
  if (list.元に戻したファイル.length === 0) {
    list.後を頼んだ回数 += 1;
    list.写真で確かめない番号 = outside;
  }
  writeList(tmp, list);
  return { code: 0, file };
}

export function resultAfter(tmp, stopped) {
  const list = readList(tmp);
  if (!list.確かめる) return { code: 5, reason: list.理由 };
  const reverted = list.元に戻したファイル.length > 0;
  const n = lastAfter(list.証跡のフォルダ);
  // 中止した記録のスキルが前の記録を返したように読まないため、頼む前より新しい番号だけを読む
  const why = stopped ?? (n > list.頼む前の後の番号 ? null : '記録のスキルが、新しい記録を書かずに終わった');
  if (why !== null) {
    if (!reverted) return notChecked(tmp, list, `直したあとの画面を記録できなかった(${why})`);
    list.戻したあとの記録 = { レポート: null, 理由: why, 開けない画面: [] };
    writeList(tmp, list);
    return { code: 0 };
  }
  const dir = path.join(list.証跡のフォルダ, `後-${n}`);
  const result = readChecked(path.join(dir, '結果.json'), '記録の結果', { next: AGAIN });
  const report = slash(path.join(dir, '作業の前後のレポート.html'));
  const opened = new Set(list.画面.map((s) => s.画面のパス));
  const nowClosed = result.画面.filter((s) => s.後の状態 === '開けない' && opened.has(s.パス)).map((s) => ({ 画面のパス: s.パス, 理由: `直したあとに開けなかった(${s.幅ごと.find((w) => w.理由)?.理由 ?? '理由の記録がない'})` }));
  if (reverted) {
    list.戻したあとの記録 = { レポート: report, 理由: null, 開けない画面: nowClosed.map((s) => ({ ...s, 理由: s.理由.replace('直したあとに', '元に戻したあとに') })) };
    writeList(tmp, list);
    return { code: 0 };
  }
  for (const s of list.画面) {
    const screen = result.画面.find((x) => x.パス === s.画面のパス);
    const w = screen?.幅ごと.find((x) => x.幅 === s.幅);
    if (!w) throw new Trouble(2, `${dir}/結果.json に、画面 ${s.画面のパス} の幅 ${s.幅} の結果がない。`, AGAIN);
    s.後の写真 = w.後の写真 ? slash(path.join(list.証跡のフォルダ, w.後の写真)) : null;
    s.画面の結果 = screen.結果;
    s.幅の結果 = w.結果;
    s.比べられない理由 = w.結果 === '比べられない' ? w.理由 ?? '理由の記録がない' : null;
  }
  list.直したあとに開けなかった画面 = nowClosed;
  // ふだんの見た目が変わらない直しでは、変わった画面がないことが、反映されていないことを示さない
  list.反映されていない疑い = result.反映されていない疑い && readPlan(tmp).same_look !== true;
  list.レポート = report;
  writeList(tmp, list);
  if (nowClosed.length > 0) return { code: 6, reason: `直したあとに開けなくなった画面がある(${nowClosed.map((m) => m.画面のパス).join('、')})` };
  if (list.反映されていない疑い && list.反映の方法 !== null && list.後を頼んだ回数 === 1) return { code: 7, reason: '直しが画面に反映されていない疑いがある' };
  return { code: 0 };
}

const NEXT = { 5: '写真で確かめるには、画面のパスと e2e/ の仕組みを用意してから、もう一度依頼する。', 6: '直した画面のファイルを元に戻すので、することはない。', 7: '画面に反映し直すので、することはない。' };

function main(argv) {
  const [mode, tmp, ...rest] = argv;
  const usage = () => stop(2, 'link-screen-record.mjs の引数が、動作と一時フォルダのパスの形でない。', 'node "<SKILL.md があるフォルダ>/scripts/link-screen-record.mjs" 前の依頼|前の結果|後の依頼|後の結果 "<一時フォルダのパス>" [<画面のパス>... | <証跡のフォルダ> | --stopped "<中止の理由>"] の形で、もう一度実行する。');
  const stopped = rest[0] === '--stopped' ? rest[1] : null;
  const counts = { 前の依頼: () => rest[0] !== '--stopped', 前の結果: () => (rest[0] === '--stopped' ? rest.length === 2 && stopped !== '' : rest.length === 1 && rest[0] !== ''), 後の依頼: () => rest.length === 0, 後の結果: () => rest.length === 0 || (rest[0] === '--stopped' && rest.length === 2 && stopped !== '') };
  if (!tmp || !Object.hasOwn(counts, mode ?? '') || !counts[mode]()) usage();
  try {
    const r = { 前の依頼: () => requestBefore(tmp, rest), 前の結果: () => resultBefore(tmp, rest[0], stopped), 後の依頼: () => requestAfter(tmp), 後の結果: () => resultAfter(tmp, stopped) }[mode]();
    if (mode === '前の依頼') {
      const lines = r.code === 0
        ? [`写真の確かめ: する(${r.paths.join('、')})。直す前と直したあとの写真を、プロジェクトの e2e/reports/作業の前後/ に残します`, `画面への反映の方法: ${r.method ?? `${NOT_SET}(反映の操作をせずに、直したあとの写真を撮ります)`}`]
        : [`写真の確かめ: しない。理由: ${r.reason}`];
      process.stdout.write(`${lines.join('\n')}\n`);
    }
    if (r.file) process.stdout.write(`依頼のファイル: ${slash(r.file)}\n`);
    if (r.code !== 0) stop(r.code, `${r.reason}。`, NEXT[r.code]);
  } catch (e) {
    const t = failure(e, 'link-screen-record.mjs');
    stop(t.code, t.reason, t.next, t.lines);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('link-screen-record.mjs');
  main(process.argv.slice(2));
}
