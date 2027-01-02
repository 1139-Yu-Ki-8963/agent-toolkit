// 目的: スキルが要る物の 1 つずつについて、その物がない状態で、本文の「前提ツールがあるかを探す」コマンドを本当に動かし、入れてよいかを聞く step へ進んだ記録を、表 need_run に書く(決まりは ../止まる形.sql の 4)。
// 読むもの: DB(スキルの中身、行き先、質問)。書くもの: 表 need_run の行、一時フォルダ(終わりに消す)。ツールは入れない
// node がないときは、ツールを調べるコマンド(node で動く)が動かないので、同じ step の、それより前の行「`node --version` を実行し、…章「聞いて入れる」を…行う」(表 need_ask_text の行と 1 字も違わない行)のコマンドを動かし、共通/references/前提ツールの入れ方.md の質問の行を付ける
// 記録が入らないとき(聞かずに止まる、ほかの所へ進む)は、行を書かない。版の登録は、トリガー skill_version_need_run が止める
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { COMMON_DIR, buildCommonFiles, buildSkillFiles, q, skillPlace, writeSkillFile } from '../確かめ/lib.mjs';
import { memo } from '../確かめ/控え.mjs';

const HOSTS = ['node', 'npm', 'git']; // PATH から外して、ない状態を作る物。ほかの物は、.tools のない写しで動かすので、いつもない
// PATH の中のコマンドを、hide のほかだけリンクしたフォルダを作る
function pathWithout(dir, hide) {
  fs.mkdirSync(dir); const gone = new Set(hide === 'node' ? ['node', 'nodejs'] : hide === 'npm' ? ['npm', 'npx'] : [hide]);
  for (const name of ['sh', 'env', 'uname', 'node', 'npm', 'npx', 'git']) { if (gone.has(name)) continue; const at = name === 'node' ? process.execPath : (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, name)).find((f) => fs.existsSync(f)); if (at) fs.symlinkSync(at, path.join(dir, name)); }
  return dir;
}
export function runNeeds(db, skill, items) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'need-')); const out = [];
  try {
    const dir = path.join(tmp, 'skills', skillPlace(db, skill).name); for (const [p, body] of buildSkillFiles(db, skill)) if (p !== 'guide.html') writeSkillFile(path.join(dir, p), p, body);
    for (const [p, body] of buildCommonFiles(db)) writeSkillFile(path.join(tmp, 'skills', COMMON_DIR, p), p, body);
    // 聞く step へ、終了コードで進む step と、その step の、ツールを調べるコマンド
    const from = q(db, "SELECT DISTINCT r.step_key, a.step_key AS ask FROM step_route_all r JOIN need_ask a ON a.skill = r.skill AND a.step_key = r.target_step_key WHERE r.skill = ? AND r.cond = '終了コード' AND r.target = 'step'", skill);
    const cmds = from.flatMap((f) => q(db, 'SELECT text FROM step_line_all WHERE skill = ? AND step_key = ? AND text IS NOT NULL ORDER BY seq', skill, f.step_key).flatMap((l) => [...l.text.matchAll(/`([^`]*確かめる\.mjs" 前提ツール [^`]*)`/g)].map((m) => ({ ...f, cmd: m[1].replaceAll("<SKILL.md があるフォルダ>", dir) }))));
    if (!cmds.length) return items.map((item) => ({ item, why: '聞く step へ進む step に、ツールを調べるコマンドがない' })); const c = cmds[0]; const done = new Map();
    // ツールを調べるコマンドより前に、その物を見て、聞いて入れる章へ進む行。質問は、書き出したファイルの中の行を読む
    const guide = path.join(tmp, 'skills', COMMON_DIR, 'references', '前提ツールの入れ方.md'); const first = q(db, "SELECT l.text FROM step_line_all l JOIN need_ask_text f ON f.text = l.text WHERE l.skill = ? AND l.step_key = ? AND l.text GLOB '`* --version`*' AND l.seq < (SELECT min(m.seq) FROM step_line_all m WHERE m.skill = l.skill AND m.step_key = l.step_key AND instr(m.text, '確かめる.mjs\" 前提ツール ') > 0)", skill, c.step_key).map((l) => l.text);
    const asked = q(db, "SELECT text FROM need_ask_text WHERE text GLOB '質問: *'").map((r) => r.text).find((t) => fs.existsSync(guide) && fs.readFileSync(guide, 'utf8').split('\n').some((l) => l.trim() === t));
    const question = q(db, 'SELECT text FROM step_question_all WHERE skill = ? AND step_key = ?', skill, c.ask)[0].text;
    for (const item of items) {
      const hide = HOSTS.includes(item) ? item : ''; const see = first.find((t) => t.startsWith(`\`${item} --version\``));
      if (see && asked) { // 前の行のコマンドを動かす。コマンドがない(127)ときだけ、聞く
        const r = spawnSync('/bin/sh', ['-c', /^`([^`]+)`/.exec(see)[1]], { encoding: 'utf8', timeout: 30000, cwd: tmp, env: { PATH: pathWithout(path.join(tmp, `path-see-${item}`), hide), HOME: tmp, LC_ALL: 'C.UTF-8' } }); const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.replaceAll(tmp, '<一時フォルダ>');
        out.push({ item, step_key: c.step_key, code: r.status, output: text + (r.status === 127 ? `${asked.replaceAll('<入れるツール>', item)}\n` : ''), why: r.status === 127 ? null : `${item} がない状態で動かしたのに、終了コードが 127 でない(${r.status})` }); continue;
      }
      if (!done.has(hide)) { const r = spawnSync('/bin/sh', ['-c', c.cmd], { encoding: 'utf8', timeout: 30000, cwd: tmp, env: { PATH: pathWithout(path.join(tmp, `path-${hide || 'all'}`), hide), HOME: tmp, LC_ALL: 'C.UTF-8', SKILL_TOOLS_SHARED: path.join(tmp, 'ない') } }); done.set(hide, { code: r.status, text: `${r.stdout ?? ''}${r.stderr ?? ''}`.replaceAll(tmp, '<一時フォルダ>') }); }
      const r = done.get(hide); const names = /不足しているツール: (.+)/.exec(r.text)?.[1] ?? (r.code === 127 ? item : 'なし');
      // 進む先は、DB の行き先の行で決まる。聞く step へ進む終了コードのときだけ、質問を付ける
      const asks = q(db, "SELECT 1 FROM step_route_all WHERE skill = ? AND step_key = ? AND cond = '終了コード' AND exit_code = ? AND target_step_key = ?", skill, c.step_key, r.code, c.ask).length > 0;
      const more = /質問に追加する文: (.+)/.exec(r.text)?.[1] ?? ''; const full = question.replace(/<[^<>]*不足しているツールの名前の一覧[^<>]*>/, names).replace(/<質問に追加する文[^<>]*>/, more === 'なし' ? '' : more);
      const has = names.split('、').some((n) => n === item || (item === 'chromium' && n.includes('chromium'))) || (item === 'chromium' && asks && full.includes('chromium')); // ブラウザの本体は、質問に追加する文で、取得することを聞く
      out.push({ item, step_key: c.step_key, code: r.code, output: r.text + (asks ? `質問: ${full}\n` : ''), why: !asks ? `終了コード ${r.code} で、聞く step に進まない` : !has ? `不足しているツールの一覧に、${item} が出ない(${names})` : null });
    }
    return out;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
// 版を登録する中身(list の skill と hash)の記録を書く。戻り値は、記録が入らなかった物
export function writeNeedRuns(db, list) {
  const miss = []; const ins = db.prepare('INSERT INTO need_run(skill, item, content_hash, step_key, exit_code, output) VALUES(?,?,?,?,?,?)');
  for (const { skill, hash } of list) {
    const want = q(db, 'SELECT item FROM need_run_want WHERE skill = ? ORDER BY item', skill).map((r) => r.item); if (!want.length) continue;
    db.prepare('DELETE FROM need_run WHERE skill = ?').run(skill);
    for (const r of memo(db, 'ない状態', skill, [hash, want], (d) => runNeeds(d, skill, want))) { let why = r.why; if (!why) try { ins.run(skill, r.item, hash, r.step_key, r.code, r.output); } catch (e) { why = e.message; } if (why) miss.push({ skill, item: r.item, why, code: r.code ?? null, output: r.output ?? '' }); }
  }
  return miss;
}
