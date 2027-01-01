// 目的: 取り込みのときに、「違ってよい理由」の行を、違う理由/*.tsv から表 dup_reason に入れる(loadReasons)。引数: なし(部品)。dir は、確かめるときだけ、別のフォルダを渡す
// 表の列: スキル、step(番号。章の文は「章の名前#」)、種類(名前、文、スクリプト、処理)、文、理由。1 行目は列の名前。種類が 名前 と 処理 の行は、文を空にする
// 入れられない行は、入れずに、わけを付けて返す。取り込みの間は、相手を調べるトリガー dup_reason_needs_partner が動かないので、同じことをここで調べる
import fs from 'node:fs';
import { sentences } from './重複.mjs';
export const REASON_HEAD = ['スキル', 'step の番号', '種類', '文', '理由'];
export function loadReasons(db, dir = new URL('./違う理由/', import.meta.url)) {
  const left = []; let added = 0; if (!fs.existsSync(dir)) return { added, left };
  const base = dir instanceof URL ? decodeURIComponent(dir.pathname) : dir;
  const skills = new Set(db.prepare('SELECT name FROM skill').all().map((r) => r.name));
  const keys = new Map(db.prepare("SELECT skill, step_key, phase_no || '-' || step_no AS no FROM step_number").all().map((r) => [`${r.skill}\t${r.no}`, r.step_key]));
  const partner = {
    処理: db.prepare('SELECT 1 FROM dup_action WHERE skill = ?1 AND step_key = ?2 AND ?3 = ?3'),
    名前: db.prepare('SELECT 1 FROM step s JOIN step o ON o.name = s.name AND o.skill <> s.skill WHERE s.skill = ?1 AND s.step_key = ?2 AND ?3 = ?3'),
    文: db.prepare("SELECT 1 FROM dup_pair WHERE kind = '文' AND skill = ?1 AND place = ?2 AND body = ?3"),
    スクリプト: db.prepare("SELECT 1 FROM dup_pair WHERE kind = 'スクリプト' AND skill = ?1 AND place = ?2 AND body = ?3") };
  // SKILL.md から写した文は、DB では参照記号(⟦⟧)になっているパスや名前を、そのまま持つ。同じ場所の組の文のうち、参照記号の所だけが違う文が 1 つだけあれば、その文とみなす
  const near = db.prepare("SELECT DISTINCT body FROM dup_pair WHERE kind = '文' AND skill = ? AND place = ?"); const flat = (s) => s.replace(/ NUM (?:、 NUM )+/g, ' NUM ');
  const bodyOf = (skill, place, s) => { if (partner.文.get(skill, place, s)) return s;
    const hit = near.all(skill, place).map((r) => r.body).filter((b) => new RegExp(`^${flat(b).split('⟦⟧').map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^`]+?')}$`).test(flat(s)));
    return hit.length === 1 ? hit[0] : s; };
  const put = db.prepare('INSERT OR IGNORE INTO dup_reason(skill, step_key, kind, body, reason) VALUES(?,?,?,?,?)');
  for (const f of fs.readdirSync(base).filter((x) => x.endsWith('.tsv')).sort()) {
    fs.readFileSync(`${base}/${f}`, 'utf8').split(/\r?\n/).forEach((l, i) => {
      if (i === 0 || !l.trim()) return;
      const [skill, no, kind, text = '', reason = '', ...more] = l.split('\t'); const drop = (why) => left.push({ file: f, line: i + 1, skill, no, kind, text, why });
      if (more.length) return drop('列が 5 つより多い');
      if (!skills.has(skill)) return drop('スキルが、この取り込みにない');
      if (!partner[kind]) return drop('種類が、名前、文、スクリプト、処理 のどれでもない');
      if (!reason.trim()) return drop('理由がない');
      const withBody = kind === '文' || kind === 'スクリプト'; if (withBody !== Boolean(text.trim())) return drop(withBody ? '文がない' : `種類が ${kind} の行に、文がある`);
      const place = kind === 'スクリプト' || no.endsWith('#') ? no : keys.get(`${skill}\t${no}`); if (!place) return drop('その番号の step がない');
      // 表 dup_pair の文は、文に分けて、番号を NUM にした形。1 行に 2 つ以上の文があれば、文ごとに入れる
      for (const one of kind === '文' ? sentences(text) : [text]) { const body = kind === '文' ? bodyOf(skill, place, one) : one; if (!partner[kind].get(skill, place, body)) drop(`相手がない${one === text ? '' : `: ${one}`}`); else added += Number(put.run(skill, place, kind, body, reason).changes); }
    });
  }
  return { added, left };
}
export const reasonLines = ({ added, left }) => [`違ってよい理由の行: ${added} 行を入れた。入れなかった行: ${left.length} 行`, ...left.map((r) => `  - ${r.file} の ${r.line} 行目(${r.skill} ${r.no} ${r.kind}): ${r.why}`)];
