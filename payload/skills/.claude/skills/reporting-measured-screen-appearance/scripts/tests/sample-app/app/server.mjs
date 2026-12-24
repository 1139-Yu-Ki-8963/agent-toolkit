// 架空の注文のアプリ。ログイン、権限の違う利用者(店員と店長)、案件の css と外の css で見た目が決まる画面を持つ。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const usersFile = process.env.USERS_ENV || path.join(ROOT, 'e2e', 'secrets', 'users.env');
const env = fs.existsSync(usersFile) ? parseEnv(fs.readFileSync(usersFile, 'utf8')) : {};
// 利用者の数を決め打ちにしないため、ID の変数の名前から、利用者ごとの共通の名前を取り出す
const users = Object.keys(env).map((k) => k.match(/^E2E_USER_([A-Z0-9_]+)_ID$/)?.[1]).filter(Boolean).map((k) => ({ id: env[`E2E_USER_${k}_ID`], pw: env[`E2E_USER_${k}_PASSWORD`], role: env[`E2E_USER_${k}_ROLE`] }));
const sessions = new Map();
const head = (title) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="/static/app.css"><link rel="stylesheet" href="/_lib/ui-kit.css"></head><body>`;
const page = (title, body) => `${head(title)}<h1>${title}</h1>${body}</body></html>`;
const send = (res, status, body, type = 'text/html; charset=utf-8') => { res.statusCode = status; res.setHeader('content-type', type); res.end(body); };
// 同じ localhost の、ほかのアプリの cookie が一緒に届くことがあるので、sid の値だけを取り出す
const cookieOf = (req) => (req.headers.cookie || '').match(/sid=([a-f0-9]+)/)?.[1];
const roleOf = (req) => sessions.get(cookieOf(req));
// 画面ごとに開ける権限のグループ。null は、どの利用者も開けない
const ACCESS = { '/orders/search': ['店員', '店長'], '/orders/plain': ['店員', '店長'], '/admin/users': ['店長'], '/nobody/zone': null };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/static/app.css') return send(res, 200, fs.readFileSync(path.join(HERE, 'public', 'app.css')), 'text/css; charset=utf-8');
  // 外の css。リポジトリの中のファイル(vendor/ui-kit/ui-kit.css)を、リポジトリの css のパスと違う URL で配る
  if (u.pathname === '/_lib/ui-kit.css') return send(res, 200, fs.readFileSync(path.join(ROOT, 'vendor', 'ui-kit', 'ui-kit.css')), 'text/css; charset=utf-8');
  if (u.pathname === '/login' && req.method === 'GET') return send(res, 200, page('ログイン', '<form method="post" action="/login"><label>ユーザー名<input name="u"></label><label>パスワード<input name="p" type="password"></label><button type="submit" class="btn">ログインする</button></form>'));
  if (u.pathname === '/login' && req.method === 'POST') {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      const f = new URLSearchParams(data);
      const hit = users.find((x) => x.id === f.get('u') && x.pw === f.get('p'));
      if (!hit) return send(res, 401, page('ログイン', '<p class="message">ユーザー名かパスワードが違います</p>'));
      const sid = Math.random().toString(16).slice(2);
      sessions.set(sid, hit.role);
      res.statusCode = 302; res.setHeader('set-cookie', `sid=${sid}; Path=/`); res.setHeader('location', '/orders/search'); res.end();
    });
    return;
  }
  const role = roleOf(req);
  if (!role) { res.statusCode = 302; res.setHeader('location', '/login'); return res.end(); }
  if (u.pathname in ACCESS) {
    const allowed = ACCESS[u.pathname];
    if (!allowed || !allowed.includes(role)) return send(res, 403, page('権限がありません', '<p class="message">この画面を開く権限がありません。</p>'));
  } else return send(res, 404, page('なし', ''));
  if (u.pathname === '/orders/plain') return send(res, 200, page('注文の一覧', '<p>案件の css だけで見た目が決まる画面です。</p><table class="list"><thead><tr><th>番号</th><th>品名</th></tr></thead><tbody><tr><td>1</td><td>りんご</td></tr><tr><td>2</td><td>みかん</td></tr></tbody></table>'));
  if (u.pathname === '/orders/search') return send(res, 200, page('注文の検索', '<form><label>品名<input name="q" type="text"></label><label>状態<select><option>すべて</option></select></label><button type="button" class="btn btn-primary">検索</button><x-button class="primary">クリア</x-button></form><div class="message">3 件見つかりました</div><table class="list"><thead><tr><th>番号</th><th>品名</th></tr></thead><tbody><tr><td>1</td><td>りんご</td></tr></tbody></table>'));
  return send(res, 200, page('ユーザーの管理', '<p>店長だけが開ける画面です。</p><button type="button" class="btn btn-primary">追加</button>'));
}).listen(Number(process.env.PORT), '127.0.0.1');
