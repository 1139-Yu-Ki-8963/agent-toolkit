/* 1 枚の HTML の中の表示の切り替え。使うクラスと属性: 表示に class="view" と id、目次の項目に data-v。SO.views.show(表示の要素, 項目の data-v) を画面が呼ぶ */
(function (SO) {
  SO.views = {
    show: function (view, key) {
      document.querySelectorAll('.view').forEach(function (v) { v.hidden = v !== view; });
      document.querySelectorAll('[data-so-toc] [data-v]').forEach(function (a) {
        var on = a.getAttribute('data-v') === key;
        a.classList.toggle('on', on);
        if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      document.querySelectorAll('[data-so-toc]').forEach(SO.toc.close);
    }
  };
})(window.SO = window.SO || {});
