(() => {
  const form = document.querySelector("#contact-form");
  const confirmation = document.querySelector(".confirmation");
  const count = document.querySelector("#count");
  const status = document.querySelector("#form-status");
  const message = document.querySelector("#message");
  // Keep long subjects legible on phones while retaining the native picker.
  const interest = document.querySelector("#interest");
  const selected = document.createElement("span");
  selected.className = "chosen";
  selected.setAttribute("aria-hidden", "true");
  interest.after(selected);
  interest.parentElement.classList.add("enhanced");
  const showChoice = () => { selected.textContent = interest.selectedOptions[0].text; };
  interest.addEventListener("change", showChoice);
  showChoice();
  const fields = [...form.querySelectorAll("[required]")];
  const empty = {
    "contact-name": "Enter your name.",
    "contact-email": "Enter your email address.",
    interest: "Choose an area of interest.",
    message: "Write a message."
  };
  const updateCount = () => {
    count.textContent = message.value.length.toLocaleString("en-US") + " / 2,000";
  };
  const validate = field => {
    const error = document.getElementById(field.getAttribute("aria-describedby"));
    let text = "";
    if (!field.value.trim()) text = empty[field.id];
    else if (field.type === "email" && (field.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field.value.trim()))) {
      text = "Use an email address like name@example.com.";
    }
    error.textContent = text;
    error.hidden = !text;
    if (text) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
    return !text;
  };
  message.addEventListener("input", updateCount);
  for (const field of fields) {
    field.addEventListener("input", () => {
      status.textContent = "";
      if (field.hasAttribute("aria-invalid")) validate(field);
    });
  }

  const button = form.querySelector("button[type=submit]");
  const normalLabel = button.textContent;
  const site = form.dataset.site;
  const endpoint = "https://contact.thalacore.com/v1/contact/" + site;
  const challenge = document.querySelector("#challenge");
  const editable = [...form.querySelectorAll("input, textarea, select")];
  let loader, widget;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    if (!loader) loader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = resolve;
      script.onerror = () => { script.remove(); loader = null; reject(Error("challenge")); };
      document.head.append(script);
    });
    return loader;
  }
  function verify() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("challenge")), 90000);
      function finish(token) {
        clearTimeout(timer);
        if (token) resolve(token);
        else reject(Error("challenge"));
      }
      Promise.all([loadTurnstile(), fetch(endpoint, {credentials: "omit", redirect: "error",
        signal: AbortSignal.timeout(9000)}).then(r => r.ok ? r.json() : Promise.reject())])
        .then(([, config]) => {
          if (config.action !== "contact_" + site || !config.sitekey) return finish();
          widget = window.turnstile.render(challenge, {
            sitekey: config.sitekey, action: config.action,
            appearance: "interaction-only", size: challenge.clientWidth < 310 ? "compact" : "flexible",
            theme: site === "labs" ? "dark" : "light", retry: "never",
            "response-field": false, callback: finish,
            "before-interactive-callback": () => { button.textContent = "Complete verification above"; },
            "expired-callback": () => finish(), "timeout-callback": () => finish(),
            "error-callback": () => { finish(); return true; }
          });
        }).catch(() => finish());
    });
  }
  function busy(isBusy) {
    form.setAttribute("aria-busy", String(isBusy));
    for (const field of editable) field.disabled = isBusy;
    button.disabled = isBusy;
    button.textContent = isBusy ? "Checking…" : normalLabel;
  }
  const problems = {
    challenge: "We couldn’t verify this request. Check your connection and try again.",
    invalid: "Check your contact details and try again.",
    "slow-down": "Please wait a minute before sending another message.",
    unavailable: "The contact form is temporarily unavailable. Please try again later.",
    unconfirmed: "We couldn’t confirm delivery. Your message may have arrived. Please wait before trying again."
  };
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;
    const errors = fields.filter(field => !validate(field));
    if (errors.length) {
      status.textContent = errors.length === 1 ? "Please check one field." : "Please check " + errors.length + " fields.";
      errors[0].focus();
      return;
    }
    status.textContent = "";
    busy(true);
    let problem = "challenge";
    try {
      const token = await verify();
      button.textContent = "Sending…";
      const value = id => document.getElementById(id).value.trim();
      const data = {name: value("contact-name"), email: value("contact-email"),
        organization: value("organization"), topic: interest.value, message: message.value.trim(),
        website: value("website"), token};
      problem = "unconfirmed";
      const response = await fetch(endpoint, {
        method: "POST", redirect: "error", credentials: "omit", signal: AbortSignal.timeout(25000),
        headers: {"Content-Type": "application/json"}, body: JSON.stringify(data)
      });
      const result = await response.json();
      if (response.status !== 201 || result.code !== "record-created") {
        if (Object.hasOwn(problems, result.code)) problem = result.code;
        throw Error(problem);
      }
      form.reset();
      form.hidden = true;
      confirmation.hidden = false;
      document.querySelector("#thank-you").focus({preventScroll: true});
      if (window.matchMedia("(max-width: 50rem)").matches) {
        confirmation.scrollIntoView({block: "center"});
      } else {
        window.scrollTo(0, 0);
      }
    } catch {
      status.textContent = problems[problem];
      status.focus();
    } finally {
      busy(false);
      if (widget != null) window.turnstile.remove(widget);
      widget = undefined;
    }
  });
  updateCount();
  form.noValidate = true;
  button.disabled = false;
})();
