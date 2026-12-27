#!/usr/bin/env node
// 目的: 整列の指摘の一覧(SARIF 2.1.0)を組み立て、読む部品。候補の数字から、呼び名、実際の表示、重さの文を作る
// 引数: なし(import して readList、listOf、resultOf、describe、nameOf、weightOf、labelOf を使う)
// 読むもの: 引数で渡した整列の指摘の一覧か調べ直しの結果、references/整列の指摘の一覧.schema.json
// 書くもの: なし
// 終了コード: なし(import して使う部品)
import fs from 'node:fs';
import path from 'node:path';
import { THRESHOLDS } from './find-lines.mjs';
import { TempError, checkForm } from './temp-json.mjs';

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
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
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
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new TempError(`一覧 ${file} を読めない(${e.message})`, AGAIN); }
  const lines = checkForm('整列の指摘の一覧', file);
  if (lines.length > 0) throw new TempError(`${file} が、整列の指摘の一覧の形に合わない(${lines.slice(0, 3).join('、')})`, AGAIN);
  const { results, properties: props } = data.runs[0];
  const at = (rel) => path.resolve(path.dirname(file), rel);
  return { file, data, results, props, project: at(props.プロジェクトの場所), e2e: at(props.e2eの場所), design: props.DESIGNの場所 ? at(props.DESIGNの場所) : null };
}
