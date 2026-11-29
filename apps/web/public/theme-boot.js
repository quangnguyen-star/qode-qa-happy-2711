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
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
})();
