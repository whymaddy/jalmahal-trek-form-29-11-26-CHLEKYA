(() => {
  const state = {
    token: sessionStorage.getItem("admin_token") || "",
    filter: "single",
    search: "",
    registrations: [],
    registrationOpen: true,
  };

  const loginSection = document.getElementById("admin-login-section");
  const dashboard = document.getElementById("admin-dashboard");
  const loginForm = document.getElementById("login-form");
  const loginError = document.getElementById("login-error");
  const listEl = document.getElementById("registrations-list");
  const searchInput = document.getElementById("search-input");
  const liveIndicator = document.getElementById("live-indicator");
  const btnToggleReg = document.getElementById("btn-toggle-registration");
  const toggleLabel = document.getElementById("toggle-label");
  const regCounterBadge = document.getElementById("reg-counter-badge");
  const btnPrintConfirmed = document.getElementById("btn-print-confirmed");
  const btnExportExcel = document.getElementById("btn-export-excel");
  const btnClearDb = document.getElementById("btn-clear-db");
  const printArea = document.getElementById("print-area");

  let sseSource = null;
  let firestoreUnsub = null;
  let settingsUnsub = null;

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
      return new Date(iso).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch (_) {
      return iso;
    }
  }

  function resolveImageUrl(val) {
    if (!val) return "";
    if (val.startsWith("http://") || val.startsWith("https://") || val.startsWith("data:")) {
      return val;
    }
    return `/uploads/${encodeURIComponent(val)}`;
  }

  // =========================================================
  // Registration Toggle (ON / OFF)
  // =========================================================
  function renderToggleState(isOpen) {
    state.registrationOpen = isOpen;
    if (!btnToggleReg || !toggleLabel) return;
    btnToggleReg.classList.toggle("open", isOpen);
    btnToggleReg.classList.toggle("closed", !isOpen);
    toggleLabel.textContent = isOpen
      ? "Registration: OPEN (Click to Close)"
      : "Registration: CLOSED (Click to Open)";
  }

  async function toggleRegistrationStatus() {
    const nextState = !state.registrationOpen;
    renderToggleState(nextState);

    // 1. Update Firestore
    if (typeof firestoreDb !== "undefined" && firestoreDb) {
      try {
        await firestoreDb.collection("settings").doc("portal").set(
          { isOpen: nextState, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      } catch (err) {
        console.warn("Firestore status update error:", err);
      }
    }

    // 2. Update Server if alive
    try {
      await fetch("/api/admin/toggle-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ isOpen: nextState }),
      });
    } catch (_) {}
  }

  function listenRegistrationSettings() {
    if (typeof firestoreDb !== "undefined" && firestoreDb) {
      try {
        if (settingsUnsub) settingsUnsub();
        settingsUnsub = firestoreDb.collection("settings").doc("portal").onSnapshot((doc) => {
          if (doc.exists) {
            const data = doc.data();
            if (typeof data.isOpen === "boolean") {
              renderToggleState(data.isOpen);
            }
          }
        });
      } catch (err) {
        console.warn("Firestore settings listen error:", err);
      }
    }
  }

  // =========================================================
  // Registrations Sync (Firestore Realtime + Server API)
  // =========================================================
  async function fetchRegistrations() {
    let serverOk = false;

    try {
      const res = await fetch("/api/admin/registrations", {
        headers: authHeaders(),
      });
      if (res.status === 401 && !state.token.startsWith("client-token")) {
        state.token = "";
        sessionStorage.removeItem("admin_token");
        loginSection.classList.remove("hidden");
        dashboard.classList.add("hidden");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        state.registrations = data.registrations || [];
        serverOk = true;
      }
    } catch (_) {}

    // Also connect Firestore Realtime Listener
    connectFirestoreRealtime();

    loginSection.classList.add("hidden");
    dashboard.classList.remove("hidden");
    liveIndicator.classList.remove("hidden");
    listenRegistrationSettings();
    renderStats();
    renderList();

    if (serverOk) {
      connectRealtimeStream();
    }
  }

  function connectFirestoreRealtime() {
    if (typeof firestoreDb === "undefined" || !firestoreDb) return;
    try {
      if (firestoreUnsub) firestoreUnsub();
      firestoreUnsub = firestoreDb
        .collection("registrations")
        .orderBy("created_at", "desc")
        .onSnapshot(
          (snapshot) => {
            const fsRows = [];
            snapshot.forEach((doc) => {
              fsRows.push({ id: doc.id, ...doc.data() });
            });
            if (fsRows.length > 0 || state.registrations.length === 0) {
              state.registrations = fsRows;
              renderStats();
              renderList();
            }
          },
          (err) => {
            console.warn("Firestore registrations subscription notice:", err);
          }
        );
    } catch (e) {
      console.warn("Firestore connection warning:", e);
    }
  }

  function connectRealtimeStream() {
    if (sseSource) return;
    try {
      sseSource = new EventSource("/api/admin/stream");
      sseSource.addEventListener("new_registration", () => {
        fetchRegistrations();
      });
      sseSource.onerror = () => {
        if (sseSource) {
          sseSource.close();
          sseSource = null;
        }
        setTimeout(() => {
          if (state.token) fetchRegistrations();
        }, 8000);
      };
    } catch (_) {}
  }

  function renderStats() {
    const rows = state.registrations;
    const totalPeopleCount = rows.reduce(
      (sum, r) => sum + (r.entry_type === "couple" ? 2 : 1),
      0
    );
    document.getElementById("stat-total").textContent = totalPeopleCount;
    document.getElementById("stat-single").textContent = rows.filter((r) => r.entry_type === "single").length;
    document.getElementById("stat-couple").textContent = rows.filter((r) => r.entry_type === "couple").length;
    document.getElementById("stat-accepted").textContent = rows.filter((r) => r.payment_status === "accepted").length;
    document.getElementById("stat-messaged").textContent = rows.filter((r) => r.messaged === 1).length;

    if (regCounterBadge) {
      regCounterBadge.textContent = `${totalPeopleCount} Registration${totalPeopleCount === 1 ? "" : "s"}`;
    }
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
      listEl.innerHTML = `<div class="reg-card glass-surface" style="text-align:center; padding: 32px 16px;">No registrations found in this view.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((r) => {
        const isCouple = r.entry_type === "couple";
        const p1Img = resolveImageUrl(r.p1_selfie);
        const p2Img = resolveImageUrl(r.p2_selfie);
        const payImg = resolveImageUrl(r.payment_screenshot);

        const p2Block = isCouple
          ? `
            <div class="person-block">
              <h4 class="person-title">Partner (Right Form)</h4>
              <div class="detail-line"><strong>Name:</strong> ${escapeHtml(r.p2_name)}</div>
              <div class="detail-line"><strong>Gender:</strong> ${escapeHtml(String(r.p2_gender || "").toUpperCase())}</div>
              <div class="detail-line"><strong>Mobile:</strong> ${escapeHtml(r.p2_mobile)}</div>
              <div class="detail-line"><strong>Email:</strong> ${escapeHtml(r.p2_email)}</div>
              <div class="detail-line"><strong>Terms Accepted:</strong> ${r.p2_terms_accepted ? "YES" : "NO"}</div>
              ${p2Img ? `<img class="thumb-img" src="${p2Img}" alt="Partner Selfie" data-zoom="${p2Img}" data-zoom-title="Partner Selfie — ${escapeHtml(r.p2_name)}" />` : ""}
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
                <span class="badge" style="background:${r.payment_status === "accepted" ? "#16a34a; color:#fff;" : r.payment_status === "rejected" ? "#dc2626; color:#fff;" : "rgba(245, 188, 185, 0.52);"}">
                  Payment: ${escapeHtml((r.payment_status || "pending").toUpperCase())}
                </span>
              </div>
            </div>

            <div class="reg-body">
              <div class="person-block">
                <h4 class="person-title">${isCouple ? "Primary (Left Form)" : "Applicant Details"}</h4>
                <div class="detail-line"><strong>Name:</strong> ${escapeHtml(r.p1_name)}</div>
                <div class="detail-line"><strong>Gender:</strong> ${escapeHtml(String(r.p1_gender || "").toUpperCase())}</div>
                <div class="detail-line"><strong>Mobile:</strong> ${escapeHtml(r.p1_mobile)}</div>
                <div class="detail-line"><strong>Email:</strong> ${escapeHtml(r.p1_email)}</div>
                <div class="detail-line"><strong>Terms Accepted:</strong> ${r.p1_terms_accepted ? "YES" : "NO"}</div>
                ${p1Img ? `<img class="thumb-img" src="${p1Img}" alt="Applicant Selfie" data-zoom="${p1Img}" data-zoom-title="Selfie — ${escapeHtml(r.p1_name)}" />` : ""}
              </div>

              ${p2Block}

              <div class="person-block">
                <h4 class="person-title">Payment &amp; Note</h4>
                <div class="detail-line"><strong>Note:</strong> ${r.note ? escapeHtml(r.note) : "<em>None</em>"}</div>
                <div class="detail-line" style="margin-top:8px;"><strong>Payment Screenshot:</strong></div>
                ${payImg ? `<img class="thumb-img" src="${payImg}" alt="Payment Screenshot" data-zoom="${payImg}" data-zoom-title="Payment Screenshot — ${escapeHtml(r.id)}" />` : "<em>No image</em>"}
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
    const paymentStatus = overrides.payment_status ?? (card ? card.querySelector(".js-payment-status").value : row.payment_status);
    const remark = overrides.remark ?? (card ? card.querySelector(".js-remark").value : row.remark);
    const messaged = overrides.messaged ?? row.messaged;

    const feedback = card ? card.querySelector(".js-feedback") : null;
    if (feedback) feedback.textContent = "Saving...";

    // 1. Update Firestore directly
    if (typeof firestoreDb !== "undefined" && firestoreDb) {
      try {
        await firestoreDb.collection("registrations").doc(id).set(
          {
            messaged: messaged ? 1 : 0,
            payment_status: paymentStatus,
            remark: remark || "",
          },
          { merge: true }
        );
      } catch (err) {
        console.warn("Firestore row update:", err);
      }
    }

    // 2. Also update server if running
    try {
      await fetch(`/api/admin/registrations/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          messaged: Boolean(messaged),
          payment_status: paymentStatus,
          remark,
        }),
      });
    } catch (_) {}

    row.messaged = messaged ? 1 : 0;
    row.payment_status = paymentStatus;
    row.remark = remark;
    if (feedback) feedback.textContent = "Saved!";
    renderStats();
    renderList();
  }

  // =========================================================
  // Print Confirmed Participants (PDF View)
  // =========================================================
  function printConfirmedRegistrations() {
    const confirmed = state.registrations.filter((r) => r.payment_status === "accepted");
    if (confirmed.length === 0) {
      alert("No confirmed registrations found! (Only entries with Payment Status set to 'Accepted' will be printed).");
      return;
    }

    const confirmedPeopleCount = confirmed.reduce(
      (sum, r) => sum + (r.entry_type === "couple" ? 2 : 1),
      0
    );

    const tableRows = confirmed
      .map((r, idx) => {
        const isCouple = r.entry_type === "couple";
        return `
          <tr style="border-bottom: 1px solid #ccc; font-size: 13px;">
            <td style="padding: 8px; text-align: center;">${idx + 1}</td>
            <td style="padding: 8px; font-family: monospace; font-weight: bold;">${escapeHtml(r.id)}</td>
            <td style="padding: 8px;">${isCouple ? "Couple" : "Single"}</td>
            <td style="padding: 8px;">₹${escapeHtml(r.amount)}</td>
            <td style="padding: 8px; font-weight: bold;">${escapeHtml(r.p1_name)}</td>
            <td style="padding: 8px; text-align: center;">${escapeHtml(String(r.p1_gender || "").toUpperCase())}</td>
            <td style="padding: 8px;">${escapeHtml(r.p1_mobile)}</td>
            <td style="padding: 8px;">${isCouple ? escapeHtml(r.p2_name || "-") : "-"}</td>
            <td style="padding: 8px; text-align: center;">${isCouple ? escapeHtml(String(r.p2_gender || "").toUpperCase()) : "-"}</td>
            <td style="padding: 8px;">${isCouple ? escapeHtml(r.p2_mobile || "-") : "-"}</td>
            <td style="padding: 8px; text-align: center; color: #16a34a; font-weight: bold;">CONFIRMED</td>
            <td style="padding: 8px; border-left: 1px dashed #bbb; width: 100px;"></td>
          </tr>
        `;
      })
      .join("");

    printArea.innerHTML = `
      <div style="padding: 24px; font-family: 'Segoe UI', Arial, sans-serif; color: #111;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #222; padding-bottom: 12px; margin-bottom: 16px;">
          <div>
            <h1 style="margin: 0 0 4px; font-size: 22px; text-transform: uppercase;">CHLEKYA? — Jaipur Trek</h1>
            <p style="margin: 0; font-size: 14px; color: #555;">Official Confirmed Registrations &amp; Entry Roster</p>
          </div>
          <div style="text-align: right; font-size: 12px;">
            <div><strong>Generated:</strong> ${new Date().toLocaleString()}</div>
            <div><strong>Total Confirmed:</strong> ${confirmedPeopleCount} Participants (${confirmed.length} Entries)</div>
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; text-align: left;">
          <thead>
            <tr style="background: #f1f1f1; border-bottom: 2px solid #333; font-size: 12px; text-transform: uppercase;">
              <th style="padding: 8px; text-align: center;">#</th>
              <th style="padding: 8px;">Reg ID</th>
              <th style="padding: 8px;">Type</th>
              <th style="padding: 8px;">Amount</th>
              <th style="padding: 8px;">Participant Name</th>
              <th style="padding: 8px; text-align: center;">Gender</th>
              <th style="padding: 8px;">Mobile</th>
              <th style="padding: 8px;">Partner Name</th>
              <th style="padding: 8px; text-align: center;">Gender</th>
              <th style="padding: 8px;">Partner Mobile</th>
              <th style="padding: 8px; text-align: center;">Payment</th>
              <th style="padding: 8px;">Sign / Check-in</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>

        <div style="margin-top: 36px; display: flex; justify-content: space-between; font-size: 13px; border-top: 1px solid #ddd; padding-top: 16px;">
          <div>Verified By: ___________________________</div>
          <div>Organiser Signature: ___________________________</div>
        </div>
      </div>
    `;

    window.print();
  }

  // =========================================================
  // Export Confirmed Participants to Excel (CSV)
  // =========================================================
  function exportConfirmedToExcel() {
    const confirmed = state.registrations.filter((r) => r.payment_status === "accepted");
    if (confirmed.length === 0) {
      alert("No confirmed registrations found! (Only entries with Payment Status set to 'Accepted' will be exported).");
      return;
    }

    const headers = [
      "S.No",
      "Registration ID",
      "Date",
      "Entry Type",
      "Amount (INR)",
      "Applicant Name",
      "Applicant Gender",
      "Applicant Mobile",
      "Applicant Email",
      "Partner Name",
      "Partner Gender",
      "Partner Mobile",
      "Partner Email",
      "Note",
      "Remark",
      "Payment Status",
      "Messaged"
    ];

    function csvCell(val) {
      const s = String(val ?? "").replace(/"/g, '""');
      return `"${s}"`;
    }

    const rows = confirmed.map((r, idx) => {
      const isCouple = r.entry_type === "couple";
      return [
        idx + 1,
        r.id,
        formatDate(r.created_at),
        isCouple ? "Couple Entry" : "Single Entry",
        r.amount,
        r.p1_name,
        r.p1_gender ? r.p1_gender.toUpperCase() : "",
        r.p1_mobile,
        r.p1_email,
        isCouple ? r.p2_name || "" : "",
        isCouple && r.p2_gender ? r.p2_gender.toUpperCase() : "",
        isCouple ? r.p2_mobile || "" : "",
        isCouple ? r.p2_email || "" : "",
        r.note || "",
        r.remark || "",
        (r.payment_status || "").toUpperCase(),
        r.messaged ? "YES" : "NO"
      ].map(csvCell).join(",");
    });

    // UTF-8 BOM for accurate opening in Microsoft Excel
    const csvContent = "\uFEFF" + [headers.map(csvCell).join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chlekya-confirmed-trek-list-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // =========================================================
  // Clear Database (with confirmation)
  // =========================================================
  async function clearDatabase() {
    const confirmation = confirm(
      "WARNING: Are you sure you want to delete ALL registrations?\n\nThis will permanently clear all records from the database. Click OK to proceed."
    );
    if (!confirmation) return;

    const doubleCheck = prompt("Type 'DELETE' in capital letters to confirm database wipe:");
    if (doubleCheck !== "DELETE") {
      alert("Database clear cancelled.");
      return;
    }

    // 1. Delete from Firestore
    if (typeof firestoreDb !== "undefined" && firestoreDb) {
      try {
        const snapshot = await firestoreDb.collection("registrations").get();
        const batch = firestoreDb.batch();
        snapshot.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
      } catch (err) {
        console.warn("Firestore delete batch error:", err);
      }
    }

    // 2. Delete from Server SQLite if alive
    try {
      await fetch("/api/admin/clear-database", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
      });
    } catch (_) {}

    state.registrations = [];
    renderStats();
    renderList();
    alert("Database has been cleared successfully.");
  }

  // =========================================================
  // Login & Event Handlers
  // =========================================================
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");
    const password = document.getElementById("admin-password").value;

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        const data = await res.json();
        state.token = data.token;
        sessionStorage.setItem("admin_token", data.token);
        fetchRegistrations();
        return;
      }
    } catch (_) {}

    // Fallback password check for client-side deployments (default password: Surechltehai)
    if (password === "Surechltehai" || password === "chlekya2026") {
      state.token = `client-token-${Date.now()}`;
      sessionStorage.setItem("admin_token", state.token);
      fetchRegistrations();
    } else {
      loginError.textContent = "Incorrect password.";
      loginError.classList.remove("hidden");
    }
  });

  if (btnToggleReg) {
    btnToggleReg.addEventListener("click", toggleRegistrationStatus);
  }

  if (btnPrintConfirmed) {
    btnPrintConfirmed.addEventListener("click", printConfirmedRegistrations);
  }

  if (btnExportExcel) {
    btnExportExcel.addEventListener("click", exportConfirmedToExcel);
  }

  if (btnClearDb) {
    btnClearDb.addEventListener("click", clearDatabase);
  }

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
