// Token Radar's page: renders the sealed dataset window.RADAR into a board, a detail view
// per protocol, a filtered view and a live-tokens view. No network, no fetch: the data is the
// script tag above this one, written by main.ts from the same board as board.json.

(function () {
  'use strict';

  var D = window.RADAR;
  var view = document.getElementById('view');
  if (!D || !Array.isArray(D.rows)) {
    view.innerHTML = '<p class="empty">No radar data loaded.</p>';
    return;
  }

  var watchlist = new Set(D.watchlist || []);
  var bySlug = {};
  D.rows.forEach(function (r) { bySlug[r.slug] = r; });

  var state = { tab: 'board', q: '', category: '', chain: '', watchlist: false, sort: 'implied', detail: null };

  /* ---------- formatting ---------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function money(n) {
    if (n == null || !isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }

  function pct(v) {
    if (v == null || !isFinite(v)) return '—';
    var s = (v > 0 ? '+' : '') + v.toFixed(1) + '%';
    return '<span class="' + (v > 0 ? 'up' : v < 0 ? 'down' : '') + '">' + s + '</span>';
  }

  function ageText(days) {
    if (days == null) return '—';
    if (days < 30) return days + 'd';
    if (days < 365) return Math.round(days / 30) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }

  function mult(x) { return '×' + Number(x).toFixed(2); }

  /* ---------- header stats + filter options ---------- */

  var stats = document.getElementById('stats');
  stats.innerHTML =
    '<div><dt>Ranked</dt><dd>' + D.board_size + '</dd></div>' +
    '<div><dt>Watchlist</dt><dd>' + D.watchlist_size + '</dd></div>' +
    '<div><dt>Early finds</dt><dd>' + D.early_size + '</dd></div>' +
    '<div><dt>Live tokens</dt><dd>' + D.live_size + '</dd></div>' +
    '<div><dt>Snapshot</dt><dd>' + esc(D.as_of) + '</dd></div>';

  function fillSelect(id, values) {
    var sel = document.getElementById(id);
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v; o.textContent = v;
      sel.appendChild(o);
    });
  }
  var categories = Array.from(new Set(D.rows.map(function (r) { return r.category || 'Uncategorized'; }))).sort();
  var chains = Array.from(new Set(D.rows.reduce(function (a, r) { return a.concat(r.chains); }, []))).sort();
  fillSelect('category', categories);
  fillSelect('chain', chains);

  /* ---------- farm steps ---------- */

  // Each step is "Action. Cost: X. Time: Y." — split it back into its parts.
  function parseStep(s) {
    var costAt = s.indexOf(' Cost: ');
    var timeAt = s.indexOf(' Time: ');
    if (costAt < 0 || timeAt < 0) return { text: s, cost: '', time: '' };
    var text = s.slice(0, costAt);
    if (text.slice(-1) !== '.') text += '.';
    return {
      text: text,
      cost: s.slice(costAt + 7, timeAt),
      time: s.slice(timeAt + 7).replace(/\.$/, ''),
    };
  }

  /* ---------- board ---------- */

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (state.watchlist && !watchlist.has(r.slug)) return false;
      if (state.category && (r.category || 'Uncategorized') !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0)) return false;
      return true;
    });
    var key = state.sort;
    rows.sort(function (a, b) {
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd || a.rank - b.rank;
      if (key === 'change') return (b.change_7d == null ? -1e9 : b.change_7d) - (a.change_7d == null ? -1e9 : a.change_7d) || a.rank - b.rank;
      if (key === 'age') return (b.age_days == null ? -1 : b.age_days) - (a.age_days == null ? -1 : a.age_days) || a.rank - b.rank;
      return a.rank - b.rank;
    });
    return rows;
  }

  function boardHtml(rows) {
    if (rows.length === 0) return '<p class="empty">Nothing matches these filters.</p>';
    var h = '<table><thead><tr>' +
      '<th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num"><button type="button" data-sort="tvl">TVL</button></th>' +
      '<th class="num"><button type="button" data-sort="change">7-day</button></th>' +
      '<th class="num"><button type="button" data-sort="age">Age</button></th>' +
      '<th class="num"><button type="button" data-sort="implied">Implied value</button></th>' +
      '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span>' +
        (watchlist.has(r.slug) ? ' <span class="pill">watchlist</span>' : '') + '</td>' +
        '<td class="tag">' + esc(r.category || '—') + '</td>' +
        '<td class="tag">' + esc(r.chains.slice(0, 3).join(', ') || '—') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num value">' + money(r.implied_value_usd) + '</td>' +
        '</tr>';
    });
    return h + '</tbody></table>';
  }

  /* ---------- detail ---------- */

  function detailHtml(r) {
    var base = Math.round(r.tvl_usd * D.model.base_multiple);
    var steps = (r.farm_steps || []).map(function (s) {
      var p = parseStep(s);
      return '<li><div><div>' + esc(p.text) + '</div>' +
        '<div class="meta">Cost: <b>' + esc(p.cost) + '</b> &nbsp;·&nbsp; Time: <b>' + esc(p.time) + '</b></div></div></li>';
    }).join('');
    return '<article class="detail">' +
      '<a class="back" href="#/">&larr; Back to the board</a>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">Rank #' + r.rank + ' &nbsp;·&nbsp; ' + esc(r.slug) +
      (watchlist.has(r.slug) ? ' &nbsp;·&nbsp; <span class="pill">on the watchlist</span>' : '') + '</p>' +
      '<dl class="facts">' +
      '<div><dt>Implied value</dt><dd>' + money(r.implied_value_usd) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + pct(r.change_7d) + '</dd></div>' +
      '<div><dt>Age</dt><dd>' + ageText(r.age_days) + '</dd></div>' +
      '<div><dt>Category</dt><dd>' + esc(r.category || '—') + '</dd></div>' +
      '<div><dt>Chains</dt><dd>' + esc(r.chains.join(', ') || '—') + '</dd></div>' +
      '</dl>' +
      '<h3>Why this value</h3>' +
      '<div class="detail-cols"><div>' +
      '<table class="breakdown"><tbody>' +
      '<tr><td>Base — TVL × ' + D.model.base_multiple + '</td><td class="num">' + money(base) + '</td></tr>' +
      '<tr><td>Growth — 7-day ' + (r.change_7d == null ? 'unreported' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</td><td class="num">' + mult(r.growth_multiplier) + '</td></tr>' +
      '<tr><td>Maturity — ' + ageText(r.age_days) + ' with no token</td><td class="num">' + mult(r.maturity_multiplier) + '</td></tr>' +
      '<tr><td>Breadth — ' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '</td><td class="num">' + mult(r.breadth_multiplier) + '</td></tr>' +
      '<tr><td>Implied value</td><td class="num">' + money(r.implied_value_usd) + '</td></tr>' +
      '</tbody></table>' +
      '</div><div>' +
      '<h3>Farm plan — six steps</h3>' +
      '<ol class="steps">' + steps + '</ol>' +
      '</div></div>' +
      '</article>';
  }

  /* ---------- live tokens ---------- */

  function liveHtml() {
    var h = '<p class="note" style="margin:0 0 12px">These protocols already trade. The market sets ' +
      'their value — the model does not rank them, and they never enter the board.</p>' +
      '<table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">Market cap</th><th class="num">7-day</th></tr></thead><tbody>';
    D.live.forEach(function (r) {
      h += '<tr>' +
        '<td class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span> <span class="pill live">live</span></td>' +
        '<td class="tag">' + esc(r.category || '—') + '</td>' +
        '<td class="tag">' + esc(r.chains.slice(0, 3).join(', ') || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  /* ---------- render + routing ---------- */

  function render() {
    var controls = document.getElementById('controls');
    document.body.classList.toggle('detail-mode', !!state.detail);
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === state.tab);
    });
    if (state.tab === 'live') {
      controls.style.display = 'none';
      view.innerHTML = liveHtml();
      return;
    }
    if (state.detail) {
      var r = bySlug[state.detail];
      controls.style.display = 'none';
      view.innerHTML = r ? detailHtml(r) : '<p class="empty">No such protocol on the board.</p>';
      return;
    }
    controls.style.display = '';
    var rows = filteredRows();
    var count = document.querySelector('.count');
    if (!count) {
      count = document.createElement('span');
      count.className = 'count';
      controls.appendChild(count);
    }
    count.textContent = 'Showing ' + rows.length + ' of ' + D.board_size;
    view.innerHTML = boardHtml(rows);
  }

  function route() {
    var h = window.location.hash || '';
    state.detail = null;
    state.tab = 'board';
    if (h.indexOf('#/detail/') === 0) {
      state.detail = decodeURIComponent(h.slice(9));
    } else if (h.indexOf('#/filter/') === 0) {
      state.category = decodeURIComponent(h.slice(9));
      document.getElementById('category').value = state.category;
    } else if (h === '#/live') {
      state.tab = 'live';
    }
    render();
  }

  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.detail = null;
      state.tab = b.getAttribute('data-tab');
      window.location.hash = state.tab === 'live' ? '#/live' : '#/';
      render();
    });
  });

  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });
  document.getElementById('category').addEventListener('change', function (e) { state.category = e.target.value; render(); });
  document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
  document.getElementById('watchlist').addEventListener('change', function (e) { state.watchlist = e.target.checked; render(); });
  document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; render(); });

  view.addEventListener('click', function (e) {
    var sortBtn = e.target.closest('button[data-sort]');
    if (sortBtn) {
      state.sort = sortBtn.getAttribute('data-sort');
      document.getElementById('sort').value = state.sort;
      render();
      return;
    }
    var tr = e.target.closest('tr[data-slug]');
    if (tr) window.location.hash = '#/detail/' + encodeURIComponent(tr.getAttribute('data-slug'));
  });

  window.addEventListener('hashchange', route);
  route();
})();
