// 目的: 画面のファイル(HTML、CSS、画面で動く JS)の本文を、DB でなく普通のファイルで持つための部品。DB の表 content は、置き場の中のパス(列 file)と、中身の SHA-256(列 hash)だけを持つ。
//   - sf_file_body(file, hash): ビュー content_body が呼ぶ関数。ファイルを読み、SHA-256 が hash と同じときだけ、中身を返す。ファイルがないときと、違うときは、投げる
//   - sf_sha256(body): 中身の SHA-256。本文の置き場を替える行を、トリガー content_no_update が確かめるときに使う
//   - moveScreens: 本文を持つ行のうち、画面のファイルの行を、パスだけの行にする
// 引数: なし(部品として読み込む)。ほかの部品を読み込まない(文の形.mjs が読み込むため)
// 読むもの: 渡された DB、置き場の 保存用/ と 旧/ のファイル
// 書くもの: 渡された DB の表 content(moveScreens だけ)
// 終了コード: なし
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const HOW = '直した中身を使うときは、作り直すコマンド(--作り直す)で取り込む。戻すときは、git の記録から戻す';
// home は置き場のフォルダ。省くと、DB のファイルがあるフォルダ。bad(Map)を渡すと、投げずに、パスと理由を bad に入れて、今のファイルの中身(ないときは空)を返す(確かめるコマンドが、残りの確かめを続けるため)
export function defineFileBody(db, home = null, bad = null) {
  const kept = new Map(); // 1 回確かめたファイルは、同じ接続の中では読み直さない(1 つの決まりが、同じ中身を何回も聞くため)
  db.function('sf_file_body', { deterministic: true }, (file, hash) => {
    if (file === null) return null; const key = `${hash} ${file}`; if (kept.has(key)) return kept.get(key);
    const at = home ?? (db.location() ? path.dirname(db.location()) : null); if (!at) throw new Error(`画面のファイル ${file} の置き場が分からない(メモリの DB)`);
    const full = path.join(at, file); const body = fs.existsSync(full) ? fs.readFileSync(full) : null;
    const why = body === null ? '画面のファイルがない' : sha(body) !== hash ? '画面のファイルの中身が、DB のハッシュと違う' : null;
    if (why && !bad) throw new Error(`${file}: ${why}。${HOW}`); if (why) bad.set(file, `${why}。${HOW}`);
    kept.set(key, body ?? Buffer.alloc(0)); return kept.get(key);
  });
  db.function('sf_sha256', { deterministic: true }, (body) => (body === null ? null : sha(Buffer.from(body))));
}
// 画面のファイルの本文を DB から外し、パスを今のファイルに合わせる。書き出したファイルを入れ替えたあと、コミットの前に呼ぶ(ファイルが、もう置き場にあること)。関数を登録し直すのは、入れ替える前に読んだ中身を使わないため
export function moveScreens(db, home) {
  defineFileBody(db, home); const want = new Map(db.prepare('SELECT hash, file FROM sf_screen_file').all().map((r) => [r.hash, r.file]));
  const place = db.prepare("SELECT CASE WHEN owner_skill IS NULL THEN '保存用/shared/files/' || substr(name, 8) ELSE '保存用/skills/' || owner_skill || '/files/' || substr(name, length(owner_skill) + 2) END AS file FROM component WHERE hash = ? LIMIT 1");
  const out = db.prepare('UPDATE content SET body = NULL, file = ? WHERE hash = ?'); const back = db.prepare('UPDATE content SET body = ?, file = NULL WHERE hash = ?');
  db.exec('SAVEPOINT sf_move_screens');
  try {
    for (const r of db.prepare('SELECT hash, file FROM content').all()) {
      if (want.has(r.hash)) { if (r.file !== want.get(r.hash)) out.run(want.get(r.hash), r.hash); } // 新しい場所のファイルの SHA-256 は、トリガー content_no_update が確かめる
      else if (r.file !== null) back.run(fs.readFileSync(path.join(home, place.get(r.hash).file)), r.hash); // 名前が変わって、画面のファイルでなくなった中身は、DB に戻す
    }
    db.exec('RELEASE sf_move_screens');
  } catch (e) { db.exec('ROLLBACK TO sf_move_screens; RELEASE sf_move_screens'); throw e; }
}
