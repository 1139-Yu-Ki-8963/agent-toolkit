/* 行や見出しを押して、続きを開閉する。使う属性: 押す要素に data-so-disclosure と aria-controls(開く要素の id)と aria-expanded。中のリンクを押したときは開閉しない */
(function (SO) {
  function set(el, open) {
    var body = document.getElementById(el.getAttribute('aria-controls'));
    if (!body) return;
    el.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
  }
  function toggle(el) { set(el, el.getAttribute('aria-expanded') !== 'true'); }
  SO.disclosure = { set: set, toggle: toggle };
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-so-disclosure]');
    if (el && !(e.target.closest('a') && el !== e.target.closest('a'))) toggle(el);
  });
  document.addEventListener('keydown', function (e) {
    /* button は、ブラウザが Enter と空白で click を出す */
    if (!e.target.matches || !e.target.matches('[data-so-disclosure]:not(button)')) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e.target); }
  });
})(window.SO = window.SO || {});
