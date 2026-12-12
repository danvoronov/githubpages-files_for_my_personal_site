const backLink = document.querySelector("[data-esc-back]");

if (backLink?.hasAttribute("data-updates-post-back") && document.referrer) {
  const referrer = new URL(document.referrer);
  const path = referrer.pathname.replace(/\/index\.html$/, "/");
  if (referrer.origin === location.origin &&
      /^\/updates\/(?:search\/|page\/\d+\/)?$/.test(path)) {
    backLink.href = referrer.href;
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || !backLink?.href) return;
  if (event.target instanceof HTMLElement &&
      (event.target.isContentEditable || event.target.matches("input, textarea, select"))) return;

  event.preventDefault();
  location.assign(backLink.href);
});
