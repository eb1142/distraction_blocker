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

// Runs rule updates one at a time so quick successive changes can't interleave.
let rulesQueue = Promise.resolve();
function updateBlockingRules() {
  rulesQueue = rulesQueue.then(applyBlockingRules, applyBlockingRules);
  return rulesQueue;
}

async function applyBlockingRules() {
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

// Two protections can guard blocking while it is on:
// - the minimum blocking time: until it runs out, blocking can't be turned
//   off and the timer can't be shortened or switched off;
// - the maths puzzles: blocking can only be turned off along with a fresh
//   puzzleUnlockedAt (written by the popup once all puzzles are solved), and
//   the puzzle option can't be switched off.
// Under either one, sites can't be removed (adding is fine).
// The popup prevents all of this; this undoes any such change that still
// gets through. Returns true when it reverted something.
async function enforceLock(changes) {
  const stored = await chrome.storage.local.get([
    ENABLED_STORAGE_KEY,
    "lockUntil",
    "puzzleEnabled"
  ]);
  const lockUntil = changes.lockUntil
    ? Math.max(Number(changes.lockUntil.oldValue) || 0, Number(changes.lockUntil.newValue) || 0)
    : Number(stored.lockUntil) || 0;
  const wasEnabled = changes[ENABLED_STORAGE_KEY]
    ? changes[ENABLED_STORAGE_KEY].oldValue !== false
    : stored[ENABLED_STORAGE_KEY] !== false;
  const puzzleWasEnabled = changes.puzzleEnabled
    ? changes.puzzleEnabled.oldValue === true
    : stored.puzzleEnabled === true;

  const timerLocked = wasEnabled && Date.now() < lockUntil;
  const puzzleLocked = wasEnabled && puzzleWasEnabled;
  if (!timerLocked && !puzzleLocked) return false;

  const revert = {};
  if (changes[ENABLED_STORAGE_KEY] && changes[ENABLED_STORAGE_KEY].newValue === false &&
      (timerLocked || (puzzleLocked && !changes.puzzleUnlockedAt))) {
    revert[ENABLED_STORAGE_KEY] = true;
  }
  if (timerLocked && changes.lockEnabled && changes.lockEnabled.newValue !== true) {
    revert.lockEnabled = true;
  }
  if (timerLocked && changes.lockUntil && (Number(changes.lockUntil.newValue) || 0) < lockUntil) {
    revert.lockUntil = lockUntil;
  }
  if (puzzleWasEnabled && changes.puzzleEnabled && changes.puzzleEnabled.newValue !== true) {
    revert.puzzleEnabled = true;
  }
  if (changes[RULES_STORAGE_KEY]) {
    const oldDomains = Array.isArray(changes[RULES_STORAGE_KEY].oldValue)
      ? changes[RULES_STORAGE_KEY].oldValue
      : DEFAULT_DOMAINS;
    const newDomains = Array.isArray(changes[RULES_STORAGE_KEY].newValue)
      ? changes[RULES_STORAGE_KEY].newValue
      : [];
    const removed = oldDomains.filter((site) => !newDomains.includes(site));
    if (removed.length) revert[RULES_STORAGE_KEY] = [...newDomains, ...removed];
  }
  if (Object.keys(revert).length === 0) return false;
  await chrome.storage.local.set(revert);
  return true;
}

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== "local") return;
  // A revert fires its own change event, which updates the rules.
  if (await enforceLock(changes)) return;
  if (changes[ENABLED_STORAGE_KEY] || changes[RULES_STORAGE_KEY]) {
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
