// Sıralama sayfası: oyundaki herkese açık skor tablolarını (Firestore lb/{tablo}/scores, kural "allow read: if true")
// REST ile okur. Kural değişmez, giriş gerekmez. İlk 100, eşit skor aynı sırayı paylaşır (oyundaki gibi).
// Hafta: 1 Ocak 2024 pazartesisinden beri geçen hafta (UTC), oyundaki Endless.ThisWeek ile aynı.
(function () {
  var API = 'https://firestore.googleapis.com/v1/projects/king-legends/databases/(default)/documents/lb/';
  var LIMIT = 100, CACHE_MS = 5 * 60 * 1000;
  function week() {
    var now = new Date(), d0 = Date.UTC(2024, 0, 1);
    var today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    return Math.floor(Math.floor((today - d0) / 86400000) / 7);
  }
  var BOARDS = {
    power: { id: function () { return 'power_w' + week(); }, tr: ['En Güçlüler', 'Bu haftanın en yüksek Savaş Gücü.', 'Savaş Gücü'], en: ['Strongest', "This week's highest Battle Power.", 'Battle Power'] },
    endless: { id: function () { return 'endless_w' + week(); }, tr: ['Sonsuz Sefer', 'Bu hafta inilen en derin nokta.', 'Derinlik'], en: ['Endless March', "This week's deepest run.", 'Depth'] },
    tower: { id: function () { return 'tower'; }, tr: ['Sonsuz Kule', 'Tırmanılan en yüksek kat, tüm zamanlar.', 'Kat'], en: ['Endless Tower', 'Highest floor climbed, all time.', 'Floor'] },
    campaign: { id: function () { return 'campaign'; }, tr: ['Kırık Taç', 'Seferde geçilen en ileri bölüm.', 'Bölüm'], en: ['Broken Crown', 'Furthest campaign stage cleared.', 'Stage'] }
  };
  var ORDER = ['power', 'endless', 'tower', 'campaign'];
  var cur = (location.hash || '').replace('#', '');
  if (!BOARDS[cur]) cur = 'power';
  var N = window.KL_NAMES || { ep: [['', '']], ti: [['Kral', 'King']], nm: ['Aras'] };

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function L() { return window.klLang ? klLang() : 'tr'; }
  function li() { return L() === 'tr' ? 0 : 1; }
  function pick(a, i) { return a[Math.max(0, Math.min(a.length - 1, i | 0))]; }
  function name(raw) {
    var m = /^(\d+)\.(\d+)\.(\d+)$/.exec(raw || '');
    if (!m) return raw || '?';
    var e = pick(N.ep, +m[1])[li()], t = pick(N.ti, +m[2])[li()], n = pick(N.nm, +m[3]);
    return (e ? e + ' ' : '') + t + ' ' + n;
  }
  function fmt(board, s) {
    if (board === 'campaign') { var n = Math.max(1, s); return Math.ceil(n / 10) + '-' + ((n - 1) % 10 + 1); }
    return s.toLocaleString(L() === 'tr' ? 'tr-TR' : 'en-US');
  }
  function val(f) { if (!f) return null; for (var k in f) return f[k]; return null; }

  function load(board, cb) {
    var id = BOARDS[board].id(), key = 'kl-lb-' + id;
    try {
      var c = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (c && Date.now() - c.t < CACHE_MS) return cb(null, c.rows);
    } catch (e) {}
    var body = { structuredQuery: { from: [{ collectionId: 'scores' }], orderBy: [{ field: { fieldPath: 'score' }, direction: 'DESCENDING' }], limit: LIMIT } };
    fetch(API + id + ':runQuery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) {
        var rows = [];
        (d || []).forEach(function (x) {
          if (!x.document) return;
          var f = x.document.fields || {};
          rows.push({ n: String(val(f.name) || ''), s: Number(val(f.score) || 0), p: String(val(f.plat) || '') });
        });
        try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), rows: rows })); } catch (e) {}
        cb(null, rows);
      })
      .catch(function (e) { cb(e); });
  }

  var box = document.getElementById('lb'), tabs = document.getElementById('lbtabs'), info = document.getElementById('lbinfo');
  function drawTabs() {
    tabs.innerHTML = ORDER.map(function (b) {
      return '<button type="button" data-b="' + b + '"' + (b === cur ? ' class="on"' : '') + '>' + esc(BOARDS[b][L()][0]) + '</button>';
    }).join('');
  }
  function draw() {
    drawTabs();
    var B = BOARDS[cur][L()], tr = L() === 'tr';
    info.textContent = B[1] + (cur === 'power' || cur === 'endless' ? (tr ? ' Hafta pazartesi 03:00\'te (TSİ) yenilenir.' : ' Resets every Monday 00:00 UTC.') : '');
    box.innerHTML = '<p class="muted">' + (tr ? 'Yükleniyor…' : 'Loading…') + '</p>';
    var want = cur;
    load(cur, function (err, rows) {
      if (want !== cur) return;
      if (err) { box.innerHTML = '<p class="muted">' + (tr ? 'Sıralamaya şu an ulaşılamadı. Biraz sonra yeniden dene.' : "Couldn't reach the leaderboard right now. Try again in a moment.") + '</p>'; return; }
      if (!rows.length) { box.innerHTML = '<p class="muted">' + (tr ? 'Bu hafta henüz kimse yok. İlk sen ol!' : 'Nobody here yet this week. Be the first!') + '</p>'; return; }
      var html = '<table><tr><th>#</th><th>' + (tr ? 'Hükümdar' : 'Ruler') + '</th><th class="s">' + esc(B[2]) + '</th></tr>';
      var rank = 0, prev = null;
      rows.forEach(function (r, i) {
        if (r.s !== prev) { rank = i + 1; prev = r.s; }
        var plat = r.p === 'ios' ? 'iPhone' : (r.p === 'android' ? 'Android' : '');
        html += '<tr class="t' + rank + '"><td class="n">' + rank + '</td><td>' + esc(name(r.n)) + (plat ? ' <small>' + plat + '</small>' : '') + '</td><td class="s">' + esc(fmt(cur, r.s)) + '</td></tr>';
      });
      box.innerHTML = html + '</table>';
    });
  }
  tabs.addEventListener('click', function (e) {
    var b = e.target.getAttribute && e.target.getAttribute('data-b');
    if (!b || !BOARDS[b]) return;
    cur = b;
    if (history.replaceState) history.replaceState(null, '', '#' + b);
    draw();
  });
  document.addEventListener('kl-lang', draw);
  draw();
})();
