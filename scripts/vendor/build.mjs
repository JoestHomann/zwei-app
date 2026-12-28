import { join, resolve } from "node:path";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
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

// The emojis of the reaction picker in their usual order, with the words to find them by.
// Newer ones are left out, because an iPhone with iOS 16 cannot show them.
const emojiPackage = join(root, "node_modules/emojibase-data");
const newestVersion = 15;
const groupNames = [
  [0, "Smileys"],
  [1, "People"],
  [3, "Animals and nature"],
  [4, "Food and drink"],
  [5, "Travel and places"],
  [6, "Activities"],
  [7, "Objects"],
  [8, "Symbols"],
  [9, "Flags"],
];
const emojis = JSON.parse(
  readFileSync(join(emojiPackage, "en/data.json"), "utf8"),
).filter(({ version }) => version <= newestVersion);
const groups = groupNames.map(([group, name]) => ({
  name,
  emojis: emojis
    .filter((x) => x.group === group)
    .sort((a, b) => a.order - b.order)
    .map(({ emoji, label, tags = [] }) => [
      emoji,
      label,
      tags.filter((tag) => !label.includes(tag)).join(" "),
    ]),
}));
writeFileSync(
  join(root, "web/vendor/emojis.mjs"),
  `// emojibase-data 18.0.0, MIT, see emojis.LICENSE. Built from scripts/vendor/build.mjs.\nexport const groups = ${JSON.stringify(groups)};\n`,
);
copyFileSync(
  join(emojiPackage, "LICENSE"),
  join(root, "web/vendor/emojis.LICENSE"),
);
