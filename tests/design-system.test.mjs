import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (name) =>
  readFileSync(new URL("../web/" + name, import.meta.url), "utf8");
const css = read("style.css");
const tokenEnd = css.indexOf("/* Base */");
const block = (heading) => {
  const start = css.indexOf(`/* Tokens: ${heading} */`);
  assert.ok(start >= 0, heading);
  const next = css.indexOf("/*", start + 2);
  return Object.fromEntries(
    [...css.slice(start, next).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map(
      ([, name, value]) => [name, value],
    ),
  );
};
// Later blocks override earlier ones exactly as the cascade does.
const light = block("light");
const dark = { ...light, ...block("dark") };
const contrastLight = block("higher contrast, light");
const themes = {
  light,
  dark,
  "higher contrast, light": { ...light, ...contrastLight },
  "higher contrast, dark": {
    ...dark,
    ...contrastLight,
    ...block("higher contrast, dark"),
  },
};
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const v = parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("the light theme uses the Athletic Orange brand tokens", () => {
  assert.deepEqual(
    [
      light.accent,
      light["accent-strong"],
      light["accent-surface"],
      light.bg,
      light.surface,
      light.text,
      light.muted,
      light.border,
    ],
    [
      "#fc4c02",
      "#d63d00",
      "#fff0e8",
      "#f7f7f5",
      "#ffffff",
      "#181818",
      "#686868",
      "#e5e5e5",
    ],
  );
});

const text = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "sunken"],
  ["muted", "bg"],
  ["muted", "surface"],
  ["muted", "sunken"],
  ["accent-text", "bg"],
  ["accent-text", "surface"],
  ["accent-text", "accent-surface"],
  ["on-accent-strong", "accent-strong"],
  ["on-accent-strong", "accent-strong-hover"],
  ["on-solid", "solid"],
  ["on-solid", "solid-hover"],
  ["success", "success-surface"],
  ["warning", "warning-surface"],
  ["danger", "danger-surface"],
  ["danger", "surface"],
];
const graphics = [
  ["accent", "surface"],
  ["accent-strong", "surface"],
  ["control-border", "surface"],
  ["control-border", "bg"],
  ["solid", "sunken"],
];
for (const [name, theme] of Object.entries(themes))
  test(`${name} theme meets WCAG AA contrast for text and controls`, () => {
    for (const [pairs, minimum] of [
      [text, 4.5],
      [graphics, 3],
    ])
      for (const [front, back] of pairs) {
        const ratio = contrast(theme[front], theme[back]);
        assert.ok(
          ratio >= minimum,
          `${front} on ${back}: ${ratio.toFixed(2)} < ${minimum}`,
        );
      }
  });

test("components use defined tokens instead of raw colours or gradients", () => {
  const components = css.slice(tokenEnd);
  assert.ok(tokenEnd > 0);
  assert.doesNotMatch(components, /#[0-9a-f]{3,8}\b(?![^{}]*\{)|rgba?\(/i);
  assert.doesNotMatch(css, /gradient\(/);
  for (const [, name] of css.matchAll(/var\(--([\w-]+)/g))
    assert.match(css, new RegExp(`--${name}:`), name);
  for (const view of ["views.mjs", "nutrition.mjs"])
    assert.doesNotMatch(read(view), /(?:fill|stroke|color)[:=]"?#/);
});

test("fonts are self-hosted and available offline", () => {
  const worker = read("sw.js");
  const fonts = [...css.matchAll(/url\("(\/fonts\/[^"]+)"\)/g)];
  assert.equal(fonts.length, 2);
  for (const [, path] of fonts) {
    assert.ok(existsSync(new URL("../web" + path, import.meta.url)), path);
    assert.ok(worker.includes(`"${path}"`), path);
  }
});
