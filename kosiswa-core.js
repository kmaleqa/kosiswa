/**
 * kosiswa-core.js
 * Warga KOSISWA & MyAkaun Pro — Core Frontend Utilities, API & Granular PBAC
 *
 * Deployment: KOSISWA_MyAkaun_DB_2026
 */

const API_URL = "https://script.google.com/macros/s/AKfycbyxsi4m1tfn2xHlwplamtQ4caJBrI-UkBlnAcSwJU2uIjfXMEdsPNNEgyWMYJ9-ihYZdw/exec";

const PERM_RANK = { NONE: 0, VIEW: 1, EDIT: 2, MANAGE: 3 };
let session = null;

/* =========================================================
 * FORMATTING & SAFETY HELPERS
 * ========================================================= */
function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function fmtMoney(val) {
  return Number(val || 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function todayISO() {
  return new Date().toISOString().split("T")[0];
}

function showToast(msg, isError = false) {
  const el = document.getElementById("toast");
  if (!el) return alert(msg);
  el.textContent = msg;
  el.className = "no-print p-3 rounded-lg text-sm font-medium border " + (
    isError
      ? "bg-rose-50 text-rose-800 border-rose-200"
      : "bg-emerald-50 text-emerald-800 border-emerald-200"
  );
  el.classList.remove("hidden");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add("hidden"), 5000);
}

function setBtnLoading(btn, isLoading, loadingText = "Menyimpan...") {
  if (!btn) return;
  if (isLoading) {
    btn.dataset.origText = btn.textContent;
    btn.textContent = loadingText;
    btn.disabled = true;
  } else {
    btn.textContent = btn.dataset.origText || btn.textContent;
    btn.disabled = false;
  }
}

/* =========================================================
 * PERMISSION HELPERS (NONE / VIEW / EDIT / MANAGE)
 * ========================================================= */
function isSuperAdmin() {
  return Boolean(session?.user?.isSuperAdmin);
}

function getPermLevel(key) {
  if (isSuperAdmin()) return "MANAGE";
  const lvl = String(session?.permissions?.[key] || "NONE").trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(PERM_RANK, lvl) ? lvl : "NONE";
}

function hasPerm(key, minLevel = "VIEW") {
  if (!session) return false;
  if (isSuperAdmin()) return true;
  const userRank = PERM_RANK[getPermLevel(key)] || 0;
  const needRank = PERM_RANK[String(minLevel).toUpperCase()] || 0;
  return userRank >= needRank;
}

function hasBranchAccess(branchId) {
  if (!session) return false;
  if (isSuperAdmin()) return true;
  const scope = session.user?.branchScope || [];
  if (scope.includes("ALL")) return true;
  return scope.includes(String(branchId || "").trim().toUpperCase());
}

/**
 * Applies deny-by-default visibility to all elements with [data-perm].
 * Unauthorized elements are removed from the DOM so nothing leaks.
 */
function applyPermissions(root = document) {
  let visibleCount = 0;
  root.querySelectorAll("[data-perm]").forEach(el => {
    const key = el.getAttribute("data-perm");
    const min = el.getAttribute("data-min") || "VIEW";
    if (hasPerm(key, min)) {
      el.classList.remove("hidden");
      visibleCount++;
    } else {
      el.remove();
    }
  });

  const emptyBox = document.getElementById("noAccessNotice");
  if (emptyBox) {
    if (visibleCount === 0 && !isSuperAdmin()) {
      emptyBox.classList.remove("hidden");
    } else {
      emptyBox.classList.add("hidden");
    }
  }
  return visibleCount;
}

/* =========================================================
 * SESSION & AUTH
 * ========================================================= */
function saveSession(data) {
  session = data;
  localStorage.setItem("kosiswa_session", JSON.stringify(data));
}

function logout() {
  session = null;
  localStorage.removeItem("kosiswa_session");
  window.location.href = "index.html";
}

function loadSession({
  requireAuth = true,
  requirePerm = null,
  minLevel = "VIEW",
  requireMyAkaun = false
} = {}) {
  const raw = localStorage.getItem("kosiswa_session");
  if (!raw) {
    if (requireAuth) window.location.href = "index.html";
    return false;
  }

  try {
    session = JSON.parse(raw);
    if (!session || !session.token || !session.user) {
      throw new Error("Invalid session structure");
    }
  } catch (e) {
    if (requireAuth) logout();
    return false;
  }

  if (requireMyAkaun && !requirePerm) {
    requirePerm = "akaun_reports";
  }

  if (requirePerm && !hasPerm(requirePerm, minLevel)) {
    alert("Akses ditolak: Akaun anda tiada kebenaran untuk halaman ini.");
    window.location.href = "dashboard.html";
    return false;
  }

  const badge = document.getElementById("userBadge");
  if (badge && session.user) {
    const scope = Array.isArray(session.user.branchScope)
      ? session.user.branchScope.join(", ")
      : (session.user.branchScope || session.user.Branch_ID || "-");
    const roleLabel = session.user.roleTitle || session.user.Role || "Staf";
    const displayName = session.user.name || session.user.Name || session.user.loginId || "-";
    badge.textContent = `${displayName} • ${roleLabel} (${scope})`;
  }

  const pwBanner = document.getElementById("mustChangePwBanner");
  if (pwBanner) {
    if (session.user.mustChangePw) {
      pwBanner.classList.remove("hidden");
    } else {
      pwBanner.classList.add("hidden");
    }
  }

  applyPermissions(document);
  return true;
}

/* =========================================================
 * API CLIENT
 * ========================================================= */
async function apiCall(action, extra = {}) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      action,
      token: session?.token,
      ...extra
    })
  });

  const json = await res.json();
  if (!json.ok) {
    if (/token|sesi|unauth|expired/i.test(json.error || "")) {
      logout();
    }
    throw new Error(json.error || "Ralat API.");
  }
  return json.data;
}

/* =========================================================
 * CSV EXPORT
 * ========================================================= */
function exportTableToCsv(tableId, filename = "export.csv") {
  const table = document.getElementById(tableId);
  if (!table) return;
  const rows = Array.from(table.querySelectorAll("tr")).map(tr =>
    Array.from(tr.querySelectorAll("th, td"))
      .filter(cell => cell.getAttribute("data-no-export") !== "true")
      .map(cell => `"${String(cell.innerText || "").replace(/"/g, '""')}"`)
      .join(",")
  );
  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}
