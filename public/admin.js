(() => {
  const state = {
    token: sessionStorage.getItem("admin_token") || "",
    filter: "single",
    search: "",
    registrations: [],
  };

  const loginSection = document.getElementById("admin-login-section");
  const dashboard = document.getElementById("admin-dashboard");
  const loginForm = document.getElementById("login-form");
  const loginError = document.getElementById("login-error");
  const listEl = document.getElementById("registrations-list");
  const searchInput = document.getElementById("search-input");
  const liveIndicator = document.getElementById("live-indicator");
  let sseSource = null;

  function authHeaders() {
    return state.token ? { Authorization: `Bearer ${state.token}` } : {};
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleString();
    } catch (_) {
      return iso;
    }
  }

  async function fetchRegistrations() {
    const res = await fetch("/api/admin/registrations", {
      headers: authHeaders(),
    });
    if (res.status === 401) {
      state.token = "";
      sessionStorage.removeItem("admin_token");
      loginSection.classList.remove("hidden");
      dashboard.classList.add("hidden");
      return;
    }
    const data = await res.json();
    state.registrations = data.registrations || [];
    loginSection.classList.add("hidden");
    dashboard.classList.remove("hidden");
    liveIndicator.classList.remove("hidden");
    renderStats();
    renderList();
    connectRealtimeStream();
  }

  function connectRealtimeStream() {
    if (sseSource) return;
    sseSource = new EventSource("/api/admin/stream");
    sseSource.addEventListener("new_registration", () => {
      fetchRegistrations();
    });
    sseSource.onerror = () => {
      if (sseSource) {
        sseSource.close();
        sseSource = null;
      }
      // Fallback polling (useful on serverless hosts like Vercel)
      setTimeout(() => {
        if (state.token) {
          fetchRegistrations();
        }
      }, 8000);
    };
  }

  function renderStats() {
    const rows = state.registrations;
    document.getElementById("stat-total").textContent = rows.length;
    document.getElementById("stat-single").textContent = rows.filter((r) => r.entry_type === "single").length;
    document.getElementById("stat-couple").textContent = rows.filter((r) => r.entry_type === "couple").length;
    document.getElementById("stat-accepted").textContent = rows.filter((r) => r.payment_status === "accepted").length;
    document.getElementById("stat-messaged").textContent = rows.filter((r) => r.messaged === 1).length;
  }

  function renderList() {
    const query = state.search.trim().toLowerCase();
    const filtered = state.registrations.filter((r) => {
      if (state.filter !== "all" && r.entry_type !== state.filter) return false;
      if (!query) return true;
      const haystack = [
        r.id,
        r.p1_name,
        r.p1_mobile,
        r.p1_email,
        r.p2_name,
        r.p2_mobile,
        r.p2_email,
        r.note,
        r.remark,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="reg-card glass-surface" style="text-align:center;">No registrations found in this view.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((r) => {
        const isCouple = r.entry_type === "couple";
        const p2Block = isCouple
          ? `
            <div class="person-block">
              <h4 class="person-title">Partner (Right Form)</h4>
              <div class="detail-line"><strong>Name:</strong> ${escapeHtml(r.p2_name)}</div>
              <div class="detail-line"><strong>Gender:</strong> ${escapeHtml(String(r.p2_gender).toUpperCase())}</div>
              <div class="detail-line"><strong>Mobile:</strong> ${escapeHtml(r.p2_mobile)}</div>
              <div class="detail-line"><strong>Email:</strong> ${escapeHtml(r.p2_email)}</div>
              <div class="detail-line"><strong>Terms Accepted:</strong> ${r.p2_terms_accepted ? "YES" : "NO"}</div>
              <img class="thumb-img" src="/uploads/${encodeURIComponent(r.p2_selfie)}" alt="Partner Selfie" data-zoom="/uploads/${encodeURIComponent(r.p2_selfie)}" data-zoom-title="Partner Selfie — ${escapeHtml(r.p2_name)}" />
            </div>
          `
          : "";

        return `
          <article class="reg-card glass-surface" data-id="${escapeHtml(r.id)}">
            <div class="reg-head">
              <div>
                <span class="reg-id">${escapeHtml(r.id)}</span>
                <span style="margin-left:10px; font-size:12px;">${escapeHtml(formatDate(r.created_at))}</span>
              </div>
              <div class="reg-badges">
                <span class="badge solid">${isCouple ? "Couple Entry" : "Single Entry"}</span>
                <span class="badge">₹${escapeHtml(r.amount)}</span>
                <span class="badge">${r.messaged ? "Messaged" : "Not Messaged"}</span>
                <span class="badge">Payment: ${escapeHtml(r.payment_status.toUpperCase())}</span>
              </div>
            </div>

            <div class="reg-body">
              <div class="person-block">
                <h4 class="person-title">${isCouple ? "Primary (Left Form)" : "Applicant Details"}</h4>
                <div class="detail-line"><strong>Name:</strong> ${escapeHtml(r.p1_name)}</div>
                <div class="detail-line"><strong>Gender:</strong> ${escapeHtml(String(r.p1_gender).toUpperCase())}</div>
                <div class="detail-line"><strong>Mobile:</strong> ${escapeHtml(r.p1_mobile)}</div>
                <div class="detail-line"><strong>Email:</strong> ${escapeHtml(r.p1_email)}</div>
                <div class="detail-line"><strong>Terms Accepted:</strong> ${r.p1_terms_accepted ? "YES" : "NO"}</div>
                <img class="thumb-img" src="/uploads/${encodeURIComponent(r.p1_selfie)}" alt="Applicant Selfie" data-zoom="/uploads/${encodeURIComponent(r.p1_selfie)}" data-zoom-title="Selfie — ${escapeHtml(r.p1_name)}" />
              </div>

              ${p2Block}

              <div class="person-block">
                <h4 class="person-title">Payment &amp; Note</h4>
                <div class="detail-line"><strong>Note:</strong> ${r.note ? escapeHtml(r.note) : "<em>None</em>"}</div>
                <div class="detail-line" style="margin-top:8px;"><strong>Payment Screenshot:</strong></div>
                <img class="thumb-img" src="/uploads/${encodeURIComponent(r.payment_screenshot)}" alt="Payment Screenshot" data-zoom="/uploads/${encodeURIComponent(r.payment_screenshot)}" data-zoom-title="Payment Screenshot — ${escapeHtml(r.id)}" />
              </div>
            </div>

            <div class="admin-controls">
              <button
                type="button"
                class="btn-secondary js-toggle-msg"
                data-id="${escapeHtml(r.id)}"
              >
                ${r.messaged ? "Marked: Messaged" : "Mark as Messaged"}
              </button>

              <select class="control-select js-payment-status" data-id="${escapeHtml(r.id)}">
                <option value="pending" ${r.payment_status === "pending" ? "selected" : ""}>Payment: Pending</option>
                <option value="accepted" ${r.payment_status === "accepted" ? "selected" : ""}>Payment: Accepted</option>
                <option value="rejected" ${r.payment_status === "rejected" ? "selected" : ""}>Payment: Not Received</option>
              </select>

              <input
                type="text"
                class="remark-input js-remark"
                data-id="${escapeHtml(r.id)}"
                value="${escapeHtml(r.remark || "")}"
                placeholder="Add remark..."
              />

              <button type="button" class="btn-secondary js-save-row" data-id="${escapeHtml(r.id)}">
                Save
              </button>
              <span class="save-feedback js-feedback" data-id="${escapeHtml(r.id)}"></span>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function saveRow(id, overrides = {}) {
    const row = state.registrations.find((r) => r.id === id);
    if (!row) return;

    const card = listEl.querySelector(`.reg-card[data-id="${id}"]`);
    const paymentStatus = overrides.payment_status ?? card.querySelector(".js-payment-status").value;
    const remark = overrides.remark ?? card.querySelector(".js-remark").value;
    const messaged = overrides.messaged ?? row.messaged;

    const feedback = card.querySelector(".js-feedback");
    feedback.textContent = "Saving...";

    const res = await fetch(`/api/admin/registrations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(),
      },
      body: JSON.stringify({
        messaged: Boolean(messaged),
        payment_status: paymentStatus,
        remark,
      }),
    });

    if (res.ok) {
      row.messaged = messaged ? 1 : 0;
      row.payment_status = paymentStatus;
      row.remark = remark;
      renderStats();
      renderList();
    } else {
      feedback.textContent = "Error saving";
    }
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");
    const password = document.getElementById("admin-password").value;
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) {
      loginError.textContent = data.error || "Incorrect password.";
      loginError.classList.remove("hidden");
      return;
    }
    state.token = data.token;
    sessionStorage.setItem("admin_token", data.token);
    fetchRegistrations();
  });

  document.querySelectorAll(".filter-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      document.querySelectorAll(".filter-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderList();
    });
  });

  searchInput.addEventListener("input", () => {
    state.search = searchInput.value;
    renderList();
  });

  document.getElementById("btn-refresh").addEventListener("click", fetchRegistrations);

  listEl.addEventListener("click", (e) => {
    const target = e.target;
    if (target.matches("[data-zoom]")) {
      document.getElementById("modal-image-el").src = target.dataset.zoom;
      document.getElementById("modal-image-title").textContent = target.dataset.zoomTitle || "Preview";
      document.getElementById("modal-image").classList.remove("hidden");
      return;
    }
    if (target.matches(".js-toggle-msg")) {
      const id = target.dataset.id;
      const row = state.registrations.find((r) => r.id === id);
      if (row) {
        saveRow(id, { messaged: row.messaged ? 0 : 1 });
      }
      return;
    }
    if (target.matches(".js-save-row")) {
      saveRow(target.dataset.id);
    }
  });

  listEl.addEventListener("change", (e) => {
    if (e.target.matches(".js-payment-status")) {
      saveRow(e.target.dataset.id, { payment_status: e.target.value });
    }
  });

  document.getElementById("btn-close-image").addEventListener("click", () => {
    document.getElementById("modal-image").classList.add("hidden");
  });
  document.getElementById("modal-image").addEventListener("click", (e) => {
    if (e.target.id === "modal-image") {
      e.target.classList.add("hidden");
    }
  });

  if (state.token) {
    fetchRegistrations();
  }
})();
