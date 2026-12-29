import { AnimeItem } from '../types';
import { getCategoryMeta } from '../data/constants';

export function getOfflineCategoryOptions(animeList: Array<Pick<AnimeItem, 'category'>>) {
  return [...new Set(animeList.map(anime => anime.category || 'misc'))]
    .sort((a, b) => a.localeCompare(b))
    .map(key => ({ key, label: getCategoryMeta(key).label, icon: getCategoryMeta(key).icon }));
}

export function exportOfflineHTML(animeList: AnimeItem[]) {
  const total = animeList.length;
  const done = animeList.filter(a => a.status === 'done').length;
  const watching = animeList.filter(a => a.status === 'watching').length;
  const paused = animeList.filter(a => a.status === 'paused' || a.status === 'partial').length;
  const later = animeList.filter(a => a.status === 'watchlater' || a.status === 'upcoming').length;
  const activeTotal = total - later;
  const percent = activeTotal > 0 ? Math.round((done / activeTotal) * 100) : 0;
  const dateStr = new Date().toLocaleDateString('ar-SA', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  // Escape '<' so a title/synopsis containing </script> cannot break out of the inline script
  const animeListJson = JSON.stringify(animeList, null, 2).replace(/</g, '\\u003c');
  const categoryOptions = getOfflineCategoryOptions(animeList);
  const categoryOptionsJson = JSON.stringify(categoryOptions).replace(/</g, '\\u003c');

  const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>السجل الشامل للأنميات V15 — Offline Local Database</title>
  <style>
    :root {
      --bg-main: #020617;
      --bg-card: rgba(15, 23, 42, 0.85);
      --bg-card-hover: rgba(30, 41, 59, 0.9);
      --border-color: rgba(139, 92, 246, 0.15);
      --border-hover: rgba(168, 85, 247, 0.4);
      --accent-purple: #9333ea;
      --accent-purple-glow: rgba(147, 51, 234, 0.3);
      --accent-emerald: #10b981;
      --accent-amber: #f59e0b;
      --text-main: #f8fafc;
      --text-muted: #94a3b8;
      --text-sub: #64748b;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: var(--bg-main);
      color: var(--text-main);
      font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans Arabic', sans-serif;
      min-height: 100vh;
      line-height: 1.5;
      padding-bottom: 5rem;
    }
    .header-wrapper {
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(2, 6, 23, 0.92);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid rgba(139, 92, 246, 0.2);
      padding: 1.25rem 1rem;
    }
    .container {
      max-width: 1280px;
      margin: 0 auto;
      padding: 0 1rem;
    }
    .offline-badge-bar {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      background: rgba(147, 51, 234, 0.15);
      border: 1px solid rgba(168, 85, 247, 0.3);
      padding: 0.3rem 0.75rem;
      border-radius: 9999px;
      font-size: 0.75rem;
      color: #c084fc;
      font-weight: 600;
      letter-spacing: 0.05em;
      margin-bottom: 0.5rem;
    }
    .offline-indicator {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #10b981;
      box-shadow: 0 0 8px #10b981;
    }
    h1 {
      font-size: 1.85rem;
      font-weight: 800;
      color: #f8fafc;
      letter-spacing: -0.02em;
    }
    .subtitle {
      font-size: 0.85rem;
      color: var(--text-muted);
      margin-top: 0.2rem;
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-top: 1rem;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.5rem 0.9rem;
      border-radius: 0.6rem;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid transparent;
      transition: all 0.2s;
      user-select: none;
    }
    .btn-primary {
      background: #7e22ce;
      color: #fff;
      border-color: #9333ea;
    }
    .btn-primary:hover { background: #9333ea; }
    .btn-secondary {
      background: rgba(15, 23, 42, 0.8);
      color: #cbd5e1;
      border-color: #334155;
    }
    .btn-secondary:hover { background: rgba(30, 41, 59, 0.9); color: #fff; }
    .btn-danger {
      background: rgba(153, 27, 27, 0.4);
      color: #fca5a5;
      border-color: rgba(239, 68, 68, 0.4);
    }
    .btn-danger:hover { background: rgba(185, 28, 28, 0.7); }
    .progress-box {
      margin-top: 1.25rem;
    }
    .progress-bar-bg {
      height: 10px;
      background: #090d16;
      border-radius: 9999px;
      overflow: hidden;
      border: 1px solid #1e293b;
      margin-top: 0.4rem;
      padding: 1px;
    }
    .progress-bar-fill {
      height: 100%;
      background: linear-gradient(90deg, #10b981, #2dd4bf);
      border-radius: 9999px;
      transition: width 0.5s ease;
      box-shadow: 0 0 10px rgba(16, 185, 129, 0.5);
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 0.5rem;
      margin-top: 1rem;
    }
    .stat-card {
      background: rgba(15, 23, 42, 0.7);
      border: 1px solid rgba(139, 92, 246, 0.15);
      border-radius: 0.75rem;
      padding: 0.6rem 0.4rem;
      text-align: center;
    }
    .stat-val { font-size: 1.25rem; font-weight: 800; font-family: monospace; }
    .stat-lbl { font-size: 0.7rem; color: var(--text-muted); margin-top: 0.15rem; }

    /* Controls Bar */
    .controls-bar {
      background: rgba(2, 6, 23, 0.6);
      border-bottom: 1px solid rgba(139, 92, 246, 0.1);
      padding: 1rem 0;
      margin-bottom: 1.5rem;
    }
    .search-input {
      width: 100%;
      max-width: 400px;
      background: #090d16;
      border: 1px solid #1e293b;
      border-radius: 0.75rem;
      padding: 0.55rem 1rem;
      color: #f8fafc;
      font-size: 0.85rem;
      outline: none;
      transition: border 0.2s;
    }
    .search-input:focus { border-color: #9333ea; }
    .sort-select {
      background: #090d16;
      border: 1px solid #1e293b;
      border-radius: 0.75rem;
      padding: 0.55rem 0.8rem;
      color: #cbd5e1;
      font-size: 0.8rem;
      outline: none;
      cursor: pointer;
    }
    .chips-group {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      margin-top: 0.75rem;
    }
    .chip {
      background: rgba(15, 23, 42, 0.6);
      border: 1px solid #1e293b;
      color: #94a3b8;
      padding: 0.35rem 0.75rem;
      border-radius: 0.5rem;
      font-size: 0.75rem;
      cursor: pointer;
      transition: all 0.2s;
      display: flex;
      align-items: center;
      gap: 0.3rem;
    }
    .chip:hover { color: #f8fafc; border-color: #475569; }
    .chip.active {
      background: #7e22ce;
      color: #fff;
      border-color: #a855f7;
      box-shadow: 0 0 10px rgba(168, 85, 247, 0.3);
    }
    
    /* Peak Section */
    .peak-box {
      background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(147, 51, 234, 0.05) 100%);
      border: 1px solid rgba(245, 158, 11, 0.3);
      border-radius: 1rem;
      padding: 1.25rem;
      margin-bottom: 2rem;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    }
    .peak-tag {
      background: rgba(2, 6, 23, 0.85);
      border: 1px solid rgba(245, 158, 11, 0.3);
      padding: 0.4rem 0.75rem;
      border-radius: 0.6rem;
      font-size: 0.8rem;
      color: #fde68a;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      box-shadow: 0 2px 8px rgba(0,0,0,0.4);
    }

    /* Category Headers */
    .category-title {
      font-size: 1.15rem;
      font-weight: 700;
      color: #f8fafc;
      margin: 1.5rem 0 0.75rem 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-right: 4px solid #9333ea;
      padding-right: 0.6rem;
    }

    /* Anime Cards Grid */
    .anime-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: 1rem;
      margin-bottom: 2rem;
    }
    .anime-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 0.85rem;
      padding: 1rem;
      transition: all 0.2s;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      position: relative;
    }
    .anime-card:hover {
      background: var(--bg-card-hover);
      border-color: var(--border-hover);
      transform: translateY(-2px);
    }
    .card-top {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
    }
    .card-thumb {
      width: 48px;
      height: 64px;
      object-fit: cover;
      border-radius: 0.4rem;
      border: 1px solid #1e293b;
      flex-shrink: 0;
      background: #090d16;
    }
    .card-details {
      flex: 1;
      min-width: 0;
    }
    .card-name {
      font-weight: 700;
      font-size: 0.95rem;
      color: #f8fafc;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .card-name-en {
      font-size: 0.75rem;
      color: var(--text-muted);
      font-family: monospace;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .card-meta {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin-top: 0.3rem;
      flex-wrap: wrap;
    }
    .status-badge {
      font-size: 0.7rem;
      padding: 0.2rem 0.5rem;
      border-radius: 0.4rem;
      font-weight: 700;
      font-family: monospace;
    }
    .rating-badge {
      background: rgba(245, 158, 11, 0.15);
      color: #fbbf24;
      border: 1px solid rgba(245, 158, 11, 0.3);
      font-size: 0.7rem;
      padding: 0.15rem 0.45rem;
      border-radius: 0.4rem;
      font-weight: 700;
    }
    .card-progress {
      height: 6px;
      background: #090d16;
      border-radius: 9999px;
      overflow: hidden;
      border: 1px solid #1e293b;
      margin-top: 0.4rem;
    }
    .card-progress-bar {
      height: 100%;
      border-radius: 9999px;
      transition: width 0.3s ease;
    }
    .card-desc {
      font-size: 0.8rem;
      color: #cbd5e1;
      line-height: 1.4;
      background: rgba(2, 6, 23, 0.4);
      padding: 0.6rem;
      border-radius: 0.5rem;
      border: 1px solid #1e293b;
      margin-top: 0.3rem;
    }
    .card-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      margin-top: 0.4rem;
      padding-top: 0.5rem;
      border-top: 1px solid rgba(255,255,255,0.05);
    }
    .quick-btn {
      background: rgba(147, 51, 234, 0.2);
      border: 1px solid rgba(168, 85, 247, 0.3);
      color: #d8b4fe;
      padding: 0.25rem 0.6rem;
      border-radius: 0.4rem;
      font-size: 0.75rem;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s;
    }
    .quick-btn:hover {
      background: #9333ea;
      color: #fff;
    }

    /* Table View for Offline Database Log */
    .table-container {
      background: rgba(15, 23, 42, 0.8);
      border: 1px solid #1e293b;
      border-radius: 0.85rem;
      overflow-x: auto;
      margin-bottom: 2rem;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      text-align: right;
      font-size: 0.85rem;
    }
    table.data-table th {
      background: #090d16;
      color: #94a3b8;
      padding: 0.75rem 1rem;
      font-weight: 600;
      border-bottom: 1px solid #1e293b;
    }
    table.data-table td {
      padding: 0.75rem 1rem;
      border-bottom: 1px solid rgba(30, 41, 59, 0.6);
      color: #cbd5e1;
    }
    table.data-table tr:hover td {
      background: rgba(30, 41, 59, 0.4);
    }

    /* System Notification Toast */
    .toast {
      position: fixed;
      bottom: 2rem;
      left: 50%;
      transform: translateX(-50%);
      background: #090d16;
      border: 1px solid #ef4444;
      color: #fca5a5;
      padding: 0.75rem 1.25rem;
      border-radius: 0.75rem;
      font-size: 0.85rem;
      font-weight: 600;
      box-shadow: 0 10px 30px rgba(0,0,0,0.8);
      z-index: 100;
      display: none;
      text-align: center;
      max-width: 90%;
    }
  </style>
</head>
<body>
  <!-- Header -->
  <header class="header-wrapper">
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 1rem;">
        <div>
          <div class="offline-badge-bar">
            <span class="offline-indicator"></span>
            <span>OFFLINE LOCAL DATABASE INTERFACE — V15</span>
          </div>
          <h1>السجل الشامل للأنميات</h1>
          <p class="subtitle">نسخة محلية مستقلة بالكامل • السجل محفوظ محلياً (${dateStr})</p>
        </div>

        <div class="header-actions">
          <button class="btn btn-secondary" onclick="toggleViewMode()" id="viewModeBtn">
            📊 عرض الجدول البرمجي
          </button>
          <button class="btn btn-secondary" onclick="triggerOfflineNotice('add')">
            ➕ إضافة أنمي (غير متاح أوفلاين)
          </button>
          <button class="btn btn-secondary" onclick="triggerOfflineNotice('ai')">
            🤖 المساعد الذكي (غير متاح أوفلاين)
          </button>
          <button class="btn btn-danger" onclick="clearLocalCache()">
            🧹 مسح التخزين المؤقت
          </button>
        </div>
      </div>

      <!-- Global Progress -->
      <div class="progress-box">
        <div style="display: flex; justify-content: space-between; font-size: 0.85rem; font-weight: 700;">
          <span style="color: #cbd5e1;">إجمالي التقدم في المشاهدة:</span>
          <span style="color: #34d399;" id="globalPercentText">${percent}%</span>
        </div>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill" id="globalProgressBar" style="width: ${percent}%;"></div>
        </div>
      </div>

      <!-- Stats Grid -->
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-val" style="color: #f8fafc;" id="statTotal">${total}</div><div class="stat-lbl">الإجمالي</div></div>
        <div class="stat-card"><div class="stat-val" style="color: #34d399;" id="statDone">${done}</div><div class="stat-lbl">مكتمل</div></div>
        <div class="stat-card"><div class="stat-val" style="color: #fbbf24;" id="statWatching">${watching}</div><div class="stat-lbl">يتابع حالياً</div></div>
        <div class="stat-card"><div class="stat-val" style="color: #fb7185;" id="statPaused">${paused}</div><div class="stat-lbl">متوقف</div></div>
        <div class="stat-card"><div class="stat-val" style="color: #fdba74;" id="statLater">${later}</div><div class="stat-lbl">للمشاهدة لاحقاً</div></div>
      </div>
    </div>
  </header>

  <!-- Controls Bar -->
  <div class="controls-bar">
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem;">
        <input
          type="text"
          id="searchInput"
          class="search-input"
          placeholder="🔍 بحث سريع في السجل المحلي (عربي / English)..."
          oninput="handleSearch(this.value)"
        />

        <select id="sortSelect" class="sort-select" onchange="handleSort(this.value)">
          <option value="default">الترتيب الافتراضي</option>
          <option value="rating">أعلى التقييمات ★</option>
          <option value="episodes">أكثر الحلقات 🎬</option>
          <option value="name">أبجدياً (الاسم)</option>
        </select>
      </div>

      <!-- Category Filter Chips -->
      <div class="chips-group" id="categoryChips"></div>
    </div>
  </div>

  <!-- Main Container -->
  <main class="container">
    <!-- Peak Masterpieces Section -->
    <div id="peakSection" class="peak-box"></div>

    <!-- Cards View -->
    <div id="cardsView">
      <div id="animeContainer"></div>
    </div>

    <!-- Table Database View -->
    <div id="tableView" class="table-container" style="display: none;">
      <table class="data-table">
        <thead>
          <tr>
            <th>اسم الأنمي</th>
            <th>الاسم بالإنجليزية</th>
            <th>التصنيف</th>
            <th>الحلقات المكتملة</th>
            <th>التقييم</th>
            <th>حالة المشاهدة</th>
            <th>إجراء محلي</th>
          </tr>
        </thead>
        <tbody id="tableBody"></tbody>
      </table>
    </div>
  </main>

  <!-- Notification Toast -->
  <div id="toast" class="toast"></div>

  <script>
    // Escape user/API-provided text before inserting into innerHTML
    function esc(value) {
      return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    const INITIAL_DATA = ${animeListJson};
    const CATEGORY_OPTIONS = ${categoryOptionsJson};
    const STORAGE_KEY = 'anime_ledger_v15_offline_data';

    // Load from local storage or initial
    let animeData = (() => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (e) {}
      return INITIAL_DATA;
    })();

    let currentCategory = 'all';
    let searchQuery = '';
    let sortBy = 'default';
    let isTableView = false;

    const CATEGORY_NAMES = Object.fromEntries(CATEGORY_OPTIONS.map(option => [option.key, option.label]));

    const STATUS_INFO = {
      done: { label: 'مكتمل', color: '#10b981', bg: 'rgba(16, 185, 129, 0.2)' },
      watching: { label: 'يتابع حالياً', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.2)' },
      paused: { label: 'متوقف مؤقتاً', color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.2)' },
      partial: { label: 'مكتمل جزئياً', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.2)' },
      upcoming: { label: 'قادم', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.2)' },
      watchlater: { label: 'للمشاهدة لاحقاً', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.2)' }
    };

    function renderCategoryChips() {
      const root = document.getElementById('categoryChips');
      const all = document.createElement('button');
      all.className = 'chip active';
      all.textContent = 'الكل';
      all.addEventListener('click', () => filterCategory('all', all));
      root.appendChild(all);
      CATEGORY_OPTIONS.forEach(option => {
        const button = document.createElement('button');
        button.className = 'chip';
        button.textContent = option.icon + ' ' + option.label;
        button.addEventListener('click', () => filterCategory(option.key, button));
        root.appendChild(button);
      });
    }

    function saveState() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(animeData));
      } catch (e) {}
      updateStats();
      renderAll();
    }

    function showToast(msg, isError = true) {
      const toast = document.getElementById('toast');
      toast.innerText = msg;
      toast.style.borderColor = isError ? '#ef4444' : '#10b981';
      toast.style.color = isError ? '#fca5a5' : '#6ee7b7';
      toast.style.display = 'block';
      setTimeout(() => { toast.style.display = 'none'; }, 4000);
    }

    function triggerOfflineNotice(type) {
      if (type === 'ai') {
        showToast('[خطأ النظام: لا يوجد اتصال بالإنترنت. تعذر معالجة طلب الذكاء الاصطناعي أو البحث الخارجي].');
      } else if (type === 'add') {
        showToast('[الوضع غير متصل: لا يمكن استيراد أنمي جديد بدون اتصال بالشبكة].');
      }
    }

    function clearLocalCache() {
      if (confirm('هل ترغب في إعادة ضبط التخزين المؤقت للسجل إلى النسخة الأصلية؟')) {
        localStorage.removeItem(STORAGE_KEY);
        animeData = JSON.parse(JSON.stringify(INITIAL_DATA));
        saveState();
        showToast('تمت استعادة السجل الأولي بنجاح.', false);
      }
    }

    function updateStats() {
      const total = animeData.length;
      const done = animeData.filter(a => a.status === 'done').length;
      const watching = animeData.filter(a => a.status === 'watching').length;
      const paused = animeData.filter(a => a.status === 'paused' || a.status === 'partial').length;
      const later = animeData.filter(a => a.status === 'watchlater' || a.status === 'upcoming').length;
      const activeTotal = total - later;
      const percent = activeTotal > 0 ? Math.round((done / activeTotal) * 100) : 0;

      document.getElementById('statTotal').innerText = total;
      document.getElementById('statDone').innerText = done;
      document.getElementById('statWatching').innerText = watching;
      document.getElementById('statPaused').innerText = paused;
      document.getElementById('statLater').innerText = later;
      document.getElementById('globalPercentText').innerText = percent + '%';
      document.getElementById('globalProgressBar').style.width = percent + '%';
    }

    function toggleViewMode() {
      isTableView = !isTableView;
      document.getElementById('cardsView').style.display = isTableView ? 'none' : 'block';
      document.getElementById('tableView').style.display = isTableView ? 'block' : 'none';
      document.getElementById('viewModeBtn').innerText = isTableView ? '🎴 عرض البطاقات' : '📊 عرض الجدول البرمجي';
    }

    function handleSearch(q) {
      searchQuery = q.trim().toLowerCase();
      renderAll();
    }

    function handleSort(sort) {
      sortBy = sort;
      renderAll();
    }

    function filterCategory(cat, el) {
      currentCategory = cat;
      document.querySelectorAll('#categoryChips .chip').forEach(c => c.classList.remove('active'));
      if (el) el.classList.add('active');
      renderAll();
    }

    function incrementEpisode(id, e) {
      if (e) e.stopPropagation();
      const item = animeData.find(a => a.id === id);
      if (!item) return;

      const watched = (item.watchedEps || 0) + 1;
      const total = item.episodes > 0 ? item.episodes : 0;
      item.watchedEps = total > 0 ? Math.min(total, watched) : watched;

      if (total > 0 && item.watchedEps >= total) {
        item.status = 'done';
      } else if (item.watchedEps > 0) {
        item.status = 'watching';
      }
      saveState();
    }

    function renderPeakSection() {
      const peakBox = document.getElementById('peakSection');
      const peakItems = animeData.filter(a =>
        Number(a.watchedEps) > 0 &&
        Number(a.rating) > 9 &&
        a.status !== 'watchlater' &&
        a.status !== 'upcoming' &&
        a.category !== 'watchlater' &&
        a.category !== 'secret'
      );

      if (peakItems.length === 0) {
        peakBox.style.display = 'none';
        return;
      }
      peakBox.style.display = 'block';

      peakBox.innerHTML = \`
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; flex-wrap: wrap; gap: 0.5rem;">
          <div style="color: #fbbf24; font-weight: 800; font-size: 1rem; display: flex; align-items: center; gap: 0.4rem;">
            <span>🏆 قائمة الذروة (Peak List - تقييم يتجاوز 9.0 نجوم)</span>
          </div>
          <span style="font-size: 0.75rem; background: rgba(245, 158, 11, 0.2); color: #fde68a; padding: 0.25rem 0.6rem; border-radius: 0.5rem; font-weight: 700;">
            \${peakItems.length} تحف أسطورية
          </span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
          \${peakItems.map(item => \`
            <div class="peak-tag">
              <span style="color: #f59e0b;">✦</span>
              <strong style="color: #fff;">\${esc(item.name)}</strong>
              <span style="color: #fbbf24; font-size: 0.75rem; font-family: monospace; font-weight: bold; background: rgba(245, 158, 11, 0.2); padding: 0.1rem 0.35rem; border-radius: 0.25rem;">
                ★ \${esc(item.rating)}
              </span>
            </div>
          \`).join('')}
        </div>
      \`;
    }

    function renderAll() {
      renderPeakSection();

      let filtered = animeData.filter(anime => {
        if (currentCategory !== 'all' && anime.category !== currentCategory) return false;
        if (searchQuery) {
          const matchAr = (anime.name || '').toLowerCase().includes(searchQuery);
          const matchEn = (anime.nameEn || '').toLowerCase().includes(searchQuery);
          if (!matchAr && !matchEn) return false;
        }
        return true;
      });

      // Sorting
      if (sortBy === 'rating') {
        filtered.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
      } else if (sortBy === 'episodes') {
        filtered.sort((a, b) => (b.episodes || 0) - (a.episodes || 0));
      } else if (sortBy === 'name') {
        filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      }

      // Render Cards View
      const container = document.getElementById('animeContainer');
      if (filtered.length === 0) {
        container.innerHTML = '<div style="text-align:center; padding: 3rem; color: #64748b;">لا توجد أنميات مطابقة للبحث أو التصفية الحالية.</div>';
      } else {
        // Group by category if "all" is selected
        if (currentCategory === 'all' && !searchQuery) {
          const groups = {};
          filtered.forEach(item => {
            const cat = item.category || 'misc';
            if (!groups[cat]) groups[cat] = [];
            groups[cat].push(item);
          });

          container.innerHTML = Object.entries(groups).map(([catKey, list]) => {
            const title = CATEGORY_NAMES[catKey] || catKey;
            return \`
              <div class="category-title">
                <span>\${esc(title)}</span>
                <span style="font-size: 0.75rem; color: #94a3b8; font-weight: normal;">\${list.length} عمل</span>
              </div>
              <div class="anime-grid">
                \${list.map(renderCardHtml).join('')}
              </div>
            \`;
          }).join('');
        } else {
          container.innerHTML = \`
            <div class="anime-grid" style="margin-top: 1rem;">
              \${filtered.map(renderCardHtml).join('')}
            </div>
          \`;
        }
      }

      // Render Table View
      const tbody = document.getElementById('tableBody');
      tbody.innerHTML = filtered.map(item => {
        const sInfo = STATUS_INFO[item.status] || STATUS_INFO.watchlater;
        return \`
          <tr>
            <td style="font-weight: 700; color: #f8fafc;">\${esc(item.name)}</td>
            <td style="font-family: monospace; font-size: 0.8rem; color: #94a3b8;">\${esc(item.nameEn || '-')}</td>
            <td>\${esc(CATEGORY_NAMES[item.category] || item.category)}</td>
            <td style="font-family: monospace;">\${item.watchedEps || 0} / \${item.episodes > 0 ? item.episodes : '؟'}</td>
            <td style="color: #fbbf24; font-weight: bold;">\${item.rating ? '★ ' + esc(item.rating) : '-'}</td>
            <td><span class="status-badge" style="background:\${sInfo.bg}; color:\${sInfo.color};">\${sInfo.label}</span></td>
            <td>
              <button class="quick-btn" onclick="incrementEpisode(\${Number(item.id)})">+1 حلقة</button>
            </td>
          </tr>
        \`;
      }).join('');
    }

    function renderCardHtml(item) {
      const watched = item.watchedEps || 0;
      const total = item.episodes > 0 ? item.episodes : 0;
      const percent = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : 0;
      const sInfo = STATUS_INFO[item.status] || STATUS_INFO.watchlater;

      return \`
        <div class="anime-card" onclick="const desc=this.querySelector('.card-desc'); if(desc) desc.classList.toggle('hidden')">
          <div class="card-top">
            \${item.imageUrl ? \`<img src="\${esc(item.imageUrl)}" class="card-thumb" alt="\${esc(item.name)}" onerror="this.style.display='none'" />\` : ''}
            <div class="card-details">
              <div class="card-name">\${esc(item.name)}</div>
              <div class="card-name-en">\${esc(item.nameEn || '')}</div>
              
              <div class="card-meta">
                <span class="status-badge" style="background: \${sInfo.bg}; color: \${sInfo.color};">
                  \${sInfo.label}
                </span>
                \${item.rating ? \`<span class="rating-badge">★ \${esc(item.rating)}</span>\` : ''}
                <span style="font-size: 0.75rem; color: #94a3b8; font-family: monospace;">
                  (\${watched} / \${total} حلقة)
                </span>
              </div>

              <div class="card-progress">
                <div class="card-progress-bar" style="width: \${percent}%; background: \${sInfo.color};"></div>
              </div>
            </div>
          </div>

          \${item.synopsis ? \`<div class="card-desc">\${esc(item.synopsis)}</div>\` : ''}

          <div class="card-actions">
            <span style="font-size: 0.7rem; color: #64748b;">معرّف السجل: #\${Number(item.id)}</span>
            <button class="quick-btn" onclick="incrementEpisode(\${Number(item.id)}, event)">+1 حلقة مشاهدة</button>
          </div>
        </div>
      \`;
    }

    // Initial load
    renderCategoryChips();
    updateStats();
    renderAll();
  </script>
</body>
</html>`;

  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const isoDate = new Date().toISOString().slice(0, 10);
  a.download = `Ultimate_Master_Ledger_V15_Offline_${isoDate}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
