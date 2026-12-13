// Turns every content/*.md into posts/*.html and lists the non-drafts on index.html.
// Usage: npm run build
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { Marked } from "marked";

process.chdir(import.meta.dirname);

const START = "<!-- posts:start (written by build.js) -->";
const END = "<!-- posts:end -->";

const escape = (text) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Replaces {{name}} in one pass, so braces inside a post are left alone.
const fill = (template, values) => template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]);

function readPost(file) {
  const source = readFileSync(`content/${file}`, "utf8").replace(/\r\n/g, "\n");
  const header = source.match(/^---\n([\s\S]*?)\n---\n/);
  if (!header) throw new Error(`${file}: missing the --- header at the top`);

  const meta = Object.fromEntries(
    header[1].split("\n").filter(Boolean).map((line) => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
    }),
  );
  let markdown = source.slice(header[0].length).trimStart();

  // A leading "# Heading" is the title, so it is not repeated in the body.
  const heading = markdown.match(/^# (.+)\n?/);
  if (heading) {
    meta.title ??= heading[1].trim();
    markdown = markdown.slice(heading[0].length);
  }

  for (const key of ["title", "date", "category", "summary"]) {
    if (!meta[key]) throw new Error(`${file}: the header needs "${key}"`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) throw new Error(`${file}: date must be YYYY-MM-DD`);

  const displayDate = new Date(meta.date).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  return { ...meta, file, name: file.replace(/\.md$/, ""), displayDate, markdown };
}

function render(post) {
  const sections = [];
  const used = new Set();
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const text = html.replace(/<[^>]+>/g, "");
        const base = text.toLowerCase().replace(/&\w+;|&#\d+;/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
        let id = base;
        for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
        used.add(id);
        if (depth === 2) sections.push({ id, text });
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      },
      link({ href, title, tokens }) {
        // Links to other posts, such as /posts/NAME or NAME.md, point at the built page.
        const local = href.match(/^(?:\/?(?:posts|content)\/([^#?]+?)(?:\.md|\.html)?|(?:\.\/)?([^/:#?]+)\.md)(#.*)?$/);
        if (local) {
          const name = local[1] ?? local[2];
          if (!existsSync(`content/${name}.md`)) console.warn(`  warning: ${post.file} links to a missing post: ${href}`);
          href = `${name}.html${local[3] ?? ""}`;
        }
        const titleAttribute = title ? ` title="${escape(title)}"` : "";
        return `<a href="${escape(href)}"${titleAttribute}>${this.parser.parseInline(tokens)}</a>`;
      },
    },
  });

  const body = marked.parse(post.markdown).trimEnd();
  const items = sections.map((s) => `            <li><a href="#${s.id}">${s.text}</a></li>`).join("\n");
  // The <nav> stays even when empty, because it holds the left column of the layout.
  const toc = sections.length
    ? `<nav class="toc" aria-label="Contents">\n          <p>Contents</p>\n          <ol>\n${items}\n          </ol>\n        </nav>`
    : `<nav class="toc"></nav>`;

  return fill(readFileSync("template.html", "utf8"), {
    title: escape(post.title),
    date: post.date,
    displayDate: post.displayDate,
    category: escape(post.category),
    summary: escape(post.summary),
    toc,
    body,
  });
}

const entry = (post) => `      <article>
        <a class="entry" href="posts/${encodeURIComponent(post.name)}.html">
          <div class="entry-text">
            <p class="meta">
              <time datetime="${post.date}">${post.displayDate}</time>
              <span class="category">${escape(post.category)}</span>
            </p>
            <h2>${escape(post.title)}</h2>
            <p class="excerpt">${escape(post.summary)}</p>
          </div>
        </a>
      </article>
`;

const posts = readdirSync("content").filter((f) => f.endsWith(".md")).map(readPost);

mkdirSync("posts", { recursive: true });
for (const post of posts) {
  writeFileSync(`posts/${post.name}.html`, render(post));
  console.log(`built posts/${post.name}.html${post.draft === "true" ? " (draft, not listed)" : ""}`);
}

const index = readFileSync("index.html", "utf8");
const start = index.indexOf(START);
const end = index.indexOf(END);
if (start < 0 || end < start) throw new Error("index.html: the posts:start and posts:end markers are missing");

const listed = posts
  .filter((post) => post.draft !== "true")
  .sort((a, b) => b.date.localeCompare(a.date))
  .map(entry)
  .join("");
writeFileSync("index.html", `${index.slice(0, start + START.length)}\n${listed}      ${index.slice(end)}`);
