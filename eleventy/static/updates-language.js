(function () {
  const button = document.getElementById("langToggle");
  if (!button) return;
  const interfaceRoot = document.querySelector("[data-updates-interface]") || document.documentElement;

  const labels = Array.from(document.querySelectorAll("[data-i18n-en]"), (element) => ({
    element,
    uk: element.textContent,
    en: element.getAttribute("data-i18n-en")
  }));
  const placeholders = Array.from(document.querySelectorAll("[data-i18n-placeholder-en]"), (element) => ({
    element,
    uk: element.getAttribute("placeholder"),
    en: element.getAttribute("data-i18n-placeholder-en")
  }));

  function savedLanguage() {
    try {
      return localStorage.getItem("lang") === "uk" ? "uk" : "en";
    } catch (_error) {
      return "en";
    }
  }

  let language = savedLanguage();
  window.updatesI18n = {
    text(uk, en) {
      return language === "uk" ? uk : en;
    }
  };

  function applyLanguage(nextLanguage) {
    language = nextLanguage === "uk" ? "uk" : "en";
    interfaceRoot.lang = language;
    for (const label of labels) label.element.textContent = label[language];
    for (const placeholder of placeholders) {
      placeholder.element.setAttribute("placeholder", placeholder[language]);
    }
    button.textContent = language === "uk" ? "EN" : "UA";
    button.setAttribute("aria-label", language === "uk"
      ? "Switch language to English" : "Перемкнути мову на українську");
    document.dispatchEvent(new Event("updates:languagechange"));
  }

  button.addEventListener("click", () => {
    applyLanguage(language === "uk" ? "en" : "uk");
    try {
      localStorage.setItem("lang", language);
    } catch (_error) {
      // Keep switching available when browser storage is disabled.
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key === "lang" || event.key === null) applyLanguage(savedLanguage());
  });
  applyLanguage(language);
})();
