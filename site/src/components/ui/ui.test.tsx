import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { VersionMark } from "../VersionMark";
import { Badge } from "./badge";
import { Breadcrumb } from "./breadcrumb";
import { Button, ButtonLink } from "./button";
import { Card, CardContent, CardFooter, CardHeader } from "./card";
import { CodeBlock } from "./code-block";
import { Dialog } from "./dialog";
import { EmptyState } from "./empty-state";
import { FilterMenu, type FilterGroup, type FilterValue } from "./filter-menu";
import { Kbd } from "./kbd";
import { ScrollArea } from "./scroll-area";
import { SegmentedControl } from "./segmented-control";
import { Separator } from "./separator";
import { Loading, Skeleton } from "./skeleton";
import { TextField } from "./text-field";

function Search({ returnFocus = true }: { returnFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Quick search" closeLabel="Close" initialFocus={input} returnFocus={returnFocus}>
        <TextField ref={input} aria-label="Query" role="combobox" aria-expanded="true" aria-controls="list" />
        <div id="list" role="listbox" />
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("takes the focus, closes with one Escape from an expanded combobox and gives the focus back", async () => {
    const user = userEvent.setup();
    render(<Search />);
    const opener = screen.getByRole("button", { name: "Open" });
    await user.click(opener);
    expect(screen.getByRole("dialog", { name: "Quick search" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    expect(document.documentElement.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("does not give the focus back with returnFocus={false}", async () => {
    const user = userEvent.setup();
    // A real browser gives the focus back by itself in close(), so close() must not be called
    const close = vi.spyOn(HTMLDialogElement.prototype, "close");
    render(<Search returnFocus={false} />);
    const opener = screen.getByRole("button", { name: "Open" });
    await user.click(opener);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).not.toBe(opener);
    expect(close).not.toHaveBeenCalled();
  });

  it("closes with the × and with a press on the backdrop, not inside", async () => {
    const user = userEvent.setup();
    render(<Search />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("heading", { name: "Quick search" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

const GROUPS: FilterGroup[] = [
  { id: "type", label: "Type", options: [{ id: "plugin", label: "Plugin" }, { id: "skill", label: "Skill" }] },
  { id: "keyword", label: "Keyword", chipPrefix: "Keyword: ", options: Array.from({ length: 12 }, (_, i) => ({ id: `k${i}`, label: `word-${i}` })) },
];

function Filters({ initial = {}, onChange }: { initial?: FilterValue; onChange?: (v: FilterValue) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <FilterMenu
      groups={GROUPS}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      title="Filters"
      clearAllLabel="Clear all"
      removeLabel={(chip) => `Remove ${chip}`}
      pickedLabel={(n) => `${n} selected`}
    />
  );
}

describe("FilterMenu", () => {
  it("hides the options of closed groups from assistive technology", async () => {
    const user = userEvent.setup();
    render(<Filters />);
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Type/ }));
    expect(screen.getAllByRole("checkbox").map((o) => o.textContent)).toEqual(["Plugin", "Skill"]);
    await user.click(screen.getByRole("button", { name: /^Type/ }));
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
  });

  it("works with the keyboard only", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Filters onChange={onChange} />);
    await user.tab(); // "Clear all" is disabled, so the first stop is the first group
    const type = screen.getByRole("button", { name: /^Type/ });
    expect(document.activeElement).toBe(type);
    await user.keyboard("{ArrowRight}{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Plugin" }));
    await user.keyboard(" ");
    expect(onChange).toHaveBeenLastCalledWith({ type: ["plugin"] });
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenLastCalledWith({ type: ["plugin", "skill"] });
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Keyword/ }));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(type);
    await user.keyboard("{ArrowDown}{ArrowLeft}");
    expect(document.activeElement).toBe(type);
    expect(type.getAttribute("aria-expanded")).toBe("false");
    expect(type.textContent).toContain("2 selected");
  });

  it("shows every selected value while all groups are closed and keeps the focus when chips go", async () => {
    const user = userEvent.setup();
    const all = GROUPS[1].options.map((o) => o.id);
    render(<Filters initial={{ type: ["skill"], keyword: all }} />);
    const chips = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(chips.map((c) => c.textContent)).toEqual(["Skill", ...GROUPS[1].options.map((o) => `Keyword: ${o.label}`)]);
    await user.click(screen.getByRole("button", { name: "Remove Skill" }));
    expect(screen.queryByRole("button", { name: "Remove Skill" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Keyword: word-0" }));
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.queryByRole("list")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Type/ }));
  });
});

describe("TextField", () => {
  it("empties with Escape or the ×, which Tab reaches", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<TextField aria-label="Search" clearLabel="Clear search" onChange={(e) => onChange(e.target.value)} />);
    const input = screen.getByRole<HTMLInputElement>("textbox");
    await user.type(input, "ab{Escape}");
    expect(input.value).toBe("");
    await user.type(input, "c");
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Clear search" }));
    await user.keyboard("{Enter}");
    expect(input.value).toBe("");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(input);
  });
});

describe("SegmentedControl", () => {
  it("is a radio group with one Tab stop and arrow keys", async () => {
    const user = userEvent.setup();
    function Theme() {
      const [value, setValue] = useState<"dark" | "light">("dark");
      return <SegmentedControl aria-label="Theme" value={value} onChange={setValue} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} />;
    }
    render(<Theme />);
    await user.tab();
    await user.keyboard("{ArrowRight}");
    const light = screen.getByRole("radio", { name: "Light" });
    expect(light.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(light);
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("all components together", () => {
  it("have no serious or critical accessibility problem", async () => {
    const { container } = render(
      <main>
        <EmptyState titleAs="h1" title="Nothing found" text="Try another word." action={<Button>Clear</Button>} />
        <Breadcrumb aria-label="Path" items={[{ label: "sample-tools", href: "#/plugin/sample-tools" }, { label: "review" }]} />
        <ul>
          <Card as="li" interactive>
            <CardHeader titleAs="h2" title={<a href="#/x">review</a>} description="Reviews a plan." icon={<svg />} />
            <CardContent>
              <Badge tone="success" dot>
                Approved
              </Badge>
              <VersionMark version="1.0.0" tagged={false} notTaggedLabel="Not tagged yet" />
            </CardContent>
            <CardFooter>
              <Button size="sm">Copy</Button>
            </CardFooter>
          </Card>
        </ul>
        <ButtonLink href="#/search" variant="ghost">
          All
        </ButtonLink>
        <Kbd keys={["mod", "K"]} label="Control K" />
        <Separator decorative={false} />
        <CodeBlock code={"/reload-plugins\n"} label="Claude Code session" action={<Button size="sm">Copy</Button>} />
        <ScrollArea maxHeight={100} aria-label="Results">
          <p>Text</p>
        </ScrollArea>
        <Loading label="Loading plugins">
          <Skeleton line />
        </Loading>
        <Filters initial={{ type: ["skill"] }} />
      </main>,
    );
    expect(screen.getByText("Not tagged yet")).toBeTruthy();
    // jsdom has no layout, so contrast is computed in design.guard.test.ts instead
    const { violations } = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ")}`)).toEqual([]);
  });

  it("a tagged version has no mark", () => {
    render(<VersionMark version="1.0.0" tagged notTaggedLabel="Not tagged yet" />);
    expect(screen.getByText("1.0.0")).toBeTruthy();
    expect(screen.queryByText("Not tagged yet")).toBeNull();
  });
});
