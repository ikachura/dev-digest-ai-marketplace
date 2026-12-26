import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTheme, setTheme } from "./theme";

const root = document.documentElement;
const initScript = readFileSync(join(process.cwd(), "public/theme-init.js"), "utf8");
/** What a page load does: a fresh document, then the script in its head */
const reload = () => {
  root.removeAttribute("data-theme");
  new Function(initScript)();
};

beforeEach(() => root.removeAttribute("data-theme"));

describe("theme", () => {
  it("is dark on the first visit even if the system prefers light", () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: query.includes("light"), media: query }) as MediaQueryList);
    expect(getTheme()).toBe("dark");
    reload();
    expect(root.dataset.theme).toBe("dark");
    expect(getTheme()).toBe("dark");
  });

  it("is remembered after a reload, both ways", () => {
    setTheme("light");
    expect(root.dataset.theme).toBe("light");
    reload();
    expect(root.dataset.theme).toBe("light");
    expect(getTheme()).toBe("light");
    setTheme("dark");
    reload();
    expect(getTheme()).toBe("dark");
  });

  it("ignores an unknown stored value", () => {
    setTheme("light");
    localStorage.setItem(localStorage.key(0)!, "pink");
    reload();
    expect(getTheme()).toBe("dark");
  });

  it("works until the reload when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    reload();
    expect(getTheme()).toBe("dark");
    setTheme("light");
    expect(getTheme()).toBe("light");
    reload();
    expect(getTheme()).toBe("dark");
  });
});
