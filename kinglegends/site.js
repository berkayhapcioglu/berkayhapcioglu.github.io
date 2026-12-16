// Dil: önce oyuncunun seçtiği (localStorage, wiki ile aynı anahtar), sonra ?lang=, sonra cihaz dili (tr dışı her şey İngilizce).
(function () {
  var q = (location.search.match(/[?&]lang=(tr|en)/) || [])[1];
  var saved = null;
  try { saved = localStorage.getItem('klw-lang'); } catch (e) {}
  var dev = (navigator.language || 'en').toLowerCase().indexOf('tr') === 0 ? 'tr' : 'en';
  var lang = q || (saved === 'tr' || saved === 'en' ? saved : null) || (saved ? 'en' : dev);
  var root = document.documentElement;
  function apply(l) {
    root.setAttribute('data-lang', l);
    root.setAttribute('lang', l);
    var t = document.querySelector('meta[name="kl-title-' + l + '"]');
    if (t) document.title = t.content;
    document.dispatchEvent(new CustomEvent('kl-lang', { detail: l }));
  }
  apply(lang);
  window.klLang = function () { return root.getAttribute('data-lang'); };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.langbtn');
    if (!b) return;
    var l = klLang() === 'tr' ? 'en' : 'tr';
    try { localStorage.setItem('klw-lang', l); } catch (x) {}
    apply(l);
  });
  // Video: hareket azaltma açıksa oynatma
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.addEventListener('DOMContentLoaded', function () {
      document.querySelectorAll('video[autoplay]').forEach(function (v) { v.removeAttribute('autoplay'); v.pause(); });
    });
  }
})();
