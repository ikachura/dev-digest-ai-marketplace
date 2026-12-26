import DOMPurify from "dompurify";
import { getDefaults, Lexer, Parser, Renderer, Tokenizer, walkTokens, type Token, type Tokens } from "marked";
import type { Doc } from "../types";

export interface MarkdownContext {
  /** Unique on the page; heading ids start with it, so two documents cannot mix. */
  docId: string;
  repoUrl: string;
  /** The catalog commit that relative links point to. */
  gitRef: string;
}

/* ---------- text helpers ---------- */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const ENTITY = /&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][\da-z]*);/gi;

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]);

/** For Markdown text, where `&amp;` already means "&". */
const escapeMarkdownText = (text: string) =>
  text.replace(/&(?!(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][\da-z]*);)|[<>"']/gi, (char) => ESCAPES[char]);

/** Resolves character references, so that `javascript&colon;` is judged as what the browser would see. */
function decodeEntities(text: string): string {
  return text.replace(ENTITY, (entity) => {
    // The letter in front keeps the parser from dropping an entity that stands for white space.
    const parsed = new DOMParser().parseFromString(`x${entity}`, "text/html");
    return parsed.body.textContent!.slice(1);
  });
}

const withoutComments = (html: string) => html.replace(/<!--(?:-?>|[\s\S]*?(?:-->|$))/g, "");

function plainText(tokens: Token[], htmlAsText: boolean): string {
  return tokens
    .map((token) => {
      if (token.type === "html") return htmlAsText ? withoutComments(token.text) : "";
      if (token.type === "image" && !htmlAsText) return "";
      if (token.type === "br") return " ";
      if ("tokens" in token && token.tokens) return plainText(token.tokens, htmlAsText);
      if (token.type === "codespan") return token.text;
      return "text" in token ? decodeEntities(token.text) : "";
    })
    .join("");
}

/* ---------- parsing ---------- */

/** HTML is only ever shown as text here, so it must not change how the Markdown around it is read. */
class TextHtmlTokenizer extends Tokenizer {
  override html(src: string): Tokens.HTML | undefined {
    const token = super.html(src);
    if (!token) return undefined;
    let end = token.raw.length;
    const leadingComment = /^ {0,3}<!--(?:-?>|[\s\S]*?-->)[ \t]*/.exec(token.raw);
    if (leadingComment) {
      // Markdown after the comment on the same line is still Markdown.
      end = leadingComment[0].length;
    } else if (/<!--(?![\s\S]*?-->)/.test(token.raw)) {
      // An HTML block ends at an empty line, but a comment opened in it goes on until "-->".
      const close = src.indexOf("-->", end);
      if (close !== -1) end = close + 3;
    }
    const raw = src.slice(0, end);
    return { ...token, raw, text: raw };
  }

  override tag(src: string): Tokens.Tag | undefined {
    // Tags like <a> or <code> switch off escaping and links for the text after them.
    const { inLink, inRawBlock } = this.lexer.state;
    const token = super.tag(src);
    Object.assign(this.lexer.state, { inLink, inRawBlock });
    return token;
  }
}

/** GitHub's rule for heading anchors. */
function slugOf(heading: Tokens.Heading): string {
  return plainText(heading.tokens, false)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
    .replace(/ /g, "-");
}

function collectSlugs(tokens: Token[]): Map<Token, string> {
  const slugs = new Map<Token, string>();
  const used = new Set<string>();
  walkTokens(tokens, (token) => {
    if (token.type !== "heading") return;
    const base = slugOf(token as Tokens.Heading);
    let slug = base;
    for (let n = 1; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    slugs.set(token, slug);
  });
  return slugs;
}

/* ---------- links ---------- */

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function gitHubUrl(href: string, docPath: string, context: MarkdownContext): string | null {
  const [, path, search, hash] = /^([^?#]*)(\?[^#]*)?(#.*)?$/s.exec(href)!;
  const segments = path.startsWith("/") ? [] : docPath.split("/").slice(0, -1);
  // Decoded first: a browser also reads "%2e%2e" as "..".
  for (const segment of path.split("/").map(decodePart)) {
    if (segment === "" || segment === ".") continue;
    if (segment !== "..") segments.push(segment);
    else if (segments.pop() === undefined) return null;
  }
  const isFolder = segments.length === 0 || /(?:^|\/)\.{0,2}$/.test(path);
  const target = [isFolder ? "tree" : "blob", context.gitRef, ...segments].map(encodeURIComponent).join("/");
  const url = new URL(`${context.repoUrl.replace(/\/+$/, "")}/${target}`);
  url.search = search ?? "";
  url.hash = hash ?? "";
  return url.href;
}

/** The address a link may open, or null when it must stay plain text. `#part` links are handled by the caller. */
function resolveAddress(href: string, docPath: string, context: MarkdownContext): string | null {
  if (href === "" || /^[\\/]{2}/.test(href)) return null;
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(href)?.[1].toLowerCase();
  if (scheme === undefined) return gitHubUrl(href, docPath, context);
  if (scheme === "mailto") return href;
  if ((scheme === "http" || scheme === "https") && URL.canParse(href)) return new URL(href).href;
  return null;
}

/** Browsers skip control characters inside an address, so they are removed before it is judged. */
const cleanHref = (href: string, literal = false) =>
  (literal ? href : decodeEntities(href)).replace(/[\u0000-\u001f\u007f]/g, "").trim();

function anchor(href: string, content: string, title?: string | null): string {
  const newTab = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : "";
  const tooltip = title ? ` title="${escapeMarkdownText(title)}"` : "";
  return `<a href="${escapeHtml(href)}"${newTab}${tooltip}>${content}</a>`;
}

/* ---------- rendering ---------- */

class CatalogRenderer extends Renderer {
  /** Image links found inside the link that is being rendered; null outside of links. */
  private imagesOfLink: string[] | null = null;
  private readonly slugs: Map<Token, string>;
  private readonly knownSlugs: Set<string>;

  constructor(
    private readonly docPath: string,
    private readonly context: MarkdownContext,
    tokens: Token[],
  ) {
    super();
    this.slugs = collectSlugs(tokens);
    this.knownSlugs = new Set(this.slugs.values());
  }

  private headingId(slug: string): string {
    return `${this.context.docId.replace(/\s+/g, "-")}-${slug}`;
  }

  override html({ text, block }: Tokens.HTML | Tokens.Tag): string {
    const visible = withoutComments(text);
    if (!block) return escapeHtml(visible).replace(/\n/g, "<br>");
    return visible.trim() === "" ? "" : `<p>${escapeHtml(visible.trim()).replace(/\n/g, "<br>")}</p>\n`;
  }

  override text(token: Tokens.Text | Tokens.Escape): string {
    return "tokens" in token && token.tokens ? this.parser.parseInline(token.tokens) : escapeMarkdownText(token.text);
  }

  override heading(token: Tokens.Heading): string {
    const level = Math.min(token.depth + 1, 6); // the screen has the only level 1 heading
    const id = escapeHtml(this.headingId(this.slugs.get(token) ?? ""));
    return `<h${level} id="${id}" tabindex="-1">${this.parser.parseInline(token.tokens)}</h${level}>\n`;
  }

  override code({ text }: Tokens.Code): string {
    // Focusable, so that a long line can be scrolled with the keyboard.
    return `<pre tabindex="0"><code>${escapeHtml(text)}\n</code></pre>\n`;
  }

  override codespan({ text }: Tokens.Codespan): string {
    return `<code>${escapeHtml(text)}</code>`;
  }

  override table(token: Tokens.Table): string {
    // Wide tables scroll inside this box (styled in base.css), so the table keeps its own semantics.
    return `<div class="table-scroll" tabindex="0">${super.table(token)}</div>\n`;
  }

  override checkbox({ checked }: Tokens.Checkbox): string {
    return checked ? "[x] " : "[ ] ";
  }

  override link({ href, title, tokens, autolink, raw, text }: Tokens.Link): string {
    const target = this.linkTarget(cleanHref(href, autolink));
    if (target === null) {
      // "<skill:name>" is an autolink for Markdown, but here it is a placeholder: keep its brackets.
      return autolink ? escapeHtml(raw) : this.parser.parseInline(tokens);
    }
    if (autolink) return anchor(target, escapeHtml(text));

    // A link cannot contain another one, so links to images follow the outer link.
    const images: string[] = [];
    this.imagesOfLink = images;
    const content = this.parser.parseInline(tokens);
    this.imagesOfLink = null;
    return [anchor(target, content, title), ...images].join(" ");
  }

  override image({ href, title, text, tokens }: Tokens.Image): string {
    const source = cleanHref(href);
    const fileName = decodePart(source.replace(/[?#].*$/s, "").split("/").pop() ?? "");
    const alt = (tokens ? plainText(tokens, true) : text).trim() || fileName || source;
    const target = resolveAddress(source, this.docPath, this.context);
    if (this.imagesOfLink === null) return target ? anchor(target, escapeHtml(alt), title) : escapeHtml(alt);
    if (target) {
      // Next to the outer link of the same name, the file name tells the two apart.
      const label = fileName && fileName !== alt ? `${alt} (${fileName})` : alt;
      this.imagesOfLink.push(anchor(target, escapeHtml(label), title));
    }
    return escapeHtml(alt);
  }

  private linkTarget(href: string): string | null {
    if (!href.startsWith("#")) return resolveAddress(href, this.docPath, this.context);
    const slug = decodePart(href.slice(1)).toLowerCase();
    return this.knownSlugs.has(slug) ? `#${this.headingId(slug)}` : null;
  }
}

const SANITIZE = {
  ALLOWED_TAGS: [
    ..."h2 h3 h4 h5 h6 p div br hr blockquote pre code strong em del a".split(" "),
    ..."ul ol li table thead tbody tr th td".split(" "),
  ],
  ALLOWED_ATTR: ["href", "id", "class", "title", "target", "rel", "start", "align", "tabindex"],
  // The address pattern below is applied to every attribute that is not listed here.
  ADD_URI_SAFE_ATTR: ["target", "rel", "start", "align", "tabindex"],
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#)/i,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

/** Untrusted Markdown to safe HTML. Sanitising runs last, whatever the renderer produced. */
export function renderMarkdown(doc: Doc, context: MarkdownContext): string {
  const options = getDefaults();
  const tokens = new Lexer({ ...options, tokenizer: new TextHtmlTokenizer() }).lex(doc.markdown);
  const renderer = new CatalogRenderer(doc.path, context, tokens);
  return DOMPurify.sanitize(new Parser({ ...options, renderer }).parse(tokens), SANITIZE);
}
