// 目的: 共有の側のテストが、実際に読んだファイルのパス(行「R」)と、写した元と先(行「C」)を、記録のファイルに書く。置き場.mjs の recordSharedTests が、node の --import に渡して使う。
// 引数: なし(node --import "<このファイル>" の形で読み込む)
// 読むもの: 環境変数 SHARED_TEST_READ_LOG(記録のファイルのパス。ないときは、何もしない)
// 書くもの: 記録のファイル(追記)
// 終了コード: なし
// 読んだと書くのは、中身を読む呼び出し(readFile、読む向きの open、createReadStream、import と require)のパスだけ。
// copyFile と cp は、読んだと書かずに、元と先の組を書く。写した先が読まれたときだけ、置き場.mjs が、元を読んだファイルに数える。
// 補助 部品.mjs の skillOf が、写しどうしの中身を比べるために読む呼び出しは、書かない(比べただけの中身は、テストが調べた中身でない)。
// node のほかのコマンド(sqlite3 など)が読んだファイルは、書けない。書けなかったファイルは、記録に入らず、違反のまま残る。
import fs from 'node:fs'; import path from 'node:path'; import { registerHooks, syncBuiltinESMExports } from 'node:module'; import { fileURLToPath } from 'node:url';
const log = process.env.SHARED_TEST_READ_LOG;
if (log) {
  const fd = fs.openSync(log, 'a'); const write = fs.writeSync.bind(fs);
  const real = (s) => { let at = path.resolve(s); const rest = []; while (at !== path.dirname(at)) { try { return path.join(fs.realpathSync(at), ...rest); } catch { rest.unshift(path.basename(at)); at = path.dirname(at); } } return path.resolve(s); };
  const str = (p) => { const s = p instanceof URL ? fileURLToPath(p) : Buffer.isBuffer(p) ? p.toString() : String(p); return s.startsWith('file:') ? fileURLToPath(s) : s; };
  const copied = (a, b) => { try { if (/\bskillOf\b/.test(new Error().stack ?? '')) return; write(fd, `C\t${real(str(a))}\t${real(str(b))}\n`); } catch { /* 書けない組は、記録に入れない */ } };
  const note = (p) => { try { if (p == null || typeof p === 'number' || (typeof p === 'object' && !(p instanceof URL) && !Buffer.isBuffer(p))) return; if (/\bskillOf\b/.test(new Error().stack ?? '')) return;
    write(fd, `R\t${real(str(p))}\n`); } catch { /* 書けないパスは、記録に入れない */ } };
  const reading = (flags) => flags == null || (typeof flags === 'string' ? flags.startsWith('r') : (flags & 3) === 0);
  const wrap = (obj, name, pick) => { const f = obj[name]; if (typeof f !== 'function') return; obj[name] = function (...a) { if (pick(a)) note(a[0]); return f.apply(this, a); }; };
  for (const o of [fs, fs.promises]) { wrap(o, 'readFile', () => true); wrap(o, 'open', (a) => reading(typeof a[1] === 'function' ? null : a[1])); }
  wrap(fs, 'readFileSync', () => true); wrap(fs, 'createReadStream', () => true); wrap(fs, 'openSync', (a) => reading(a[1]));
  for (const [o, names] of [[fs, ['copyFile', 'copyFileSync', 'cp', 'cpSync']], [fs.promises, ['copyFile', 'cp']]]) for (const name of names) { const f = o[name]; if (typeof f !== 'function') continue; o[name] = function (...a) { copied(a[0], a[1]); return f.apply(this, a); }; }
  syncBuiltinESMExports();
  registerHooks({ load(url, context, next) { if (url.startsWith('file:')) note(url); return next(url, context); } });
}
