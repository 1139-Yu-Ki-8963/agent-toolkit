#!/usr/bin/env node
// 目的: 直しの案を読んだテスト計画書の全文に写した新しい中身(直すケースの行の「期待する結果」と「前提の状況」の置き換えと、章「前提の状況として置くファイルとコマンド」に追加する行。ほかの行と章「シナリオテストの表」は写したまま)を作り、読んだテスト計画書と中身が違うときだけ、書く中身を一時フォルダに作って、書くパスと一時フォルダの中のパスの組の一覧を出す(テスト計画書には書かない。書くのは step 4-2 の実行者)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだ判定の記録.json、読んだテスト計画書.md、直しの案.json
// 書くもの: <一時フォルダのパス>/書く中身/テスト計画書.md(中身が違うときだけ)、<一時フォルダのパス>/書く一覧.json。標準出力に JSON {"書き換えの有無": "書く" か "変更なし", "書く一覧": [{"書くパス", "一時フォルダの中のパス"}], "変更なし": [<パス>]}(パスは絶対パス)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く中身を作った(書く一覧は 1 件)。3 は中身が同じで、書く中身を作らなかった(書く一覧は 0 件)。1 は中止(直しの案を写せない、一時フォルダに書けない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, applyFixes } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('引数が足りない。node scripts/write-test-plan.mjs "<一時フォルダのパス>" の形で実行してください。');
const record = readJson(tmp, FILES.record);
const original = fs.readFileSync(path.join(tmp, FILES.original), 'utf8');
const r = applyFixes(original, readJson(tmp, FILES.fix));
if (r.error) stop(`直しの案を、読んだテスト計画書に写せない(${r.error})。`, '直しの案とテスト計画書を確かめてから、step 3-1 からもう一度実行する。');
const target = record['テスト計画書の絶対パス'];
// 新しい中身が読んだテスト計画書と一字一句同じときは、書く中身を作らない
const same = r.text === original;
const result = { 書き換えの有無: same ? '変更なし' : '書く', 書く一覧: [], 変更なし: same ? [target] : [] };
try {
  if (!same) {
    // テスト計画書は、ファイルを書くツールに掛かる hook を通すため、実行者が step 4-2 で書く。スクリプトは一時フォルダに書く中身を作るだけにする
    const staged = path.resolve(tmp, '書く中身', 'テスト計画書.md');
    fs.mkdirSync(path.dirname(staged), { recursive: true });
    fs.writeFileSync(staged, r.text);
    result.書く一覧.push({ 書くパス: target, 一時フォルダの中のパス: staged });
  }
  fs.writeFileSync(path.join(tmp, '書く一覧.json'), JSON.stringify(result, null, 2) + '\n');
} catch {
  stop(`${tmp} に書く中身を作れない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
process.stdout.write(JSON.stringify(result) + '\n');
process.exit(same ? 3 : 0);
