import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: { format: "es" },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1200,
    // Keep React in the shell and every 3D dependency in a chunk that only the lazy Scene imports,
    // so the first paint does not wait for three.js.
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](\.pnpm[\\/])?(react|react-dom|scheduler|zustand|use-sync-external-store)[@\\/]/.test(id)) return "react";
          if (/three|@react-three|postprocessing|maath|meshline|troika|camera-controls|stats-gl|suspend-react|its-fine|zustand[\\/].*traditional/.test(id)) return "three";
          return undefined;
        },
      },
    },
  },
});
