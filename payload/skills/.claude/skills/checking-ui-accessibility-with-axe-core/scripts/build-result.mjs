#!/usr/bin/env node
// 目的: raw.json(axe-core の生の結果)を、SARIF 形の検査結果 JSON に整形し、違反と要確認の 1 件ごとに、番号(V001、R001)と識別(axeItem/v1)と指摘の識別コード(fileQuote/v1)と達成基準を付けて result.json に書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/raw.json、references/検査の入力.schema.json、references/axe-core の生の結果.schema.json、references/アクセシビリティの検査結果.schema.json
// 書くもの: <一時フォルダ>/result.json
// 終了コード: 0 は result.json を書いた。2 は呼び出しの誤りか、JSON を読めないか、形に合わない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileQuote } from '../../共通/scripts/fingerprint.mjs';
import { parseTmpArgs, receive, runMain, send } from './decide-inputs.mjs';
import { SARIFの形 } from '../../共通/scripts/shared/SARIFの形.mjs';
import { SARIFの版 } from '../../共通/scripts/shared/決まった値.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const IMPACT_ORDER = ['critical', 'serious', 'moderate', 'minor'];
const rank = (i) => (IMPACT_ORDER.includes(i) ? IMPACT_ORDER.indexOf(i) : IMPACT_ORDER.length);

export function successCriteria(tags) {
  const out = [];
  for (const t of tags) {
    // axe-core は、達成基準の番号 4.1.2 を、タグ wcag412 の形で持つので、人が WCAG の文書を引ける番号に戻す。wcag2a のように英字を含むタグは、版と等級なので除く
    const m = /^wcag([1-4])([0-9])([0-9]+)$/.exec(t);
    if (m) out.push(`${m[1]}.${m[2]}.${m[3]}`);
  }
  return out;
}

export function fingerprintFile(url) {
  // http(s) の画面は、ポートが実行ごとに変わっても同じ指紋になるよう、パスと問い合わせだけを指紋の「ファイル」にする。file:// はそのまま使う
  if (/^https?:\/\//.test(url)) {
    const u = new URL(url);
    return u.pathname + u.search;
  }
  return url;
}

// 要素の対象(iframe と shadow DOM をまたぐと配列の配列)を、' >> ' でつないだ 1 つの文字列にする
export function targetText(target) {
  return target.map((t) => (Array.isArray(t) ? t.join(' >> ') : t)).join(' >> ');
}

// SARIF 2.1.0 は、kind が fail でない結果の level を none と決めている
const level = (kind, impact) => (kind === 'review' ? 'none' : impact === 'critical' || impact === 'serious' ? 'error' : 'warning');

// 指紋は規則の id を入れない決まりなので、同じ要素を 2 つの規則が指すと同じ値になる。1 件だけを指せるように、規則の id と画面の URL も入れた値を別に作る
export function itemId(url, ruleId, target, html) {
  return `axeItem/v1:${crypto.createHash('sha256').update([url, ruleId, target, html].join('\n')).digest('hex').slice(0, 32)}`;
}

export function build(inputs, raw) {
  const rules = new Map();
  const items = [];
  raw.screens.forEach((screen, screenIndex) => {
    if (!screen.opened) return;
    for (const [kind, list] of [['fail', screen.violations], ['review', screen.incomplete]]) {
      for (const rule of list) {
        if (!rules.has(rule.id)) {
          rules.set(rule.id, {
            id: rule.id,
            shortDescription: { text: rule.help },
            fullDescription: { text: rule.description },
            helpUri: rule.helpUrl,
            properties: { tags: rule.tags },
          });
        }
        for (const node of rule.nodes) {
          items.push({ kind, rule, node, screen, screenIndex });
        }
      }
    }
  });
  // 並びは、画面の順、重さ、規則の id、対象の順にして、同じ入力から同じ番号を作る
  items.sort((a, b) => a.screenIndex - b.screenIndex
    || rank(a.node.impact) - rank(b.node.impact)
    || a.rule.id.localeCompare(b.rule.id)
    || targetText(a.node.target).localeCompare(targetText(b.node.target)));
  const counters = { fail: 0, review: 0 };
  const results = ['fail', 'review'].flatMap((kind) => items.filter((x) => x.kind === kind).map((x) => {
    counters[kind] += 1;
    const target = targetText(x.node.target);
    return {
      ruleId: x.rule.id,
      kind,
      level: level(kind, x.node.impact),
      // 規則の短い説明は rules の側だけが持つので、ここには、その要素についての文を入れる
      message: { text: x.node.failureSummary ?? `規則 ${x.rule.id} に当たる要素` },
      locations: [{
        physicalLocation: { artifactLocation: { uri: x.screen.url } },
        logicalLocations: [{ fullyQualifiedName: target, kind: 'element' }],
      }],
      partialFingerprints: { 'fileQuote/v1': fileQuote(fingerprintFile(x.screen.url), `${target} ${x.node.html}`) },
      properties: {
        識別: itemId(x.screen.url, x.rule.id, target, x.node.html),
        number: `${kind === 'fail' ? 'V' : 'R'}${String(counters[kind]).padStart(3, '0')}`,
        画面: x.screen.id,
        impact: x.node.impact,
        達成基準: successCriteria(x.rule.tags),
        html: x.node.html,
      },
    };
  }));
  const screens = raw.screens.map((s) => ({
    id: s.id,
    url: s.url,
    開けた: s.opened,
    理由: s.reason,
    ページの題名: s.title,
    最終のURL: s.finalUrl,
    実行した規則の数: s.ranRules,
    違反の数: results.filter((r) => r.kind === 'fail' && r.properties.画面 === s.id).length,
    要確認の数: results.filter((r) => r.kind === 'review' && r.properties.画面 === s.id).length,
  }));
  // 規則の並びが、違反の見つかった順で変わらないように、id の順に並べる
  const sortedRules = [...rules.values()].sort((a, b) => a.id.localeCompare(b.id));
  return {
    $schema: SARIFの形,
    version: SARIFの版,
    runs: [{
      tool: { driver: { name: 'axe-core', version: raw.axeVersion, rules: sortedRules } },
      results,
      properties: {
        検査したタグ: inputs.検査したタグ,
        画面: screens,
        件数: { 違反: counters.fail, 要確認: counters.review, 開けなかった画面: screens.filter((s) => !s.開けた).length },
      },
    }],
  };
}

function main() {
  const { tmp } = parseTmpArgs(process.argv.slice(2), 'node scripts/build-result.mjs --tmp "<一時フォルダ>"');
  const { inputs, raw } = receive([{ 名: 'inputs', 形: '検査の入力', 道: path.join(tmp, 'inputs.json') }, { 名: 'raw', 形: 'axe-core の生の結果', 道: path.join(tmp, 'raw.json') }]);
  send('アクセシビリティの検査結果', path.join(tmp, 'result.json'), build(inputs, raw));
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) runMain(main);
