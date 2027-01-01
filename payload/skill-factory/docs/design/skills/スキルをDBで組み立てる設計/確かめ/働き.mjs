// 目的: 取り込みのときに、step の働き(狙い、動作、対象)の行を、働き.tsv から表 step_work に入れる(loadWork)。引数: なし(部品)
// 読むもの: 働き.tsv(環境変数 WORK_TSV があるときは、そのファイル)
// 働き.tsv の列: スキル、step(番号)、名前、狙い、動作、対象、読んだ範囲、足す候補の語。スキル、番号、名前の 3 つが DB の step と同じ行だけを入れる(手順が変わった step には、前の働きを付けない)
import fs from 'node:fs';
export function loadWork(db) {
  const word = db.prepare('INSERT OR IGNORE INTO target_word(target) VALUES(?)'); const work = db.prepare('INSERT OR IGNORE INTO step_work(skill, step_key, purpose, action, target) VALUES(?,?,?,?,?)');
  const keys = new Map(db.prepare("SELECT s.skill, s.step_key, s.name, n.phase_no || '-' || n.step_no AS no FROM step s JOIN step_number n ON n.skill = s.skill AND n.step_key = s.step_key").all().map((r) => [`${r.skill}\t${r.no}\t${r.name}`, r.step_key]));
  let n = 0;
  for (const l of fs.readFileSync(process.env.WORK_TSV || new URL('./働き.tsv', import.meta.url), 'utf8').trim().split('\n').slice(1)) {
    const [skill, no, name, purpose, action, target] = l.split('\t'); const key = keys.get(`${skill}\t${no}\t${name}`); if (!key) continue;
    word.run(target); n += Number(work.run(skill, key, purpose, action, target).changes);
  }
  return n;
}
