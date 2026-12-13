import { fileURLToPath } from "node:url";
import { defineConfig, runnerImport, type Plugin } from "vite";
import { sources } from "./pleat.ts";

// Render the page rules in an isolated registry at build time. Vite serves the
// result as ordinary CSS, so first paint doesn't depend on the Player booting.
const pageStyles = (): Plugin => {
  const id = "virtual:mleko.css";
  const entry = fileURLToPath(new URL("./src/styles/index.ts", import.meta.url));
  return {
    name: "mleko-page-styles",
    resolveId(source) {
      if (source === id) return "\0" + id;
    },
    async load(source) {
      if (source !== "\0" + id) return;
      const { module, dependencies } = await runnerImport<typeof import("./src/styles/index")>(
        entry,
        {
          resolve: { alias: sources },
        },
      );
      this.addWatchFile(entry);
      for (const file of dependencies) this.addWatchFile(file);
      return module.stylesheet;
    },
  };
};
export default defineConfig({
  resolve: { alias: sources },
  plugins: [pageStyles()],
});
