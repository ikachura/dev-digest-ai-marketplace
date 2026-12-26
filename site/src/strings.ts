import type { EntryType, Status } from "./types.ts";

/** Every interface text of the site. Components hold no text of their own. */

const REPO_URL = "https://github.com/ikachura/dev-digest-ai-marketplace";

const TYPE_NAMES: Record<EntryType, string> = { plugin: "Plugin", skill: "Skill", agent: "Agent" };
const TYPE_GROUPS: Record<EntryType, string> = { plugin: "Plugins", skill: "Skills", agent: "Agents" };
const STATUS_NAMES: Record<Status, string> = {
  experimental: "Experimental",
  approved: "Approved",
  deprecated: "Deprecated",
};

function count(value: number, one: string, many = `${one}s`): string {
  return `${value} ${value === 1 ? one : many}`;
}

const SITE_NAME = "DevDigest AI Marketplace";

export const strings = {
  site: {
    name: SITE_NAME,
    description: "Plugins, skills and agents for Claude Code: search, read and install.",
  },

  /** Pages of the repository that do not depend on the catalog commit, so they work before the index is loaded. */
  links: {
    repository: REPO_URL,
    releasesDoc: `${REPO_URL}/blob/main/docs/RELEASES.md`,
    contributing: `${REPO_URL}/blob/main/CONTRIBUTING.md`,
    /** A file of the site itself. */
    licences: "licences.txt",
  },

  documentTitle: (screen: string) => (screen === SITE_NAME ? SITE_NAME : `${screen} · ${SITE_NAME}`),
  screenTitles: {
    home: SITE_NAME,
    search: "Search",
    "whats-new": "What's new",
    "getting-started": "Getting started",
    "not-found": "Not found",
  },

  types: TYPE_NAMES,
  typeGroups: TYPE_GROUPS,
  statuses: STATUS_NAMES,

  common: {
    notProvided: "Not provided",
    notTaggedYet: "Not tagged yet",
    version: (version: string) => `v${version}`,
    showMore: "Show more",
    retry: "Retry",
    reload: "Reload",
    close: "Close",
    loading: "Loading",
    opensInNewTab: "(opens in a new tab)",
    openSearch: "Open search",
    skipToContent: "Skip to content",
  },

  shell: {
    navigation: "Main navigation",
    home: "Home",
    search: "Search",
    whatsNew: "What's new",
    gettingStarted: "Getting started",
    quickSearch: "Quick search",
    theme: "Theme",
    themeDark: "Dark",
    themeLight: "Light",
    repository: "GitHub repository",
    commit: (short: string) => `Commit ${short}`,
    localBuild: "Local build with uncommitted changes",
    built: (iso: string) => `Built ${iso.slice(0, 10)}`,
    licences: "Licences",
  },

  home: {
    title: "Find the right plugin for Claude Code",
    intro: "A catalog of plugins, skills and agents that you can search, read and install with one command.",
    searchLabel: "Search the catalog",
    searchPlaceholder: "Describe your task or type a name",
    searchButton: "Search",
    statistics: "Catalog in numbers",
    statisticLabel: (type: EntryType, value: number) =>
      value === 1 ? TYPE_NAMES[type] : TYPE_GROUPS[type],
    plugins: "Plugins",
    allPlugins: "All plugins",
    whatsNew: "What's new",
    allReleases: "All releases",
  },

  search: {
    title: "Search",
    label: "Search plugins, skills and agents",
    placeholder: "Describe your task or type a name",
    clearQuery: "Clear the query",
    results: (value: number) => count(value, "result"),
    resultsHeading: "Results",
    nothingFoundTitle: "Nothing found",
    nothingFound: (query: string) =>
      query.trim() ? `Nothing in the catalog matches “${query}”.` : "Nothing in the catalog matches these filters.",
    clearAll: "Clear query and filters",
    filters: {
      title: "Filters",
      type: "Type",
      status: "Status",
      plugin: "Plugin",
      keyword: "Keyword",
      clear: "Clear filters",
      selected: "Selected filters",
      groupCount: (value: number) => count(value, "selected filter"),
      remove: (label: string) => `Remove filter ${label}`,
    },
  },

  quickSearch: {
    title: "Quick search",
    label: "Search the catalog",
    placeholder: "Search plugins, skills and agents",
    results: "Results",
    resultsCount: (value: number) => count(value, "result"),
    allResults: "All results",
    nothingFound: (query: string) => `Nothing found for “${query}”.`,
    keysHint: "Use the arrow keys to move, Enter to open and Escape to close.",
  },

  card: {
    /** Shown on the card of a skill or agent. */
    partOf: (plugin: string) => `Part of ${plugin}`,
  },

  install: {
    heading: "Install",
    copy: "Copy install",
    copied: "Copied",
    copyFailed: "The browser did not allow copying. Select the command and copy it by hand.",
    /** Stands next to every Copy install button. */
    installs: (plugin: string) => `Installs ${plugin}`,
    /** Page of a skill or agent. */
    installsPlugin: (plugin: string, type: "skill" | "agent") =>
      `This ${type} is installed together with its plugin ${plugin}.`,
    command: "Install command",
  },

  entry: {
    breadcrumb: "Breadcrumb",
    facts: "Facts",
    description: "Description",
    viewDirectory: "View the directory on GitHub",
    viewFile: "View the file on GitHub",
    documentation: "Documentation",
    textErrorTitle: "The text could not be loaded",
    textError: "The other facts on this page are complete. Try to load the text again.",
    deprecated: "This plugin is deprecated",
    replacement: "Replacement",
    noReplacement: "No replacement is named.",
  },

  plugin: {
    version: "Version",
    status: "Status",
    owner: "Owner",
    support: "Support",
    lastEval: "Last eval",
    lastEvalValue: (date: string, version: string) => `${date}, on version ${version}`,
    evalOutdated: (version: string) => `The current version ${version} has no recorded eval.`,
    keywords: "Keywords",
    networkAccess: "Network access",
    networkUsed: "Uses the network",
    networkNotUsed: "Does not use the network",
    secrets: "Secrets you must provide",
    noSecrets: "This plugin needs no secrets.",
    secretRequired: "Required",
    secretOptional: "Optional",
    dependencies: "Dependencies",
    noDependencies: "This plugin has no dependencies.",
    anyVersion: "any version",
    notInCatalog: "Not in this catalog",
    contents: "Contents",
    noContents: "This plugin has no components.",
    skills: "Skills",
    agents: "Agents",
    hooks: "Hooks",
    commands: "Commands",
    mcpServers: "MCP servers",
    hookEvent: "Event",
    hookMatcher: "Matcher",
    hookAnyMatcher: "Not limited by a matcher",
    hookCommand: "Command",
    readme: "README",
    compatibility: "Compatibility",
    changelog: "Changelog",
  },

  artifact: {
    qualifiedName: (plugin: string, name: string) => `${plugin}:${name}`,
    type: "Type",
    plugin: "Plugin",
    pluginVersion: "Plugin version",
    pluginStatus: "Plugin status",
    files: "Other files",
    noFiles: "This skill has no other files.",
    start: "How it starts",
    userOnly: "Only the user can start this skill.",
    model: "Model",
    tools: "Allowed tools",
    toolsNotLimited: "This agent is not limited to a list of tools.",
    noTools: "The list of allowed tools is empty.",
    disallowedTools: "Disallowed tools",
    noDisallowedTools: "None declared",
  },

  whatsNew: {
    title: "What's new",
    intro: "Every released version of every plugin, newest first.",
    noDate: "No date",
    empty: "No releases yet",
    emptyText: "The changelogs of the plugins have no version sections yet.",
    openPlugin: "Open the plugin",
    noText: "This version has no notes.",
  },

  gettingStarted: {
    title: "Getting started",
    intro: "Connect the marketplace to a project, install a plugin and keep it up to date.",
    copy: "Copy command",
    places: { terminal: "Terminal", session: "Claude Code session" },
    runIn: (place: string) => `Run in: ${place}`,
    steps: [
      {
        id: "add",
        title: "Add the marketplace",
        text: "Run this in the folder of your project. Claude Code then knows the catalog; nothing is installed yet.",
        place: "terminal",
        command: "claude plugin marketplace add ikachura/dev-digest-ai-marketplace --scope project",
      },
      {
        id: "install",
        title: "Install a plugin for one project",
        text: "The plugin works only in this project. Replace the plugin name to install another one.",
        place: "terminal",
        command: "claude plugin install sdd-engineering@dev-digest-ai-marketplace --scope project",
      },
      {
        id: "reload",
        title: "Reload plugins",
        text: "Type this in a session that is already open, so that it sees the new plugin.",
        place: "session",
        command: "/reload-plugins",
      },
      {
        id: "update-catalog",
        title: "Update the catalog",
        text: "This only refreshes the list of plugins and versions. Installed plugins do not change.",
        place: "terminal",
        command: "claude plugin marketplace update dev-digest-ai-marketplace",
      },
      {
        id: "update-plugin",
        title: "Update an installed plugin",
        text: "This moves the plugin to the version in the refreshed catalog. Reload plugins afterwards.",
        place: "terminal",
        command: "claude plugin update sdd-engineering@dev-digest-ai-marketplace --scope project",
      },
    ],
    updatesTitle: "Two different updates",
    updatesText:
      "Updating the catalog and updating a plugin are different steps. The first one tells Claude Code which versions exist, the second one changes the installed plugin. To get a new version, do both in this order.",
    stableTitle: "Return to a stable version",
    stableText: "If a new version causes problems, you can go back to an earlier release.",
    stableLink: "Read how to return to a stable version",
  },

  notFound: {
    title: "Not found",
    text: "This address does not belong to any screen, plugin, skill or agent of the catalog.",
    action: "Open search",
  },

  empty: {
    title: "The catalog is empty",
    text: "No plugin has been published yet. You can add the first one.",
    action: "Read how to contribute",
  },

  problem: {
    errorTitle: "The catalog could not be loaded",
    errorText: "Check your connection and try again.",
    updatedTitle: "The catalog was updated",
    updatedText: "A new version of this site was published. Reload the page to see the current data.",
  },
} as const;
