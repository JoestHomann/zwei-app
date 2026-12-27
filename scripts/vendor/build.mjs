import { join, resolve } from "node:path";
import { copyFileSync } from "node:fs";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "../..");
await build({
  entryPoints: [join(import.meta.dirname, "barcode.mjs")],
  outfile: join(root, "web/vendor/barcode.mjs"),
  bundle: true,
  minify: true,
  format: "esm",
  target: "safari16",
  legalComments: "none",
  banner: {
    js: "// @zxing/library 0.23.0, Apache-2.0, see barcode.LICENSE. Built from scripts/vendor/barcode.mjs.",
  },
});
copyFileSync(
  join(root, "node_modules/@zxing/library/LICENSE"),
  join(root, "web/vendor/barcode.LICENSE"),
);
