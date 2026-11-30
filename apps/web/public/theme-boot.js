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
    if (c.style === "terminal" || c.mode === "dark") dark = true;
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
          "--card-foreground": "hsl(21 18% 93%)",
          "--foreground": "hsl(21 18% 93%)",
          "--muted-foreground": "hsl(21 12% 70%)",
          "--done-foreground": "hsl(21 12% 70%)",
          "--primary": "hsl(21 51% 76%)",
          "--primary-foreground": "hsl(21 45% 11%)",
          "--border": "#4f423b",
          "--secondary": "#372e29",
          "--secondary-foreground": "hsl(21 18% 93%)",
          "--muted": "#372e29",
          "--ring": "hsl(21 51% 76%)",
          "--chip": "#4f3b30",
          "--chip-foreground": "#f1e9e4",
          "--due-over": "#f07575",
          "--due-today": "#f7c56e",
          "--due-soon": "hsl(21 51% 76%)",
          "--destructive": "#f07575",
          "--warning": "#f7c56e",
          "--info": "hsl(21 51% 76%)",
          "--success": "hsl(21 51% 76%)",
          "--accent": "hsl(21 51% 76%)",
          "--ink": "hsl(21 45% 11%)",
          "--text": "hsl(21 18% 93%)",
          "--line": "hsl(21 30% 90% / 0.09)",
          "--frame": "#1d1816",
          "--c-over": "#f07575",
          "--c-today": "#f7c56e",
          "--scheme": "dark",
        }
      : {
          "--background": "#f6f4f3",
          "--card": "#fefefe",
          "--card-foreground": "hsl(21 25% 13%)",
          "--foreground": "hsl(21 25% 13%)",
          "--muted-foreground": "hsl(21 12% 38%)",
          "--done-foreground": "hsl(21 12% 38%)",
          "--primary": "hsl(21 48% 38%)",
          "--primary-foreground": "#ffffff",
          "--border": "#ded7d3",
          "--secondary": "#f0eceb",
          "--secondary-foreground": "hsl(21 25% 13%)",
          "--muted": "#f0eceb",
          "--ring": "hsl(21 48% 38%)",
          "--chip": "#f2e2d9",
          "--chip-foreground": "#32231b",
          "--due-over": "#9c1111",
          "--due-today": "#915f08",
          "--due-soon": "hsl(21 48% 38%)",
          "--destructive": "#9c1111",
          "--warning": "#915f08",
          "--info": "hsl(21 48% 38%)",
          "--success": "hsl(21 48% 38%)",
          "--accent": "hsl(21 48% 38%)",
          "--ink": "#ffffff",
          "--text": "hsl(21 25% 13%)",
          "--line": "hsl(21 30% 20% / 0.1)",
          "--frame": "#f6f4f3",
          "--c-over": "#9c1111",
          "--c-today": "#915f08",
          "--scheme": "light",
        };
    for (var n in look) root.style.setProperty(n, look[n]);
  }
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
})();
