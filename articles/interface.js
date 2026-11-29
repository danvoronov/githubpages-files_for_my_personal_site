(function () {
  const button = document.getElementById("langToggle");
  if (!button) return;

  for (const link of document.querySelectorAll(".entry li a")) {
    if (!/^(читать|читати|read)$/i.test(link.textContent.trim())) continue;
    link.setAttribute("data-i18n-uk", "читати");
    link.setAttribute("data-i18n-en", "read");
  }

  const labels = document.querySelectorAll("[data-i18n-uk][data-i18n-en]");
  const months = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  const dates = [];
  for (const heading of document.querySelectorAll(".entry strong")) {
    for (const node of heading.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const match = node.textContent.trim().match(/^(\S+) (\d{4})$/);
      const month = match ? months.indexOf(match[1]) : -1;
      if (month >= 0) dates.push({ node, date: new Date(Date.UTC(Number(match[2]), month, 1)) });
    }
  }

  function savedLanguage() {
    try {
      return localStorage.getItem("lang") === "uk" ? "uk" : "en";
    } catch (_error) {
      return "en";
    }
  }

  let language = savedLanguage();
  function applyLanguage(nextLanguage) {
    language = nextLanguage === "uk" ? "uk" : "en";
    document.documentElement.lang = language;
    for (const label of labels) label.textContent = label.getAttribute("data-i18n-" + language);
    const monthFormat = new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" });
    for (const { node, date } of dates) {
      node.textContent = monthFormat.format(date) + " " + date.getUTCFullYear();
    }
    button.textContent = language === "uk" ? "EN" : "UA";
    button.setAttribute("aria-label", language === "uk"
      ? "Switch language to English" : "Перемкнути мову на українську");
  }

  button.addEventListener("click", () => {
    applyLanguage(language === "uk" ? "en" : "uk");
    try {
      localStorage.setItem("lang", language);
    } catch (_error) {
      // Switching still works when browser storage is disabled.
    }
  });
  window.addEventListener("storage", (event) => {
    if (event.key === "lang" || event.key === null) applyLanguage(savedLanguage());
  });
  applyLanguage(language);
})();
