const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");
const { Parser } = require("htmlparser2");
const yaml = require("js-yaml");
const { DateTime } = require("luxon");
const MarkdownIt = require("markdown-it");
const { escapeHtml } = require("./html");

const updatesRoot = path.join(process.cwd(), "updates-md", "updates");
const updatesTimeZone = "Europe/Kyiv";
const frontMatterOptions = {
  engines: {
    // Keep YAML timestamps as written, including an explicit offset when present.
    yaml: (source) => yaml.load(source, { schema: yaml.CORE_SCHEMA })
  }
};
const markdown = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true
});

function headingId(text) {
  return text.normalize("NFKC").toLowerCase().trim()
    .replace(/[^\p{L}\p{N}\p{M}_-]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

markdown.core.ruler.push("update_heading_ids", (state) => {
  const usedIds = new Set();
  for (const [index, token] of state.tokens.entries()) {
    if (state.env?.updateContent && token.tag === "h1") token.tag = "h2";
    if (token.type !== "heading_open") continue;
    const heading = state.tokens[index + 1];
    const text = heading.children
      .filter(({ type }) => ["text", "code_inline", "image"].includes(type))
      .map(({ content }) => content).join("");
    const base = headingId(text) || "heading";
    let id = base;
    for (let suffix = 2; usedIds.has(id); suffix += 1) {
      id = `${base}-${suffix}`;
    }
    usedIds.add(id);
    token.attrSet("id", id);
  }
});

function youtubeVideoId(value) {
  if (!/^https?:\/\/\S+$/i.test(value)) return null;

  let url;
  try {
    url = new URL(value);
  } catch (_) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const pathParts = url.pathname.split("/").filter(Boolean);
  let id = null;

  if (host === "youtu.be" && pathParts.length === 1) {
    id = pathParts[0];
  } else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
    if (url.pathname === "/watch") {
      id = url.searchParams.get("v");
    } else if (pathParts.length === 2 && ["shorts", "live", "embed"].includes(pathParts[0])) {
      id = pathParts[1];
    }
  }

  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

function standaloneYoutubeLink(sourceLine) {
  const directId = youtubeVideoId(sourceLine);
  if (directId) return { id: directId, url: sourceLine };

  const children = markdown.parseInline(sourceLine, {})[0]?.children || [];
  if (children[0]?.type !== "link_open" || children[children.length - 1]?.type !== "link_close") {
    return null;
  }
  if (children.filter((child) => child.type === "link_open").length !== 1) return null;

  const url = children[0].attrGet("href");
  const id = youtubeVideoId(url);
  return id ? { id, url } : null;
}

markdown.block.ruler.before("paragraph", "youtube_video", (state, startLine, endLine, silent) => {
  const sourceLine = state.src.slice(state.bMarks[startLine], state.eMarks[startLine]).trim();
  const video = standaloneYoutubeLink(sourceLine);
  if (!video) return false;
  if (silent) return true;

  const token = state.push("html_block", "", 0);
  token.content = `<figure class="update-embed update-embed--youtube"><iframe src="https://www.youtube-nocookie.com/embed/${video.id}" title="YouTube video player" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe><figcaption><a href="${escapeHtml(video.url)}">${escapeHtml(video.url)}</a></figcaption></figure>\n`;
  state.line = startLine + 1;
  return true;
}, { alt: ["paragraph"] });

function normalizeSlashes(value) {
  return value.replace(/\\/g, "/");
}

function getAssetFolderForExtension(ext) {
  const lower = String(ext).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".svg"].includes(lower)) return "photos";
  if ([".mp4", ".webm", ".mov", ".m4v"].includes(lower)) return "videos";
  if ([".ogg", ".mp3", ".wav", ".m4a", ".aac", ".oga", ".opus"].includes(lower)) return "voice_messages";
  if ([".pdf", ".zip", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt"].includes(lower)) return "files";
  return null;
}

function inferAssetRelativePath(filename) {
  const ext = path.extname(filename).toLowerCase();
  const folder = getAssetFolderForExtension(ext);
  if (folder) return `assets/${folder}/${filename}`;
  return `assets/${filename}`;
}

function resolveAssetFallback(relativePath) {
  try {
    const assetsRoot = path.join(process.cwd(), "updates-md", "updates", "assets");
    const fileName = path.basename(relativePath);
    const ext = path.extname(fileName).toLowerCase();
    const full = path.join(assetsRoot, relativePath.replace(/^assets\//, ""));
    if (fs.existsSync(full)) return relativePath;
    // If requested path was assets/<bare> but file actually lives in subfolder (e.g. photos), try inferred location
    if (relativePath === `assets/${fileName}`) {
      const alt = inferAssetRelativePath(fileName);
      if (alt !== relativePath && fs.existsSync(path.join(assetsRoot, alt.replace(/^assets\//, "")))) {
        return alt;
      }
    }
    // If requested was assets/photos/<file> but somehow file at root (legacy), fallback to root
    const inferred = inferAssetRelativePath(fileName);
    if (relativePath === inferred) {
      const rootAlt = `assets/${fileName}`;
      if (fs.existsSync(path.join(assetsRoot, fileName))) return rootAlt;
    }
  } catch (_) {}
  return relativePath;
}

function walkMarkdownFiles(dirPath) {
  const results = [];

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "assets") continue;
    const fullPath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      results.push(...walkMarkdownFiles(fullPath));
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".md")) {
      results.push(fullPath);
    }
  }

  return results;
}

function toUpdateUrl(slug) {
  return `/updates/${slug}/`;
}

function toOutputPath(slug) {
  return `updates/${slug}/index.html`;
}

function toAssetUrl(target) {
  const [rawPath] = target.split("|");
  const normalized = normalizeSlashes(rawPath.trim()).replace(/^\.\/+/, "");
  const assetIdx = normalized.indexOf("assets/");
  let relativePath;

  if (assetIdx !== -1) {
    relativePath = normalized.slice(assetIdx);
  } else if (!normalized.includes("/")) {
    relativePath = inferAssetRelativePath(normalized);
  } else {
    relativePath = normalized.replace(/^(\.\.\/)+/, "");
    if (!relativePath.startsWith("assets/")) {
      relativePath = `assets/${relativePath.replace(/^\//, "")}`;
    }
  }

  relativePath = resolveAssetFallback(relativePath);
  return encodeURI(`/updates/${relativePath}`).replace(/[?#]/g, encodeURIComponent);
}

function markdownAssetUrl(url) {
  try {
    return toAssetUrl(decodeURIComponent(url));
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return toAssetUrl(url);
  }
}

// Rewrite bare/relative markdown image src via toAssetUrl (supports Obsidian bare names like "Pasted image.png")
const defaultImageRule = markdown.renderer.rules.image || function (tokens, idx, options, env, self) {
  return self.renderToken(tokens, idx, options);
};
markdown.renderer.rules.image = function (tokens, idx, options, env, self) {
  const srcIdx = tokens[idx].attrIndex("src");
  if (srcIdx >= 0) {
    const src = tokens[idx].attrs[srcIdx][1];
    if (src && !/^https?:\/\//i.test(src) && !src.startsWith("/") && !src.startsWith("data:")) {
      tokens[idx].attrs[srcIdx][1] = markdownAssetUrl(src);
    }
  }
  return defaultImageRule(tokens, idx, options, env, self);
};

function toWikiUrl(target) {
  const [rawSlug, heading] = target.split("#", 2);
  const slug = rawSlug.trim();
  const id = heading ? headingId(heading) || "heading" : "";
  return (slug ? toUpdateUrl(slug) : "") + (id ? "#" + encodeURIComponent(id) : "");
}

function preprocessObsidian(rawContent) {
  return rawContent
    .replace(/%%[\s\S]*?%%/g, "")
    .replace(/^\s*_?Reply to Telegram message ID:\s*\d+_?\s*$(?:\r?\n)?/gim, "")
    .replace(/^\s*_?Forwarded from:\s*.+_?\s*$(?:\r?\n)?/gim, "")
    .replace(/\r?\n{3,}/g, "\n\n")
    .replace(/==([^=\n](?:.*?[^=\n])?)==/g, "<mark>$1</mark>");
}

function sanitizeUpdateContent(rawContent) {
  return String(rawContent)
    .replace(/^\s*_?Reply to Telegram message ID:\s*\d+_?\s*$/gim, "")
    .replace(/^\s*_?Forwarded from:\s*.+_?\s*$/gim, "")
    .trim();
}

function renderAssetEmbed(target) {
  const [rawPath, rawCaption] = target.split("|");
  const assetUrl = toAssetUrl(rawPath.trim());
  const extension = path.extname(rawPath.trim()).toLowerCase();
  const label = rawCaption || path.basename(rawPath.trim());

  if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".svg"].includes(extension)) {
    return `<figure class="update-embed"><img src="${assetUrl}" alt="${escapeHtml(label)}" loading="lazy"></figure>`;
  }

  if ([".mp4", ".webm", ".mov", ".m4v"].includes(extension)) {
    return `<figure class="update-embed"><video controls preload="metadata" src="${assetUrl}"></video></figure>`;
  }

  if ([".ogg", ".mp3", ".wav", ".m4a", ".aac"].includes(extension)) {
    return `<figure class="update-embed"><audio controls preload="metadata" src="${assetUrl}"></audio></figure>`;
  }

  return `<p><a href="${assetUrl}">Вкладення: ${escapeHtml(label)}</a></p>`;
}

function renderNoteEmbed(target, updatesBySlug, stack) {
  const [rawTarget] = target.split("|");
  const [rawSlug] = rawTarget.split("#");
  const slug = rawSlug.trim();
  const embedded = updatesBySlug.get(slug);

  if (!embedded) {
    return `<p><a href="${toWikiUrl(target)}">${escapeHtml(slug)}</a></p>`;
  }

  if (stack.includes(slug)) {
    return `<p><a href="${embedded.url}">${escapeHtml(embedded.title)}</a></p>`;
  }

  const embeddedHtml = renderUpdateMarkdown(embedded.rawContent, updatesBySlug, [...stack, slug]);

  return [
    `<aside class="note-embed">`,
    `<p class="note-embed__label">Вкладений запис</p>`,
    `<h2 class="note-embed__title" lang="${escapeHtml(embedded.lang)}"><a href="${embedded.url}">${escapeHtml(embedded.title)}</a></h2>`,
    `<div class="note-embed__content" lang="${escapeHtml(embedded.lang)}">${embeddedHtml}</div>`,
    `</aside>`
  ].join("");
}

function replaceEmbeds(rawContent, updatesBySlug, stack) {
  return rawContent.replace(/!\[\[([^\]]+)\]\]/g, (_match, target) => {
    const [rawTarget] = target.split("|");
    const extension = path.extname(rawTarget.trim()).toLowerCase();

    if (extension) {
      return renderAssetEmbed(target);
    }

    return renderNoteEmbed(target, updatesBySlug, stack);
  });
}

function replaceWikiLinks(rawContent) {
  return rawContent.replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g, (_match, target, label) => {
    const normalized = normalizeSlashes(target.trim());
    const isAssetPath = /^(?:\.\.?\/|\/)*assets\//.test(normalized);
    const isAssetFilename = !normalized.includes("/") && getAssetFolderForExtension(path.extname(normalized));
    if (isAssetPath || isAssetFilename) {
      const linkText = label?.trim() || path.posix.basename(normalized);
      return `[${linkText}](<${toAssetUrl(normalized)}>)`;
    }

    const linkText = (label || target).trim();

    return `[${linkText}](${toWikiUrl(target)})`;
  });
}

function replaceMarkdownImages(rawContent) {
  return rawContent.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, inner) => {
    let src = inner.trim();
    // Handle optional title: ![alt](url "title")
    let url = src;
    let title = "";
    const titleMatch = src.match(/^(.+?)\s+["'][^"']*["']\s*$/);
    if (titleMatch) {
      url = titleMatch[1].trim();
      title = src.slice(url.length);
    }
    url = url.replace(/^<|>$/g, "").trim();
    if (!url || /^https?:\/\//i.test(url) || url.startsWith("/") || url.startsWith("data:")) return _match;
    // Skip if url already looks like an absolute /updates/assets path
    if (url.startsWith("/updates/")) return _match;
    const assetUrl = markdownAssetUrl(url);
    return `![${alt}](${assetUrl}${title})`;
  });
}

function renderUpdateMarkdown(rawContent, updatesBySlug, stack = []) {
  function convertObsidian(source) {
    const preprocessed = preprocessObsidian(source);
    const withEmbeds = replaceEmbeds(preprocessed, updatesBySlug, stack);
    return replaceWikiLinks(replaceMarkdownImages(withEmbeds));
  }

  const lines = rawContent.split(/\r?\n/);
  const codeBlocks = markdown.parse(rawContent, {}).filter((token) => token.type === "fence");
  const parts = [];
  let line = 0;
  for (const { map: [start, end] } of codeBlocks) {
    parts.push(convertObsidian(lines.slice(line, start).join("\n")), lines.slice(start, end).join("\n"));
    line = end;
  }
  parts.push(convertObsidian(lines.slice(line).join("\n")));
  return markdown.render(parts.filter(Boolean).join("\n"), { updateContent: true });
}

function extractLinks(html) {
  const links = new Set();
  new Parser({
    onopentag(tag, { href }) {
      if (tag === "a" && href) links.add(href);
    }
  }).end(html);
  return [...links];
}

function stripMarkdown(rawContent) {
  return rawContent
    .replace(/%%[\s\S]*?%%/g, " ")
    .replace(/!\[\[[^\]]+\]\]/g, " ")
    .replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g, (_match, target, label) => (label || target))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/==/g, " ")
    .replace(/[`*_>#~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildExcerpt(rawContent, fallbackTitle) {
  const contentBeforeLinkedPosts = rawContent.split(/\n## Linked posts\b/i)[0];
  const plainText = stripMarkdown(contentBeforeLinkedPosts);
  const source = plainText || fallbackTitle || "";

  if (source.length <= 220) {
    return source;
  }

  return `${source.slice(0, 217).trimEnd()}...`;
}

function updateLanguage(value, excerpt) {
  if (typeof value === "string" && value.trim()) return value.trim();

  // Older imports lack a language. Leave short or mixed text unlabelled.
  const text = excerpt.replace(/https?:\/\/\S+/gi, "");
  const ukrainian = /[іїєґ]/i.test(text);
  const russian = /[ёыэъ]/i.test(text);
  if (ukrainian === russian) return "";
  return ukrainian ? "uk" : "ru";
}

function normalizeDisplayTitle(title) {
  const str = String(title);
  if (/^Photo post\s+\d+$/i.test(str) || str === "Photo post") return "Фотопост";
  if (/^Video post\s+\d+$/i.test(str) || str === "Video post") return "Відеопост";
  if (/^Voice message\s+\d+$/i.test(str) || str === "Voice message") return "Голосове повідомлення";
  if (/^Location post\s+\d+$/i.test(str) || str === "Location post") return "Локація";
  return str;
}

function findFirstImage(rawContent) {
  const obsidianMatch = rawContent.match(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/);
  if (obsidianMatch) {
    const rawPath = obsidianMatch[1].trim();
    const extension = path.extname(rawPath).toLowerCase();
    if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif"].includes(extension)) {
      return toAssetUrl(rawPath);
    }
  }

  const markdownMatch = rawContent.match(/!\[.*?\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/);
  if (markdownMatch) {
    return markdownMatch[1];
  }

  return null;
}

function normalizeUpdateDate(value, slug, filePath) {
  const filenameDate = slug.replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})(?:_\d+)?$/, "$1T$2:$3");
  const date = DateTime.fromISO(String(value ?? "").trim() || filenameDate, {
    zone: updatesTimeZone,
    setZone: true
  });

  if (!date.isValid) {
    throw new Error(`Invalid update date in ${path.relative(process.cwd(), filePath)}: ${value ?? slug}`);
  }

  return date.toISO({ suppressMilliseconds: true });
}

function loadUpdates() {
  const files = walkMarkdownFiles(updatesRoot);

  const publishedSlugs = new Map();
  const records = files
    .flatMap((filePath) => {
      const fileContents = fs.readFileSync(filePath, "utf8");
      const parsed = matter(fileContents, frontMatterOptions);
      if (parsed.data.draft === true) return [];
      const slug = path.basename(filePath, ".md");
      const sourcePath = normalizeSlashes(path.relative(process.cwd(), filePath));
      if (publishedSlugs.has(slug)) {
        throw new Error(`Duplicate Updates URL ${toUpdateUrl(slug)}: ${publishedSlugs.get(slug)} and ${sourcePath}`);
      }
      publishedSlugs.set(slug, sourcePath);
      const rawTitle = parsed.data.title || slug;
      const title = normalizeDisplayTitle(rawTitle);
      const date = normalizeUpdateDate(parsed.data.date, slug, filePath);
      const sanitizedContent = sanitizeUpdateContent(parsed.content);
      const excerpt = buildExcerpt(sanitizedContent, title);

      return {
        slug,
        rawTitle,
        title,
        date,
        lang: updateLanguage(parsed.data.lang, excerpt),
        excerpt,
        updated: typeof parsed.data.updated === "string" ? parsed.data.updated : null,
        telegramId: parsed.data.telegram_id ?? null,
        mediaKind: parsed.data.media_kind || "text",
        tags: Array.isArray(parsed.data.tags) ? parsed.data.tags : [],
        replyToMessageId: parsed.data.reply_to_message_id ?? null,
        forwardedFrom: parsed.data.forwarded_from || null,
        rawContent: sanitizedContent,
        imageUrl: findFirstImage(sanitizedContent),
        url: toUpdateUrl(slug),
        outputPath: toOutputPath(slug),
        sourcePath
      };
    })
    .sort((left, right) => Date.parse(right.date) - Date.parse(left.date) || right.slug.localeCompare(left.slug));

  const updatesBySlug = new Map(records.map((record) => [record.slug, record]));

  return records.map((record, index) => {
    const contentHtml = renderUpdateMarkdown(record.rawContent, updatesBySlug, [record.slug]);
    const prevRecord = records[index + 1];
    const nextRecord = records[index - 1];

    const prevPost = prevRecord
      ? {
          url: prevRecord.url,
          title: prevRecord.title,
          lang: prevRecord.lang,
          date: prevRecord.date
        }
      : null;

    const nextPost = nextRecord
      ? {
          url: nextRecord.url,
          title: nextRecord.title,
          date: nextRecord.date
        }
      : null;

    return {
      ...record,
      contentHtml,
      prevPost,
      nextPost,
      searchLinks: extractLinks(contentHtml),
      searchText: stripMarkdown(record.rawContent)
    };
  });
}

module.exports = {
  loadUpdates,
  markdown
};
