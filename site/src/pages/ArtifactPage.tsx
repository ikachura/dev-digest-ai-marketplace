import { DocError, DocSection } from "../components/DocSection.tsx";
import { EntryHeader, EntryPlaceholder, StatusBadge } from "../components/EntryHeader.tsx";
import { ExternalLink, FactList, NotProvided, Panel, type Fact } from "../components/Facts.tsx";
import { Badge } from "../components/ui/badge.tsx";
import { VersionMark } from "../components/VersionMark.tsx";
import { sourceUrl, useBody, type Catalog, type EntryPageProps } from "../lib/catalog.tsx";
import { href } from "../lib/router.ts";
import { strings } from "../strings.ts";
import type { AgentEntry, SkillEntry } from "../types.ts";
import "./PluginPage.css";

const text = strings.artifact;

export function ArtifactPage({ catalog, entry }: EntryPageProps<SkillEntry | AgentEntry>) {
  return entry ? <ArtifactView catalog={catalog} entry={entry} /> : <EntryPlaceholder />;
}

function ArtifactView({ catalog, entry }: { catalog: Catalog; entry: SkillEntry | AgentEntry }) {
  // The build lists a skill or agent only together with its plugin.
  const plugin = catalog.pluginByName.get(entry.plugin)!;
  const pluginHref = href({ screen: "plugin", name: plugin.name });
  const title = text.qualifiedName(entry.plugin, entry.name);

  const facts: Fact[] = [
    {
      label: text.plugin,
      value: (
        <a className="action-link mono" href={pluginHref}>
          {plugin.name}
        </a>
      ),
    },
    {
      label: text.pluginVersion,
      value: <VersionMark version={plugin.version} tagged={plugin.tagged} notTaggedLabel={strings.common.notTaggedYet} />,
    },
    { label: text.pluginStatus, value: <StatusBadge status={plugin.status} /> },
    ...(entry.type === "skill" ? skillFacts(catalog, entry) : agentFacts(entry)),
  ];

  return (
    <article className="content entry-page">
      <EntryHeader
        catalog={catalog}
        plugin={plugin}
        title={title}
        description={entry.description}
        breadcrumb={[{ label: plugin.name, href: pluginHref }, { label: entry.name }]}
        installNote={strings.install.installsPlugin(plugin.name, entry.type)}
        marks={
          <>
            <Badge>{strings.types[entry.type]}</Badge>
            <StatusBadge status={plugin.status} />
          </>
        }
      />
      <div className="entry-page__grid">
        <div className="entry-page__side">
          <Panel
            groups={[
              {
                title: strings.entry.facts,
                content: (
                  <>
                    <FactList facts={facts} />
                    <ExternalLink className="action-link" href={sourceUrl(catalog.index, entry.path, "blob")}>
                      {strings.entry.viewFile}
                    </ExternalLink>
                  </>
                ),
              },
            ]}
          />
        </div>
        <div className="entry-page__main">
          <ArtifactText catalog={catalog} entry={entry} />
        </div>
      </div>
    </article>
  );
}

function skillFacts(catalog: Catalog, skill: SkillEntry): Fact[] {
  // `files` are relative to the folder of SKILL.md
  const folder = skill.path.slice(0, skill.path.lastIndexOf("/") + 1);
  return [
    ...(skill.userOnly ? [{ label: text.start, value: text.userOnly }] : []),
    {
      label: text.files,
      value: skill.files.length ? (
        <ul className="items">
          {skill.files.map((file) => (
            <li key={file}>
              <ExternalLink className="action-link mono" href={sourceUrl(catalog.index, folder + file, "blob")}>
                {file}
              </ExternalLink>
            </li>
          ))}
        </ul>
      ) : (
        text.noFiles
      ),
    },
  ];
}

function ToolNames({ names }: { names: string[] }) {
  return (
    <ul className="chips">
      {names.map((name) => (
        <li key={name}>
          <Badge>
            <span className="mono">{name}</span>
          </Badge>
        </li>
      ))}
    </ul>
  );
}

function agentFacts(agent: AgentEntry): Fact[] {
  return [
    { label: text.model, value: agent.model ? <span className="mono">{agent.model}</span> : <NotProvided /> },
    {
      label: text.tools,
      value:
        agent.tools === null ? (
          text.toolsNotLimited
        ) : agent.tools.length ? (
          <ToolNames names={agent.tools} />
        ) : (
          text.noTools
        ),
    },
    {
      label: text.disallowedTools,
      value: agent.disallowedTools.length ? <ToolNames names={agent.disallowedTools} /> : text.noDisallowedTools,
    },
  ];
}

function ArtifactText({ catalog, entry }: { catalog: Catalog; entry: SkillEntry | AgentEntry }) {
  const body = useBody(entry);
  if (body.status === "error") return <DocError retry={body.retry} />;
  return (
    <DocSection
      title={strings.entry.documentation}
      docId="text"
      doc={body.status === "ready" ? body.body.doc : "loading"}
      index={catalog.index}
    />
  );
}
