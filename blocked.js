// When the page was blocked after an in-page URL change (e.g. clicking a
// YouTube Short), the history entry right before this one is the blocked URL
// itself, so step back past it to reach the last allowed page.
const fromPage = new URLSearchParams(location.search).get("from") === "page";
const steps = fromPage ? 2 : 1;

document.querySelector("#back").addEventListener("click", () => {
  if (history.length > steps) {
    history.go(-steps);
  } else {
    // Opened in a fresh tab, so there is nothing to go back to.
    chrome.tabs.update({ url: "chrome://newtab" });
  }
});
