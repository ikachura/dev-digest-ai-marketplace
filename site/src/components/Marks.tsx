import type { ReactNode } from "react";
import { strings } from "../strings.ts";
import type { EntryType, PluginEntry } from "../types.ts";
import { StatusBadge } from "./EntryHeader.tsx";
import { Badge } from "./ui/badge.tsx";
import { VersionMark } from "./VersionMark.tsx";

/** Type of the entry, then the version and status, which for a skill or agent are those of its plugin. */
export function Marks({ type, plugin }: { type: EntryType; plugin: PluginEntry }) {
  return (
    <>
      <Badge>{strings.types[type]}</Badge>
      <StatusBadge status={plugin.status} />
      <VersionMark version={plugin.version} tagged={plugin.tagged} notTaggedLabel={strings.common.notTaggedYet} />
    </>
  );
}

/* ---------- Icons of the main screens; each one stands next to a text that says the same ---------- */

export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const TYPE_ICONS: Record<EntryType, ReactNode> = {
  plugin: (
    <>
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" />
    </>
  ),
  skill: <path d="M12 3.5c.7 5 3.5 7.8 8.5 8.5-5 .7-7.8 3.5-8.5 8.5-.7-5-3.5-7.8-8.5-8.5 5-.7 7.8-3.5 8.5-8.5Z" />,
  agent: (
    <>
      <rect x="4" y="8" width="16" height="12" rx="3.5" />
      <path d="M12 8V4M9 13v2M15 13v2" />
    </>
  ),
};

export function TypeIcon({ type }: { type: EntryType }) {
  return <Icon>{TYPE_ICONS[type]}</Icon>;
}

export function SearchIcon() {
  return (
    <Icon>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </Icon>
  );
}

export function ArrowIcon() {
  return (
    <Icon>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </Icon>
  );
}
