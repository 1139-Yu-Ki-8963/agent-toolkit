#!/usr/bin/env node
// 目的: step 9-2 と 9-4 で、書く下書きと受け渡しの見本の一覧の中身を、書く先の今の中身と比べ、違うファイルだけの中身を一時フォルダの中に作り、書く先と一時フォルダの中のパスの組の一覧を出す。書く先には書かない(書く先へは step 9-5 がファイルを書くツールで書く)。この実行で書いていない既にあるファイルを上書きするときは、--yes がなければ中身を作らずに、上書きするパスの一覧を出す
// 引数: "<一時フォルダのパス>" "<分割設計書のパス>" [--yes]
// 読むもの: <一時フォルダのパス>/書く下書き.json、<一時フォルダのパス>/受け渡しの見本の一覧.json、<一時フォルダのパス>/書いたファイルの一覧.json(あるときだけ)、書く先のファイル
// 書くもの: <一時フォルダのパス>/書く中身/ の下の、分割設計書のパスのフォルダからと同じ相対パスのファイル(作る前にフォルダを消して作り直す)、<一時フォルダのパス>/書く一覧.json(標準出力に、書く一覧と中身が同じだったパスの JSON か、上書きするパスの一覧を出す)
// 終了コード: 0 は書く一覧を出した(0 件を含む)。3 は上書きするファイルがあり、中身を作っていない。1 は読めないか書けないか、書く先が分割設計書のパスのフォルダの外。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
const yes = args.includes('--yes');
const [tmp, plan, ...extra] = args.filter((a) => a !== '--yes');
if (!tmp || !plan || extra.length > 0) stop(2, 'write-outputs.mjs の引数が、一時フォルダのパスと分割設計書のパスと、任意の --yes でない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');

const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return stop(1, `${p} を読めない。`, 'スキルをもう一度実行する。');
  }
};
const files = [{ パス: plan, 中身: readJson(path.join(tmp, '書く下書き.json'))['書く下書き'] }, ...readJson(path.join(tmp, '受け渡しの見本の一覧.json'))['受け渡しの見本の一覧']]
  .map((f) => ({ ...f, パス: path.resolve(f.パス) }));
const recordPath = path.join(tmp, '書いたファイルの一覧.json');
const record = fs.existsSync(recordPath) ? readJson(recordPath) : [];
const base = path.dirname(path.resolve(plan));

const toWrite = [];
const same = [];
const overwrite = [];
for (const f of files) {
  let now = null;
  if (fs.existsSync(f.パス)) {
    try {
      now = fs.readFileSync(f.パス, 'utf8');
    } catch {
      stop(1, `${f.パス} を読めない。`, 'そのファイルの権限を確かめてから、もう一度実行する。');
    }
  }
  if (now === f.中身) { same.push(f.パス); continue; }
  toWrite.push({ ...f, 既にある: now !== null });
  if (now !== null && !record.includes(f.パス)) overwrite.push(f.パス);
}
if (overwrite.length > 0 && !yes) {
  console.log(overwrite.join('\n'));
  process.exit(3);
}

// 一時フォルダの中のパスは、分割設計書のパスのフォルダからの相対パスにする。外を指すパスは、一時フォルダの外に出るので止める。
const contentDir = path.join(tmp, '書く中身');
const list = toWrite.map((f) => {
  const rel = path.relative(base, f.パス);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) stop(1, `${f.パス} が、分割設計書のパスのフォルダ ${base} の外にある。`, '受け渡しの見本の一覧のパスを、出力先のフォルダの下のパスに直してから、もう一度実行する。');
  return { 書く先: f.パス, 中身のパス: path.join(contentDir, rel), 既にある: f.既にある, 中身: f.中身 };
});
try {
  fs.rmSync(contentDir, { recursive: true, force: true });
  for (const f of list) {
    fs.mkdirSync(path.dirname(f.中身のパス), { recursive: true });
    fs.writeFileSync(f.中身のパス, f.中身);
  }
  const result = { 書く一覧: list.map(({ 中身, ...rest }) => rest), 変更なし: same };
  fs.writeFileSync(path.join(tmp, '書く一覧.json'), JSON.stringify(result));
  console.log(JSON.stringify(result));
} catch {
  stop(1, `${contentDir} に書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
