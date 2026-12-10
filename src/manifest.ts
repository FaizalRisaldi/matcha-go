
import { defineManifest } from "@crxjs/vite-plugin";

export default defineManifest({
  manifest_version: 3,
  name: "Matcha Go",
  version: "1.0.1",
  description: "Asisten otomatisasi matching data untuk MATCHA PRO",

  icons: {
    16: "icons/icon16.png",
    32: "icons/icon32.png",
    48: "icons/icon48.png",
    128: "icons/icon128.png"
  },

  permissions: [
    "storage",
    "activeTab"
  ],

  host_permissions: [
    "https://matchapro.web.bps.go.id/*"
  ],

  action: {
    default_title: "Matcha Go",
    default_popup: "index.html",
    default_icon: {
      16: "icons/icon16.png",
      32: "icons/icon32.png",
      48: "icons/icon48.png",
      128: "icons/icon128.png"
    }
  },

  background: {
    service_worker: "src/background/service-worker.ts",
    type: "module"
  },

  content_scripts: [
    {
      matches: [
        "https://matchapro.web.bps.go.id/matching/*"
      ],
      js: ["src/content/index.ts"],
      run_at: "document_idle"
    }
  ]
});
