// 目的: 違反のビュー(violation)を、枝(UNION ALL の 1 つずつ)に分ける。まとめて聞くと、100 を超える枝を 1 つの文として解くので、同じ答えに 3 倍ほどの時間がかかる
// 引数: なし(部品)。読むもの: なし。書くもの: なし
// ビューの、一番外の UNION ALL の枝を、文の順に返す。注釈、引用、括弧の中の字は見ない。枝に分けられない形(外に WITH、UNION、ORDER BY などがある)のときは、null
export function branchesOf(sql) {
  const s = sql.replace(/^CREATE VIEW \w+ AS\s/, ''); const out = []; let deep = 0; let from = 0; let plain = '';
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith('--', i)) { const e = s.indexOf('\n', i); if (e < 0) break; i = e; plain += ' '; continue; }
    if (s.startsWith('/*', i)) { i = s.indexOf('*/', i) + 1; continue; }
    if (s[i] === "'" || s[i] === '"' || s[i] === '`') { i = s.indexOf(s[i], i + 1); continue; }
    if (s[i] === '(') deep++; else if (s[i] === ')') deep--; else if (!deep && s.startsWith('UNION ALL', i)) { out.push(s.slice(from, i)); from = i + 9; i += 8; plain += ';'; continue; }
    if (!deep) plain += s[i];
  }
  out.push(s.slice(from)); return deep || /\b(WITH|UNION|EXCEPT|INTERSECT|ORDER|LIMIT|VALUES)\b/i.test(plain) || !plain.split(';').every((p) => /^\s*SELECT\b/i.test(p)) ? null : out;
}
// 版をまとめて入れる関所の、違反を聞くトリガー(止まる形.sql の skill_version_part_run)を、枝ごとのトリガーに分ける。1 つのトリガーに枝の全部を並べると、どの枝も数倍遅くなる(33 本で、並べると 42 秒、分けると約 10 秒)。枝と、断る条件は、ビュー violation と violation_refuse の文から取るので、2 か所に書かない。分けられないときは、元の 1 つのトリガーのまま(答えは同じで、遅い)
export function splitGate(schema) {
  const view = (name) => { const m = [...schema.matchAll(new RegExp(`^CREATE VIEW ${name} AS\\s`, 'gm'))]; if (m.length !== 1) return null; const s = schema.slice(m[0].index); let end = 0; for (let i = 0; i < s.length; i++) { if (s.startsWith('--', i)) { i = s.indexOf('\n', i); continue; } if (s[i] === "'") { i = s.indexOf("'", i + 1); continue; } if (s[i] === ';') { end = i; break; } } return s.slice(0, end); };
  const all = view('violation'); const refuse = view('violation_refuse')?.replace(/^CREATE VIEW \w+ AS\s/, ''); const line = "INSERT INTO skill_version_refuse(kind, skill) SELECT DISTINCT '違反', coalesce(v.skill, '(全体)') FROM violation_refuse v WHERE NOT EXISTS (SELECT 1 FROM legacy_load);"; const whole = `CREATE TRIGGER skill_version_part_run AFTER INSERT ON skill_version_part BEGIN ${line} END;`;
  const list = all && branchesOf(all); if (!list || !refuse || refuse.split('FROM violation v').length !== 2 || schema.split(whole).length !== 2) return schema;
  const one = (b) => line.replace('FROM violation_refuse v', () => `FROM (${refuse.replace('FROM violation v', () => `FROM (WITH v(rule, skill, target) AS (${b}\n) SELECT rule, skill, target FROM v) v`)}) v`).replace(/;$/, " AND NOT EXISTS (SELECT 1 FROM skill_version_refuse f WHERE f.kind = '違反' AND f.skill = coalesce(v.skill, '(全体)'));");
  // 必要な物の決まりは、関所が、この前に、同じビュー need_violation から計算してある(kind = '必要な物'。こちらの条件のほうが広い)。その行がなければ、この枝にも当たりがないので、計算しない
  // 決まりの名前が字で書いてある枝は、その名前が、断る決まりの表 refuse_rule のどの行にも当たらないとき、断る答えにならない(violation_refuse の条件が、必ず偽になる)。計算の前に、表 refuse_rule を見て、当たる行がなければ、その枝を計算しない。表は、関所のたびに読む。名前が字でない枝は、いつも計算する
  const nameOf = (b) => b.replace(/^(?:\s*(?:--[^\n]*\n|\/\*[^]*?\*\/))+/, '').match(/^\s*SELECT\s+(?:DISTINCT\s+)?('(?:[^']|'')*')(?=\s*(?:,|AS\b))/)?.[1] ?? null;
  // 枝が、別のビューの全部をそのまま読むだけのときは、そのビューの枝に分ける(ビュー sf_violation は、中の組 sf_violation_all の枝ごとに、外の条件を付けたまま分ける)
  const inside = (b) => { const m = b.match(/^\s*(?:--[^\n]*\n\s*)*SELECT rule, skill, target FROM (\w+)\s*$/); const s = m && m[1] !== 'need_violation' ? view(m[1]) : null; if (!s) return [b];
    const own = branchesOf(s); if (own && own.length > 1 && own.every(nameOf) && /\bAS target\b/.test(own[0]) && !/\bAS fix\b/.test(own[0])) return own;
    const at = 'SELECT rule, skill, target FROM sf_violation_all UNION ALL '; const deep = own?.length === 1 && s.split(at).length === 2 ? branchesOf(view('sf_violation_all') ?? '') : null; if (!deep) return [b];
    const i = s.indexOf(at); const tail = s.slice(i + at.length); let e = 0; for (let d = 0; e < tail.length; e++) { if (tail[e] === "'") { e = tail.indexOf("'", e + 1); continue; } if (tail[e] === '(') d++; if (tail[e] === ')' && --d < 0) break; }
    const head = own[0].slice(0, own[0].indexOf(at)); const rest = tail.slice(e); const last = tail.slice(0, e); if (branchesOf(last)?.length !== 1) return [b];
    return [...deep, last].map((x) => ({ name: nameOf(x), text: `${head}WITH w(rule, skill, target) AS (${x}\n) SELECT rule, skill, target FROM w${rest}` })); };
  const guard = (n) => (n ? `WHEN EXISTS (SELECT 1 FROM refuse_rule r WHERE ${n} GLOB r.rule) ` : '');
  const when = (b) => (/^\s*(?:--[^\n]*\n\s*)*SELECT rule, skill, target FROM need_violation\s*$/.test(b) ? "WHEN EXISTS (SELECT 1 FROM skill_version_refuse f WHERE f.kind = '必要な物') " : '');
  const parts = list.flatMap(inside).map((b) => (typeof b === 'string' ? { name: nameOf(b), text: b } : b));
  return schema.replace(whole, () => parts.map((b, i) => `CREATE TRIGGER skill_version_part_run_${i + 1} AFTER INSERT ON skill_version_part ${when(b.text) || guard(b.name)}BEGIN ${one(b.text)} END;`).join('\n'));
}

// 関所のトリガーが、違反のビューの枝の全部を、もれなく持つかを見る。view(名前) はビューの定義、parts は skill_version_part のトリガーの定義。戻り値は、合わない所の一覧(空なら合っている)
export function gateGap(view, parts) {
  const body = (n) => view(n).replace(/^CREATE VIEW \w+ AS\s/, ''); const cond = body('violation_refuse').split('FROM violation v')[1].trim(); const bad = [];
  const has = (b) => parts.some((p) => p.includes(`AS (${b}\n)`));
  // 枝がほかのビューを読むだけで、そのままの文のトリガーがないときは、そのビューの枝の全部を求める
  const want = (branchesOf(view('violation')) ?? []).flatMap((b) => { if (has(b)) return [{ text: b, more: '' }]; const n = b.match(/^\s*(?:--[^\n]*\n\s*)*SELECT rule, skill, target FROM (\w+)\s*$/)?.[1]; if (!n) return [{ text: b, more: '' }];
    if (n !== 'sf_violation') return (branchesOf(view(n)) ?? [b]).map((x) => ({ text: x, more: '' }));
    const m = body(n).match(/^([^]*?\()SELECT rule, skill, target FROM sf_violation_all UNION ALL (SELECT [^()]*)(\) v\s[^]*)$/); if (!m) return [{ text: b, more: '' }];
    return [...branchesOf(view('sf_violation_all')), m[2]].map((x) => ({ text: x, more: `) SELECT rule, skill, target FROM w${m[3].trimEnd()}` })); });
  for (const w of want) { const hit = parts.filter((p) => p.includes(`AS (${w.text}\n)`) && p.includes(w.more) && p.includes(cond)); if (hit.length !== 1) { bad.push(`トリガーが ${hit.length} 個: ${w.text.trim().slice(0, 100)}`); continue; }
    // 飛ばす条件は、枝の決まりの名前が断る決まりにないときと、必要な物の答えがないときだけ
    const when = hit[0].match(/ ON skill_version_part (?:WHEN ([^]*?) )?BEGIN /)?.[1]; const name = w.text.replace(/^(?:\s*(?:--[^\n]*\n|\/\*[^]*?\*\/))+/, '').match(/^\s*SELECT\s+(?:DISTINCT\s+)?('(?:[^']|'')*')(?=\s*(?:,|AS\b))/)?.[1];
    const ok = when === undefined || (name && when === `EXISTS (SELECT 1 FROM refuse_rule r WHERE ${name} GLOB r.rule)`) || (/FROM need_violation\s*$/.test(w.text) && when === "EXISTS (SELECT 1 FROM skill_version_refuse f WHERE f.kind = '必要な物')"); if (!ok) bad.push(`飛ばす条件が枝と合わない: ${when}`); }
  if (want.length !== parts.length) bad.push(`枝 ${want.length} 個に、トリガー ${parts.length} 個`); return { count: want.length, bad };
}
