#!/usr/bin/env node
// 目的: 実行者が一時フォルダに書いた記録の下書きが、見出し(工程を渡したときは「<工程>の記録」、渡さないときは「E2E テストを実行する仕組みの記録」)と記録の雛形の 4 つの節を持つかを確かめ、記録のパス(工程を渡したときは <e2e のフォルダ>/cases/<工程>/記録.md、渡さないときは <e2e のフォルダ>/info/記録.md)の今の中身と比べて、中身が違うかないときだけ書く
// 引数: "<記録の下書きのパス>" "<e2e のフォルダ>" [<工程>]
// 読むもの: <記録の下書きのパス>、記録のパスの今の中身
// 書くもの: 記録のパス(中身が同じときは書かない)。標準出力に「同じ: <記録のパス>」「違う: <記録のパス>」「ない: <記録のパス>」の 1 行
// 終了コード: 0 は書いたか、中身が同じで書かなかった。1 は下書きが見出しか 4 つの節を持たない(直す箇所を標準エラーに出す)。2 は呼び出しの誤りか、読めないか書けない(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';

const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const [draft, e2e, proc, ...extra] = process.argv.slice(2);
if (!draft || !e2e || proc === '' || extra.length > 0) abort('write-record.mjs の引数が足りないか多い', '"<記録の下書きのパス>" "<e2e のフォルダ>" [<工程>] を渡して、もう一度実行する。');
let text;
try {
  text = fs.readFileSync(draft, 'utf8');
} catch {
  abort(`${draft} を読めない`, '記録の下書きを一時フォルダに書いてから、もう一度実行する。');
}
const lines = text.split(/\r?\n/);
const missing = [proc === undefined ? '# E2E テストを実行する仕組みの記録' : `# ${proc}の記録`, '## 手順ごとの時刻', '## 実行したコマンド', '## 判定', '## 手順書で進められなかった点'].filter((h) => !lines.some((l) => l.trim() === h));
if (missing.length > 0) {
  for (const h of missing) console.error(`記録の下書きに見出し「${h}」がない。references/記録と準備の検査.md の章「記録の雛形」の形で書き直す。`);
  process.exit(1);
}
const target = proc === undefined ? path.join(e2e, 'info', '記録.md') : path.join(e2e, 'cases', proc, '記録.md');
let state = 'ない';
if (fs.existsSync(target)) {
  try {
    state = fs.readFileSync(target, 'utf8') === text ? '同じ' : '違う';
  } catch {
    abort(`${target} を読めない`, `${target} の読み取りの権限を確かめてから、もう一度依頼する。`);
  }
}
if (state !== '同じ') {
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  } catch {
    abort(`${target} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`);
  }
}
console.log(`${state}: ${target}`);
process.exit(0);
