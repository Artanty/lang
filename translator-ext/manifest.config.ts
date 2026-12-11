import { defineManifest } from "@crxjs/vite-plugin";

export default defineManifest({
  manifest_version: 3,
  name: "Translator",
  version: "0.2.0",
  description:
    "LibreTranslate side panel + google-web capture (personal, unpublished)",
  permissions: ["storage", "sidePanel"],
  host_permissions: ["http://127.0.0.1:8787/*"],
  background: {
    service_worker: "src/background.ts",
    type: "module",
  },
  action: {
    default_title: "Open translator panel",
  },
  side_panel: {
    default_path: "src/sidepanel/index.html",
  },
  content_scripts: [
    {
      matches: ["https://translate.google.com/*"],
      js: ["src/capture.content.ts"],
      run_at: "document_idle",
    },
  ],
});
