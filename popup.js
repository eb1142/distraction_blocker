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

async function load() {
  const settings = await chrome.storage.local.get(["enabled", "blockedDomains"]);
  const enabled = settings.enabled !== false;
  const domains = Array.isArray(settings.blockedDomains)
    ? settings.blockedDomains
    : DEFAULT_DOMAINS;

  enabledInput.checked = enabled;
  statusText.textContent = enabled ? "Blocking is active" : "Blocking is paused";
  renderDomains(domains);
}

function renderDomains(domains) {
  domainList.replaceChildren();
  domains.forEach((domain) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const remove = document.createElement("button");
    name.textContent = domain;
    remove.type = "button";
    remove.className = "remove";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${domain}`);
    remove.addEventListener("click", () => removeDomain(domain));
    item.append(name, remove);
    domainList.append(item);
  });
}

async function removeDomain(domain) {
  const settings = await chrome.storage.local.get("blockedDomains");
  const domains = Array.isArray(settings.blockedDomains)
    ? settings.blockedDomains
    : DEFAULT_DOMAINS;
  await chrome.storage.local.set({
    blockedDomains: domains.filter((item) => item !== domain)
  });
}

enabledInput.addEventListener("change", async () => {
  await chrome.storage.local.set({ enabled: enabledInput.checked });
  statusText.textContent = enabledInput.checked
    ? "Blocking is active"
    : "Blocking is paused";
});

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
  if (areaName === "local" && changes.blockedDomains) {
    renderDomains(changes.blockedDomains.newValue);
  }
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
