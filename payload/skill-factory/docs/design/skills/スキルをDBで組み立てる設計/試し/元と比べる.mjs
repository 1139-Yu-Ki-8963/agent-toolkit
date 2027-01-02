// 目的: 取り込みの元のフォルダを扱う部品。(1) 元の全ファイルの一覧を作る、(2) 旧/ に写す、(3) 書き出しと 1 ファイルずつ比べて、違いの一覧を作る。置き場.mjs と 登録する.mjs が使う
// 引数: なし(部品)。読むもの: 渡されたフォルダ。書くもの: 渡された写し先のフォルダ。終了コード: なし
import fs from 'node:fs'; import path from 'node:path'; import { COMMON_DIR } from '../確かめ/lib.mjs';
const SKIP = ['.tools', 'node_modules', '.DS_Store']; // ツールのフォルダと、OS が作るファイルは、スキルの中身でない
// フォルダの中の全ファイル。相対のパス → { file, link }。link は、ファイルの代わりに置いたリンク(取り込まない)
export function sourceFiles(base) {
  const out = new Map(); const walk = (rel) => { for (const e of fs.readdirSync(path.join(base, rel), { withFileTypes: true })) { if (SKIP.includes(e.name)) continue; const p = path.posix.join(rel, e.name); if (e.isDirectory()) walk(p); else out.set(p.normalize('NFC'), { file: path.join(base, p), link: e.isSymbolicLink() }); } };
  if (fs.existsSync(base)) walk(''); return out;
}
export function copySource(from, to) { for (const [p, x] of sourceFiles(from)) if (!x.link) { const t = path.join(to, p); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(x.file, t); } }
// 元のスキルのフォルダ(dirs)と、その隣の共通のフォルダ(root の下)を、書き出しのフォルダ out と比べる。戻り値は、{ files(元のファイルの数), rows: [{ skill, path, how, at }] }
// at は、dirs と同じ並びの、書き出しの中のフォルダ(省くと、フォルダの名前)
export function sourceDiffs(dirs, root, out, at = dirs.map((d) => path.basename(path.resolve(d)).normalize('NFC'))) {
  const rows = []; let files = 0;
  for (const [name, from] of [...dirs.map((d, i) => [at[i], d]), [COMMON_DIR, path.join(root, COMMON_DIR)]]) {
    const a = sourceFiles(from); const b = sourceFiles(path.join(out, name)); files += a.size; const add = (p, how, at = '') => rows.push({ skill: name, path: p, how, at });
    for (const p of [...new Set([...a.keys(), ...b.keys()])].sort()) { const x = a.get(p); const y = b.get(p);
      if (!y) { add(p, '書き出しにない', x.link ? 'リンクは、取り込まない' : ''); continue; } if (!x) { add(p, '元にない'); continue; }
      const [m, n] = [x, y].map((f) => fs.readFileSync(f.file)); if (m.equals(n)) continue; const [s, t] = [m, n].map((v) => v.toString('utf8').split('\n')); const i = s.findIndex((l, k) => l !== t[k]); add(p, '中身が違う', `${(i < 0 ? s.length : i) + 1} 行目`); }
  }
  return { files, rows };
}
export const diffTable = (rows) => ['スキル\tファイル\t違い\t場所', ...rows.map((r) => [r.skill, r.path, r.how, r.at].map((x) => String(x).replace(/[\t\r\n]/g, ' ')).join('\t'))].join('\n') + '\n';
