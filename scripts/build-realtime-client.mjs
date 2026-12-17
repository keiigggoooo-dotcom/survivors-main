import { build } from "esbuild";
import { copyFile, mkdir, readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const vendor = new URL("ro-survivors-frontend-2026-12-02/vendor/", root);
await mkdir(vendor, { recursive: true });
const metadata = JSON.parse(await readFile(new URL("node_modules/@supabase/supabase-js/package.json", root), "utf8"));
await build({
  stdin: { contents: 'export { createClient } from "@supabase/supabase-js";', resolveDir: new URL("../", import.meta.url).pathname },
  outfile: new URL("supabase-client.js", vendor).pathname,
  bundle: true, minify: true, format: "esm", platform: "browser", target: "es2022",
  banner: { js: `/* @supabase/supabase-js ${metadata.version}; MIT license. See supabase.LICENSE.txt. */` },
  legalComments: "inline",
});
await copyFile(new URL("node_modules/@supabase/supabase-js/LICENSE", root), new URL("supabase.LICENSE.txt", vendor));
console.log(`Built local Supabase browser client ${metadata.version}`);
