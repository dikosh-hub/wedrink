/**
 * public/script.js
 * WeDrink Warehouse Management System — Frontend Logic
 *
 * Modules:
 *   1. Navigation
 *   2. Toast Notifications (UI)
 *   3. Web Notifications API (System)
 *   4. Inventory Loader (GET /api/get-inventory)
 *   5. Transaction Form (POST /api/update-stock)
 *   6. Init
 */

"use strict";

// ── Config ────────────────────────────────────────────────────────────────────
const API = {
  GET_INVENTORY: "/api/get-inventory",
  UPDATE_STOCK: "/api/update-stock",
};
const LOW_STOCK_THRESHOLD = 5; // matches backend definition


// ══════════════════════════════════════════════════════════════════════════════
// 1. NAVIGATION
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Show a named section and hide all others.
 * @param {"dashboard"|"log"} sectionId
 */
function showSection(sectionId) {
  const sections = ["dashboard", "log"];
  sections.forEach((id) => {
    const el = document.getElementById(`section-${id}`);
    if (el) el.classList.toggle("hidden", id !== sectionId);
  });
}


// ══════════════════════════════════════════════════════════════════════════════
// 2. TOAST (IN-APP UI NOTIFICATIONS)
// ══════════════════════════════════════════════════════════════════════════════

let toastTimer = null;

/**
 * Show a small toast at the bottom-right corner.
 * @param {string}            message
 * @param {"success"|"error"} type
 */
function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  const toastMsg = document.getElementById("toastMsg");
  const toastIcon = document.getElementById("toastIcon");

  const config = {
    success: { icon: "✓", border: "border-emerald-200", text: "text-emerald-700" },
    error:   { icon: "✗", border: "border-red-200",     text: "text-red-600"     },
    warning: { icon: "⚠", border: "border-amber-200",   text: "text-amber-700"   },
  };

  const { icon, border, text } = config[type] ?? config.success;

  toastIcon.textContent = icon;
  toastMsg.textContent = message;
  toast.className = toast.className
    .replace(/border-\w+-\d+/g, "")
    .replace(/\btext-\w+-\d+\b/g, "");
  toast.classList.remove("hidden-toast");
  toast.classList.add(border, text);

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden-toast"), 3500);
}


// ══════════════════════════════════════════════════════════════════════════════
// 3. WEB NOTIFICATIONS API (SYSTEM ALERTS)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Ask the browser for notification permission, then update the sidebar button.
 */
async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    showToast("Your browser does not support desktop notifications.", "warning");
    return;
  }

  if (Notification.permission === "granted") {
    showToast("Notifications are already enabled.", "success");
    updateNotifButton();
    return;
  }

  const permission = await Notification.requestPermission();
  updateNotifButton();

  if (permission === "granted") {
    showToast("Low-stock alerts enabled!", "success");
  } else {
    showToast("Notification permission denied.", "error");
  }
}

/**
 * Update sidebar notification button label based on current permission state.
 */
function updateNotifButton() {
  const label = document.getElementById("notifLabel");
  const btn = document.getElementById("notifBtn");
  if (!label || !btn) return;

  const map = {
    granted: { text: "Alerts Enabled ✓", disabled: true },
    denied:  { text: "Alerts Blocked",   disabled: true },
    default: { text: "Enable Alerts",    disabled: false },
  };
  const { text, disabled } = map[Notification.permission] ?? map.default;
  label.textContent = text;
  btn.style.opacity = disabled ? "0.5" : "1";
  btn.style.cursor = disabled ? "default" : "pointer";
}

/**
 * Fire a system notification for a critically low-stock item.
 * Does nothing if permission is not granted.
 * @param {string} itemName
 * @param {number} quantity
 */
function sendLowStockNotification(itemName, quantity) {
  if (Notification.permission !== "granted") return;

  new Notification("⚠ Low Stock Alert — WeDrink", {
    body: `"${itemName}" is critically low: ${quantity} unit(s) remaining.`,
    icon: "/favicon.ico",
    tag:  `low-stock-${itemName}`, // prevents duplicate notifications per item
  });
}


// ══════════════════════════════════════════════════════════════════════════════
// 4. INVENTORY LOADER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Fetch inventory from the API, update the table and stat cards.
 * Fires low-stock system notifications when appropriate.
 */
async function loadInventory() {
  setTableState("loading");
  spinRefreshIcon(true);

  try {
    const res = await fetch(API.GET_INVENTORY);
    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message ?? `HTTP ${res.status}`);
    }

    const { inventory } = data;

    if (!inventory || inventory.length === 0) {
      setTableState("empty");
      updateStatCards([], 0, 0);
      return;
    }

    renderTable(inventory);
    updateStatCards(inventory);

    // Fire system notifications for low-stock items
    const lowItems = inventory.filter((i) => i.isLowStock);
    lowItems.forEach((item) => sendLowStockNotification(item.name, item.quantity));

  } catch (err) {
    console.error("[loadInventory]", err);
    setTableState("error", err.message);
  } finally {
    spinRefreshIcon(false);
  }
}

/**
 * Render rows into the inventory table.
 * @param {Array<{name:string, quantity:number, lastUpdated:string, isLowStock:boolean}>} inventory
 */
function renderTable(inventory) {
  const tbody = document.getElementById("inventoryBody");
  tbody.innerHTML = "";

  inventory.forEach((item, index) => {
    const tr = document.createElement("tr");
    tr.style.animationDelay = `${index * 40}ms`;

    if (item.isLowStock) {
      tr.classList.add("low-stock-row");
    }

    tr.innerHTML = `
      <td class="px-6 py-3.5 font-medium text-gray-800">${escapeHtml(item.name)}</td>
      <td class="px-6 py-3.5 text-right font-mono ${item.isLowStock ? "text-red-600 font-bold" : "text-gray-700"}">
        ${item.quantity}
      </td>
      <td class="px-6 py-3.5">
        ${
          item.isLowStock
            ? `<span class="low-stock-badge inline-flex items-center gap-1 text-xs
                           bg-red-100 text-red-600 font-semibold px-2.5 py-1 rounded-full">
                 ⚠ Low Stock
               </span>`
            : `<span class="inline-flex items-center gap-1 text-xs
                           bg-emerald-50 text-emerald-700 font-semibold px-2.5 py-1 rounded-full">
                 ✓ OK
               </span>`
        }
      </td>
      <td class="px-6 py-3.5 text-right text-xs font-mono text-gray-400">
        ${item.lastUpdated || "—"}
      </td>
    `;

    tbody.appendChild(tr);
  });

  setTableState("data");
}

/**
 * Show/hide the correct table state element.
 * @param {"loading"|"error"|"empty"|"data"} state
 * @param {string} [errorMsg]
 */
function setTableState(state, errorMsg = "") {
  document.getElementById("tableLoading").classList.toggle("hidden", state !== "loading");
  document.getElementById("tableError").classList.toggle("hidden",   state !== "error");
  document.getElementById("tableEmpty").classList.toggle("hidden",   state !== "empty");
  document.getElementById("tableWrapper").classList.toggle("hidden", state !== "data");

  if (state === "error") {
    document.getElementById("tableErrorMsg").textContent = errorMsg;
  }
}

/**
 * Update the three stat cards at the top of the dashboard.
 * @param {Array} inventory
 */
function updateStatCards(inventory) {
  const totalItems = inventory.length;
  const lowStockCount = inventory.filter((i) => i.isLowStock).length;
  const totalUnits = inventory.reduce((sum, i) => sum + Math.max(0, i.quantity), 0);

  document.getElementById("statTotalItems").textContent = totalItems;
  document.getElementById("statLowStock").textContent = lowStockCount;
  document.getElementById("statTotalUnits").textContent = totalUnits;
}

/**
 * Animate the refresh icon while loading.
 * @param {boolean} spin
 */
function spinRefreshIcon(spin) {
  const icon = document.getElementById("refreshIcon");
  if (!icon) return;
  icon.style.animation = spin ? "spin 0.8s linear infinite" : "";
}


// ══════════════════════════════════════════════════════════════════════════════
// 5. TRANSACTION FORM
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Read, validate, and POST the transaction form to the API.
 */
async function submitTransaction() {
  const itemName = document.getElementById("itemName").value.trim();
  const quantity = parseInt(document.getElementById("quantity").value, 10);
  const transactionType = document.getElementById("transactionType").value;
  const formError = document.getElementById("formError");
  const submitBtn = document.getElementById("submitBtn");

  // ── Client-side validation ────────────────────────────────────────────────
  formError.classList.add("hidden");

  if (!itemName) {
    showFormError("Please enter an item name.");
    return;
  }
  if (isNaN(quantity) || quantity <= 0) {
    showFormError("Please enter a valid quantity greater than 0.");
    return;
  }

  // ── Submit ────────────────────────────────────────────────────────────────
  submitBtn.disabled = true;
  submitBtn.textContent = "Logging…";

  try {
    const res = await fetch(API.UPDATE_STOCK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_name: itemName, quantity, transaction_type: transactionType }),
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message ?? `HTTP ${res.status}`);
    }

    showToast(data.message, "success");
    resetForm();

    // Auto-switch to dashboard and reload inventory
    showSection("dashboard");
    await loadInventory();

  } catch (err) {
    console.error("[submitTransaction]", err);
    showToast(err.message || "Failed to log transaction.", "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = `
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/>
      </svg>
      Log Transaction
    `;
  }
}

function showFormError(msg) {
  const el = document.getElementById("formError");
  el.textContent = msg;
  el.classList.remove("hidden");
}

function resetForm() {
  document.getElementById("itemName").value = "";
  document.getElementById("quantity").value = "";
  document.getElementById("transactionType").value = "Income";
  document.getElementById("formError").classList.add("hidden");
}


// ══════════════════════════════════════════════════════════════════════════════
// 6. UTILITY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Escape HTML special characters to prevent XSS when inserting user data.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


// ══════════════════════════════════════════════════════════════════════════════
// 7. INIT
// ══════════════════════════════════════════════════════════════════════════════

document.addEventListener("DOMContentLoaded", () => {
  // Set initial section
  showSection("dashboard");

  // Reflect existing notification permission in the sidebar button
  updateNotifButton();

  // Load inventory on first paint
  loadInventory();

  // Auto-refresh every 60 seconds so the dashboard stays live
  setInterval(loadInventory, 60_000);
});
