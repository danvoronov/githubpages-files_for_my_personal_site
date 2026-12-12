(async function () {
  const input = document.getElementById("updates-search-input");
  const status = document.getElementById("updates-search-status");
  const resultsRoot = document.getElementById("updates-search-results");
  const resultLimit = 60;
  const text = (uk, en) => window.updatesI18n?.text(uk, en) ?? uk;

  if (!input || !status || !resultsRoot) {
    return;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function scorePost(post, query) {
    const links = (post.links || []).join(" ").toLowerCase();
    const tags = (post.tags || []).join(" ").toLowerCase();
    const haystack = [
      post.title,
      post.excerpt,
      post.content,
      links,
      tags
    ]
      .join(" ")
      .toLowerCase();

    if (!haystack.includes(query)) {
      return -1;
    }

    let score = 0;

    if (post.title.toLowerCase().includes(query)) {
      score += 6;
    }

    if ((post.excerpt || "").toLowerCase().includes(query)) {
      score += 3;
    }

    if (links.includes(query) || tags.includes(query)) {
      score += 2;
    }

    return score;
  }

  function renderResults(items, query, total = 0) {
    if (!items.length) {
      resultsRoot.innerHTML = "";
      status.textContent = query
        ? text("Нічого не знайдено.", "No results found.")
        : text("Введіть текст для пошуку по архіву.", "Enter text to search the archive.");
      return;
    }

    const count = text(`Знайдено записів: ${total}.`, `Posts found: ${total}.`);
    status.textContent = total > items.length
      ? `${count} ${text(`Показано перші ${items.length}.`, `Showing the first ${items.length}.`)}`
      : count;
    resultsRoot.innerHTML = items
      .map(
        (post) => `
          <article class="update-card">
            <div class="update-card__meta">
              <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date.slice(0, 10))}</time>
              <span>${escapeHtml(post.mediaKind || text("опубліковано", "published"))}</span>
            </div>
            <h2 lang="${escapeHtml(post.lang || "")}"><a href="${escapeHtml(post.url)}">${escapeHtml(post.title)}</a></h2>
            <p lang="${escapeHtml(post.lang || "")}">${escapeHtml(post.excerpt || "")}</p>
            <a class="update-card__link" href="${escapeHtml(post.url)}">${text("Читати далі", "Read more")}</a>
          </article>
        `
      )
      .join("");
  }

  let searchIndex = [];
  let indexState = "loading";
  function showIndexStatus() {
    status.textContent = indexState === "error"
      ? text("Не вдалося завантажити індекс пошуку.", "Could not load the search index.")
      : text("Завантаження індексу...", "Loading index...");
  }
  document.addEventListener("updates:languagechange", () => {
    if (indexState === "ready") runSearch(input.value);
    else showIndexStatus();
  });
  showIndexStatus();

  try {
    const response = await fetch("/updates/search.json");
    if (!response.ok) throw new Error("Search index request failed");
    searchIndex = await response.json();
    if (!Array.isArray(searchIndex)) throw new Error("Unexpected search index format");
  } catch (_error) {
    indexState = "error";
    showIndexStatus();
    return;
  }
  indexState = "ready";

  const initialQuery = new URLSearchParams(window.location.search).get("q") || "";
  input.value = initialQuery;

  function runSearch(rawQuery) {
    const query = rawQuery.trim().toLowerCase();

    if (!query) {
      renderResults([], "");
      return;
    }

    const matches = searchIndex
      .map((post) => ({ post, score: scorePost(post, query) }))
      .filter((entry) => entry.score >= 0)
      .sort((left, right) => {
        if (right.score !== left.score) {
          return right.score - left.score;
        }

        return Date.parse(right.post.date) - Date.parse(left.post.date);
      });

    const visible = matches.slice(0, resultLimit).map((entry) => entry.post);
    renderResults(visible, query, matches.length);
  }

  function updateQuery() {
    const nextQuery = input.value.trim();
    const url = new URL(window.location.href);

    if (nextQuery) {
      url.searchParams.set("q", nextQuery);
    } else {
      url.searchParams.delete("q");
    }

    window.history.replaceState({}, "", url);
    runSearch(nextQuery);
  }

  input.addEventListener("input", updateQuery);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !input.value) return;
    event.preventDefault();
    input.value = "";
    updateQuery();
  });

  runSearch(initialQuery);
})();

