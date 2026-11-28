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
    registrationOpen: true,
    config: {
      upiId: "udayupmanyu21@oksbi",
      payMobileNumber: "8302272624",
      whatsappNumber: "8302272624",
      whatsappMessagePrefix: "Hello! I have submitted my trek registration and payment screenshot.",
      instagramUrl: "https://www.instagram.com/chlekya.in/",
      whatsappCommunityUrl: "https://chat.whatsapp.com/BZeO28YYMa2DEaE3juJGtk?s=qt&p=a&iam=2",
      singlePrice: 199,
      couplePrice: 299,
      trackDetailsImage: "https://res.cloudinary.com/zkzi4ahx/image/upload/v1795860950/6836c0c2-e861-49ed-b796-46199d321856.png",
      qr199Image: "https://res.cloudinary.com/zkzi4ahx/image/upload/v1795859943/uday_199.png",
      qr299Image: "https://res.cloudinary.com/zkzi4ahx/image/upload/v1795860066/uday_299.png",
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
  const formClosedBanner = document.getElementById("form-closed-banner");

  const stepForm = document.getElementById("step-form");
  const stepPayment = document.getElementById("step-payment");
  const stepStatus = document.getElementById("step-status");

  const paymentAmountLabel = document.getElementById("payment-amount-label");
  const paymentQrImg = document.getElementById("payment-qr-img");
  const paymentUpiId = document.getElementById("payment-upi-id");
  const paymentPayMobile = document.getElementById("payment-pay-mobile");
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
        const remote = await res.json();
        state.config = { ...state.config, ...remote };
      }
    } catch (_) {
      // Fallback to state defaults
    }

    const trackImg = document.getElementById("track-details-img");
    if (trackImg) trackImg.src = state.config.trackDetailsImage;

    const igBtn = document.getElementById("btn-instagram");
    if (igBtn) igBtn.href = state.config.instagramUrl || "https://www.instagram.com/chlekya.in/";

    const waComBtn = document.getElementById("btn-wa-community");
    if (waComBtn) waComBtn.href = state.config.whatsappCommunityUrl;

    if (paymentUpiId) paymentUpiId.textContent = state.config.upiId;
    if (paymentPayMobile) paymentPayMobile.textContent = state.config.payMobileNumber;

    updateModeUI();
    initRegistrationStatusSync();
  }

  function initRegistrationStatusSync() {
    const applyStatus = (isOpen) => {
      state.registrationOpen = isOpen;
      if (formClosedBanner) {
        formClosedBanner.classList.toggle("hidden", isOpen);
      }
      if (btnPayNow) {
        btnPayNow.disabled = !isOpen;
        if (!isOpen) {
          btnPayNow.title = "Registrations are currently closed.";
        } else {
          btnPayNow.title = "";
        }
      }
    };

    // Check Firestore
    if (typeof firestoreDb !== "undefined" && firestoreDb) {
      try {
        firestoreDb.collection("settings").doc("portal").onSnapshot(
          (doc) => {
            if (doc.exists) {
              const data = doc.data();
              if (typeof data.isOpen === "boolean") {
                applyStatus(data.isOpen);
              }
            }
          },
          (err) => {
            console.warn("Firestore portal settings error:", err);
          }
        );
      } catch (err) {
        console.warn("Firestore error:", err);
      }
    }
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

  function compressImageDataUrl(rawDataUrl, maxDim = 900, quality = 0.72) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", quality);
          resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch (_) {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error("No file selected"));
      if (file.size > 10 * 1024 * 1024) {
        return reject(new Error("File size must be under 10 MB."));
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const compressed = await compressImageDataUrl(String(reader.result));
        resolve(compressed);
      };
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
    const mobile = document.getElementById(`${person}-mobile`).value.trim().replace(/\D/g, "");
    const email = document.getElementById(`${person}-email`).value.trim();
    const termsAccepted = document.getElementById(`${person}-terms`).checked;
    const gender = state[person].gender;
    const selfie = state[person].selfie;

    if (!name) throw new Error(`${label}: Please enter your name.`);
    if (name.length > 50) throw new Error(`${label}: Name must be within 50 characters.`);
    if (!selfie) throw new Error(`${label}: Please upload your selfie.`);
    if (!/^[0-9]{10}$/.test(mobile)) {
      throw new Error(`${label}: Mobile number must be exactly 10 digits.`);
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw new Error(`${label}: Please enter a valid email address.`);
    }
    if (email.length > 50) {
      throw new Error(`${label}: Email must be within 50 characters.`);
    }
    if (!termsAccepted) {
      throw new Error(`${label}: Please accept the Terms and Conditions.`);
    }

    return { name, gender, selfie, mobile, email, termsAccepted };
  }

  function goToPaymentStep() {
    hideError(formError);
    if (!state.registrationOpen) {
      showError(formError, "Registrations are currently closed.");
      return;
    }
    try {
      const isCouple = state.mode === "couple";
      collectAndValidatePerson("p1", isCouple ? "Left Form" : "Registration Form");
      if (isCouple) {
        collectAndValidatePerson("p2", "Right Form");
      }

      const price = isCouple ? state.config.couplePrice : state.config.singlePrice;
      paymentAmountLabel.textContent = `₹${price}`;
      paymentQrImg.src = isCouple ? state.config.qr299Image : state.config.qr199Image;
      if (paymentUpiId) paymentUpiId.textContent = state.config.upiId;
      if (paymentPayMobile) paymentPayMobile.textContent = state.config.payMobileNumber;

      stepForm.classList.add("hidden");
      stepPayment.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      showError(formError, err.message);
    }
  }

  function withTimeout(promise, ms, label) {
    return Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`${label} timed out`)), ms)
      ),
    ]);
  }

  // Upload helper for Firebase Storage (with fast 3s timeout & safe fallback to compressed dataUrl)
  async function uploadToFirebaseStorage(dataUrl, folder, filename) {
    if (typeof firebaseStorage === "undefined" || !firebaseStorage) {
      return dataUrl;
    }
    let uploadTask = null;
    try {
      const storageRef = firebaseStorage.ref(`${folder}/${filename}`);
      uploadTask = storageRef.putString(dataUrl, "data_url");
      await withTimeout(uploadTask, 3000, "Storage upload");
      const downloadUrl = await withTimeout(storageRef.getDownloadURL(), 3000, "Get URL");
      return downloadUrl;
    } catch (err) {
      if (uploadTask && typeof uploadTask.cancel === "function") {
        try {
          uploadTask.cancel();
        } catch (_) {}
      }
      console.warn(`Storage upload skipped/fallback for ${filename}:`, err.message || err);
      return dataUrl;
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
      const person2 = isCouple ? collectAndValidatePerson("p2", "Right Form") : null;
      const note = paymentNote.value.trim();
      const regId = `REG-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
      const amount = isCouple ? state.config.couplePrice : state.config.singlePrice;
      const nowIso = new Date().toISOString();

      const payload = {
        id: regId,
        entryType: state.mode,
        amount,
        person1,
        note,
        paymentScreenshot: state.paymentScreenshot,
      };
      if (isCouple) {
        payload.person2 = person2;
      }

      // 1. Try Firebase Firestore & Storage
      let firestoreSaved = false;
      let firestoreErrMsg = "";
      if (typeof firestoreDb !== "undefined" && firestoreDb) {
        try {
          btnSubmit.textContent = "Uploading images...";
          const ts = Date.now();
          const [p1SelfieUrl, p2SelfieUrl, paymentUrl] = await Promise.all([
            uploadToFirebaseStorage(person1.selfie, "selfies", `${regId}_p1_${ts}.jpg`),
            isCouple && person2
              ? uploadToFirebaseStorage(person2.selfie, "selfies", `${regId}_p2_${ts}.jpg`)
              : Promise.resolve(null),
            uploadToFirebaseStorage(state.paymentScreenshot, "payments", `${regId}_pay_${ts}.jpg`),
          ]);

          btnSubmit.textContent = "Saving registration...";
          const firestoreDoc = {
            id: regId,
            entry_type: state.mode,
            amount,
            p1_name: person1.name,
            p1_gender: person1.gender,
            p1_mobile: person1.mobile,
            p1_email: person1.email,
            p1_selfie: p1SelfieUrl,
            p1_terms_accepted: 1,
            p2_name: isCouple ? person2.name : null,
            p2_gender: isCouple ? person2.gender : null,
            p2_mobile: isCouple ? person2.mobile : null,
            p2_email: isCouple ? person2.email : null,
            p2_selfie: isCouple ? p2SelfieUrl : null,
            p2_terms_accepted: isCouple ? 1 : null,
            note: note,
            payment_screenshot: paymentUrl,
            payment_status: "pending",
            messaged: 0,
            remark: "",
            created_at: nowIso,
          };

          await withTimeout(
            firestoreDb.collection("registrations").doc(regId).set(firestoreDoc),
            12000,
            "Firestore save"
          );
          firestoreSaved = true;
        } catch (fsErr) {
          firestoreErrMsg = fsErr.message || String(fsErr);
          console.warn("Firestore direct save error, falling back to server:", fsErr);
        }
      }

      // 2. Also sync to backend API if server is alive
      let serverId = regId;
      try {
        const res = await withTimeout(
          fetch("/api/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }),
          10000,
          "Server save"
        );
        if (res.ok) {
          const data = await res.json();
          if (data.id && !firestoreSaved) serverId = data.id;
        } else if (!firestoreSaved) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || firestoreErrMsg || "Failed to submit registration.");
        }
      } catch (srvErr) {
        if (!firestoreSaved) {
          throw new Error(firestoreErrMsg || srvErr.message || "Failed to submit registration. Please check your internet and Firebase rules.");
        }
      }

      stepPayment.classList.add("hidden");
      stepStatus.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });

      startFiveSecondRedirect(serverId, payload);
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

    const waNumber = String(state.config.whatsappNumber || "8302272624").replace(/[^0-9]/g, "");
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

  // Mobile number 10-digit typing restrictions
  ["p1-mobile", "p2-mobile"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", (e) => {
        e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
      });
    }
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
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = "Copy UPI";
      }, 1500);
    } catch (_) {
      btn.textContent = state.config.upiId;
    }
  });

  const btnCopyMobile = document.getElementById("btn-copy-mobile");
  if (btnCopyMobile) {
    btnCopyMobile.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.config.payMobileNumber);
        btnCopyMobile.textContent = "Copied!";
        setTimeout(() => {
          btnCopyMobile.textContent = "Copy Mobile";
        }, 1500);
      } catch (_) {
        btnCopyMobile.textContent = state.config.payMobileNumber;
      }
    });
  }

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
