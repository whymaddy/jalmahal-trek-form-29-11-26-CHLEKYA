(() => {
  // =========================================================
  // Preloader Animation (2000ms draw -> 800ms hold -> 1500ms zoom -> 500ms fade)
  // =========================================================
  function runPreloader() {
    const overlay = document.getElementById("preloader");
    const svg = document.getElementById("preloader-svg");
    const text = document.getElementById("preloader-text");
    const barWrap = document.getElementById("preloader-bar-wrap");
    const pctEl = document.getElementById("preloader-pct");
    const fillEl = document.getElementById("preloader-bar-fill");

    if (!overlay) return;

    const strokeLength = 800;
    const duration = 2000;
    const start = performance.now();

    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const offset = strokeLength - p * strokeLength;
      text.style.strokeDashoffset = String(offset);
      pctEl.textContent = `${Math.floor(p * 100)}%`;
      fillEl.style.width = `${p * 100}%`;

      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        text.classList.add("filled");
        setTimeout(() => {
          svg.classList.add("zoomed");
          barWrap.classList.add("zoomed");
          setTimeout(() => {
            overlay.classList.add("fade-out");
            overlay.setAttribute("aria-hidden", "true");
            setTimeout(() => {
              overlay.classList.add("hidden");
            }, 500);
          }, 1500);
        }, 800);
      }
    }

    requestAnimationFrame(tick);
  }

  runPreloader();

  const state = {
    mode: "single",
    config: {
      upiId: "yourname@upi",
      whatsappNumber: "919999999999",
      whatsappMessagePrefix: "Hello! I have submitted my trek registration and payment screenshot.",
      instagramUrl: "https://www.instagram.com/chlekya.in/",
      whatsappCommunityUrl: "https://chat.whatsapp.com/YOUR_GROUP_LINK_HERE",
      singlePrice: 199,
      couplePrice: 299,
      trackDetailsImage: "https://i.pinimg.com/736x/db/81/38/db81382b1c490808d9522527a54f5dae.jpg",
      qr199Image: "https://res.cloudinary.com/iv7v3ysw/image/upload/v1795815479/2e68f6b6-0640-4cd5-b440-5fad8baa92fa.png",
      qr299Image: "https://res.cloudinary.com/iv7v3ysw/image/upload/v1795815601/171d9cef-0d9e-4668-ab79-6b2264baac82.png",
    },
    p1: { gender: "male", selfie: "", selfieName: "" },
    p2: { gender: "female", selfie: "", selfieName: "" },
    paymentScreenshot: "",
    paymentScreenshotName: "",
  };

  // Elements
  const tabSingle = document.getElementById("tab-single");
  const tabCouple = document.getElementById("tab-couple");
  const formContainer = document.getElementById("form-container");
  const cardP2 = document.getElementById("card-p2");
  const p1Heading = document.getElementById("p1-heading");
  const p1Badge = document.getElementById("p1-badge");
  const btnPayNow = document.getElementById("btn-pay-now");
  const formError = document.getElementById("form-error");

  const stepForm = document.getElementById("step-form");
  const stepPayment = document.getElementById("step-payment");
  const stepStatus = document.getElementById("step-status");

  const paymentAmountLabel = document.getElementById("payment-amount-label");
  const paymentQrImg = document.getElementById("payment-qr-img");
  const paymentUpiId = document.getElementById("payment-upi-id");
  const paymentNote = document.getElementById("payment-note");
  const paymentError = document.getElementById("payment-error");
  const btnSubmit = document.getElementById("btn-submit-registration");

  const loadingView = document.getElementById("loading-view");
  const whatsappView = document.getElementById("whatsapp-view");
  const countdownText = document.getElementById("countdown-text");
  const progressFill = document.getElementById("progress-fill");
  const submittedRegId = document.getElementById("submitted-reg-id");
  const whatsappLink = document.getElementById("whatsapp-link");

  async function loadConfig() {
    try {
      const res = await fetch("/api/config");
      if (res.ok) {
        state.config = await res.json();
      }
    } catch (_) {
      // Fallback to defaults
    }
    document.getElementById("track-details-img").src = state.config.trackDetailsImage;
    document.getElementById("btn-instagram").href = state.config.instagramUrl || "https://www.instagram.com/chlekya.in/";
    document.getElementById("btn-wa-community").href = state.config.whatsappCommunityUrl || "https://chat.whatsapp.com/YOUR_GROUP_LINK_HERE";
    paymentUpiId.textContent = state.config.upiId;
    updateModeUI();
  }

  function updateModeUI() {
    const isCouple = state.mode === "couple";
    tabSingle.classList.toggle("active", !isCouple);
    tabSingle.setAttribute("aria-selected", String(!isCouple));
    tabCouple.classList.toggle("active", isCouple);
    tabCouple.setAttribute("aria-selected", String(isCouple));

    formContainer.classList.toggle("single-mode", !isCouple);
    formContainer.classList.toggle("couple-mode", isCouple);
    cardP2.classList.toggle("hidden", !isCouple);

    p1Heading.textContent = isCouple ? "Your Details" : "Registration Details";
    p1Badge.textContent = isCouple ? "Left Form" : "Single";

    const price = isCouple ? state.config.couplePrice : state.config.singlePrice;
    btnPayNow.textContent = `Pay ₹${price}`;
    hideError(formError);
  }

  function setGender(person, gender) {
    state[person].gender = gender;
    if (state.mode === "couple") {
      const other = person === "p1" ? "p2" : "p1";
      state[other].gender = gender === "male" ? "female" : "male";
    }
    renderGenderButtons();
  }

  function renderGenderButtons() {
    document.querySelectorAll(".gender-option").forEach((btn) => {
      const person = btn.dataset.person;
      const gender = btn.dataset.gender;
      btn.classList.toggle("active", state[person].gender === gender);
    });
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error("No file selected"));
      if (file.size > 10 * 1024 * 1024) {
        return reject(new Error("File size must be under 10 MB."));
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Failed to read file."));
      reader.readAsDataURL(file);
    });
  }

  function setupSelfieInput(person) {
    const input = document.getElementById(`${person}-selfie`);
    const previewWrap = document.getElementById(`${person}-selfie-preview`);
    const previewImg = document.getElementById(`${person}-selfie-img`);
    const previewName = document.getElementById(`${person}-selfie-name`);

    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readFileAsDataUrl(file);
        state[person].selfie = dataUrl;
        state[person].selfieName = file.name;
        previewImg.src = dataUrl;
        previewName.textContent = file.name;
        previewWrap.classList.remove("hidden");
        hideError(formError);
      } catch (err) {
        showError(formError, err.message);
      }
    });
  }

  function clearSelfie(person) {
    state[person].selfie = "";
    state[person].selfieName = "";
    document.getElementById(`${person}-selfie`).value = "";
    document.getElementById(`${person}-selfie-preview`).classList.add("hidden");
  }

  function showError(el, msg) {
    el.textContent = msg;
    el.classList.remove("hidden");
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function hideError(el) {
    el.textContent = "";
    el.classList.add("hidden");
  }

  function collectAndValidatePerson(person, label) {
    const name = document.getElementById(`${person}-name`).value.trim();
    const mobile = document.getElementById(`${person}-mobile`).value.trim().replace(/\s+/g, "");
    const email = document.getElementById(`${person}-email`).value.trim();
    const termsAccepted = document.getElementById(`${person}-terms`).checked;
    const gender = state[person].gender;
    const selfie = state[person].selfie;

    if (!name) throw new Error(`${label}: Please enter your name.`);
    if (!selfie) throw new Error(`${label}: Please upload your selfie.`);
    if (!/^\+?[0-9]{10,15}$/.test(mobile)) {
      throw new Error(`${label}: Please enter a valid 10-digit mobile number.`);
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw new Error(`${label}: Please enter a valid email address.`);
    }
    if (!termsAccepted) {
      throw new Error(`${label}: Please accept the Terms and Conditions.`);
    }

    return { name, gender, selfie, mobile, email, termsAccepted };
  }

  function goToPaymentStep() {
    hideError(formError);
    try {
      const isCouple = state.mode === "couple";
      collectAndValidatePerson("p1", isCouple ? "Left Form" : "Registration Form");
      if (isCouple) {
        collectAndValidatePerson("p2", "Right Form");
      }

      const price = isCouple ? state.config.couplePrice : state.config.singlePrice;
      paymentAmountLabel.textContent = `₹${price}`;
      paymentQrImg.src = isCouple ? state.config.qr299Image : state.config.qr199Image;
      paymentUpiId.textContent = state.config.upiId;

      stepForm.classList.add("hidden");
      stepPayment.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      showError(formError, err.message);
    }
  }

  async function submitRegistration() {
    hideError(paymentError);
    if (!state.paymentScreenshot) {
      showError(paymentError, "Please upload your payment screenshot before submitting.");
      return;
    }

    btnSubmit.disabled = true;
    btnSubmit.textContent = "Submitting...";

    try {
      const isCouple = state.mode === "couple";
      const person1 = collectAndValidatePerson("p1", isCouple ? "Left Form" : "Registration Form");
      const payload = {
        entryType: state.mode,
        person1,
        note: paymentNote.value.trim(),
        paymentScreenshot: state.paymentScreenshot,
      };
      if (isCouple) {
        payload.person2 = collectAndValidatePerson("p2", "Right Form");
      }

      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit registration.");
      }

      stepPayment.classList.add("hidden");
      stepStatus.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });

      startFiveSecondRedirect(data.id, payload);
    } catch (err) {
      showError(paymentError, err.message);
      btnSubmit.disabled = false;
      btnSubmit.textContent = "Submit";
    }
  }

  function startFiveSecondRedirect(regId, payload) {
    const isCouple = payload.entryType === "couple";
    const price = isCouple ? state.config.couplePrice : state.config.singlePrice;
    const lines = [
      state.config.whatsappMessagePrefix,
      `Registration ID: ${regId}`,
      `Entry Type: ${isCouple ? "Couple Entry" : "Single Entry"} (₹${price})`,
      `Name: ${payload.person1.name} (${payload.person1.gender.toUpperCase()})`,
      `Mobile: ${payload.person1.mobile}`,
    ];
    if (isCouple && payload.person2) {
      lines.push(`Partner: ${payload.person2.name} (${payload.person2.gender.toUpperCase()})`);
      lines.push(`Partner Mobile: ${payload.person2.mobile}`);
    }
    if (payload.note) {
      lines.push(`Note: ${payload.note}`);
    }

    const waNumber = String(state.config.whatsappNumber || "").replace(/[^0-9]/g, "");
    const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join("\n"))}`;

    submittedRegId.textContent = regId;
    whatsappLink.href = waUrl;

    let remaining = 5;
    progressFill.style.width = "0%";
    countdownText.textContent = `Please wait... ${remaining} seconds remaining`;

    const timer = setInterval(() => {
      remaining -= 1;
      const pct = ((5 - remaining) / 5) * 100;
      progressFill.style.width = `${pct}%`;

      if (remaining > 0) {
        countdownText.textContent = `Please wait... ${remaining} second${remaining === 1 ? "" : "s"} remaining`;
      } else {
        clearInterval(timer);
        loadingView.classList.add("hidden");
        whatsappView.classList.remove("hidden");
      }
    }, 1000);
  }

  // Event Listeners
  tabSingle.addEventListener("click", () => {
    state.mode = "single";
    updateModeUI();
  });
  tabCouple.addEventListener("click", () => {
    state.mode = "couple";
    if (state.p1.gender === state.p2.gender) {
      state.p2.gender = state.p1.gender === "male" ? "female" : "male";
      renderGenderButtons();
    }
    updateModeUI();
  });

  document.querySelectorAll(".gender-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      setGender(btn.dataset.person, btn.dataset.gender);
    });
  });

  setupSelfieInput("p1");
  setupSelfieInput("p2");

  document.querySelectorAll("[data-clear-selfie]").forEach((btn) => {
    btn.addEventListener("click", () => clearSelfie(btn.dataset.clearSelfie));
  });

  btnPayNow.addEventListener("click", goToPaymentStep);

  document.getElementById("btn-back-form").addEventListener("click", () => {
    stepPayment.classList.add("hidden");
    stepForm.classList.remove("hidden");
  });

  document.getElementById("btn-copy-upi").addEventListener("click", async () => {
    const btn = document.getElementById("btn-copy-upi");
    try {
      await navigator.clipboard.writeText(state.config.upiId);
      btn.textContent = "Copied";
      setTimeout(() => {
        btn.textContent = "Copy UPI";
      }, 1500);
    } catch (_) {
      btn.textContent = state.config.upiId;
    }
  });

  const screenshotInput = document.getElementById("payment-screenshot");
  screenshotInput.addEventListener("change", async () => {
    const file = screenshotInput.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      state.paymentScreenshot = dataUrl;
      state.paymentScreenshotName = file.name;
      document.getElementById("screenshot-img").src = dataUrl;
      document.getElementById("screenshot-name").textContent = file.name;
      document.getElementById("screenshot-preview").classList.remove("hidden");
      btnSubmit.disabled = false;
      hideError(paymentError);
    } catch (err) {
      showError(paymentError, err.message);
    }
  });

  document.getElementById("btn-clear-screenshot").addEventListener("click", () => {
    state.paymentScreenshot = "";
    state.paymentScreenshotName = "";
    screenshotInput.value = "";
    document.getElementById("screenshot-preview").classList.add("hidden");
    btnSubmit.disabled = true;
  });

  btnSubmit.addEventListener("click", submitRegistration);

  // Modals
  document.getElementById("btn-view-track").addEventListener("click", () => {
    document.getElementById("modal-track").classList.remove("hidden");
  });

  document.querySelectorAll("[data-open-terms]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      document.getElementById("modal-terms").classList.remove("hidden");
    });
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.closeModal).classList.add("hidden");
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        backdrop.classList.add("hidden");
      }
    });
  });

  loadConfig();
})();
