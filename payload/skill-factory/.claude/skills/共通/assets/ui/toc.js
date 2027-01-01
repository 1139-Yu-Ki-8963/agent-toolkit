/* 目次の開閉。使う属性: nav に data-so-toc、開くボタンに data-so-toc-button。目次の中のリンクを押すと閉じる */
(function (SO) {
  function set(nav, open) {
    if (!nav) return;
    nav.classList.toggle('open', open);
    var b = nav.querySelector('[data-so-toc-button]');
    if (b) b.setAttribute('aria-expanded', String(open));
  }
  SO.toc = { set: set, close: function (nav) { set(nav, false); } };
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var nav = e.target.closest('[data-so-toc]');
    if (!nav) return;
    if (e.target.closest('[data-so-toc-button]')) set(nav, !nav.classList.contains('open'));
    else if (e.target.closest('a')) set(nav, false);
  });
})(window.SO = window.SO || {});
