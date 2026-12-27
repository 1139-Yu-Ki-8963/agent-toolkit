#!/usr/bin/env node
// 目的: 直しの案、写真の確かめの結果、人が決める件から、直しの報告(成果物の表示)を作る。ずれが消えたかは決めず、選んだ線から DESIGN.md に入れる線の案と、調べ直しの頼み方を出す
// 引数: "<一時フォルダのパス>" --checks '<確かめのコマンドの結果の JSON の配列>'
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘.json、選んだ指摘の中身.json、人が決める件.json、写真の一覧.json と 写真の判定.json(あるとき)
// 書くもの: なし(標準出力に直しの報告の行)
// 終了コード: 0 は表示を出した。2 は引数か読む JSON の誤りか、想定していない誤り
import path from 'node:path';
import { join, showFixReport } from './fix-report.mjs';

// プロジェクトのフォルダの中のパスは、そのフォルダからの相対パスで出す
const short = (p, chosen) => { const r = path.relative(chosen.project, p); return !r || r.startsWith('..') || path.isAbsolute(r) ? p : r.split(path.sep).join('/'); };

showFixReport({
  script: 'show-fix-report.mjs',
  words: {
    none: '直したずれは 0 件です。',
    unchecked: 'ほかの所が変わっていないか',
    ok: '頼まれた項目が動き、ほかの所が前と同じ',
    reverted: '意図しない変化があったため、元に戻したずれ',
    broken: '意図しない変化がある',
    skipped: '直さないと決めたずれの一覧に入れたずれ',
    left: '前に直さないと決めたため、直していないずれ',
  },
  path: short,
  // 報告を毎回同じ並びにするため、番号の小さい順にする
  sortNumbers: true,
  readExtra: (read) => new Map(read('選んだ指摘の中身').map((x) => [x.number, x])),
  humanLine: (x) => `${x.number}. ${x.name}: ${x.problem}。理由: ${x.reason}。候補: ${x.candidates}`,
  tail: ({ chosen, fixes, numbers, extra, show }) => {
    const out = [];
    // 同じ組の線を次から DESIGN.md で決められるように、人が選んだ線だけを、決まりの文の形で出す
    const lines = numbers.map((n) => extra.get(n)).filter((x) => x?.line);
    if (lines.length) out.push('DESIGN.md に入れる線の案(DESIGN.md は書き換えていません):', ...lines.map((x) => `- 画面 ${chosen.screen} の ${x.container} の「${x.group}」は、${x.line.label} にそろえる(番号 ${x.number})`));
    // 呼び出し元の checking-ui-alignment が、調べ直しをするかと、比べる線を、次の 3 行で決める
    const picked = join(lines.map((x) => `${x.number} は案 ${x.line.plan}`));
    out.push(`直したファイル: ${join([...new Set(fixes.map((x) => x.file))])}`, `直した番号: ${join(numbers)}`, `選んだ線: ${picked}`);
    if (numbers.length) out.push('ずれが消えたかは、まだ確かめていません。調べ直すときは、次の文で頼んでください。', `${show(chosen.list)} のずれが、直ったかを調べ直して。${lines.length ? `選んだ線: ${picked}` : ''}`);
    return out;
  },
});
