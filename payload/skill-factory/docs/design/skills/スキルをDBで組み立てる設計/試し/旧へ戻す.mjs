// 目的: スキルを 1 本ずつ、旧へ戻す、新へ切り替える、旧のまま直す直しの部品。置き場.mjs が使う。
//   - 旧へ戻す: 切り替えの記録(表 skill_switch)に「旧」の行を足し、書き出しを、旧の全ファイル(表 back_file)に置き換える。DB の文の行と版は、新の中身のまま残る
//   - 旧のスキルをフォルダに合わせる: 旧へ戻している間は、文の行でなく、ファイルを直す。直したフォルダの中身を、表 back_file に入れる
//   - 新へ切り替える: 切り替えの記録に「新」の行を足す。条件は、DB のトリガー skill_switch_ready が見る。旧のまま直した中身は、表 back_file に残る
// 読むもの: 渡された DB、直しの行の dir のフォルダ。書くもの: 渡された DB、渡されたフォルダ
// 引数と終了コード: なし(部品として読み込む)
import fs from 'node:fs'; import path from 'node:path';
import { skillDir, backSkills, buildSkillFiles, insert, nowStamp, q, sha, skillHash, writeSkillFile } from '../確かめ/lib.mjs';

export const SWITCH_OPS = ['旧へ戻す', '新へ切り替える', '旧のスキルをフォルダに合わせる'];
const SKIP = ['.tools', 'node_modules', '.DS_Store'];
const walk = (base, rel = '') => fs.readdirSync(path.join(base, rel), { withFileTypes: true }).filter((e) => !SKIP.includes(e.name)).flatMap((e) => (e.isDirectory() ? walk(base, path.posix.join(rel, e.name)) : [path.posix.join(rel, e.name)])).sort();
const filesOf = (db, skill) => q(db, 'SELECT path, body FROM back_file WHERE skill = ? ORDER BY path', skill).map((r) => [r.path, Buffer.from(r.body)]);
// 旧へ戻したスキルの、今のファイルの中身の値。「旧のスキルをフォルダに合わせる」の欄 before に書く(ほかの人の直しの上に、古いフォルダを重ねない)
const valueOf = (files) => sha(Buffer.from(files.map(([p, b]) => `${p}\0${sha(b)}`).join('\n'))).slice(0, 12);
const put = (db, skill, files) => { db.prepare('DELETE FROM back_file WHERE skill = ?').run(skill); for (const [p, body] of files) insert(db, 'back_file', { skill, path: p.normalize('NFC'), body }); };

export function applySwitch(db, op, log, stop) {
  const { skill } = op; const last = db.prepare('SELECT seq, side FROM skill_switch WHERE skill = ? ORDER BY seq DESC LIMIT 1').get(skill);
  if (!db.prepare('SELECT 1 FROM skill WHERE name = ?').get(skill)) stop(`スキル「${skill}」の登録がない`);
  const add = (side) => insert(db, 'skill_switch', { skill, seq: (last?.seq ?? 0) + 1, side, switched_at: nowStamp(), reason: op.reason });
  if (op.op === '新へ切り替える') { if (last?.side === '新') stop(`${skill} は、もう新へ切り替えてある`); add('新'); log.push(`${skill} を、新へ切り替えた(${(last?.seq ?? 0) + 1} 回目の切り替え)`); return; }
  if (op.op === '旧へ戻す') {
    if (!last) stop(`${skill} は、新へ切り替えた記録がないので、旧へ戻せない(先に「新へ切り替える」を行う)`); if (last.side === '旧') stop(`${skill} は、もう旧へ戻してある`); add('旧');
    let files = filesOf(db, skill); const again = files.length > 0;
    if (!again) { files = q(db, "SELECT f.path, c.body FROM legacy_file f JOIN content_body c ON c.hash = f.hash WHERE f.skill = ? AND f.path NOT GLOB '共通/*' ORDER BY f.path", skill).map((r) => [r.path, Buffer.from(r.body)]); if (!files.length) stop(`${skill} の旧のファイルが、DB にない`); put(db, skill, files); }
    log.push(`${skill} を、旧へ戻した。書き出しは、${again ? '前に旧のまま直した中身' : '旧として保存した中身'}(${files.length} ファイル。中身の値 ${valueOf(files)})`);
    // 共通のファイルは、全スキルが 1 つを読むので、戻さない。旧として保存したときと違う物を、知らせる
    const moved = q(db, "SELECT f.path FROM legacy_file f WHERE f.skill = ? AND f.path GLOB '共通/*' AND NOT EXISTS (SELECT 1 FROM sf_common_file s JOIN component p ON p.name = s.component WHERE '共通/' || s.path = f.path AND p.hash = f.hash) ORDER BY f.path", skill).map((r) => r.path);
    if (moved.length) log.push(`${skill} の旧が読む共通のファイルのうち、旧として保存したあとに変わった物が ${moved.length} 個ある(戻していない): ${moved.join('、')}`); return;
  }
  // 旧のスキルをフォルダに合わせる
  if (last?.side !== '旧') stop(`${skill} は、旧へ戻していないので、フォルダに合わせられない`);
  if (!op.dir || !fs.existsSync(path.join(op.dir, 'SKILL.md'))) stop(`フォルダ ${op.dir ?? '(dir がない)'} に、SKILL.md がない`);
  const now = valueOf(filesOf(db, skill)); if (op.before == null) stop(`${skill} の直しに、欄 before がない。今の中身の値: ${now}`); if (op.before !== now) stop(`${skill} の今の中身が、欄 before と違う(ほかの直しが、先に入っている)。before: ${op.before}、今の中身の値: ${now}`);
  const files = walk(op.dir).map((p) => [p, fs.readFileSync(path.join(op.dir, p))]); const had = new Map(filesOf(db, skill).map(([p, b]) => [p, b])); const changed = [...files.filter(([p, b]) => !had.get(p.normalize('NFC'))?.equals(b)).map(([p]) => p), ...[...had.keys()].filter((p) => !files.some(([f]) => f.normalize('NFC') === p)).map((p) => `${p}(消した)`)];
  put(db, skill, files); log.push(`${skill}(旧)のファイルを、${changed.length} 個直した: ${changed.join('、') || 'なし'}。中身の値 ${valueOf(files)}`);
}
// 正がファイルのスキル(旧へ戻しているスキル)の、DB の行と部品の、今の中身。直しの前と後で比べて、DB での直しを見つける。ほかのスキルも使う部品(持ち主のない部品)と、版ごとに作り直すファイル(guide.html、認定.json)は、分けて見る。共通のフォルダのファイルは、見ない
const MADE = ['guide.html', 'assets/guide/認定.json'];
export const backRows = (db) => new Map(backSkills(db).map((s) => [s, { rows: skillHash(db, s, new Map(), []), files: new Map([...buildSkillFiles(db, s)].filter(([p]) => !MADE.includes(p)).map(([p, body]) => [p, Buffer.from(body)])), shared: new Set(q(db, 'SELECT f.path FROM skill_file f JOIN component p ON p.name = f.component WHERE f.skill = ? AND p.owner_skill IS NULL', s).map((r) => r.path)) }]));
// 正がファイルのスキルの中身が DB で変わったら、版の登録(表 skill_version_want)に出す。断るのは、DB のトリガー skill_version_want_master
// ほかのスキルも使う部品だけは、DB が正なので、断らない。ファイルが前の部品と同じ字なら、その部品のファイルだけを、新しい中身にする。ファイルで中身を変えてあるときは、ファイルを残して、知らせる
export function refuseBackRows(db, before, stop, log) {
  for (const [s, now] of backRows(db)) { const was = before.get(s); if (!was) continue;
    const moved = [...new Set([...was.files.keys(), ...now.files.keys()])].filter((p) => !(was.files.has(p) && now.files.get(p)?.equals(was.files.get(p))));
    const own = moved.filter((p) => !(was.shared.has(p) && now.shared.has(p)));
    if (own.length || was.rows !== now.rows) {
      let why = '正がファイルのスキルは、DB で直せない'; try { insert(db, 'skill_version_want', { skill: s, version: db.prepare('SELECT max(version) v FROM skill_version WHERE skill = ?').get(s).v + 1, content_hash: skillHash(db, s, undefined, []), made_at: nowStamp(), reason: '正がファイルのスキルの直し' }); } catch (e) { why = e.message; }
      stop(`${why}。${s} は、旧へ戻してあるので、DB の行の直しは、書き出しに出ない${own.length ? `(変わる物: ${own.slice(0, 5).join('、')})` : ''}。旧のまま直すときは、書き出しのフォルダのファイルを直して「旧のスキルをフォルダに合わせる」を、新を直すときは、先に「新へ切り替える」を行う`);
    }
    for (const p of moved) { const file = db.prepare('SELECT body FROM back_file WHERE skill = ? AND path = ?').get(s, p);
      if (file && Buffer.from(file.body).equals(was.files.get(p))) { db.prepare('UPDATE back_file SET body = ? WHERE skill = ? AND path = ?').run(now.files.get(p), s, p); log.push(`${s}(正がファイル)の ${p} も、ほかのスキルと使う部品なので、新しい中身にした`); }
      else log.push(`${s}(正がファイル)の ${p} は、ほかのスキルと使う部品と中身が違うので、変えていない`); }
  }
}
// 書き出したフォルダのうち、旧へ戻しているスキルの分を、表 back_file の中身に置き換える
export function placeBack(db, out, dist) {
  const sends = db.prepare('SELECT dist FROM file_kind WHERE ? GLOB pattern ORDER BY seq LIMIT 1');
  for (const skill of backSkills(db)) {
    for (const base of [out, dist]) fs.rmSync(path.join(base, skillDir(db, skill)), { recursive: true, force: true });
    for (const [p, body] of filesOf(db, skill)) { writeSkillFile(path.join(out, skillDir(db, skill), p), p, body); if (sends.get(p)?.dist !== 0) writeSkillFile(path.join(dist, skillDir(db, skill), p), p, body); }
  }
}
