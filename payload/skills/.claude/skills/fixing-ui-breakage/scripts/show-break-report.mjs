#!/usr/bin/env node
// 目的: 直しの案、写真の確かめの結果、人が決める件から、直しの報告(成果物の表示)を作る。崩れが消えたかは決めず、調べ直しの頼み方を出す
// 引数: "<一時フォルダのパス>" --checks '<確かめのコマンドの結果の JSON の配列>'
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘.json、人が決める件.json、写真の一覧.json と 写真の判定.json(あるとき)
// 書くもの: なし(標準出力に直しの報告の行)
// 終了コード: 0 は表示を出した。2 は引数か読む JSON の誤りか、想定していない誤り
import { join, showFixReport } from './fix-report.mjs';

showFixReport({
  script: 'show-break-report.mjs',
  words: {
    none: '直した指摘は 0 件です。',
    unchecked: 'ふだんの画面が変わっていないか',
    ok: 'ふだんの画面に、意図しない変化がない',
    reverted: 'ふだんの画面が崩れたため、元に戻した指摘',
    broken: '崩れている',
    skipped: '直さないと決めた崩れの一覧に入れた指摘',
    left: '前に直さないと決めたため、直していない指摘',
  },
  humanLine: (x) => `${x.number}. ${x.problem}。理由: ${x.reason}。候補: ${x.candidates}`,
  // 呼び出し元のチェックのスキルが、調べ直しをするかを、「直したファイル: 」の行で決める
  tail: ({ chosen, fixes }) => [
    `直したファイル: ${join([...new Set(fixes.map((x) => x.file))])}`,
    ...(fixes.length ? ['崩れが消えたかは、まだ確かめていません。調べ直すときは、次の文で頼んでください。', `${chosen.list} の崩れが、直ったかを調べ直して。`] : []),
  ],
});
