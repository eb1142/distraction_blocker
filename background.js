const DEFAULT_DOMAINS = ["youtube.com", "instagram.com"];
const RULES_STORAGE_KEY = "blockedDomains";
const ENABLED_STORAGE_KEY = "enabled";

function normalizeDomain(value) {
  let domain = value.trim().toLowerCase();
  if (!domain) return null;

  domain = domain.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  domain = domain.split(/[/?#]/)[0];
  domain = domain.replace(/^www\./, "");
  domain = domain.replace(/:\d+$/, "");

  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) {
    return null;
  }
  return domain;
}

async function getSettings() {
  const settings = await chrome.storage.local.get([
    ENABLED_STORAGE_KEY,
    RULES_STORAGE_KEY
  ]);
  return {
    enabled: settings[ENABLED_STORAGE_KEY] !== false,
    domains: Array.isArray(settings[RULES_STORAGE_KEY])
      ? settings[RULES_STORAGE_KEY]
      : DEFAULT_DOMAINS
  };
}

async function updateBlockingRules() {
  const { enabled, domains } = await getSettings();
  const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existingRules.map((rule) => rule.id);
  const addRules = enabled
    ? domains.slice(0, 100).map((domain, index) => ({
        id: index + 1,
        priority: 1,
        action: {
          type: "redirect",
          redirect: { url: chrome.runtime.getURL("blocked.html") }
        },
        condition: {
          urlFilter: `||${domain}^`,
          resourceTypes: ["main_frame"]
        }
      }))
    : [];

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules
  });
  await chrome.action.setBadgeText({ text: enabled ? "ON" : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#d93025" });
}

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await chrome.storage.local.get([
    ENABLED_STORAGE_KEY,
    RULES_STORAGE_KEY
  ]);
  if (settings[ENABLED_STORAGE_KEY] === undefined) {
    await chrome.storage.local.set({ [ENABLED_STORAGE_KEY]: true });
  }
  if (!Array.isArray(settings[RULES_STORAGE_KEY])) {
    await chrome.storage.local.set({ [RULES_STORAGE_KEY]: DEFAULT_DOMAINS });
  }
  await updateBlockingRules();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" &&
      (changes[ENABLED_STORAGE_KEY] || changes[RULES_STORAGE_KEY])) {
    updateBlockingRules();
  }
});

chrome.runtime.onStartup.addListener(updateBlockingRules);
updateBlockingRules();
