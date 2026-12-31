#!/usr/bin/env node
// 目的: 前の一覧が持つ画面、利用者、開く操作、線で測り直し、前の指摘の 1 件ごとに、なくなった、変わらない、変わったのどれかと、今回測れたかを決め、新しく出たずれを追加して、次の回のフォルダに書く
// 引数: --tmp "<一時フォルダ>" [--fixed yes](直したあとの調べ直しのときに付ける。ないときは、調べる範囲の前の一覧と選んだ線を使う) [--outside yes](サンドボックスの外で流し直すときに付ける)
// 読むもの: <一時フォルダ>/ の 調べる範囲.json、直しの依頼.json と 直しの結果-<番号>.json(--fixed yes のとき)、調べ直しの記録.json(流し直しのとき)、前の一覧、measure-screens.mjs が読む e2e/ の一式、直さないと決めたずれの一覧(あるとき)、../references/まとめ.sql/調べ直しの状態.sql、../references/まとめ.sql/止まる条件.sql
// 書くもの: <レポートの置き場>/<画面の名前>.整列の調べ直し/<回>/調べ直しの結果.json と 調べ直しの結果.html、<一時フォルダ>/調べ直しの記録.json、<一時フォルダ>/写真/、measure-screens.mjs が書く e2e/ の一時のテスト(終わりに消す)と実行の出力
// 終了コード: 0 は書いた。5 は、OS がポートの待ち受けかブラウザの起動を拒んだ。7 は、--outside yes を付けても、OS が拒んだ。6 は、直したファイルが 0 件なので、調べ直さなかった。8 は、画面を測れなかった。2 は、引数の誤りか、前の一覧か直しの結果を読めない(0 と 6 のほかは、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { PRINT, TempError, describe, listOf, nameOf, parseArgs, placesFrom, readList, readPhotos, receive, renderReport, resultOf, runMain, send, sha256 } from './alignment-list.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { mergeCandidates, unseenOf } from './build-candidates.mjs';
import { measureAll, stopOf } from './measure-screens.mjs';
import { flatLines, readSkipped } from './write-outputs.mjs';

const BASE = { 新しく出た: 'new', 変わらない: 'unchanged', 変わった: 'updated', なくなった: 'absent' };
const sameState = (a, b) => a.幅 === b.幅 && a.開いた部品 === b.開いた部品;

// 前の線に、ユーザーが選んだ線を追加する。選んだ線は、案の番号と同じ順の、幅ごとの候補の線
export function savedLines(props, results) {
  const chosen = results.filter((r) => r.properties.選んだ案 !== null).flatMap((r) => r.properties.幅ごと.filter((w) => w.候補の線[r.properties.選んだ案 - 1]).map((w) => ({ 幅: w.幅, 開いた部品: r.properties.開いた部品, 容器: r.properties.容器.セレクタ, 組: r.properties.組, 位置: w.位置, 値: w.候補の線[r.properties.選んだ案 - 1].px, 根拠: 'ユーザーが選んだ線', 合う数: null, 項目の数: w.項目の数 })));
  const key = (l) => [l.幅, l.開いた部品, l.容器, l.組].join('\n');
  const keys = new Set(chosen.map(key));
  return [...props.線.filter((l) => !keys.has(key(l))), ...chosen];
}

// 前の指摘と、測り直した画面 1 つを比べる。戻り値は、状態を持つ指摘の一覧と、番号ごとの写真の名前
export function compare(results, props, screen) {
  const now = mergeCandidates(screen);
  const byPrint = new Map(now.map((c) => [c.指紋, c]));
  const photos = new Map();
  const live = results.filter((r) => r.properties.状態 !== 'なくなった');
  const widthsOf = (widths) => JSON.stringify(widths.map((w) => [w.幅, w.線, w.px, w.候補の線]));
  const facts = live.map((r) => {
    const p = r.properties;
    const c = byPrint.get(r.partialFingerprints[PRINT]);
    const states = screen.測った状態.filter((s) => p.幅ごと.some((w) => sameState(s, { 幅: w.幅, 開いた部品: p.開いた部品 })));
    const inside = [];
    if (states.length === p.幅ごと.length) states.every((s) => inside.push(Boolean(s.容器の一覧.includes(p.容器.セレクタ) && (p.項目 === null || s.項目の一覧.includes(p.項目.セレクタ)))) && inside.at(-1));
    const rest = c ? [] : now.filter((x) => x.種類 === 'ずれ' && x.容器.セレクタ === p.容器.セレクタ && x.組 === p.組 && x.開いた部品 === p.開いた部品);
    return { r, c, rest, 渡す: { 今: c ? JSON.stringify(c.種類) : null, 今の幅: c ? widthsOf(c.幅ごと) : null, 前の幅: c ? widthsOf(p.幅ごと) : null, 幅の数: p.幅ごと.length, 状態の数: states.length, 有: inside, 項目なし: p.項目 === null, 残り: rest.map((x) => x.指紋) } };
  });
  const matched = new Set(facts.flatMap(({ c }) => (c ? [c.指紋] : [])));
  const known = new Set(props.対象外.map((x) => x.指紋));
  // 状態と、新しく出たかは、決まり まとめ.sql/調べ直しの状態.sql が決める
  const { 指摘, 新規 } = judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'まとめ.sql/調べ直しの状態.sql'), inputs: { 比べ: { 中身: { 指摘: facts.map((f) => f.渡す), 今: now.map((c) => ({ 指紋: c.指紋, 種類: JSON.stringify(c.種類), 一致: matched.has(c.指紋), 対象外: known.has(c.指紋) })) } } } }).出す物;
  const out = facts.map(({ r, c, rest }, i) => {
    const p = r.properties;
    const { 状態, 測れなかった } = 指摘[i];
    const mark = (extra = {}) => ({ ...r, baselineState: BASE[状態], properties: { ...p, 測れなかった, ...extra, 状態, 前のpx: p.px } });
    if (c) {
      photos.set(p.number, c.幅ごと);
      if (状態 !== '変わった') return mark();
      const strip = ({ 写真: _, ...w }) => w;
      const actual = describe(c);
      return { ...mark({ px: c.px, 幅ごと: c.幅ごと.map(strip), 実際の表示: actual }), message: { text: `${nameOf(c)}: ${actual}` } };
    }
    if (状態 !== '変わった') return mark();
    photos.set(p.number, rest[0].幅ごと);
    const actual = rest.map((x) => `${nameOf(x)}: ${describe(x)}`).join('。');
    return { ...mark({ 実際の表示: actual }), message: { text: actual } };
  });
  let number = Math.max(0, ...results.map((r) => r.properties.number));
  for (const c of 新規.map((i) => now[i])) {
    const r = resultOf(number += 1, c, null);
    photos.set(number, c.幅ごと);
    out.push({ ...r, baselineState: 'new', properties: { ...r.properties, 状態: '新しく出た', 測れなかった: false, 前のpx: null } });
  }
  return { results: out, photos, notes: now.filter((c) => c.種類 === '参考') };
}

// 調べ直しの結果を渡されたときも、最初の一覧と同じ置き場の、次の番号のフォルダに書く
export function nextRound(list) {
  const from = path.dirname(list.file);
  const reports = path.basename(path.dirname(from)) === `${list.props.画面の名前}.整列の調べ直し` ? path.dirname(path.dirname(from)) : from;
  const dir = path.join(reports, `${list.props.画面の名前}.整列の調べ直し`);
  const done = fs.existsSync(dir) ? fs.readdirSync(dir).map(Number).filter(Number.isInteger) : [];
  const round = Math.max(0, ...done) + 1;
  return { round, dir: path.join(dir, String(round)) };
}

// 止まるかと文は、決まり まとめ.sql/止まる条件.sql が決める
function stopWhen(事実) {
  const { 止まる, 終了 } = stopOf(事実);
  if (止まる) throw new TempError(止まる.理由, 止まる.次, 止まる.終了);
  return 終了;
}

export async function recheck({ file, tmp, lines = [], head = 'R', open, outside = false }) {
  const list = readList(path.resolve(file));
  const { props } = list;
  const results = structuredClone(list.results);
  for (const { 番号, 案 } of lines) {
    const r = results.find((x) => x.properties.number === 番号);
    stopWhen({ 場面: '選んだ線', 指摘あり: Boolean(r), 案あり: Boolean(r && r.properties.候補[案 - 1]), 番号: `${番号}`, 案: `${案}` });
    r.properties.選んだ案 = 案;
  }
  const scope = { 作業フォルダ: list.project, e2eのフォルダ: list.e2e, 画面の一覧: [{ id: 'S1', パス: props.画面のパス, 名前: props.画面の名前 }], 利用者の一覧: [props.利用者] };
  const saved = savedLines(props, results);
  const measured = await measureAll({ scope, form: { 画面: [{ id: 'S1', ...props.記入 }] }, bare: props.属性がない操作, tmp, lines: saved, head, ...(open ? { open } : {}) });
  stopWhen({ 場面: '拒み', 拒んだ: measured.denied ? `${measured.denied}` : null, 外: Boolean(outside) });
  const [screen] = measured.画面;
  stopWhen({ 場面: '画面', 開けた: Boolean(screen.開けた), パス: `${props.画面のパス}`, 理由: `${screen.理由}` });
  const got = compare(results, props, screen);
  const { round, dir } = nextRound(list);
  const jsonFile = path.join(dir, '調べ直しの結果.json');
  const fresh = flatLines(screen.測った状態);
  const lineKey = (l) => [l.幅, l.開いた部品, l.容器, l.組].join('\n');
  const keys = new Set(fresh.map(lineKey));
  const next = listOf(got.results, {
    ...props, ...placesFrom(jsonFile, { project: list.project, e2e: list.e2e, design: list.design }), 回: round,
    // 今回見つからなかった容器の線も残し、次の調べ直しで同じ線を使えるようにする
    線: [...fresh, ...saved.filter((l) => !keys.has(lineKey(l)))],
    対象外: [...props.対象外, ...got.notes.filter((c) => !props.対象外.some((x) => x.指紋 === c.指紋)).map((c) => ({ 指紋: c.指紋, 理由: '2px 未満の参考' }))],
    参考: got.notes.map((c) => ({ 呼び名: nameOf(c), 実際の表示: describe(c) })),
    確かめていない: unseenOf(screen).map((x) => x.内容),
  });
  const text = `${JSON.stringify(next, null, 2)}\n`;
  const photos = new Map([...got.photos].map(([n, widths]) => [n, readPhotos(path.join(tmp, '写真'), widths)]));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(jsonFile, text);
  receive('整列の指摘の一覧', jsonFile, 'スキルを入れ直してから、もう一度依頼する', 1);
  const htmlFile = path.join(dir, '調べ直しの結果.html');
  const html = renderReport({ list: next, version: sha256(text), listPlace: path.relative(list.project, jsonFile).split(path.sep).join('/'), photos, skipped: readSkipped(list.project, props.画面のパス) });
  fs.writeFileSync(htmlFile, html);
  return { 前の一覧: list.file, 一覧: jsonFile, レポート: htmlFile, 一覧のハッシュ: sha256(text), レポートのハッシュ: sha256(html) };
}

// 直しの結果から、直したファイルがある一覧だけを、選んだ線と一緒に選ぶ
export function fixedLists(tmp) {
  const { 依頼 } = receive('直しの依頼', path.join(tmp, '直しの依頼.json'));
  return 依頼.flatMap(({ 番号, 一覧 }) => {
    const got = receive('直しの結果', path.join(tmp, `直しの結果-${番号}.json`), 'fixing-ui-alignment の結果の行が出たかを確かめてから、もう一度依頼する');
    return got.直したファイルがある ? [{ file: 一覧, lines: got.選んだ線 }] : [];
  });
}

export async function recheckAll({ tmp, targets, outside = false, open }) {
  const file = path.join(tmp, '調べ直しの記録.json');
  // サンドボックスの外で流し直すときに、先に書き終えた一覧を、もう 1 回調べ直さないようにするため
  const done = fs.existsSync(file) ? receive('調べ直しの記録', file).画面 : [];
  for (const [i, t] of targets.entries()) {
    if (done.some((x) => x.前の一覧 === path.resolve(t.file))) continue;
    done.push(await recheck({ ...t, tmp, head: `R${i + 1}`, outside, ...(open ? { open } : {}) }));
    send('調べ直しの記録', file, { 画面: done });
  }
  return done;
}

async function main() {
  const a = parseArgs(process.argv.slice(2), 'node scripts/recheck.mjs --tmp "<一時フォルダ>" [--fixed yes] [--outside yes]', ['tmp', 'fixed', 'outside']);
  const scope = receive('調べる範囲', path.join(a.tmp, '調べる範囲.json'));
  const fixed = a.fixed[0] === 'yes';
  stopWhen({ 場面: '前の一覧', 直した: fixed, 一覧あり: Boolean(scope.前の一覧のパス) });
  const targets = fixed ? fixedLists(a.tmp) : [{ file: scope.前の一覧のパス, lines: scope.選んだ線 }];
  const end = stopWhen({ 場面: '直し', 数: targets.length });
  if (end !== null) return end;
  await recheckAll({ tmp: a.tmp, targets, outside: a.outside[0] === 'yes' });
  return 0;
}

if (直接か(import.meta.url)) runMain(main);
