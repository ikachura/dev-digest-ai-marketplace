import { Renderer } from "marked";
import { describe, expect, it, vi } from "vitest";
import { renderMarkdown } from "./markdown";

const CONTEXT = { docId: "doc", repoUrl: "https://github.com/acme/market", gitRef: "abc123" };
const BLOB = "https://github.com/acme/market/blob/abc123";

function render(markdown: string, path = "plugins/p/README.md"): HTMLElement {
  const element = document.createElement("div");
  element.innerHTML = renderMarkdown({ path, markdown }, CONTEXT);
  return element;
}
const links = (element: HTMLElement) => [...element.querySelectorAll("a")];
const hrefs = (markdown: string, path?: string) => links(render(markdown, path)).map((a) => a.getAttribute("href"));

describe("untrusted content (S5-26)", () => {
  it.each([
    ["script", "<script>alert(1)</script>"],
    ["event attribute", "<img src=x onerror=alert(1)>"],
    ["inline event attribute", "text <b onclick=alert(1)>b</b>"],
    ["iframe", '<iframe src="https://example.com"></iframe>'],
    ["form", '<form action="https://example.com"><input name="a"><button>Go</button></form>'],
    ["svg", "<svg onload=alert(1)><script>alert(1)</script></svg>"],
    ["style", "<style>body{display:none}</style>"],
    ["tags after an opened code tag", "a <code> &lt;img src=x onerror=alert(1)&gt; <img src=x onerror=alert(1)>"],
    ["html in a link text", "[<img src=x onerror=alert(1)>](https://example.com)"],
    ["html in a title", `[a](https://example.com '"><img src=x onerror=alert(1)>')`],
    ["html in an alternative text", '![" onerror="alert(1)](https://example.com/a.png)'],
    ["html in a fence language", '```"><img/src=x/onerror=alert(1)>\ncode\n```'],
    ["html in a heading", "# <img src=x onerror=alert(1)>"],
  ])("keeps %s inactive", (_kind, markdown) => {
    const element = render(markdown);
    expect(element.querySelector("script, img, iframe, form, input, button, svg, style")).toBeNull();
    const attributes = [...element.querySelectorAll("*")].flatMap((node) => node.getAttributeNames());
    expect(attributes.filter((name) => name.startsWith("on") || name === "style")).toEqual([]);
  });

  it.each([
    "[a](javascript:alert(1))",
    "[a](JaVaScRiPt:alert(1))",
    "[a](javascript&colon;alert(1))",
    "[a](&#106;avascript:alert(1))",
    "[a](&#x6A;avascript&#58;alert(1))",
    "[a](<java\tscript:alert(1)>)",
    "[a](<java&Tab;script:alert(1)>)",
    "[a](<&#1;javascript:alert(1)>)",
    "[a](data:text/html;base64,PHNjcmlwdD4=)",
    "[a](vbscript:x)",
    "[a](file:///etc/hosts)",
    "[a](//example.com/x)",
    "[a](/\\example.com/x)",
    "[a][ref]\n\n[ref]: javascript:alert(1)",
    "![a](javascript:alert(1))",
    "![a](data:image/svg+xml;base64,PHN2Zz4=)",
  ])("shows %s as plain text", (markdown) => {
    const element = render(markdown);
    expect(links(element)).toEqual([]);
    expect(element.textContent?.trim()).toBe("a");
  });

  it("sanitises whatever the renderer returns", () => {
    vi.spyOn(Renderer.prototype, "strong").mockReturnValue(
      '<img src="x" onerror="alert(1)"><a href="javascript:alert(1)" onclick="alert(1)" style="color:red">b</a><button>f</button>',
    );
    expect(render("**x**").innerHTML.trim()).toBe("<p><a>b</a>f</p>");
  });

  it("does not turn an encoded scheme into an active one", () => {
    expect(hrefs("[a](javascript%3Aalert(1))")).toEqual([`${BLOB}/plugins/p/javascript%3Aalert(1)`]);
  });
});

describe("HTML in the text (S5-27)", () => {
  it("shows tags as text, inline and as a block, with line breaks", () => {
    expect(render("Run <name> now").textContent).toContain("Run <name> now");
    const block = render("<untrusted>\nfirst\nsecond\n</untrusted>");
    expect(block.textContent).toContain("<untrusted>first");
    expect(block.querySelectorAll("br")).toHaveLength(3);
  });

  it("keeps a placeholder that looks like an autolink", () => {
    expect(render("Use <skill:name> here").textContent).toContain("Use <skill:name> here");
  });

  it("does not let a tag change the Markdown after it", () => {
    const element = render('<a href="x"> then https://example.com and <code> then &amp; **bold**');
    expect(links(element)).toHaveLength(1);
    expect(element.textContent).toContain("<code> then & bold");
  });

  it.each([
    ["inline", "before <!-- secret --> after"],
    ["block", "before\n\n<!-- secret -->\n\nafter"],
    ["several lines", "before\n\n<!-- secret\n\nsecret\n-->\n\nafter"],
    ["inside an HTML block, over an empty line", "before\n\n<div>\n<!-- secret\n\nsecret -->\n</div>\n\nafter"],
    ["not closed", "before after\n\n<!-- secret\n\nsecret"],
  ])("hides a comment: %s", (_kind, markdown) => {
    const text = render(markdown).textContent!;
    expect(text).not.toMatch(/secret|<!--|-->/);
    expect(text).toMatch(/before[\s\S]*after/);
  });

  it("renders Markdown that follows a comment on its line", () => {
    expect(render("<!-- note --> **bold**").querySelector("strong")?.textContent).toBe("bold");
  });

  it("keeps comments and tags inside code", () => {
    const element = render("`<!-- a --> <b>`\n\n```html\n<!-- c -->\n<name>\n```");
    expect([...element.querySelectorAll("code")].map((code) => code.textContent)).toEqual([
      "<!-- a --> <b>", "<!-- c -->\n<name>\n",
    ]);
  });
});

describe("links (S5-28)", () => {
  it.each([
    ["COMPATIBILITY.md", "plugins/p/README.md", `${BLOB}/plugins/p/COMPATIBILITY.md`],
    ["../x.md", "plugins/p/skills/s/SKILL.md", `${BLOB}/plugins/p/skills/x.md`],
    ["../../../../docs/a.md#part", "plugins/p/skills/s/SKILL.md", `${BLOB}/docs/a.md#part`],
    ["/docs/a.md", "plugins/p/README.md", `${BLOB}/docs/a.md`],
    ["<my file.md>", "README.md", `${BLOB}/my%20file.md`],
    ["my%20file.md?plain=1#L3", "README.md", `${BLOB}/my%20file.md?plain=1#L3`],
    ["skills/", "plugins/p/README.md", "https://github.com/acme/market/tree/abc123/plugins/p/skills"],
    ["../..", "plugins/p/README.md", "https://github.com/acme/market/tree/abc123"],
  ])("opens %s of %s on GitHub at the commit", (href, path, expected) => {
    expect(hrefs(`[a](${href})`, path)).toEqual([expected]);
  });

  it.each(["../../../x.md", "%2e%2e/../../x.md", "/../x.md"])("shows %s, above the repository, as text", (href) => {
    const element = render(`[label](${href})`);
    expect(links(element)).toEqual([]);
    expect(element.textContent).toContain("label");
  });

  it("opens every link that leaves the site in a new tab", () => {
    const all = links(render("[a](https://a.example) [b](http://b.example) [c](x.md) https://d.example ![e](e.png)"));
    expect(all).toHaveLength(5);
    for (const link of all) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("keeps mailto links and query strings", () => {
    expect(hrefs("[a](mailto:me@example.com) <you@example.com>")).toEqual([
      "mailto:me@example.com", "mailto:you@example.com",
    ]);
    expect(hrefs("[a](https://example.com/?a=1&amp;b=2&copy=3)")).toEqual(["https://example.com/?a=1&b=2&copy=3"]);
  });
});

describe("headings", () => {
  it("shows them one level lower", () => {
    const element = render("# One\n\n## Two\n\n###### Six");
    expect([...element.children].map((node) => node.tagName)).toEqual(["H2", "H3", "H6"]);
  });

  it("uses GitHub's anchors with the document's prefix", () => {
    const element = render("# Q&amp;A: `run-plan` *now*!\n\n# Same\n\n# Same\n\n> # Ünï code");
    expect([...element.querySelectorAll("[id]")].map((node) => node.id)).toEqual([
      "doc-qa-run-plan-now", "doc-same", "doc-same-1", "doc-ünï-code",
    ]);
  });

  it("links to a heading of the document, and shows a link to an unknown one as text", () => {
    expect(hrefs("[a](#Same) [b](#%C3%BCn) [c](#nowhere)\n\n# Same\n\n# Ün")).toEqual(["#doc-same", "#doc-ün"]);
  });
});

describe("images (S5-29)", () => {
  it("become links with the alternative text", () => {
    const element = render("![A *nice* chart](img/chart.png)");
    expect(element.querySelector("img")).toBeNull();
    expect(links(element).map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["A nice chart", `${BLOB}/plugins/p/img/chart.png`],
    ]);
  });

  it("use the file name when there is no alternative text", () => {
    expect(links(render("![](img/chart.png)"))[0].textContent).toBe("chart.png");
  });

  it("inside a link give two separate links", () => {
    const element = render("[![Build](https://ci.example/badge.svg)](https://ci.example/run)");
    expect(element.querySelector("a a, img")).toBeNull();
    expect(links(element).map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Build", "https://ci.example/run"],
      ["Build (badge.svg)", "https://ci.example/badge.svg"],
    ]);
  });
});

describe("other Markdown", () => {
  it("shows task boxes as text", () => {
    const element = render("- [x] done\n- [ ] open");
    expect([...element.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["[x] done", "[ ] open"]);
  });

  it("lets wide tables and code scroll with the keyboard", () => {
    const element = render("| a |\n|---|\n| 1 |\n\n```\ncode\n```");
    expect(element.querySelector<HTMLElement>(".table-scroll > table")?.parentElement?.tabIndex).toBe(0);
    expect(element.querySelector("pre")?.tabIndex).toBe(0);
  });

  it("keeps tables with their alignment, and the first number of a list", () => {
    const element = render("| a | b |\n|---|--:|\n| 1 | 2 |\n\n3. three");
    expect(element.querySelectorAll("td")[1].getAttribute("align")).toBe("right");
    expect(element.querySelector("ol")?.getAttribute("start")).toBe("3");
  });
});
