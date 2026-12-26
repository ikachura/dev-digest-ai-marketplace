# Installed versions in the demo project

Project: [customer-support-demo](https://github.com/ikachura/customer-support-demo), 2026-12-26, Claude Code 2.1.352. Every list is `claude plugin list --json`, shortened to the plugins of this marketplace. The suffix of a dependency is the commit of its release tag.

**1. Installed: 1.0.0.** [Pull request](https://github.com/ikachura/customer-support-demo/pull/2), [loaded versions](sessions/1.0.0.json), [smoke](smoke/smoke-1.0.0.json).

**2. Only the catalog updated:** still 1.0.0.

```text
architecture-review@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
engineering-paved-path@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
research-tools@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
sdd-engineering@dev-digest-ai-marketplace  1.0.0  enabled: true  errors: 0
```

**3. Plugin updated:** 1.1.0. The dependencies stay, because 1.0.0 is in the range `^1.0.0`. [Loaded versions](sessions/1.1.0.json), [smoke](smoke/smoke-1.1.0.json).

```text
architecture-review@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
engineering-paved-path@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
research-tools@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
sdd-engineering@dev-digest-ai-marketplace  1.1.0  enabled: true  errors: 0
```

**4. Returned through stable:** all four at 1.0.0. [Loaded versions](sessions/1.0.0-stable.json), [smoke](smoke/smoke-1.0.0-stable.json). Specs, retro and ledger of the project had the same checksums before and after.

```text
architecture-review@dev-digest-ai-marketplace-stable  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
engineering-paved-path@dev-digest-ai-marketplace-stable  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
research-tools@dev-digest-ai-marketplace-stable  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
sdd-engineering@dev-digest-ai-marketplace-stable  1.0.0  enabled: true  errors: 0
```

**5. Back on latest:** a new installation takes the newest dependencies, so `architecture-review` is now 1.0.1. [Loaded versions](sessions/1.1.0-back-on-latest.json).

```text
architecture-review@dev-digest-ai-marketplace  1.0.1-5d478f39834b  enabled: true  errors: 0
engineering-paved-path@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
research-tools@dev-digest-ai-marketplace  1.0.0-9a15d5ac9a90  enabled: true  errors: 0
sdd-engineering@dev-digest-ai-marketplace  1.1.0  enabled: true  errors: 0
```

**Control for the stable channel.** On the same day, in two empty projects with empty configurations: latest installed `architecture-review` 1.0.1, stable installed 1.0.0. So stable holds its versions although a newer 1.x tag exists.
