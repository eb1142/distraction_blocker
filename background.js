const DEFAULT_DOMAINS = ["youtube.com", "instagram.com"];
const RULES_STORAGE_KEY = "blockedDomains";
const ENABLED_STORAGE_KEY = "enabled";

// A blocked site is either a domain ("youtube.com") or a domain plus path
// ("youtube.com/shorts"). Splits it into its two parts.
function splitSite(site) {
  const slash = site.indexOf("/");
  return slash === -1
    ? { domain: site, path: "" }
    : { domain: site.slice(0, slash), path: site.slice(slash) };
}

function isBlockedUrl(url, sites) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const pathname = parsed.pathname.toLowerCase();
  return sites.some((site) => {
    const { domain, path } = splitSite(site);
    const hostMatches = host === domain || host.endsWith(`.${domain}`);
    const pathMatches = !path || pathname === path || pathname.startsWith(`${path}/`);
    return hostMatches && pathMatches;
  });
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
    ? domains.slice(0, 100).map((site, index) => ({
        id: index + 1,
        priority: 1,
        action: {
          type: "redirect",
          redirect: { url: chrome.runtime.getURL("blocked.html") }
        },
        condition: {
          urlFilter: `||${site}^`,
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

// Sites like YouTube switch pages without a full page load (e.g. clicking a
// Short from the home page), which the network rules above never see. Catch
// those in-page URL changes here.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo.url) return;
  const { enabled, domains } = await getSettings();
  if (enabled && isBlockedUrl(changeInfo.url, domains)) {
    chrome.tabs.update(tabId, { url: chrome.runtime.getURL("blocked.html?from=page") });
  }
});

chrome.runtime.onStartup.addListener(updateBlockingRules);
updateBlockingRules();
