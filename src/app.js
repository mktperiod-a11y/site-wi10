// 표 정렬, 혜택 필터, 갱신 후 첫 방문 시 바뀐 칸 강조, 상대 시간. JS가 없어도 내용은 HTML에 있다.
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v);
    } catch (e) { return null; } }

  var t = document.getElementById('rank');
  if (t) {
    var tb = t.tBodies[0];
    var heads = t.querySelectorAll('th[data-sort]');
    Array.prototype.forEach.call(heads, function (th) {
      th.querySelector('button').addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        var asc = key === 'rank' ? th.getAttribute('aria-sort') !== 'ascending' : th.getAttribute('aria-sort') === 'descending';
        Array.prototype.forEach.call(heads, function (h) { h.setAttribute('aria-sort', 'none'); });
        th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
        var rows = Array.prototype.slice.call(tb.rows);
        rows.sort(function (a, b) {
          var x = parseFloat(a.dataset[key]), y = parseFloat(b.dataset[key]);
          return (asc ? x - y : y - x) || a.dataset.rank - b.dataset.rank;
        });
        rows.forEach(function (r) { tb.appendChild(r); });
      });
    });
    // 줄의 링크·버튼 밖을 누르면 상세 페이지로 이동(키보드는 업체 로고 링크로 이동 가능)
    tb.addEventListener('click', function (e) {
      if (e.target.closest('a,button')) return;
      var tr = e.target.closest('tr[data-href]');
      if (tr) location.href = tr.getAttribute('data-href');
    });
    var time = document.querySelector('time[data-rel]');
    if (time) {
      var stamp = time.getAttribute('datetime');
      var mins = Math.round((Date.now() - new Date(stamp)) / 60000);
      if (mins >= 0) {
        var rel = mins < 60 ? mins + '분 전' : mins < 1440 ? Math.floor(mins / 60) + '시간 전' : Math.floor(mins / 1440) + '일 전';
        time.textContent = time.textContent + ' (' + rel + ')';
      }
      if (!reduce && store('whi-seen') !== stamp) document.body.classList.add('flash');
      store('whi-seen', stamp);
    }
  }

  // 다른 업체 보기: 넘칠 때만 좌우 버튼 표시
  var row = document.querySelector('.orow'), nav = document.querySelector('.onav');
  if (row && nav) {
    var sync = function () { nav.hidden = row.scrollWidth <= row.clientWidth + 2; };
    sync(); window.addEventListener('resize', sync);
    nav.addEventListener('click', function (e) {
      var bt = e.target.closest('button'); if (!bt) return;
      row.scrollBy({ left: +bt.getAttribute('data-d') * row.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
    });
  }

  // 웹 순위 차트: 가리키거나 누른 지점의 날짜·순위 표시
  var wc = document.querySelector('.wchart[data-pts]');
  if (wc) {
    var dot = wc.parentNode.querySelector('.wdot');
    if (dot) { dot.style.left = dot.getAttribute('data-x') + '%'; dot.style.top = dot.getAttribute('data-y') + '%';
    dot.className += ' on'; }
    var pts = wc.getAttribute('data-pts').split(','), tip = wc.parentNode.querySelector('.wtip');
    var show = function (ev) {
      var r = wc.getBoundingClientRect(), cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      var i = Math.max(0, Math.min(pts.length - 1, Math.round(cx / r.width * (pts.length - 1))));
      var p = pts[i].split(':');
      tip.textContent = p[0] + ' · ' + Number(p[1]).toLocaleString() + '위';
      tip.style.left = Math.min(r.width - 90, Math.max(0, cx - 45)) + 'px'; tip.hidden = false;
    };
    wc.addEventListener('mousemove', show); wc.addEventListener('touchstart', show, { passive: true });
    wc.addEventListener('mouseleave', function () { tip.hidden = true; });
  }

  var f = document.querySelector('.filters');
  if (f) {
    f.hidden = false;
    var empty = document.querySelector('.empty');
    f.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      Array.prototype.forEach.call(f.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', x === b); });
      var k = b.getAttribute('data-f'), n = 0;
      Array.prototype.forEach.call(document.querySelectorAll('.btab tbody tr'), function (r) {
        var show = !k || (' ' + r.dataset.k + ' ').indexOf(' ' + k + ' ') >= 0;
        r.hidden = !show; if (show) n++;
      });
      empty.hidden = n > 0;
    });
    // 혜택 정렬: 순위순 / 혜택순(가입 포인트 큰 순, 같으면 순위순)
    var sb = document.getElementById('bsort');
    if (sb) {
      var bwrap = sb.parentNode, menu = document.getElementById('bsortm');
      var items = Array.prototype.slice.call(menu.querySelectorAll('button'));
      bwrap.hidden = false;
      var setOpen = function (v) { menu.hidden = !v; sb.setAttribute('aria-expanded', v); };
      var focusCur = function () { (menu.querySelector('[aria-checked="true"]') || items[0]).focus(); };
      var apply = function (val) {
        var body = document.querySelector('.btab tbody');
        var rs = Array.prototype.slice.call(body.rows);
        rs.sort(function (a, b) {
          return (val === 'pt' ? b.dataset.pt - a.dataset.pt : 0) || a.dataset.rank - b.dataset.rank;
        });
        rs.forEach(function (r) { body.appendChild(r); });
        items.forEach(function (x) {
          x.setAttribute('aria-checked', x.dataset.v === val);
          if (x.dataset.v === val) sb.querySelector('.bv').textContent = x.textContent;
        });
      };
      sb.addEventListener('click', function () { var o = menu.hidden; setOpen(o); if (o) focusCur(); });
      sb.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); focusCur(); }
      });
      menu.addEventListener('click', function (e) {
        var x = e.target.closest('button'); if (!x) return;
        apply(x.dataset.v); setOpen(false); sb.focus();
      });
      menu.addEventListener('keydown', function (e) {
        var i = items.indexOf(document.activeElement), n = items.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n].focus();
        } else if (e.key === 'Escape') { setOpen(false); sb.focus(); }
        else if (e.key === 'Tab') setOpen(false);
      });
      document.addEventListener('click', function (e) { if (!bwrap.contains(e.target)) setOpen(false); });
    }
    // 혜택 줄의 링크 밖을 누르면 업체 상세로
    var bt = document.querySelector('.btab tbody');
    if (bt) bt.addEventListener('click', function (e) {
      if (e.target.closest('a,button')) return;
      var tr = e.target.closest('tr[data-href]');
      if (tr) location.href = tr.getAttribute('data-href');
    });
  }
})();
