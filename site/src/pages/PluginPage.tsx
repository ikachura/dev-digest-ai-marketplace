import { DocError, DocSection } from "../components/DocSection.tsx";
import { EntryHeader, EntryPlaceholder, StatusBadge } from "../components/EntryHeader.tsx";
import { ExternalLink, FactList, NotProvided, Panel } from "../components/Facts.tsx";
import { Badge } from "../components/ui/badge.tsx";
import { CodeBlock } from "../components/ui/code-block.tsx";
import { VersionMark } from "../components/VersionMark.tsx";
import { sourceUrl, useBody, type Catalog, type EntryPageProps } from "../lib/catalog.tsx";
import { href } from "../lib/router.ts";
import { strings } from "../strings.ts";
import type { ComponentRef, PluginEntry } from "../types.ts";
import "./PluginPage.css";

const text = strings.plugin;

export function PluginPage({ catalog, entry }: EntryPageProps<PluginEntry>) {
  return entry ? <PluginView catalog={catalog} plugin={entry} /> : <EntryPlaceholder />;
}

function PluginView({ catalog, plugin }: { catalog: Catalog; plugin: PluginEntry }) {
  return (
    <article className="content entry-page">
      <EntryHeader
        catalog={catalog}
        plugin={plugin}
        title={plugin.name}
        description={plugin.description}
        marks={
          <>
            <Badge>{strings.types.plugin}</Badge>
            <StatusBadge status={plugin.status} />
            <VersionMark version={plugin.version} tagged={plugin.tagged} notTaggedLabel={strings.common.notTaggedYet} />
          </>
        }
      />
      <div className="entry-page__grid">
        {/* First in the HTML: in one column the facts come before the texts */}
        <div className="entry-page__side">
          <Panel
            groups={[
              { title: strings.entry.facts, content: <Facts catalog={catalog} plugin={plugin} /> },
              { title: text.dependencies, content: <Dependencies catalog={catalog} plugin={plugin} /> },
              { title: text.contents, content: <Contents plugin={plugin} /> },
            ]}
          />
        </div>
        <div className="entry-page__main">
          <Documents catalog={catalog} plugin={plugin} />
        </div>
      </div>
    </article>
  );
}

function Facts({ catalog, plugin }: { catalog: Catalog; plugin: PluginEntry }) {
  const { owner, supportChannel, lastEval, keywords, networkAccess, secrets } = plugin;
  return (
    <>
      <FactList
        facts={[
          { label: text.owner, value: owner ?? <NotProvided /> },
          {
            label: text.support,
            value: supportChannel ? (
              <ExternalLink className="action-link" href={supportChannel.url}>
                {supportChannel.label}
              </ExternalLink>
            ) : (
              <NotProvided />
            ),
          },
          {
            label: text.lastEval,
            value: lastEval ? (
              <>
                <VersionText text={text.lastEvalValue(lastEval.date, lastEval.pluginVersion)} version={lastEval.pluginVersion} tagged={isTagged(catalog, plugin, lastEval.pluginVersion)} />
                {lastEval.pluginVersion !== plugin.version && (
                  <span className="facts__warning">
                    <VersionText text={text.evalOutdated(plugin.version)} version={plugin.version} tagged={plugin.tagged} />
                  </span>
                )}
              </>
            ) : (
              <NotProvided />
            ),
          },
          {
            label: text.keywords,
            value: keywords.length ? (
              <ul className="chips">
                {keywords.map((keyword) => (
                  <li key={keyword}>
                    <a className="action-link chips__link" href={href({ screen: "search", search: { keywords: [keyword] } })}>
                      <Badge>{keyword}</Badge>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <NotProvided />
            ),
          },
          {
            label: text.networkAccess,
            value: (
              <>
                {networkAccess.used ? text.networkUsed : text.networkNotUsed}
                {networkAccess.details && <span className="facts__details">{networkAccess.details}</span>}
              </>
            ),
          },
          {
            label: text.secrets,
            value: secrets.length ? (
              <ul className="items">
                {secrets.map((secret) => (
                  <li key={secret.name}>
                    <span className="items__head">
                      <span className="mono">{secret.name}</span>
                      <Badge tone={secret.required ? "warning" : "neutral"}>
                        {secret.required ? text.secretRequired : text.secretOptional}
                      </Badge>
                    </span>
                    <span className="facts__details">{secret.purpose}</span>
                  </li>
                ))}
              </ul>
            ) : (
              text.noSecrets
            ),
          },
        ]}
      />
      <ExternalLink className="action-link" href={sourceUrl(catalog.index, plugin.path, "tree")}>
        {strings.entry.viewDirectory}
      </ExternalLink>
    </>
  );
}

/** Another version than the current one is known only from the changelog. */
function isTagged(catalog: Catalog, plugin: PluginEntry, version: string): boolean {
  if (version === plugin.version) return plugin.tagged;
  return catalog.releases.items.find((item) => item.plugin === plugin.name && item.version === version)?.tagged ?? true;
}

/** A sentence with the version in it in monospace and with its tag mark, like every other version. */
function VersionText({ text: sentence, version, tagged }: { text: string; version: string; tagged: boolean }) {
  const start = sentence.lastIndexOf(version);
  return (
    <>
      {sentence.slice(0, start)}
      <span className="mono">{version}</span>
      {sentence.slice(start + version.length)}
      {!tagged && (
        <>
          {" "}
          <Badge tone="warning" dot>
            {strings.common.notTaggedYet}
          </Badge>
        </>
      )}
    </>
  );
}

function Dependencies({ catalog, plugin }: { catalog: Catalog; plugin: PluginEntry }) {
  if (!plugin.dependencies.length) return <p>{text.noDependencies}</p>;
  return (
    <ul className="items">
      {plugin.dependencies.map((dependency) => {
        const listed = dependency.inCatalog && catalog.pluginByName.has(dependency.name);
        return (
          <li key={dependency.name}>
            <span className="items__head">
              {listed ? (
                <a className="action-link mono" href={href({ screen: "plugin", name: dependency.name })}>
                  {dependency.name}
                </a>
              ) : (
                <span className="mono">{dependency.name}</span>
              )}
              <span className="muted mono">{dependency.range ?? text.anyVersion}</span>
            </span>
            {!listed && <span className="facts__details">{text.notInCatalog}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function Components({ title, items }: { title: string; items: ComponentRef[] }) {
  if (!items.length) return null;
  return (
    <div className="contents__kind">
      <h3>{title}</h3>
      <ul className="items">
        {items.map((item) => (
          <li key={item.id}>
            <a className="action-link mono" href={href({ screen: "artifact", id: item.id })}>
              {item.name}
            </a>
            <span className="facts__details">{item.description}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Names({ title, names }: { title: string; names: string[] }) {
  if (!names.length) return null;
  return (
    <div className="contents__kind">
      <h3>{title}</h3>
      <ul className="chips">
        {names.map((name) => (
          <li key={name}>
            <Badge>
              <span className="mono">{name}</span>
            </Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Contents({ plugin }: { plugin: PluginEntry }) {
  const { skills, agents, hooks, commands, mcpServers } = plugin.contents;
  if (![skills, agents, hooks, commands, mcpServers].some((kind) => kind.length)) return <p>{text.noContents}</p>;
  return (
    <div className="contents">
      <Components title={text.skills} items={skills} />
      <Components title={text.agents} items={agents} />
      {hooks.length > 0 && (
        <div className="contents__kind">
          <h3>{text.hooks}</h3>
          <ul className="items">
            {hooks.map((hook, i) => (
              <li key={i}>
                <dl className="hook">
                  <dt>{text.hookEvent}</dt>
                  <dd className="mono">{hook.event}</dd>
                  <dt>{text.hookMatcher}</dt>
                  <dd className={hook.matcher === null ? "muted" : "mono"}>{hook.matcher ?? text.hookAnyMatcher}</dd>
                </dl>
                <CodeBlock label={text.hookCommand} code={hook.command} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <Names title={text.commands} names={commands} />
      <Names title={text.mcpServers} names={mcpServers} />
    </div>
  );
}

const DOCUMENTS = ["readme", "compatibility", "changelog"] as const;

function Documents({ catalog, plugin }: { catalog: Catalog; plugin: PluginEntry }) {
  const body = useBody(plugin);
  if (body.status === "error") return <DocError retry={body.retry} />;
  // "updated" replaces the whole page, so until then it looks like loading
  return DOCUMENTS.map((key) => (
    <DocSection
      key={key}
      title={text[key]}
      docId={key}
      doc={body.status === "ready" ? body.body[key] : "loading"}
      index={catalog.index}
    />
  ));
}
