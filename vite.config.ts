import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import svgr from "vite-plugin-svgr";

// Custom plugin to handle ?import&react syntax (alias to ?react)
const svgImportPlugin = () => ({
  name: "svg-import-alias",
  resolveId(id: string) {
    // Transform ?import&react to ?react for vite-plugin-svgr
    if (id.includes("?import&react")) {
      return id.replace("?import&react", "?react");
    }
    return null;
  },
});

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [
    react(),
    tailwindcss(),
    svgImportPlugin(),
    svgr({
      // Support named ReactComponent export (for ?react syntax)
      svgrOptions: {
        exportType: "named",
        namedExport: "ReactComponent",
        ref: true,
        svgo: false,
        titleProp: true,
      },
      include: "**/*.svg?react",
    }),
  ],
  // Pre-bundle every runtime dependency up front. Without this, Vite discovers
  // a dependency mid-session, re-runs esbuild and restarts the server — and each
  // restart costs memory in a sandbox with a hard container cap. Listing them
  // makes cold starts deterministic.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react-router",
      "motion/react",
      "lucide-react",
      "react-icons/si",
    ],
  },
  server: {
    allowedHosts: true as const,
    hmr: false,
    // Build output is not source; don't let it wake the watcher.
    watch: { ignored: ["**/dist/**"] },
  },
}));