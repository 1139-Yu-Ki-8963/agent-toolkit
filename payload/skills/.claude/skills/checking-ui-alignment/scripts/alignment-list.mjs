#!/usr/bin/env node
// 目的: 整列の指摘の一覧(SARIF 2.1.0)を組み立て、読む部品。候補の数字から、呼び名、実際の表示、重さの文を作る。あわせて、スクリプトの引数を読み、一時フォルダの JSON を受け渡し(合否は 決まり/まとめ.sql/整列の受け渡し.sql が決める)、止まるときの 2 行を出す
// 引数: なし(import して readList、listOf、resultOf、describe、nameOf、weightOf、labelOf を使う。default の関数は、書き出す.mjs の --事実 が 決まり/まとめ.sql/settle-judgement.sql に渡す、指示文の候補ごとの塊を返す)
// 読むもの: 引数で渡した整列の指摘の一覧か調べ直しの結果、受け渡す JSON、決まり/まとめ.sql/整列の受け渡し.sql が読む references/ の形のファイル
// 書くもの: send が、引数で渡したパスの JSON
// 終了コード: なし(import して使う部品)
import スキル from '../../共通/scripts/スキル.js';
import { fileURLToPath } from 'node:url';
import { build } from '../../共通/scripts/shared/HTMLを作る.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { THRESHOLDS, stopOf } from './measure-screens.mjs';
import { SARIFの形 } from '../../共通/scripts/shared/SARIFの形.mjs';
import { SARIFの版 } from '../../共通/scripts/shared/決まった値.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す';
const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// message は止まった理由、next はユーザーが次にすること、code は終了コード
export class TempError extends Error {
  constructor(reason, next = RETRY, code = 2) { super(reason); this.next = next; this.code = code; }
}

// 決まりの .sql に値を渡し(字と null のほかは JSON の字にする)、問題があれば止まり、なければ「出す物」を返す
export function judged(rules, values) {
  const inputs = Object.fromEntries(Object.entries(values).map(([k, x]) => [k, { 値: x === null || typeof x === 'string' ? x : JSON.stringify(x) }]));
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(SKILL, 'scripts', rules), inputs });
  if (p) throw new TempError(p.理由, p.直し方, p.終了);
  return 出す物;
}

// JSON を受け取る。読めるか、形に合うかと、止まるときの文は、決まり/まとめ.sql/整列の受け渡し.sql が決める
export const receive = (形, 道, 次, 一覧 = 0) => judged('決まり/まとめ.sql/整列の受け渡し.sql', { スキルのフォルダ: SKILL, 件: [{ 形, 道, 次, 一覧 }] })[0];

export function send(形, 道, data) {
  fs.mkdirSync(path.dirname(道), { recursive: true });
  fs.writeFileSync(道, `${JSON.stringify(data, null, 2)}\n`);
  receive(形, 道);
}

// names は受け取る引数の名前。値はどれも配列で返す(同じ引数を 2 回以上渡せるようにするため)
export function parseArgs(argv, usage, names) {
  const out = Object.fromEntries(names.map((n) => [n, []]));
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].replace(/^--/, '');
    if (!names.includes(name) || !argv[i].startsWith('--') || argv[i + 1] === undefined) throw new TempError(`引数「${argv[i]}」が、使い方(${usage})に合わない`);
    out[name].push(argv[i + 1]);
  }
  if (out.tmp.length !== 1) throw new TempError(`引数 --tmp が 1 つでない(使い方: ${usage})`);
  return { ...out, tmp: path.resolve(out.tmp[0]) };
}

// 中止の表示は「理由」と「ユーザーが次にすること」を 1 行ずつ写すので、改行を空白にして 1 行に収める
export async function runMain(main) {
  try { process.exitCode = (await main()) ?? 0; } catch (e) {
    const [reason, next, code] = e instanceof TempError ? [e.message, e.next, e.code] : [`想定していない失敗が起きた(${e.message})`, '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する', 2];
    console.error(止まる文(...[reason, next].map((s) => String(s).replace(/\s*\r?\n\s*/g, ' '))));
    process.exitCode = code;
  }
}

export const PRINT = 'uiAlignment/v1';
const AGAIN = 'checking-ui-alignment が書いた、名前が .整列の指摘の一覧.json か 調べ直しの結果.json で終わる一覧のパスを渡して、もう一度依頼する';
const posix = (p) => p.split(path.sep).join('/') || '.';

// 文字を持たない項目(アイコン)は、タグとクラスで呼ぶ
export const labelOf = (x) => (x.文字 ? `「${x.文字}」` : `${x.タグ}${x.クラス[0] ? `.${x.クラス[0]}` : ''}`);
export const nameOf = (c) => (c.項目 ? `${labelOf(c.項目)}の${c.幅ごと[0].位置}(${c.組})` : `${labelOf(c.容器)}の${c.組}をそろえる線`);
export const weightOf = (c, split = false) => (split || c.種類 === '決めてほしい線' ? '決める' : Math.abs(c.px) >= THRESHOLDS.見て分かる ? '見て分かる' : '気になる');

// px は、容器の端から線までの距離との差なので、右端と下端では、増えると内側(左、上)に動く
const DIRECTION = { 左端: ['右', '左'], 左右の中心: ['右', '左'], 右端: ['左', '右'], 上端: ['下', '上'], 上下の中心: ['下', '上'], 下端: ['上', '下'] };
export function describe(c) {
  return c.幅ごと.map((w) => (w.線 === null
    ? `幅 ${w.幅}px で、${w.位置}がそろう線が 1 本に決まらない(${w.候補の線.map((l) => `${l.px}px に ${l.項目の数} 件`).join('、')})`
    : `幅 ${w.幅}px で、${w.位置}が線から${DIRECTION[w.位置][w.px > 0 ? 0 : 1]}へ ${Math.abs(w.px)}px ずれている(線は容器の${w.位置.includes('中心') ? '中心' : '端'}から ${w.線}px、今は ${w.今の位置}px。根拠: ${w.根拠}${w.合う数 === null ? '' : `、${w.項目の数} 件のうち ${w.合う数} 件`})`)).join('。');
}

// 線の案は、幅ごとの候補の線を、同じ順の番号で組にする
export function plansOf(c) {
  if (c.種類 !== '決めてほしい線') return [];
  const n = Math.max(...c.幅ごと.map((w) => w.候補の線.length));
  return Array.from({ length: n }, (_, i) => c.幅ごと.filter((w) => w.候補の線[i]).map((w) => `幅 ${w.幅}px は${w.位置} ${w.候補の線[i].px}px`).join('、'));
}

// 判定者の指示文の、候補ごとの塊。写真のパスは、候補の一覧があるフォルダの 写真/ から作る。一覧がないか壊れているときは空にする(中止は決まりが形の確かめで出す)
// 形の確かめは先頭の BOM を除いて読むので、BOM を持つ一覧は、候補を 0 件とせずに、ここで「読めない」の中止にする
export default function promptRows(values, cwd, paths) {
  let text = '';
  try {
    const tmp = path.dirname(path.resolve(cwd, paths.候補));
    text = fs.readFileSync(path.resolve(cwd, paths.候補), 'utf8');
    return { 塊: JSON.parse(text).候補.map((c) => ({ 番号: c.番号, 文: [
      `- 番号 ${c.番号}: ${nameOf(c)}`,
      `  - 画面: ${c.画面のパス}${c.開いた部品 ? `(「${c.開いた部品}」を開いた状態)` : ''}`,
      `  - 容器: ${labelOf(c.容器)}(${c.容器.セレクタ})`,
      `  - 測った値: ${describe(c)}`,
      ...(plansOf(c).length > 0 ? [`  - 線の案: ${plansOf(c).map((p, i) => `案 ${i + 1} ${p}`).join('。')}`] : []),
      `  - 写真: ${c.幅ごと.filter((w) => w.写真).map((w) => `幅 ${w.幅}px ${path.join(tmp, '写真', w.写真)}`).join('、') || 'なし'}`,
    ].join('\n') })) };
  } catch (e) {
    // 止めるか、候補を 0 件として通すかは、決まり まとめ.sql/止まる条件.sql が決める
    const { 止まる } = stopOf({ 場面: '候補の一覧', 道: String(paths.候補), 誤り: e.message.replace(/\s*\n\s*/g, ' '), 次: RETRY, BOM: text.startsWith('\uFEFF') });
    if (止まる) throw Object.assign(e, { 案内: [止まる.理由, 止まる.次, 止まる.終了] });
    return { 塊: [] };
  }
}

// place は 直す場所の記入の 1 件か null(調べ直しで新しく出たずれ)
export function resultOf(number, c, place, { split = false } = {}) {
  const undecided = c.種類 === '決めてほしい線';
  const actual = describe(c);
  const logical = [{ fullyQualifiedName: (c.項目 ?? c.容器).セレクタ }];
  return {
    ruleId: undecided ? '決めてほしい線' : 'ずれ',
    level: weightOf(c, split) === '見て分かる' ? 'warning' : 'note',
    kind: undecided || split ? 'review' : 'fail',
    message: { text: `${nameOf(c)}: ${actual}` },
    locations: [{ ...(place?.場所 ? { physicalLocation: { artifactLocation: { uri: posix(place.場所.ファイル) }, region: { startLine: place.場所.行, snippet: { text: place.場所.引用 } } } } : {}), logicalLocations: logical }],
    partialFingerprints: { [PRINT]: c.指紋 },
    properties: {
      number, 呼び名: nameOf(c), 重さ: weightOf(c, split), 要素: logical[0].fullyQualifiedName, 実際の表示: actual,
      直し方: place?.直し方 ?? '直すときに、ずれを生んでいる余白か位置の指定を探して決める', 候補: plansOf(c), 勧め: undecided ? 1 : 0,
      after_look: place?.直したあとの見た目 ?? '項目が基準の線に乗る', decision_needed: undecided, 直せない理由: place?.決まらない理由 ?? null,
      開いた部品: c.開いた部品, 容器: c.容器, 組: c.組, 項目: c.項目, px: c.px, 幅ごと: c.幅ごと.map(({ 写真: _, ...w }) => w), 選んだ案: null,
    },
  };
}

export function listOf(results, properties) {
  return {
    $schema: SARIFの形,
    version: SARIFの版,
    runs: [{
      tool: { driver: { name: 'checking-ui-alignment', informationUri: 'https://github.com/pritamux/gridlines', rules: [{ id: 'ずれ', shortDescription: { text: `基準の線から ${THRESHOLDS.ずれ}px 以上離れた項目` } }, { id: '決めてほしい線', shortDescription: { text: 'そろえる線が 1 本に決まらない組' } }] } },
      results, properties,
    }],
  };
}

// 一覧は、自分の置き場からの相対の場所で、プロジェクトと e2e/ を指す(別の PC に写しても読めるようにするため)
export function placesFrom(file, { project, e2e, design }) {
  const from = path.dirname(file);
  return { プロジェクトの場所: posix(path.relative(from, project)), e2eの場所: posix(path.relative(from, e2e)), DESIGNの場所: design ? posix(path.relative(from, design)) : null };
}

export function readList(file) {
  const data = receive('整列の指摘の一覧', file, AGAIN, 1);
  const { results, properties: props } = data.runs[0];
  const at = (rel) => path.resolve(path.dirname(file), rel);
  return { file, data, results, props, project: at(props.プロジェクトの場所), e2e: at(props.e2eの場所), design: props.DESIGNの場所 ? at(props.DESIGNの場所) : null };
}

// ここから下は、整列のレポート(assets/整列のレポート.json)に渡す値
export const stateOf = (p) => (p.測れなかった ? `${p.状態}。今回は測れなかった` : p.状態);

// 番号ごとの写真を、HTML に埋め込む形で返す。widths は { 幅, 写真 } の一覧
export const readPhotos = (dir, widths) => widths.filter((w) => w.写真 && fs.existsSync(path.join(dir, w.写真))).map((w) => ({ 幅: w.幅, data: fs.readFileSync(path.join(dir, w.写真)).toString('base64') }));


export function countsOf(results, notes) {
  return { ずれ: results.filter((r) => r.ruleId === 'ずれ').length, 決めてほしい線: results.filter((r) => r.ruleId === '決めてほしい線').length, 参考: notes.length };
}

// photos は 番号 → 写真の一覧、skipped は 指紋 → 直さない理由
export const renderReport = ({ photos = new Map(), skipped = new Map(), stale = [], ...rest }) => build(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', '整列のレポート.json'), { ...rest, photos: Object.fromEntries(photos), skipped: Object.fromEntries(skipped), stale });
