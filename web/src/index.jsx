// Native-federation remote entry for ext/web-ext (and the local preview).
//
// ext: the host bundles this file itself (remotes-dev/lang/src/index.jsx) with
// react/react-dom externalized to shared/ — one instance across all remotes.
// Local preview (web/build.mjs): react is bundled in, and the file
// self-mounts when a #root element exists.
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { CSS } from "./styles.js";

export function mount(el) {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = createRoot(el);
  root.render(React.createElement(App));
  return () => {
    root.unmount();
    style.remove();
  };
}

if (typeof document !== "undefined" && document.getElementById("root")) {
  mount(document.getElementById("root"));
}
