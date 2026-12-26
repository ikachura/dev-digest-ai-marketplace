# Design review

For `sdd-engineering:spec-creator`, phase 1, when the request comes with designs. Read every image or file you were
given. If you cannot open a design (a Figma link, for example), ask for an exported image; never guess what it shows.

- **Inventory:** list every visible element: text, control, icon, badge, counter, state.
- **Not covered by the request:** elements whose data source, behaviour or purpose nobody has described, or that the
  current API cannot supply. Each one becomes a question.
- **Not covered by the design:** states the feature needs but the design does not show: loading, empty, error, partial
  data, long text, many items, disabled, narrow screen, keyboard focus.
- **Conflicts:** design against the request, the code or the project's existing UI patterns.
- **UX improvements:** up to 5 concrete proposals, each with the user problem it solves and its cost. They are
  proposals: only an accepted one enters the requirements.
