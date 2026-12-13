// Links this plugin into an Obsidian vault for manual testing.
// Usage: npm run vault -- <vault path>
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
if (!process.argv[2]) {
  console.error("Usage: npm run vault -- <vault path>");
  process.exit(1);
}
const vault = resolve(process.argv[2]);
const pluginDir = resolve(vault, ".obsidian/plugins/oh-my-marginalia");
mkdirSync(pluginDir, { recursive: true });

for (const f of ["main.js", "manifest.json", "styles.css"]) {
  const link = resolve(pluginDir, f);
  if (!existsSync(link)) symlinkSync(resolve(root, f), link);
}

// Enable the plugin without touching the vault's other enabled plugins.
const listPath = resolve(vault, ".obsidian/community-plugins.json");
const enabled = existsSync(listPath) ? JSON.parse(readFileSync(listPath, "utf8")) : [];
if (!enabled.includes("oh-my-marginalia")) {
  writeFileSync(listPath, JSON.stringify([...enabled, "oh-my-marginalia"], null, 2));
}
console.log(`Vault ready: ${vault}`);
