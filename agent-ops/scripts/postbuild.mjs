// Copies the single-file build next to archway.html so the console opens from a double-click.
import { copyFileSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, "../dist/index.html");
const dest = resolve(here, "../../agent-ops.html");
copyFileSync(src, dest);
const kb = Math.round(statSync(dest).size / 1024);
console.log(`agent-ops.html written (${kb} KB) -> ${dest}`);
