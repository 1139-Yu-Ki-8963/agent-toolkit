#!/usr/bin/env node
// 目的: 保存した生の結果の見本(scripts/tests/raw-sample/raw-sample.json)から、検査結果の JSON と HTML の見本を、ブラウザを使わずに作る
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/raw-sample/raw-sample.json、assets/検査結果の雛形.html、assets/skill-output.css、assets/skill-output-theme.js、references/axe-core の生の結果.schema.json、references/アクセシビリティの検査結果.schema.json
// 書くもの: <見本のフォルダ>/アクセシビリティの検査結果.json、<見本のフォルダ>/アクセシビリティの検査結果.html
// 終了コード: 0 は見本を書いた。2 は引数がないか、読めないファイルか、形に合わない JSON(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build-result.mjs';
import { RESULT_HTML, RESULT_JSON, TAGS } from './decide-inputs.mjs';
import { TempError, readChecked, runMain, writeChecked } from './temp-json.mjs';
import { readAssets, renderHtml } from './write-outputs.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 生の結果の見本は、重さが「致命的」と「重大」の違反だけを持つ。「中程度」と「軽微」の見え方も見本に出すために、1 件ずつ追加する
const EXTRA = [
  {
    id: 'meta-viewport',
    impact: 'moderate',
    help: 'ズーム機能やテキストのサイズ変更は無効にしてはなりません',
    description: '<meta name="viewport">がテキストのサイズ変更やズームを無効化しないことを確認してください',
    tags: [
      'cat.sensory-and-visual-cues',
      'wcag2aa',
      'wcag144',
      'EN-301-549',
      'EN-9.1.4.4',
      'ACT',
      'RGAAv4',
      'RGAA-10.4.2'
    ],
    nodes: [
      {
        target: [
          'meta[name="viewport"]'
        ],
        html: '<meta name="viewport" content="width=device-width, user-scalable=no">',
        impact: 'moderate',
        failureSummary: '次のいずれかを修正します:\n  <meta>タグのuser-scalable=noがモバイルデバイスでの拡大を無効にします'
      }
    ]
  },
  {
    id: 'server-side-image-map',
    impact: 'minor',
    help: 'サーバーサイドのイメージマップを使用してはなりません',
    description: 'サーバーサイドのイメージマップが使用されていないことを確認してください',
    tags: [
      'cat.text-alternatives',
      'wcag2a',
      'wcag211',
      'section508',
      'section508.22.f',
      'TTv5',
      'TT4.a',
      'EN-301-549',
      'EN-9.2.1.1',
      'RGAAv4',
      'RGAA-1.1.4'
    ],
    nodes: [
      {
        target: [
          '#map'
        ],
        html: '<img id="map" src="map.png" alt="店の地図" ismap>',
        impact: 'minor',
        failureSummary: '次のいずれかを修正します:\n  要素が存在します'
      }
    ]
  }
];

function main() {
  const out = process.argv[2];
  if (!out) throw new TempError('見本のフォルダの引数がない', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行する');
  const raw = readChecked('axe-core の生の結果', path.join(HERE, 'tests', 'raw-sample', 'raw-sample.json'), 'スキルを入れ直してから、もう一度実行する');
  const base = raw.screens[0].violations[0];
  raw.screens[0].violations.push(...EXTRA.map((v) => ({ ...v, helpUrl: base.helpUrl.replace(base.id, v.id) })));
  const result = build({ 検査したタグ: TAGS }, raw);
  fs.mkdirSync(out, { recursive: true });
  writeChecked('アクセシビリティの検査結果', path.join(out, RESULT_JSON), result);
  fs.writeFileSync(path.join(out, RESULT_HTML), renderHtml(result, readAssets()));
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main);
