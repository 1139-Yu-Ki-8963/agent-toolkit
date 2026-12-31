#!/usr/bin/env node
'use strict';
// 目的: テストがスキル(か、その中の scripts/ やファイル)を一時フォルダに写すとき、写しの隣にも 共通/ を置く。
//       リンクの隣には置かない(リンクの先の実体の隣に 共通/ がある。リンク越しに 共通/ の物を動かすテストは、スキルの置き場のフォルダへのリンクを作り、その下の道で動かす。スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になり、リンクを通らない)
//       写しの隣が、テストの一時フォルダの外(TMPDIR の直下か、その上)になるときは、置かずに止める(残った物を、別のテストが読むため)
//       写しの元が、まとめて 共通/ に移った物の前の場所のときは、共通/ の物を写す
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const url = require('node:url');
const childProcess = require('node:child_process');
const { syncBuiltinESMExports, registerHooks } = require('node:module');
require('../スキル.js');

const common = fs.realpathSync(path.join(__dirname, '..', '..'));
const root = path.dirname(common);
const original = { cpSync: fs.cpSync, copyFileSync: fs.copyFileSync, symlinkSync: fs.symlinkSync, readFileSync: fs.readFileSync };
const inside = (p) => {
  let abs;
  try { abs = path.resolve(String(p instanceof URL ? url.fileURLToPath(p) : p)); } catch { return null; }
  const rel = path.relative(root, abs).split(path.sep);
  if (rel[0] === '..' || rel[0] === '共通' || !rel[0] || !fs.existsSync(path.join(root, rel[0], 'SKILL.md'))) return null;
  return { skill: rel[0], rel: rel.slice(1) };
};
// 前の場所にないときは、共通/ の同じ名前の物。スキルの写しやリンクの中の道は、実体と、写しの隣の 共通/ で引く
const exists = fs.existsSync;
const moved = (p) => {
  if (typeof p !== 'string' && !(p instanceof URL)) return p;
  let abs;
  try { abs = path.resolve(p instanceof URL ? url.fileURLToPath(p) : p); } catch { return p; }
  if (exists(abs)) return p;
  // リンクの中の、もうないフォルダの下の道も、実体の道にするため、ある所まで上がってから実体にする
  let dir = path.dirname(abs);
  while (!exists(dir) && dir !== path.dirname(dir)) dir = path.dirname(dir);
  try { dir = path.join(fs.realpathSync(dir), path.relative(dir, path.dirname(abs))); } catch { dir = path.dirname(abs); }
  const real = path.join(dir, path.basename(abs));
  // assets/ と references/ は、SKILL.md のあるフォルダの直下の物だけを 共通/ の物にする(スキル.js の part と同じ決まり)
  const n = real.split(path.sep).join('/').match(/^(.*)\/((?:assets|references)\/.+)$/);
  if (n && exists(path.join(n[1], 'SKILL.md')) && exists(path.join(common, n[2]))) return path.join(common, n[2]);
  const m = real.split(path.sep).join('/').match(/^(.*)\/scripts\/(.+)$/);
  if (!m) return p;
  for (const c of [path.join(m[1], '..', '共通', 'scripts', m[2]), ...(inside(real) ? [path.join(common, 'scripts', m[2])] : [])]) if (exists(c)) return c;
  return p;
};
const copies = new Set();
// 引数かコードがスキルの写しを指す子のプロセスには、その写しをスキルのフォルダとして渡す
const envOf = (args, options) => {
  const copy = [...copies].filter((c) => !(fs.existsSync(path.join(c, 'scripts')) && fs.lstatSync(path.join(c, 'scripts')).isSymbolicLink())).filter((c) => fs.existsSync(path.join(c, 'SKILL.md')) || (fs.existsSync(path.join(c, 'references')) && fs.existsSync(path.join(c, 'scripts')))).find((c) => args.slice(0, 2).some((a) => typeof a === 'string' && (a.includes(c + path.sep) || a.includes(path.join(path.dirname(c), '共通') + path.sep))));
  return copy ? { ...options, env: { ...(options?.env ?? process.env), SKILL_DIR: copy } } : options;
};
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
// 写しかリンクの先のスキルのフォルダを覚えて返す。スキルの物でないときは null
const copyOf = (from, to) => {
  const at = inside(from);
  if (!at) return null;
  let skillCopy = path.resolve(String(to));
  // 写し先の道の終わりがスキルの中の道と違う物(見本のプロジェクトの写しなど)は、スキルの形でない
  if (at.rel.length && skillCopy.split(path.sep).slice(-at.rel.length).join('/') !== at.rel.join('/')) return null;
  for (let i = 0; i < at.rel.length; i++) skillCopy = path.dirname(skillCopy);
  copies.add(skillCopy);
  return skillCopy;
};
// 写し先がスキルの形のときに、その隣へ 共通/ を写す
const beside = (from, to) => {
  const skillCopy = copyOf(from, to);
  if (!skillCopy || path.dirname(skillCopy) === root) return;
  const holder = path.dirname(skillCopy);
  const dest = path.join(holder, '共通');
  for (const top of [process.env.TMPDIR || os.tmpdir(), os.tmpdir()]) if ((real(top) + path.sep).startsWith(real(holder).replace(/[\\/]$/, '') + path.sep)) throw new Error(`スキルの写し ${skillCopy} の隣(${holder})が、テストの一時フォルダの外になる。一時フォルダの中に 1 つフォルダを作り、その中へ写す`);
  const mark = path.join(dest, '.写しの元');
  try { if (original.readFileSync(mark, 'utf8') === common) return; } catch { /* まだないか、前の版の残り */ }
  try { original.cpSync(common, dest, { recursive: true, filter: (s) => path.basename(s) !== '.tools' }); fs.writeFileSync(mark, common); } catch { /* 別のテストが先に置いた */ }
};
fs.cpSync = (from, to, o) => { original.cpSync(moved(from), to, o); beside(from, to); };
fs.copyFileSync = (from, to, m) => { original.copyFileSync(moved(from), to, m); beside(from, to); };
fs.symlinkSync = (target, link, type) => { original.symlinkSync(typeof target === 'string' && path.isAbsolute(target) ? moved(target) : target, link, type); copyOf(path.resolve(path.dirname(String(link)), String(target)), link); };
fs.readFileSync = (p, o) => original.readFileSync(typeof p === 'number' ? p : moved(p), o);
// 子のプロセスで動かすスクリプトと、テストの中で読み込む部品も、同じ引き方にする
for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
  const run = childProcess[name];
  childProcess[name] = (file, args, options, ...rest) => {
    if (!Array.isArray(args)) return run(file, args, options, ...rest);
    const to = args.map((a, i) => (i < 2 && typeof a === 'string' && /\.m?js$/.test(a) ? moved(a) : a));
    if (typeof options === 'function') return run(file, to, options);
    // -e で部品を読み込む子のプロセスにも、同じ引き方を渡す
    return run(file, to.includes('-e') ? ['--require', __filename, ...to] : to, envOf(to, options), ...rest);
  };
}
syncBuiltinESMExports();
registerHooks?.({
  resolve(specifier, context, next) {
    try { return next(specifier, context); } catch (e) {
      let p = null;
      if (specifier.startsWith('file:')) p = url.fileURLToPath(specifier);
      else if (path.isAbsolute(specifier)) p = specifier;
      else if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) p = url.fileURLToPath(new URL(specifier, context.parentURL));
      const to = p && moved(p);
      if (!to || to === p) throw e;
      return next(url.pathToFileURL(to).href, context);
    }
  },
});
