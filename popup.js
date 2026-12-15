const DEFAULT_DOMAINS = ["youtube.com", "instagram.com"];
const enabledInput = document.querySelector("#enabled");
const statusText = document.querySelector("#status");
const addForm = document.querySelector("#add-form");
const domainInput = document.querySelector("#domain");
const domainList = document.querySelector("#domain-list");
const errorText = document.querySelector("#error");
const imagePreview = document.querySelector("#image-preview");
const imageInput = document.querySelector("#image-input");
const imageReset = document.querySelector("#image-reset");
const imageError = document.querySelector("#image-error");
const lockEnabledInput = document.querySelector("#lock-enabled");
const lockHoursInput = document.querySelector("#lock-hours");
const lockMinutesInput = document.querySelector("#lock-minutes");
const lockStatus = document.querySelector("#lock-status");
const lockError = document.querySelector("#lock-error");
const DEFAULT_LOCK_MINUTES = 60;
const puzzleEnabledInput = document.querySelector("#puzzle-enabled");
const puzzlePanel = document.querySelector("#puzzle-panel");
const puzzleForm = document.querySelector("#puzzle-form");
const puzzleList = document.querySelector("#puzzle-list");
const puzzleError = document.querySelector("#puzzle-error");
const puzzleCancel = document.querySelector("#puzzle-cancel");
const settingsSection = document.querySelector("#settings");
const PUZZLE_COUNT = 10;
const DEFAULT_IMAGE = "IMG_8114.png";
// Images up to this size are stored as they are (which keeps GIFs animated);
// larger ones are scaled down so they fit comfortably in extension storage.
const MAX_RAW_IMAGE_BYTES = 1.5 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;

// Turns input like "https://www.youtube.com/shorts/" into "youtube.com/shorts".
// Plain domains ("youtube.com") block the whole site; a path blocks only that
// section of it.
function normalizeSite(value) {
  let site = value.trim().toLowerCase();
  if (!site) return null;
  site = site.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  site = site.split(/[?#]/)[0];

  const slash = site.indexOf("/");
  let domain = slash === -1 ? site : site.slice(0, slash);
  let path = slash === -1 ? "" : site.slice(slash);
  domain = domain.replace(/^www\./, "");
  domain = domain.replace(/:\d+$/, "");
  path = path.replace(/\/+$/, "");

  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) {
    return null;
  }
  // These characters have special meaning in Chrome's blocking rules.
  if (/[\s*^|]/.test(path)) return null;
  return domain + path;
}

const state = {
  enabled: true,
  domains: DEFAULT_DOMAINS,
  lockEnabled: false,
  lockMinutes: DEFAULT_LOCK_MINUTES,
  lockUntil: 0,
  puzzleEnabled: false
};

// The minimum blocking time is still running.
function isLocked() {
  return state.enabled && Date.now() < state.lockUntil;
}

// Blocking is on and can only be turned off by solving the puzzles.
function isPuzzleLocked() {
  return state.enabled && state.puzzleEnabled;
}

// Either protection stops websites being removed.
function isProtected() {
  return isLocked() || isPuzzleLocked();
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// One random two-operand question: addition, subtraction, multiplication
// (both numbers 12 or under) or division (a whole-number answer, with the
// number being divided at least 1440).
function makeQuestion() {
  switch (randomInt(0, 3)) {
    case 0: {
      const a = randomInt(10, 999);
      const b = randomInt(10, 999);
      return { text: `${a} + ${b}`, answer: a + b };
    }
    case 1: {
      const a = randomInt(10, 999);
      const b = randomInt(10, a);
      return { text: `${a} − ${b}`, answer: a - b };
    }
    case 2: {
      const a = randomInt(2, 12);
      const b = randomInt(2, 12);
      return { text: `${a} × ${b}`, answer: a * b };
    }
    default: {
      const divisor = randomInt(2, 12);
      const quotient = randomInt(Math.ceil(1440 / divisor), Math.floor(9999 / divisor));
      return { text: `${divisor * quotient} ÷ ${divisor}`, answer: quotient };
    }
  }
}

let puzzles = [];

function openPuzzles() {
  puzzles = Array.from({ length: PUZZLE_COUNT }, makeQuestion);
  puzzleList.replaceChildren();
  puzzles.forEach((puzzle, index) => {
    const item = document.createElement("li");
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.id = `puzzle-${index}`;
    label.htmlFor = input.id;
    label.textContent = `${puzzle.text} = `;
    item.append(label, input);
    puzzleList.append(item);
  });
  puzzleError.textContent = "";
  puzzlePanel.hidden = false;
  settingsSection.hidden = true;
  puzzleList.querySelector("input").focus();
}

function closePuzzles() {
  puzzles = [];
  puzzlePanel.hidden = true;
  settingsSection.hidden = false;
}

puzzleCancel.addEventListener("click", closePuzzles);

puzzleForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const inputs = [...puzzleList.querySelectorAll("input")];
  let wrong = 0;
  inputs.forEach((input, index) => {
    const value = input.value.trim();
    const correct = /^-?\d+$/.test(value) && Number(value) === puzzles[index].answer;
    input.classList.toggle("wrong", !correct);
    if (!correct) wrong += 1;
  });
  if (wrong > 0) {
    puzzleError.textContent = `${wrong} of ${PUZZLE_COUNT} ${wrong === 1 ? "is" : "are"} wrong or blank. Fix them to turn blocking off.`;
    inputs.find((input) => input.classList.contains("wrong")).focus();
    return;
  }
  closePuzzles();
  if (isLocked()) return;
  // puzzleUnlockedAt tells the background worker the puzzles were solved.
  await chrome.storage.local.set({ enabled: false, puzzleUnlockedAt: Date.now() });
});

function formatRemaining(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}h ${pad(m)}m ${pad(s)}s` : `${m}m ${pad(s)}s`;
}

async function load() {
  const settings = await chrome.storage.local.get([
    "enabled",
    "blockedDomains",
    "lockEnabled",
    "lockMinutes",
    "lockUntil",
    "puzzleEnabled"
  ]);
  state.enabled = settings.enabled !== false;
  state.domains = Array.isArray(settings.blockedDomains)
    ? settings.blockedDomains
    : DEFAULT_DOMAINS;
  state.lockEnabled = settings.lockEnabled === true;
  state.lockMinutes = settings.lockMinutes > 0 ? settings.lockMinutes : DEFAULT_LOCK_MINUTES;
  state.lockUntil = Number(settings.lockUntil) || 0;
  state.puzzleEnabled = settings.puzzleEnabled === true;
  renderDurationInputs();
  render();
}

function renderDurationInputs() {
  lockHoursInput.value = Math.floor(state.lockMinutes / 60);
  lockMinutesInput.value = state.lockMinutes % 60;
}

function render() {
  const locked = isLocked();

  enabledInput.checked = state.enabled;
  enabledInput.disabled = locked;
  statusText.textContent = state.enabled ? "Blocking is active" : "Blocking is paused";

  lockEnabledInput.checked = state.lockEnabled;
  lockEnabledInput.disabled = locked;
  lockHoursInput.disabled = locked;
  lockMinutesInput.disabled = locked;
  lockStatus.textContent = locked ? lockStatusText() : "";

  // The puzzle option can't be switched off while it is guarding blocking.
  puzzleEnabledInput.checked = state.puzzleEnabled;
  puzzleEnabledInput.disabled = locked || isPuzzleLocked();

  if (!state.enabled && !puzzlePanel.hidden) closePuzzles();
  renderDomains(state.domains, isProtected());
}

function lockStatusText() {
  const remaining = formatRemaining(state.lockUntil - Date.now());
  return state.puzzleEnabled
    ? `Locked for ${remaining}, then 10 maths questions are needed to turn blocking off`
    : `Locked: blocking can be turned off in ${remaining}`;
}

function renderDomains(domains, locked) {
  domainList.replaceChildren();
  domains.forEach((domain) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const remove = document.createElement("button");
    name.textContent = domain;
    remove.type = "button";
    remove.className = "remove";
    remove.textContent = "Remove";
    remove.disabled = locked;
    remove.title = locked ? "Websites can't be removed while blocking is locked" : "";
    remove.setAttribute("aria-label", `Remove ${domain}`);
    remove.addEventListener("click", () => removeDomain(domain));
    item.append(name, remove);
    domainList.append(item);
  });
}

// Updates the countdown every second and unlocks the controls once the time is up.
let wasLocked = false;
setInterval(() => {
  const locked = isLocked();
  if (locked) {
    lockStatus.textContent = lockStatusText();
  } else if (wasLocked) {
    render();
  }
  wasLocked = locked;
}, 1000);

async function removeDomain(domain) {
  if (isProtected()) return;
  const settings = await chrome.storage.local.get("blockedDomains");
  const domains = Array.isArray(settings.blockedDomains)
    ? settings.blockedDomains
    : DEFAULT_DOMAINS;
  await chrome.storage.local.set({
    blockedDomains: domains.filter((item) => item !== domain)
  });
}

function newLockUntil() {
  return Date.now() + state.lockMinutes * 60 * 1000;
}

enabledInput.addEventListener("change", async () => {
  if (isLocked()) {
    enabledInput.checked = true;
    return;
  }
  // The timer has run out (or was never set); now the puzzles stand in the way.
  if (!enabledInput.checked && isPuzzleLocked()) {
    enabledInput.checked = true;
    openPuzzles();
    return;
  }
  const updates = { enabled: enabledInput.checked };
  if (enabledInput.checked && state.lockEnabled) {
    updates.lockUntil = newLockUntil();
  }
  await chrome.storage.local.set(updates);
});

lockEnabledInput.addEventListener("change", async () => {
  if (isLocked()) {
    lockEnabledInput.checked = true;
    return;
  }
  lockError.textContent = "";
  const updates = { lockEnabled: lockEnabledInput.checked };
  // Turning the lock on while blocking is already active starts the timer now.
  if (lockEnabledInput.checked && state.enabled) {
    updates.lockUntil = newLockUntil();
  }
  await chrome.storage.local.set(updates);
});

async function saveDuration() {
  if (isLocked()) return;
  lockError.textContent = "";
  const hours = Math.floor(Number(lockHoursInput.value) || 0);
  const minutes = Math.floor(Number(lockMinutesInput.value) || 0);
  if (hours < 0 || hours > 72 || minutes < 0 || minutes > 59) {
    lockError.textContent = "Use 0–72 hours and 0–59 minutes.";
    return;
  }
  const total = hours * 60 + minutes;
  if (total <= 0) {
    lockError.textContent = "Set a time of at least 1 minute.";
    return;
  }
  await chrome.storage.local.set({ lockMinutes: total });
}

puzzleEnabledInput.addEventListener("change", async () => {
  if (!puzzleEnabledInput.checked && (isLocked() || isPuzzleLocked())) {
    puzzleEnabledInput.checked = true;
    return;
  }
  await chrome.storage.local.set({ puzzleEnabled: puzzleEnabledInput.checked });
});

lockHoursInput.addEventListener("change", saveDuration);
lockMinutesInput.addEventListener("change", saveDuration);

addForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorText.textContent = "";

  const domain = normalizeSite(domainInput.value);
  if (!domain) {
    errorText.textContent = "Enter a valid website, such as example.com or youtube.com/shorts.";
    return;
  }

  const settings = await chrome.storage.local.get("blockedDomains");
  const domains = Array.isArray(settings.blockedDomains)
    ? settings.blockedDomains
    : DEFAULT_DOMAINS;

  if (domains.includes(domain)) {
    errorText.textContent = "That website is already blocked.";
    return;
  }
  if (domains.length >= 100) {
    errorText.textContent = "The limit is 100 blocked websites.";
    return;
  }

  await chrome.storage.local.set({ blockedDomains: [...domains, domain] });
  domainInput.value = "";
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  let changed = false;
  if (changes.enabled) {
    state.enabled = changes.enabled.newValue !== false;
    changed = true;
  }
  if (changes.blockedDomains) {
    state.domains = Array.isArray(changes.blockedDomains.newValue)
      ? changes.blockedDomains.newValue
      : DEFAULT_DOMAINS;
    changed = true;
  }
  if (changes.lockEnabled) {
    state.lockEnabled = changes.lockEnabled.newValue === true;
    changed = true;
  }
  if (changes.lockUntil) {
    state.lockUntil = Number(changes.lockUntil.newValue) || 0;
    changed = true;
  }
  if (changes.puzzleEnabled) {
    state.puzzleEnabled = changes.puzzleEnabled.newValue === true;
    changed = true;
  }
  if (changes.lockMinutes) {
    state.lockMinutes = changes.lockMinutes.newValue > 0
      ? changes.lockMinutes.newValue
      : DEFAULT_LOCK_MINUTES;
    renderDurationInputs();
  }
  if (changed) render();
});

function renderImage(customImage) {
  imagePreview.src = customImage || DEFAULT_IMAGE;
  imageReset.disabled = !customImage;
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // WebP keeps transparency and is much smaller than PNG.
  return canvas.toDataURL("image/webp", 0.85);
}

imageInput.addEventListener("change", async () => {
  const file = imageInput.files[0];
  imageInput.value = "";
  imageError.textContent = "";
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    imageError.textContent = "Choose an image file.";
    return;
  }

  try {
    const dataUrl = file.size <= MAX_RAW_IMAGE_BYTES
      ? await readAsDataUrl(file)
      : await shrinkImage(file);
    await chrome.storage.local.set({ customImage: dataUrl });
  } catch {
    imageError.textContent = "That image could not be used. Try a different one.";
  }
});

imageReset.addEventListener("click", async () => {
  imageError.textContent = "";
  await chrome.storage.local.remove("customImage");
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.customImage) {
    renderImage(changes.customImage.newValue);
  }
});

chrome.storage.local.get("customImage").then(({ customImage }) => {
  renderImage(customImage);
});

load();
