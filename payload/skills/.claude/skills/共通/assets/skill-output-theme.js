/* 明るい表示と暗い表示の切り替えのボタン。skill-output.css の写しと一緒に、出力の HTML の <head> の中に写す。手で直さない */
(() => {
  const root = document.documentElement;
  try { const saved = localStorage.getItem('so-theme'); if (saved === 'light' || saved === 'dark') root.dataset.theme = saved; } catch {}
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const now = () => root.dataset.theme || (mq.matches ? 'dark' : 'light');
  const add = () => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'so-btn so-theme-toggle';
    btn.setAttribute('aria-label', '明るい表示と暗い表示を切り替える');
    const show = () => { btn.textContent = now() === 'dark' ? '☀' : '☾'; };
    btn.addEventListener('click', () => {
      root.dataset.theme = now() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('so-theme', root.dataset.theme); } catch {}
      show();
    });
    mq.addEventListener('change', show);
    show();
    document.body.appendChild(btn);
  };
  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
})();
