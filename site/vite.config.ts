import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function readBuildId(): string {
  let raw: string;
  try {
    raw = readFileSync(new URL("./public/index.json", import.meta.url), "utf8");
  } catch {
    throw new Error("site/public/index.json is missing: run npm run build:index first");
  }
  const { buildId } = JSON.parse(raw) as { buildId?: unknown };
  if (typeof buildId !== "string" || buildId === "") {
    throw new Error("site/public/index.json has no buildId: run npm run build:index again");
  }
  return buildId;
}

/** affectUI injects <style> elements, so inline styles are allowed; inline scripts are not. */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Only in the production HTML: the dev server needs inline scripts. */
function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
        injectTo: "head-prepend",
      },
    ],
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), contentSecurityPolicy()],
  define: { __BUILD_ID__: JSON.stringify(readBuildId()) },
});
