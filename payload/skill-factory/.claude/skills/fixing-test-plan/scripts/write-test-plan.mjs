#!/usr/bin/env node
// 目的: 直しの案を読んだテスト計画書の全文に写した新しい中身(直すケースの行の「期待する結果」と「前提の状況」の置き換えと、章「前提の状況として置くファイルとコマンド」に追加する行。ほかの行と章「シナリオテストの表」は写したまま)を作り、今のテスト計画書と中身が違うときだけ、書く中身を一時フォルダに作って、書くパスと一時フォルダの中のパスの組の一覧と、上書きするパスの一覧を出す(テスト計画書には書かない。書くのは step 4-1 の実行者)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだ判定の記録.json、読んだテスト計画書.md、直しの案.json、今のテスト計画書。読んだ判定の記録.schema.json、書く一覧.schema.json。形の確かめのための references/ の、直しの案.schema.json、直しの案.つながり.json と、つながりの一覧が指す 読んだ判定の記録.json、種別の表.json、期待の根拠のファイルと、load-ajv.mjs が読む Ajv 一式
// 書くもの: <一時フォルダのパス>/書く中身/テスト計画書.md(中身が違うときだけ)、<一時フォルダのパス>/書く一覧.json。標準出力に JSON {"書き換えの有無": "書く" か "変更なし", "書く一覧": [{"書くパス", "一時フォルダの中のパス"}], "上書き": [<パス>], "変更なし": [<パス>]}(パスは絶対パス)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は使わない(書く先のテスト計画書は必ずあるので、3 か 4 で終わる)。3 は中身が同じで、書く中身を作らなかった(書く一覧と上書きは 0 件)。4 は今のテスト計画書と中身が違い、書く中身を作った(上書きの確認が要る。書く一覧と上書きは 1 件)。1 は中止(読んだテスト計画書の写しを読めない、読む JSON が形かつながりに合わない、直しの案を写せない、今のテスト計画書を読めないか、step 2-5 で読んだあとに変わった、一時フォルダに書けない)。2 は引数の誤りか、形の確かめを実行できない(Ajv 一式がない)
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, readOriginal, writeJson, applyFixes } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('node scripts/write-test-plan.mjs "<一時フォルダのパス>"');
const record = readJson(tmp, FILES.record);
const original = readOriginal(tmp);
const r = applyFixes(original, readJson(tmp, FILES.fix));
if (r.error) stop(`直しの案を、読んだテスト計画書に写せない(${r.error})。`, '直しの案とテスト計画書を確かめてから、step 3-1 からもう一度実行する。');
const target = record['テスト計画書の絶対パス'];
// step 2-5 のあとにほかの人が変えた中身を、古い写しで消さないように、今の中身を読み直して比べる
let now;
try { now = fs.readFileSync(target, 'utf8'); } catch { stop(`${record['テスト計画書のパス']} を読めない。`, 'テスト計画書のパスを確かめてから、もう一度実行する。'); }
if (now !== original) stop(`${record['テスト計画書のパス']} の中身が、step 2-5 で読んだあとに変わった。`, 'ほかの作業がテスト計画書を書き終えたかを確かめてから、もう一度実行する。');
// 新しい中身が今のテスト計画書と一字一句同じときは、書く中身を作らない
const same = r.text === original;
const result = { 書き換えの有無: same ? '変更なし' : '書く', 書く一覧: [], 上書き: same ? [] : [target], 変更なし: same ? [target] : [] };
try {
  if (!same) {
    // テスト計画書は、ファイルを書くツールに掛かる hook を通すため、実行者が step 4-1 で書く。スクリプトは一時フォルダに書く中身を作るだけにする
    const staged = path.resolve(tmp, '書く中身', 'テスト計画書.md');
    fs.mkdirSync(path.dirname(staged), { recursive: true });
    fs.writeFileSync(staged, r.text);
    result.書く一覧.push({ 書くパス: target, 一時フォルダの中のパス: staged });
  }
  writeJson(tmp, FILES.list, result);
} catch {
  stop(`${tmp} に書く中身を作れない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
process.stdout.write(JSON.stringify(result) + '\n');
process.exit(same ? 3 : 4);
