function searchableTags(tags) {
  if (!tags.includes("telegram-export")) return tags;
  return tags.filter((tag) => !/^(?:telegram|telegram-export|year-\d{4})$/.test(tag));
}

class UpdatesSearchIndex {
  data() {
    return {
      permalink: "updates/search.json"
    };
  }

  render({ updates }) {
    return JSON.stringify(
      updates.map((post) => ({
        title: post.title,
        url: post.url,
        date: post.date,
        lang: post.lang,
        excerpt: post.excerpt,
        mediaKind: post.mediaKind,
        tags: searchableTags(post.tags),
        links: post.searchLinks,
        content: post.searchText
      }))
    );
  }
}

module.exports = UpdatesSearchIndex;

