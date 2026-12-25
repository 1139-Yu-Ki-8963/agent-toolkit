// テスト用の架空のアプリ。環境変数 RSC_VARIANT が a は元のまま、b は色と高さを変えた画面、c は /admin をだれにも見せない画面。
import http from 'node:http';
const variant = process.env.RSC_VARIANT || 'a';
let counter = 0;
const page = (body, css = '') => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>架空商店</title><style>body{font-family:sans-serif;margin:24px}${css}</style></head><body>${body}</body></html>`;
const rows = (n) => Array.from({ length: n }, (_, i) => `<p>注文 ${i + 1}</p>`).join('');
const pages = {
  '/': () => page('<h1>注文の一覧</h1><p class="box">2 件</p>', `.box{padding:16px;background:${variant === 'b' ? '#dbe8f5' : '#e3e3e3'}}`),
  '/tall': () => page(`<h1>長い画面</h1>${rows(variant === 'b' ? 40 : 30)}`),
  '/same': () => page('<h1>変えない画面</h1><p id="t"></p><p id="r"></p><script>t.textContent=new Date().toISOString();r.textContent=Math.random()</script>'),
  '/jitter': () => page(`<h1>揺れる画面</h1><p>値: <span id="j">${++counter}</span></p>`),
};
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x').pathname;
  const user = /user=([a-z]+)/.exec(req.headers.cookie || '')?.[1];
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (url === '/login' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => { const name = String(new URLSearchParams(body).get('id')).split('.')[0]; res.writeHead(302, { 'set-cookie': `user=${name}; Path=/`, location: '/home' }); res.end(); });
    return;
  }
  if (url === '/login') return res.end(page('<h1>ログイン</h1><form method="post" action="/login"><label>ID<input type="text" name="id"></label><label>パスワード<input type="password" name="pw"></label><button>入る</button></form>'));
  if (url === '/home') return res.end(page('<h1>ホーム</h1>'));
  // 末尾の / へ転送した先が 404 の画面。見出しに権限の文を持たない。
  if (url === '/moved') { res.writeHead(301, { location: '/moved/' }); return res.end(); }
  if (url === '/admin') {
    if (user !== 'boss' || variant === 'c') { res.statusCode = 403; return res.end(page('<h1>権限がありません</h1>')); }
    return res.end(page('<h1>管理の画面</h1>'));
  }
  if (!pages[url]) { res.statusCode = 404; return res.end(page('なし')); }
  return res.end(pages[url]());
}).listen(Number(process.env.PORT), '127.0.0.1');
