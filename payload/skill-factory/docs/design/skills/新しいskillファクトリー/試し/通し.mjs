// 目的: 書き出した SKILL.md の手順のコマンドを、見本の入力で順に動かし、起きた事実を表 sf_e2e_run、sf_e2e_command、sf_e2e_value に書く。合否はビュー sf_e2e_bad と版の登録のトリガーが決める
// 読むもの: DB の表 sf_e2e_input、sf_e2e_sample、sf_value_flow と、DB から作るスキルのファイル
// 書くもの: 一時フォルダ(終わる前に消す)、表 sf_e2e_run、sf_e2e_command、sf_e2e_value
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { lib } from './設計.mjs';
import { isWholeQuote } from '../使うときの確かめ/確かめる.mjs';
const { buildCommonFiles, buildSkillFiles, q, writeSkillFile } = lib;

export function runE2e(db, skill, hash) {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'e2e-')); const commands = []; const values_found = [];
  const stopped = (command, note) => commands.push({ command, exit_code: null, note });
  try {
    const dir = path.join(root, 'skill'); const work = path.join(root, 'work'); const tmp = path.join(root, 'tmp'); for (const d of [dir, work, tmp]) fs.mkdirSync(d, { recursive: true });
    for (const [p, body] of buildSkillFiles(db, skill)) writeSkillFile(path.join(dir, p), p, body);
    for (const [p, body] of buildCommonFiles(db)) writeSkillFile(path.join(root, '共通', p), p, body);
    const values = { 'SKILL.md があるフォルダ': dir, '作業フォルダ': work, '一時フォルダのパス': tmp };
    for (const r of q(db, 'SELECT name, file_name, body FROM sf_e2e_input WHERE skill = ?', skill)) {
      if (!r.file_name) { values[r.name] = r.body; continue; }
      const f = path.join(work, path.basename(r.file_name)); fs.writeFileSync(f, r.body); values[r.name] = f;
    }
    const fill = (s) => s.replace(/<([^<>]+)>/g, (m, n) => values[n] ?? m);
    const samples = new Map(q(db, 'SELECT s.path, s.body, s.over_path, j.key_col, f.step_key FROM sf_e2e_sample s LEFT JOIN sf_value_flow f ON f.skill = s.skill AND f.path = s.path LEFT JOIN sf_judge_over j ON j.skill = f.skill AND j.step_key = f.step_key WHERE s.skill = ?', skill).map((r) => [r.path, r]));
    const write = (r) => {
      let body = r.body;
      // 1 行ずつの判定の見本は、もとの一覧と同じ件数にする
      // もとの行が元の引用の欄は、行ごとに違う文にする。見本の値がどの行にもないときは、差し替えずに書いて、決まり 判定.sql に断らせる
      if (r.over_path) { const source = JSON.parse(fs.readFileSync(fill(r.over_path), 'utf8')); const one = JSON.parse(body)[0];
        const quotes = q(db, 'SELECT col FROM sf_col_quote WHERE skill = ? AND step_key = ? AND source IS NULL', skill, r.step_key).map((c) => c.col);
        const texts = (x) => Object.entries(x ?? {}).filter(([k, v]) => k !== r.key_col && typeof v === 'string' && v.trim()).map(([, v]) => v);
        const found = new Set(quotes.filter((c) => source.some((x) => texts(x).some((v) => isWholeQuote(one[c], v)))));
        const line = (t) => t.split(/\r?\n/).find((l) => l.trim()) ?? t;
        body = JSON.stringify(source.map((x) => ({ ...one, ...Object.fromEntries([...found].map((c) => [c, texts(x).some((v) => isWholeQuote(one[c], v)) ? one[c] : line(String(x?.[c] ?? texts(x).at(-1) ?? one[c]))])), [r.key_col]: String(x?.[r.key_col] ?? '') }))); }
      const to = path.resolve(work, fill(r.path)); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, body); samples.delete(r.path);
    };
    const env = { PATH: path.dirname(process.execPath), HOME: root, TMPDIR: tmp }; // 使う人の環境で動くかを見るので、ツールの場所(SKILL_DATA_CHECK_TOOLS)は渡さない
    // 同梱のテストは、書き出したスキルの形(scripts/tests/)のまま、1 本ずつ動かす
    const tests = path.join(dir, 'scripts', 'tests'); const testTmp = path.join(root, 'tmp-test'); fs.mkdirSync(testTmp); // テストが残すファイルが、手順の値のファイルに見えないように分ける
    for (const name of fs.existsSync(tests) ? fs.readdirSync(tests).filter((n) => n.endsWith('.test.mjs')).sort() : []) {
      const r = spawnSync(process.execPath, [path.join(tests, name)], { cwd: dir, env: { ...env, TMPDIR: testTmp }, encoding: 'utf8', timeout: 60000 });
      const why = (r.stderr || r.stdout || String(r.error ?? '')).trim().split('\n').filter((l) => /Error|assert|不合格|NG|Cannot/i.test(l)).slice(0, 3).join(' / ').replaceAll(root, '<通しの実行のフォルダ>');
      commands.push({ command: `node scripts/tests/${name}`, exit_code: r.status, note: r.status === 0 ? '' : r.status === null ? `同梱のテストが終わらなかった: scripts/tests/${name}` : why });
    }
        for (const line of fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8').split('\n')) {
      for (const r of [...samples.values()]) if (line.includes(`\`${r.path}\` に書く`)) write(r);
      if (/確かめる\.mjs" 前提ツール .*--(prepare|installed)/.test(line)) continue; // ツールがそろっているときは、入れる step へ進まない
      // 完了の報告の step は、リファレンスの章のコマンドを動かす。「埋:」の引数は、最終出力の表の見分け方が持つ山かっこの名前ごとに書く
      const by = line.includes('「5. 最終出力の確認とユーザーへの完了の報告」の章を行う') ? fs.readFileSync(path.join(dir, 'references', '全スキル共通の決まり.md'), 'utf8').split('\n').find((l) => l.includes('最終出力.sql"')) : line;
      const names = [...new Set(q(db, 'SELECT how FROM skill_output WHERE skill = ?', skill).flatMap((o) => [...String(o.how).matchAll(/<([^<>]+)>/g)].map((m) => m[1])))];
      const cmd = /`(node "[^`]*)`/.exec(by ?? '')?.[1]?.replace(' "埋:<山かっこの名前>:=<値>"', names.map((n) => ` "埋:${n}:=<${n}>"`).join('')); if (!cmd) { if (by !== line) stopped('', '完了の報告の章に、最終出力を確かめるコマンドがない'); continue; }
      if (cmd.includes('最終出力.sql')) for (const r of [...samples.values()]) write(r); // AI が作る最終出力の見本
      const text = fill(cmd); const left = text.match(/<[^<>]+>/g); if (left) { stopped(cmd, `手順のコマンドに、入る値が決まらない ${left.join('、')} が残る: ${cmd}`); break; }
      const argv = [...text.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]).slice(1);
      const r = spawnSync(process.execPath, argv, { cwd: work, env, encoding: 'utf8', timeout: 60000 });
      let refused = ''; try { refused = JSON.parse(r.stdout).問題.map((p) => `${p.場所}: ${p.理由}`).join('\n'); } catch { /* 決まりの確かめでないコマンドは、標準エラーを読む */ }
      const note = r.status === 0 ? '' : (r.stderr || refused || String(r.error ?? '')).trim().split('\n').slice(0, 3).join(' / ').replaceAll(root, '<通しの実行のフォルダ>');
      commands.push({ command: cmd, exit_code: r.status, note: r.status === null ? `手順のコマンドが終わらなかった: ${cmd} — ${note}` : note });
      if (r.status !== 0) break;
    }
    if (commands.every((c) => c.exit_code === 0)) for (const v of q(db, 'SELECT name, path FROM sf_value_flow WHERE skill = ?', skill)) {
      let found = 'JSON がない'; try { found = Array.isArray(JSON.parse(fs.readFileSync(fill(v.path), 'utf8'))) ? '一覧' : '1 つ'; } catch { /* JSON がないことを事実として書く */ }
      values_found.push({ name: v.name, found });
    }
  } catch (e) { stopped('', `通しの実行を続けられない: ${e.message.replaceAll(root, '<通しの実行のフォルダ>')}`); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
  db.prepare('DELETE FROM sf_e2e_run WHERE skill = ? AND content_hash = ?').run(skill, hash);
  db.prepare('INSERT INTO sf_e2e_run(skill, content_hash) VALUES(?,?)').run(skill, hash);
  commands.forEach((c, k) => db.prepare('INSERT INTO sf_e2e_command VALUES(?,?,?,?,?,?)').run(skill, hash, k + 1, c.command, c.exit_code, c.note));
  for (const v of values_found) db.prepare('INSERT INTO sf_e2e_value VALUES(?,?,?,?)').run(skill, hash, v.name, v.found);
}
