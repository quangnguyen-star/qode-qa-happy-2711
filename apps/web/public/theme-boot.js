// Applies the cached appearance before first paint. A file, not an inline script: the server's
// Content-Security-Policy is script-src 'self', which blocks inline scripts.
(function () {
  var root = document.documentElement;
  var dark;
  try {
    dark = matchMedia("(prefers-color-scheme: dark)").matches;
  } catch (e) {
    dark = false;
  }
  var c = null;
  try {
    c = JSON.parse(localStorage.getItem("appearance:v2"));
  } catch (e) {}
  var styles = ["solid", "glass", "material", "terminal"];
  var walls = ["larch", "dusk", "blush", "mist", "nebula", "dunes", "neon", "alpine", "custom"];
  if (c && c.wallpaper === "forest") c.wallpaper = "mist";
  if (c && styles.indexOf(c.style) >= 0 && walls.indexOf(c.wallpaper) >= 0) {
    if (c.mode === "dark") dark = true;
    else if (c.mode === "light") dark = false;
    root.setAttribute("data-style", c.style);
    if (c.blur === false) root.setAttribute("data-noblur", "");
    root.classList.add("wp-" + c.wallpaper);
    if (c.wallpaper === "custom") {
      root.style.setProperty(
        "--wallpaper-url",
        'url("/api/appearance/wallpaper?v=' + (Number(c.customVersion) || 0) + '")',
      );
    }
    var v = c.vars;
    if (v && v["--scheme"] === (dark ? "dark" : "light")) {
      for (var k in v) {
        if (k.indexOf("--") === 0 && typeof v[k] === "string") root.style.setProperty(k, v[k]);
      }
    }
  }
  // No usable cache (a first visit, or one the check above rejected): paint the default look, DEFAULT_APPEARANCE in
  // lib/appearance.ts, so the sign-in screen and the workspace after it start from one palette. That is Dusk, Solid,
  // blur on and the system's mode; the vars are derive() of the Dusk seed for that mode, and appearance.test.ts keeps
  // the two tables below equal to it.
  if (!root.hasAttribute("data-style")) {
    root.setAttribute("data-style", "solid");
    root.classList.add("wp-dusk");
    var look = dark
      ? {
          "--background": "#1d1816",
          "--card": "#29221f",
          "--card-foreground": "#f3efed",
          "--foreground": "#f3efed",
          "--muted-foreground": "#c9bdb6",
          "--done-foreground": "#c9bdb6",
          "--primary": "#dfb9a4",
          "--primary-foreground": "#1b130e",
          "--border": "#4f423b",
          "--secondary": "#372e29",
          "--secondary-foreground": "#f3efed",
          "--muted": "#372e29",
          "--ring": "#dfb9a4",
          "--chip": "#4f3b30",
          "--chip-foreground": "#f1e9e4",
          "--due-over": "#f6acac",
          "--due-today": "#f7c56e",
          "--due-soon": "#dfb9a4",
          "--destructive": "#f6acac",
          "--warning": "#f7c56e",
          "--info": "#dfb9a4",
          "--success": "#dfb9a4",
          "--accent": "#dfb9a4",
          "--ink": "#1b130e",
          "--text": "#f3efed",
          "--line": "hsl(21 30% 90% / 0.09)",
          "--frame": "#1d1816",
          "--c-over": "#f6acac",
          "--c-today": "#f7c56e",
          "--scheme": "dark",
        }
      : {
          "--background": "#f6f4f3",
          "--card": "#fefefe",
          "--card-foreground": "#1f1814",
          "--foreground": "#1f1814",
          "--muted-foreground": "#5b4c43",
          "--done-foreground": "#5b4c43",
          "--primary": "#714228",
          "--primary-foreground": "#ffffff",
          "--border": "#ded7d3",
          "--secondary": "#f0eceb",
          "--secondary-foreground": "#1f1814",
          "--muted": "#f0eceb",
          "--ring": "#714228",
          "--chip": "#f2e2d9",
          "--chip-foreground": "#32231b",
          "--due-over": "#9c1111",
          "--due-today": "#6f4906",
          "--due-soon": "#714228",
          "--destructive": "#9c1111",
          "--warning": "#6f4906",
          "--info": "#714228",
          "--success": "#714228",
          "--accent": "#714228",
          "--ink": "#ffffff",
          "--text": "#1f1814",
          "--line": "hsl(21 30% 20% / 0.1)",
          "--frame": "#f6f4f3",
          "--c-over": "#9c1111",
          "--c-today": "#6f4906",
          "--scheme": "light",
        };
    for (var n in look) root.style.setProperty(n, look[n]);
  }
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
})();
