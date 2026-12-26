import type { ReactNode } from "react";
import type { Catalog } from "../lib/catalog.tsx";
import { href } from "../lib/router.ts";
import { strings } from "../strings.ts";
import type { PluginEntry, Status } from "../types.ts";
import { CopyCommand } from "./CopyCommand.tsx";
import { Badge, type BadgeProps } from "./ui/badge.tsx";
import { Breadcrumb, type BreadcrumbItem } from "./ui/breadcrumb.tsx";
import { CodeBlock } from "./ui/code-block.tsx";
import { Loading, Skeleton } from "./ui/skeleton.tsx";

const STATUS_TONES: Record<Status, BadgeProps["tone"]> = {
  approved: "success",
  experimental: "info",
  deprecated: "danger",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge tone={STATUS_TONES[status]} dot>
      {strings.statuses[status]}
    </Badge>
  );
}

function DeprecationNotice({ plugin, catalog }: { plugin: PluginEntry; catalog: Catalog }) {
  if (!plugin.deprecation) return null;
  const { notice, replacement } = plugin.deprecation;
  return (
    <div className="deprecation">
      <p className="deprecation__title">{strings.entry.deprecated}</p>
      <p>{notice}</p>
      {replacement === null ? (
        <p>{strings.entry.noReplacement}</p>
      ) : (
        <p>
          <span className="deprecation__label">{strings.entry.replacement}</span>{" "}
          {catalog.pluginByName.has(replacement) ? (
            <a className="action-link mono" href={href({ screen: "plugin", name: replacement })}>
              {replacement}
            </a>
          ) : (
            <span className="mono">{replacement}</span>
          )}
        </p>
      )}
    </div>
  );
}

export type EntryHeaderProps = {
  catalog: Catalog;
  /** The plugin that is installed: the entry itself, or the plugin of a skill or agent */
  plugin: PluginEntry;
  title: string;
  description: string;
  marks: ReactNode;
  /** Set for a skill or agent: the way to its plugin */
  breadcrumb?: BreadcrumbItem[];
  /** Under the install command */
  installNote?: string;
};

/** What it is, what to know first, how to install it. */
export function EntryHeader({ catalog, plugin, title, description, marks, breadcrumb, installNote }: EntryHeaderProps) {
  return (
    <header className="entry-header">
      {breadcrumb && <Breadcrumb items={breadcrumb} aria-label={strings.entry.breadcrumb} />}
      <h1 className={breadcrumb ? "entry-header__title mono" : "entry-header__title"}>{title}</h1>
      <div className="entry-header__marks">{marks}</div>
      <p className="lead">{description}</p>
      <DeprecationNotice plugin={plugin} catalog={catalog} />
      <div className="entry-header__install">
        <h2 className="sr-only">{strings.install.heading}</h2>
        <CodeBlock
          code={plugin.installCommand}
          label={strings.install.installs(plugin.name)}
          action={
            <CopyCommand
              command={plugin.installCommand}
              label={strings.install.copy}
              copiedLabel={strings.install.copied}
              failedText={strings.install.copyFailed}
              size="sm"
              variant="primary"
            />
          }
        />
        {installNote && <p className="entry-header__note muted">{installNote}</p>}
      </div>
    </header>
  );
}

/** Stands for an entry page while the catalog loads. */
export function EntryPlaceholder() {
  return (
    <div className="content entry-page">
      <Loading label={strings.common.loading} className="entry-placeholder">
        <Skeleton width="min(20rem, 70%)" height={40} />
        <Skeleton width="12rem" height={22} />
        <Skeleton width="min(34rem, 100%)" height={18} />
        <Skeleton width="min(44rem, 100%)" height={96} radius="var(--aui-radius-lg)" />
        <Skeleton height={320} radius="var(--aui-radius-lg)" />
      </Loading>
    </div>
  );
}
