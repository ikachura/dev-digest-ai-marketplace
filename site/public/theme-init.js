// Runs before the first frame, so the page never flashes in the other theme. The key is the one in src/lib/theme.ts.
(function () {
  var theme = "dark";
  try {
    if (localStorage.getItem("dev-digest-ai-marketplace:theme") === "light") theme = "light";
  } catch (error) {
    // Storage is blocked: the default stays.
  }
  document.documentElement.setAttribute("data-theme", theme);
})();
