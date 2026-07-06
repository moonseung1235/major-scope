/* ============================================================
   app.js
   전국 대학 학과 탐색 웹사이트 - 메인 애플리케이션 로직
   구성:
   1. 전역 상태(state) 및 localStorage 연동
   2. 카드 렌더링 (renderCards, createCard)
   3. 검색 / 필터 / 정렬 / 찜한 항목만 보기 (복합 검색)
   4. 상세 모달 (입시정보 아코디언, 관련 학과, 찜하기)
   5. 상담 신청 폼 및 검증
   6. 다크모드 / 랜덤 추천 / 카운트다운 / 맨 위로 이동 / 최근 본 학과
============================================================ */

/* -------------------- 1. 전역 상태 -------------------- */
const state = {
  searchQuery: "",
  activeCategory: "전체",
  sortBy: "default",
  favoritesOnly: false,
  favorites: new Set(),
  compareIds: [],
  recentlyViewed: [],
  recentSearches: [],
  regionFilter: "전체",
  currentDetailId: null,
  darkMode: false,
};

const STORAGE_KEYS = {
  FAVORITES: "dept_explorer_favorites",
  RECENT: "dept_explorer_recent",
  RECENT_SEARCHES: "dept_explorer_recent_searches",
  THEME: "dept_explorer_theme",
};

// localStorage는 브라우저 환경에 따라 사용이 제한될 수 있으므로 항상 예외 처리를 해준다.
function safeGetItem(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    console.warn("localStorage 읽기 실패:", e);
    return null;
  }
}

function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    console.warn("localStorage 저장 실패:", e);
  }
}

function loadFavorites() {
  const raw = safeGetItem(STORAGE_KEYS.FAVORITES);
  if (raw) {
    try {
      state.favorites = new Set(JSON.parse(raw));
    } catch (e) {
      state.favorites = new Set();
    }
  }
}

function saveFavorites() {
  safeSetItem(STORAGE_KEYS.FAVORITES, JSON.stringify([...state.favorites]));
}

function loadRecentlyViewed() {
  const raw = safeGetItem(STORAGE_KEYS.RECENT);
  if (raw) {
    try {
      state.recentlyViewed = JSON.parse(raw);
    } catch (e) {
      state.recentlyViewed = [];
    }
  }
}

function saveRecentlyViewed() {
  safeSetItem(STORAGE_KEYS.RECENT, JSON.stringify(state.recentlyViewed));
}

function loadRecentSearches() {
  const raw = safeGetItem(STORAGE_KEYS.RECENT_SEARCHES);
  if (raw) {
    try {
      state.recentSearches = JSON.parse(raw).slice(0, 5);
    } catch (e) {
      state.recentSearches = [];
    }
  }
}

function saveRecentSearches() {
  safeSetItem(STORAGE_KEYS.RECENT_SEARCHES, JSON.stringify(state.recentSearches.slice(0, 5)));
}

function loadTheme() {
  const raw = safeGetItem(STORAGE_KEYS.THEME);
  state.darkMode = raw === "dark";
  applyTheme();
}

function applyTheme() {
  document.documentElement.setAttribute("data-theme", state.darkMode ? "dark" : "light");
  const themeBtn = document.getElementById("btnDarkMode");
  if (themeBtn) themeBtn.textContent = state.darkMode ? "☀️" : "🌙";
}

/* -------------------- 2. DOM 참조 -------------------- */
const cardGridEl = document.getElementById("cardGrid");
const resultMetaEl = document.getElementById("resultMeta");
const searchInputEl = document.getElementById("searchInput");
const chipGroupEl = document.getElementById("chipGroup");
const sortSelectEl = document.getElementById("sortSelect");
const favOnlyBtnEl = document.getElementById("favOnlyToggle");
const favCountBadgeEl = document.getElementById("favCountBadge");
const recentSectionEl = document.getElementById("recentSection");
const recentStripEl = document.getElementById("recentStrip");
const toastEl = document.getElementById("toast");
const btnTopEl = document.getElementById("btnTop");
const countdownValueEl = document.getElementById("countdownValue");

/* -------------------- 3. 유틸리티 -------------------- */
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.classList.remove("show");
  }, 2200);
}

function getCategoryColor(category) {
  return CATEGORY_COLORS[category] || "#666";
}

function findDeptById(id) {
  return DEPARTMENTS.find((d) => d.id === Number(id));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function parseCompetitionRate(dept) {
  const match = String(dept.admission?.경쟁률 || "").match(/([\d.]+)/);
  return match ? Number(match[1]) : 0;
}

function isPopularDept(dept) {
  return parseCompetitionRate(dept) >= 9;
}

function getDday(deadline) {
  if (!deadline) return null;
  const today = new Date();
  const target = new Date(`${deadline}T00:00:00`);
  today.setHours(0, 0, 0, 0);
  const diff = Math.ceil((target - today) / (1000 * 60 * 60 * 24));
  if (Number.isNaN(diff)) return null;
  if (diff < 0) return "마감";
  if (diff === 0) return "D-day";
  return `D-${diff}`;
}

/* -------------------- 4. 검색 / 필터 / 정렬 (복합 검색) -------------------- */
function getFilteredDepartments() {
  let list = [...DEPARTMENTS];

  // 검색 (대학명 + 학과명 + 태그까지 검사하는 복합 검색)
  if (state.searchQuery.trim() !== "") {
    const query = state.searchQuery.trim().toLowerCase();
    list = list.filter((d) => {
      const haystack = [d.university, d.department, d.category, ...d.tags]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }

  // 계열 필터
  if (state.activeCategory !== "전체") {
    list = list.filter((d) => d.category === state.activeCategory);
  }

  // 지역 필터
  if (state.regionFilter !== "전체") {
    list = list.filter((d) => d.region === state.regionFilter);
  }

  // 찜한 항목만 보기
  if (state.favoritesOnly) {
    list = list.filter((d) => state.favorites.has(d.id));
  }

  // 정렬
  switch (state.sortBy) {
    case "name":
      list.sort((a, b) => a.department.localeCompare(b.department, "ko"));
      break;
    case "university":
      list.sort((a, b) => a.university.localeCompare(b.university, "ko"));
      break;
    case "favoriteFirst":
      list.sort((a, b) => {
        const aFav = state.favorites.has(a.id) ? 0 : 1;
        const bFav = state.favorites.has(b.id) ? 0 : 1;
        return aFav - bFav;
      });
      break;
    default:
      // 기본 정렬: id 순서 유지
      break;
  }

  return list;
}

function applyFilters() {
  const filtered = getFilteredDepartments();
  renderCards(filtered);
  renderResultMeta(filtered.length);
}

/* -------------------- 5. 카드 렌더링 -------------------- */
function renderCards(list) {
  cardGridEl.innerHTML = "";

  if (list.length === 0) {
    renderNoResult();
    return;
  }

  list.forEach((dept, index) => {
    const card = createCard(dept);
    card.style.animationDelay = `${Math.min(index, 12) * 0.04}s`;
    cardGridEl.appendChild(card);
  });
}

function createCard(dept) {
  const card = document.createElement("article");
  card.className = "dept-card";
  card.dataset.id = dept.id;

  const isFav = state.favorites.has(dept.id);
  const isCompared = state.compareIds.includes(dept.id);
  const catColor = getCategoryColor(dept.category);
  const dday = getDday(dept.deadline);

  card.innerHTML = `
    <div class="card-visual" style="background:linear-gradient(135deg, ${catColor} 0%, var(--color-navy-deep) 120%)">
      <div class="card-category-tag" style="background:${catColor}">${dept.category}</div>
      <div class="card-badge-row">
        ${isPopularDept(dept) ? `<span class="card-mini-badge popular">인기</span>` : ""}
        ${dday ? `<span class="card-mini-badge dday">${dday}</span>` : ""}
      </div>
      <div class="card-seal">${dept.initial}</div>
      <div class="card-university">${dept.university}</div>
    </div>
    <div class="card-body">
      <h3 class="card-dept-name">${dept.department}</h3>
      <p class="card-desc">${dept.description}</p>
      <div class="card-tags">
        ${dept.tags.map((t) => `<span class="card-tag">#${t}</span>`).join("")}
      </div>
      <div class="card-footer">
        <button class="btn-favorite ${isFav ? "active" : ""}" data-action="favorite" aria-label="찜하기">
          ${isFav ? "♥" : "♡"}
        </button>
        <button class="btn-compare ${isCompared ? "active" : ""}" data-action="compare">
          ${isCompared ? "비교중" : "비교"}
        </button>
        <button class="btn-detail" data-action="detail">상세보기 →</button>
      </div>
    </div>
  `;

  return card;
}

function renderResultMeta(count) {
  resultMetaEl.innerHTML = `총 <strong>${count}</strong>개의 학과가 검색되었습니다.`;
}

function renderNoResult() {
  cardGridEl.innerHTML = `
    <div class="no-result" style="grid-column:1/-1">
      <div class="no-result-icon">🔍</div>
      <p>검색 조건에 맞는 학과가 없습니다.</p>
      <p>다른 검색어나 필터를 시도해보세요.</p>
    </div>
  `;
}

// 카드 목록에 대한 이벤트 위임 (찜하기 / 상세보기 / 카드 클릭)
cardGridEl.addEventListener("click", (e) => {
  const card = e.target.closest(".dept-card");
  if (!card) return;
  const deptId = Number(card.dataset.id);

  const actionEl = e.target.closest("[data-action]");
  if (actionEl && actionEl.dataset.action === "favorite") {
    e.stopPropagation();
    toggleFavorite(deptId);
    return;
  }

  if (actionEl && actionEl.dataset.action === "compare") {
    e.stopPropagation();
    toggleCompare(deptId);
    return;
  }

  openDetailModal(deptId);
});

/* -------------------- 6. 찜하기 -------------------- */
function toggleFavorite(id) {
  if (state.favorites.has(id)) {
    state.favorites.delete(id);
    showToast("찜 목록에서 제거했습니다.");
  } else {
    state.favorites.add(id);
    showToast("찜 목록에 추가했습니다.");
  }
  saveFavorites();
  renderFavoriteCount();
  applyFilters();
  syncDetailFavoriteButton();
}

function renderFavoriteCount() {
  const count = state.favorites.size;
  if (count > 0) {
    favCountBadgeEl.textContent = count;
    favCountBadgeEl.style.display = "flex";
  } else {
    favCountBadgeEl.style.display = "none";
  }
}

/* -------------------- 6-1. 학과 비교 / 찜 내보내기 -------------------- */
function ensureUtilityModals() {
  if (!document.getElementById("compareModalOverlay")) {
    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <div class="modal-overlay" id="compareModalOverlay">
        <div class="modal-box">
          <div class="modal-header">
            <button class="modal-close" data-action="close-compare" aria-label="닫기">✕</button>
            <div class="modal-header-text">
              <div class="modal-univ">학과 비교하기</div>
              <div class="modal-dept">선택한 학과 비교표</div>
            </div>
          </div>
          <div class="modal-content" id="compareModalContent"></div>
        </div>
      </div>
      <div class="modal-overlay" id="exportModalOverlay">
        <div class="modal-box">
          <div class="modal-header">
            <button class="modal-close" data-action="close-export" aria-label="닫기">✕</button>
            <div class="modal-header-text">
              <div class="modal-univ">찜 목록 내보내기</div>
              <div class="modal-dept">저장한 학과 모아보기</div>
            </div>
          </div>
          <div class="modal-content" id="exportModalContent"></div>
        </div>
      </div>
      `
    );
  }
}

function ensureCompareBar() {
  if (document.getElementById("compareBar")) return;
  document.body.insertAdjacentHTML(
    "beforeend",
    `
    <div class="compare-bar" id="compareBar">
      <span id="compareBarText">비교할 학과를 선택하세요.</span>
      <button class="btn-outline compact" id="btnClearCompare">초기화</button>
      <button class="btn-primary compact" id="btnOpenCompare">비교표 보기</button>
    </div>
    `
  );
  document.getElementById("btnClearCompare").addEventListener("click", clearCompare);
  document.getElementById("btnOpenCompare").addEventListener("click", openCompareModal);
}

function toggleCompare(id) {
  if (state.compareIds.includes(id)) {
    state.compareIds = state.compareIds.filter((cid) => cid !== id);
  } else {
    if (state.compareIds.length >= 3) {
      showToast("비교는 최대 3개 학과까지 가능합니다.");
      return;
    }
    state.compareIds.push(id);
  }
  renderCompareBar();
  applyFilters();
}

function clearCompare() {
  state.compareIds = [];
  renderCompareBar();
  applyFilters();
}

function renderCompareBar() {
  const bar = document.getElementById("compareBar");
  if (!bar) return;
  const count = state.compareIds.length;
  bar.classList.toggle("visible", count > 0);
  document.getElementById("compareBarText").textContent =
    count < 2 ? `${count}개 선택됨 · 2개 이상 선택하면 비교할 수 있습니다.` : `${count}개 선택됨 · 비교표를 볼 수 있습니다.`;
  document.getElementById("btnOpenCompare").disabled = count < 2;
}

function openCompareModal() {
  if (state.compareIds.length < 2) {
    showToast("비교할 학과를 2개 이상 선택해주세요.");
    return;
  }

  const depts = state.compareIds.map(findDeptById).filter(Boolean);
  const content = document.getElementById("compareModalContent");
  content.innerHTML = `
    <div class="compare-table-wrap">
      <table class="compare-table">
        <thead>
          <tr>
            <th>항목</th>
            ${depts.map((d) => `<th>${d.university}<br>${d.department}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          <tr><td>계열</td>${depts.map((d) => `<td>${d.category}</td>`).join("")}</tr>
          <tr><td>지역</td>${depts.map((d) => `<td>${d.region}</td>`).join("")}</tr>
          <tr><td>경쟁률</td>${depts.map((d) => `<td>${d.admission.경쟁률}</td>`).join("")}</tr>
          <tr><td>마감</td>${depts.map((d) => `<td>${getDday(d.deadline) || "-"}</td>`).join("")}</tr>
          <tr><td>대표 과목</td>${depts.map((d) => `<td>${d.subjects.slice(0, 3).join(", ")}</td>`).join("")}</tr>
          <tr><td>진로</td>${depts.map((d) => `<td>${d.careers.slice(0, 3).join(", ")}</td>`).join("")}</tr>
        </tbody>
      </table>
    </div>
  `;
  document.getElementById("compareModalOverlay").classList.add("open");
  document.body.style.overflow = "hidden";
}

function openFavoriteExportModal() {
  const favoriteDepts = [...state.favorites].map(findDeptById).filter(Boolean);
  const content = document.getElementById("exportModalContent");
  if (favoriteDepts.length === 0) {
    content.innerHTML = `<p class="modal-desc">아직 찜한 학과가 없습니다.</p>`;
  } else {
    const text = favoriteDepts
      .map((d, index) => `${index + 1}. ${d.university} ${d.department} / ${d.category} / ${d.admission.경쟁률}`)
      .join("\n");
    content.innerHTML = `
      <div class="favorite-export-list">
        ${favoriteDepts
          .map(
            (d) => `
            <div class="favorite-export-item">
              <strong>${d.university} ${d.department}</strong>
              <span>${d.category} · ${d.region} · ${d.admission.경쟁률}</span>
            </div>
          `
          )
          .join("")}
      </div>
      <textarea class="export-textarea" readonly>${text}</textarea>
      <div class="modal-actions">
        <button class="btn-primary" data-action="copy-export">텍스트 복사</button>
      </div>
    `;
  }
  document.getElementById("exportModalOverlay").classList.add("open");
  document.body.style.overflow = "hidden";
}

/* -------------------- 7. 최근 본 학과 -------------------- */
function addToRecentlyViewed(id) {
  state.recentlyViewed = state.recentlyViewed.filter((rid) => rid !== id);
  state.recentlyViewed.unshift(id);
  state.recentlyViewed = state.recentlyViewed.slice(0, 8);
  saveRecentlyViewed();
  renderRecentlyViewed();
}

function renderRecentlyViewed() {
  if (state.recentlyViewed.length === 0) {
    recentSectionEl.style.display = "none";
    return;
  }
  recentSectionEl.style.display = "block";
  recentStripEl.innerHTML = state.recentlyViewed
    .map((id) => {
      const dept = findDeptById(id);
      if (!dept) return "";
      return `
        <button class="recent-chip" data-id="${dept.id}">
          <span class="recent-univ">${dept.university}</span>${dept.department}
        </button>
      `;
    })
    .join("");
}

recentStripEl.addEventListener("click", (e) => {
  const chip = e.target.closest(".recent-chip");
  if (!chip) return;
  openDetailModal(Number(chip.dataset.id));
});

/* -------------------- 8. 상세 모달 -------------------- */
const modalOverlayEl = document.getElementById("detailModalOverlay");
const modalBoxEl = document.getElementById("detailModalBox");

function openDetailModal(id) {
  const dept = findDeptById(id);
  if (!dept) return;

  state.currentDetailId = id;
  addToRecentlyViewed(id);

  const isFav = state.favorites.has(id);
  const related = getRelatedDepartments(dept);
  const dday = getDday(dept.deadline);

  modalBoxEl.innerHTML = `
    <div class="modal-header" style="background:linear-gradient(135deg, ${getCategoryColor(dept.category)} 0%, var(--color-navy-deep) 130%)">
      <button class="modal-close" data-action="close" aria-label="닫기">✕</button>
      <div class="modal-seal">${dept.initial}</div>
      <div class="modal-header-text">
        <div class="modal-univ">${dept.university}</div>
        <div class="modal-dept">${dept.department}</div>
      </div>
    </div>
    <div class="modal-content">
      <div class="modal-section">
        <div class="modal-section-title">학과 소개</div>
        <p class="modal-desc">${dept.description}</p>
      </div>

      <div class="modal-section">
        <div class="modal-section-title">태그</div>
        <ul class="tag-list">
          ${dept.tags.map((t) => `<li>#${t}</li>`).join("")}
        </ul>
      </div>

      <div class="modal-section">
        <button class="accordion-toggle" data-action="toggle-accordion">
          <span>입시정보 자세히 보기</span>
          <span class="arrow">▾</span>
        </button>
        <div class="accordion-panel">
          <div class="accordion-panel-inner">
            <div class="admission-row"><span>수시</span><span>${dept.admission.수시}</span></div>
            <div class="admission-row"><span>정시</span><span>${dept.admission.정시}</span></div>
            <div class="admission-row"><span>경쟁률</span><span>${dept.admission.경쟁률}</span></div>
            <div class="admission-row"><span>접수 마감</span><span>${dept.deadline || "-"} ${dday ? `(${dday})` : ""}</span></div>
            <div class="admission-row"><span>지역</span><span>${dept.region || "-"}</span></div>
          </div>
        </div>
      </div>

      <div class="modal-section">
        <div class="modal-section-title">배우는 과목</div>
        <ul class="info-list">
          ${dept.subjects.map((s) => `<li>${s}</li>`).join("")}
        </ul>
      </div>

      <div class="modal-section">
        <div class="modal-section-title">졸업 후 진로</div>
        <ul class="info-list">
          ${dept.careers.map((c) => `<li>${c}</li>`).join("")}
        </ul>
      </div>

      ${related.length > 0 ? `
      <div class="modal-section">
        <div class="modal-section-title">관련 학과 추천</div>
        <div class="related-list">
          ${related
            .map(
              (r) => `
            <button class="related-item" data-id="${r.id}">
              <div class="related-univ">${r.university}</div>
              <div>${r.department}</div>
            </button>
          `
            )
            .join("")}
        </div>
      </div>` : ""}

      <div class="modal-actions">
        <button class="btn-outline ${isFav ? "is-active" : ""}" data-action="favorite" id="modalFavBtn">
          ${isFav ? "♥ 찜 완료" : "♡ 찜하기"}
        </button>
        <button class="btn-outline" data-action="share">링크 복사</button>
        <button class="btn-primary" data-action="consult">상담 신청하기</button>
      </div>
    </div>
  `;

  modalOverlayEl.classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeDetailModal() {
  modalOverlayEl.classList.remove("open");
  document.body.style.overflow = "";
  state.currentDetailId = null;
}

function syncDetailFavoriteButton() {
  const btn = document.getElementById("modalFavBtn");
  if (!btn || state.currentDetailId === null) return;
  const isFav = state.favorites.has(state.currentDetailId);
  btn.classList.toggle("is-active", isFav);
  btn.textContent = isFav ? "♥ 찜 완료" : "♡ 찜하기";
}

function getRelatedDepartments(dept) {
  return DEPARTMENTS.filter(
    (d) =>
      d.id !== dept.id &&
      (d.category === dept.category || d.tags.some((t) => dept.tags.includes(t)))
  ).slice(0, 5);
}

modalOverlayEl.addEventListener("click", (e) => {
  if (e.target === modalOverlayEl) closeDetailModal();

  const actionEl = e.target.closest("[data-action]");
  if (!actionEl) {
    const relatedItem = e.target.closest(".related-item");
    if (relatedItem) openDetailModal(Number(relatedItem.dataset.id));
    return;
  }

  const action = actionEl.dataset.action;
  if (action === "close") closeDetailModal();
  if (action === "favorite") toggleFavorite(state.currentDetailId);
  if (action === "share") copyDetailLink();
  if (action === "consult") openConsultModal();
  if (action === "toggle-accordion") toggleAccordion(actionEl);
});

async function copyDetailLink() {
  const url = `${location.origin}${location.pathname}#dept-${state.currentDetailId}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast("상세 링크를 복사했습니다.");
  } catch (e) {
    showToast("브라우저 권한 때문에 복사하지 못했습니다.");
  }
}

function toggleAccordion(toggleBtn) {
  const panel = toggleBtn.nextElementSibling;
  const expanded = toggleBtn.classList.toggle("expanded");
  panel.classList.toggle("expanded", expanded);
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (consultModalOverlayEl.classList.contains("open")) closeConsultModal();
    else if (modalOverlayEl.classList.contains("open")) closeDetailModal();
  }
});

/* -------------------- 9. 상담 신청 폼 -------------------- */
const consultModalOverlayEl = document.getElementById("consultModalOverlay");
const consultFormEl = document.getElementById("consultForm");
const consultDeptLabelEl = document.getElementById("consultDeptLabel");

function openConsultModal() {
  const dept = findDeptById(state.currentDetailId);
  if (!dept) return;

  consultDeptLabelEl.textContent = `${dept.university} · ${dept.department}`;
  consultFormEl.reset();
  clearFormErrors();
  document.getElementById("consultFormWrapper").style.display = "block";
  document.getElementById("consultSuccess").style.display = "none";

  consultModalOverlayEl.classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeConsultModal() {
  consultModalOverlayEl.classList.remove("open");
  document.body.style.overflow = modalOverlayEl.classList.contains("open") ? "hidden" : "";
}

consultModalOverlayEl.addEventListener("click", (e) => {
  if (e.target === consultModalOverlayEl) closeConsultModal();
  const actionEl = e.target.closest("[data-action]");
  if (actionEl && actionEl.dataset.action === "close-consult") closeConsultModal();
});

function clearFormErrors() {
  document.querySelectorAll(".form-error").forEach((el) => (el.textContent = ""));
  document.querySelectorAll(".form-input, .form-textarea").forEach((el) => el.classList.remove("invalid"));
}

function setFieldError(inputId, errorId, message) {
  document.getElementById(inputId).classList.add("invalid");
  document.getElementById(errorId).textContent = message;
}

function validateConsultForm(formData) {
  let isValid = true;
  clearFormErrors();

  if (!formData.name.trim()) {
    setFieldError("consultName", "errorName", "이름을 입력해주세요.");
    isValid = false;
  }

  const phonePattern = /^01[0-9]-?\d{3,4}-?\d{4}$/;
  if (!phonePattern.test(formData.phone.trim())) {
    setFieldError("consultPhone", "errorPhone", "올바른 휴대폰 번호 형식이 아닙니다. (예: 010-1234-5678)");
    isValid = false;
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(formData.email.trim())) {
    setFieldError("consultEmail", "errorEmail", "올바른 이메일 형식이 아닙니다.");
    isValid = false;
  }

  if (formData.message.trim().length < 5) {
    setFieldError("consultMessage", "errorMessage", "상담 내용을 5자 이상 입력해주세요.");
    isValid = false;
  }

  return isValid;
}

consultFormEl.addEventListener("submit", (e) => {
  e.preventDefault();

  const formData = {
    name: document.getElementById("consultName").value,
    phone: document.getElementById("consultPhone").value,
    email: document.getElementById("consultEmail").value,
    message: document.getElementById("consultMessage").value,
  };

  if (!validateConsultForm(formData)) return;

  // 실제 서버 전송 대신 완료 화면을 보여준다.
  document.getElementById("consultFormWrapper").style.display = "none";
  document.getElementById("consultSuccess").style.display = "block";
  showToast("상담 신청이 완료되었습니다.");
});

/* -------------------- 10. 검색 / 필터 / 정렬 이벤트 -------------------- */
searchInputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    runSearch();
  }
});

document.getElementById("btnSearch").addEventListener("click", () => {
  runSearch();
});

searchInputEl.addEventListener("focus", renderRecentSearchSuggestions);

document.addEventListener("click", (e) => {
  const chip = e.target.closest(".recent-search-chip");
  if (!chip) return;
  searchInputEl.value = state.recentSearches[Number(chip.dataset.index)] || "";
  runSearch();
});

document.getElementById("btnResetSearch").addEventListener("click", () => {
  searchInputEl.value = "";
  state.searchQuery = "";
  state.activeCategory = "전체";
  state.regionFilter = "전체";
  state.favoritesOnly = false;
  state.sortBy = "default";
  sortSelectEl.value = "default";
  const regionSelectEl = document.getElementById("regionSelect");
  if (regionSelectEl) regionSelectEl.value = "전체";
  favOnlyBtnEl.classList.remove("active");
  renderChips();
  applyFilters();
  showToast("검색 조건을 초기화했습니다.");
});

function renderChips() {
  const categories = ["전체", ...new Set(DEPARTMENTS.map((d) => d.category))];
  chipGroupEl.innerHTML = categories
    .map(
      (c) =>
        `<button class="chip ${c === state.activeCategory ? "active" : ""}" data-category="${c}">${c}</button>`
    )
    .join("");
}

chipGroupEl.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  state.activeCategory = chip.dataset.category;
  renderChips();
  applyFilters();
});

sortSelectEl.addEventListener("change", () => {
  state.sortBy = sortSelectEl.value;
  applyFilters();
});

favOnlyBtnEl.addEventListener("click", () => {
  state.favoritesOnly = !state.favoritesOnly;
  favOnlyBtnEl.classList.toggle("active", state.favoritesOnly);
  applyFilters();
});

// 헤더의 하트 아이콘을 누르면 찜한 항목만 보기를 켜고 카드 목록으로 스크롤한다.
document.getElementById("favOnlyToggleHeader").addEventListener("click", () => {
  state.favoritesOnly = true;
  favOnlyBtnEl.classList.add("active");
  applyFilters();
  document.getElementById("cardGrid").scrollIntoView({ behavior: "smooth", block: "start" });
});

/* -------------------- 11. 다크모드 -------------------- */
document.getElementById("btnDarkMode").addEventListener("click", () => {
  state.darkMode = !state.darkMode;
  safeSetItem(STORAGE_KEYS.THEME, state.darkMode ? "dark" : "light");
  applyTheme();
});

/* -------------------- 12. 랜덤 추천 -------------------- */
document.getElementById("btnRandom").addEventListener("click", () => {
  const randomIndex = Math.floor(Math.random() * DEPARTMENTS.length);
  const dept = DEPARTMENTS[randomIndex];

  // 필터를 초기화하고 추천 학과가 보이도록 한다.
  state.searchQuery = "";
  state.activeCategory = "전체";
  state.regionFilter = "전체";
  state.favoritesOnly = false;
  searchInputEl.value = "";
  const regionSelectEl = document.getElementById("regionSelect");
  if (regionSelectEl) regionSelectEl.value = "전체";
  renderChips();
  applyFilters();

  highlightCard(dept.id);
  openDetailModal(dept.id);
  showToast(`오늘의 추천 학과: ${dept.university} ${dept.department}`);
});

// 특정 카드에 강조 효과(펄스 애니메이션)를 준다.
function highlightCard(id) {
  const cardEl = cardGridEl.querySelector(`.dept-card[data-id="${id}"]`);
  if (!cardEl) return;
  cardEl.classList.add("card-highlight");
  cardEl.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => cardEl.classList.remove("card-highlight"), 2900);
}

/* -------------------- 13. 카운트다운 (수시 원서접수 마감) -------------------- */
function initCountdown() {
  const targetDate = new Date("2026-09-10T00:00:00");

  function updateCountdown() {
    const now = new Date();
    const diff = targetDate - now;

    if (diff <= 0) {
      countdownValueEl.textContent = "접수 마감";
      return;
    }

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    countdownValueEl.textContent = `D-${days} (${hours}시간)`;
  }

  updateCountdown();
  setInterval(updateCountdown, 1000 * 60); // 1분마다 갱신
}

/* -------------------- 14. 스크롤 / 보조 UI -------------------- */
function ensureScrollProgressBar() {
  if (document.getElementById("scrollProgressBar")) return;
  document.body.insertAdjacentHTML("afterbegin", `<div class="scroll-progress"><span id="scrollProgressBar"></span></div>`);
}

function updateScrollProgress() {
  const bar = document.getElementById("scrollProgressBar");
  if (!bar) return;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const progress = maxScroll <= 0 ? 0 : (window.scrollY / maxScroll) * 100;
  bar.style.width = `${Math.min(100, Math.max(0, progress))}%`;
}

function renderSkeletonCards() {
  cardGridEl.innerHTML = Array.from({ length: 6 })
    .map(
      () => `
      <article class="dept-card skeleton-card">
        <div class="skeleton-visual"></div>
        <div class="card-body">
          <div class="skeleton-line wide"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line short"></div>
        </div>
      </article>
    `
    )
    .join("");
}

window.addEventListener("scroll", () => {
  btnTopEl.classList.toggle("visible", window.scrollY > 400);
  updateScrollProgress();
});

btnTopEl.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

function ensureRegionAndExportControls() {
  if (!document.getElementById("regionSelect")) {
    sortSelectEl.insertAdjacentHTML(
      "beforebegin",
      `
      <select class="select-sort" id="regionSelect" aria-label="지역 필터">
        <option value="전체">전체 지역</option>
        <option value="수도권">수도권</option>
        <option value="지방">지방</option>
      </select>
      <button class="toggle-fav-only" id="btnExportFavorites">찜 목록 내보내기</button>
      `
    );
    document.getElementById("regionSelect").addEventListener("change", (e) => {
      state.regionFilter = e.target.value;
      applyFilters();
    });
    document.getElementById("btnExportFavorites").addEventListener("click", openFavoriteExportModal);
  }
}

function saveSearchKeyword(keyword) {
  const value = keyword.trim();
  if (!value) return;
  state.recentSearches = [value, ...state.recentSearches.filter((item) => item !== value)].slice(0, 5);
  saveRecentSearches();
  renderRecentSearchSuggestions();
}

function renderRecentSearchSuggestions() {
  let box = document.getElementById("recentSearchSuggest");
  if (!box) {
    searchInputEl.parentElement.insertAdjacentHTML("afterend", `<div class="recent-search-suggest" id="recentSearchSuggest"></div>`);
    box = document.getElementById("recentSearchSuggest");
  }
  if (state.recentSearches.length === 0) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = state.recentSearches
    .map((keyword, index) => `<button type="button" class="recent-search-chip" data-index="${index}">${escapeHtml(keyword)}</button>`)
    .join("");
}

function runSearch() {
  state.searchQuery = searchInputEl.value;
  saveSearchKeyword(state.searchQuery);
  applyFilters();
}

function bindUtilityModalEvents() {
  document.body.addEventListener("click", async (e) => {
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;

    if (actionEl.dataset.action === "close-compare") {
      document.getElementById("compareModalOverlay").classList.remove("open");
      document.body.style.overflow = modalOverlayEl.classList.contains("open") ? "hidden" : "";
    }

    if (actionEl.dataset.action === "close-export") {
      document.getElementById("exportModalOverlay").classList.remove("open");
      document.body.style.overflow = "";
    }

    if (actionEl.dataset.action === "copy-export") {
      const textarea = document.querySelector(".export-textarea");
      if (!textarea) return;
      try {
        await navigator.clipboard.writeText(textarea.value);
        showToast("찜 목록 텍스트를 복사했습니다.");
      } catch (err) {
        textarea.select();
        document.execCommand("copy");
        showToast("찜 목록 텍스트를 복사했습니다.");
      }
    }
  });

  document.body.addEventListener("click", (e) => {
    if (e.target?.id === "compareModalOverlay") {
      e.target.classList.remove("open");
      document.body.style.overflow = "";
    }
    if (e.target?.id === "exportModalOverlay") {
      e.target.classList.remove("open");
      document.body.style.overflow = "";
    }
  });
}

/* -------------------- 15. 초기화 -------------------- */
function init() {
  ensureScrollProgressBar();
  ensureUtilityModals();
  ensureCompareBar();
  ensureRegionAndExportControls();
  loadFavorites();
  loadRecentlyViewed();
  loadRecentSearches();
  loadTheme();

  renderChips();
  renderFavoriteCount();
  renderRecentlyViewed();
  renderRecentSearchSuggestions();
  renderSkeletonCards();
  setTimeout(applyFilters, 450);
  renderCompareBar();
  initCountdown();
  bindUtilityModalEvents();
  updateScrollProgress();
}

document.addEventListener("DOMContentLoaded", init);
