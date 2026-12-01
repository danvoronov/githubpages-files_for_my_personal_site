(function () {
  let button = document.getElementById("langToggle");
  if (!button) {
    button = document.createElement("button");
    button.id = "langToggle";
    button.type = "button";
    document.body.appendChild(button);
  }

  const labels = Array.from(document.querySelectorAll("[data-i18n-uk]"), (element) => ({
    element,
    en: element.textContent,
    uk: element.getAttribute("data-i18n-uk")
  }));

  // Translate text nodes so links, formatting, images and embeds stay intact.
  const catalog = window.artTranslations;
  const page = document.body.getAttribute("data-art-page");
  const translations = { ...catalog?.common, ...catalog?.pages[page] };
  const texts = [];
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest("script, style, [data-i18n-uk], #langToggle")) continue;
    const key = node.data.replace(/\s+/g, " ").trim();
    if (!Object.hasOwn(translations, key)) continue;
    texts.push({
      node,
      en: node.data,
      uk: node.data.match(/^\s*/)[0] + translations[key] + node.data.match(/\s*$/)[0]
    });
  }
  const attributes = [];
  for (const element of document.querySelectorAll("[alt], [title]")) {
    for (const name of ["alt", "title"]) {
      const en = element.getAttribute(name);
      if (en !== null && Object.hasOwn(translations, en)) {
        attributes.push({ element, name, en, uk: translations[en] });
      }
    }
  }
  const description = document.querySelector('meta[name="description"]');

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
    for (const label of labels) label.element.textContent = label[language];
    for (const text of texts) text.node.data = text[language];
    for (const attribute of attributes) {
      attribute.element.setAttribute(attribute.name, attribute[language]);
    }
    if (description) description.content = language === "uk"
      ? "Особистий сайт Дана Воронова" : "Personal site of Dan Voronov";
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
