import { escape as e, goalPercentage, percent } from "./domain.mjs";

// Sections sit directly on the page. Spacing and a rule separate them, not a box.
export const section = (title, body, cls = "") =>
  `<section class="section ${cls}" data-section="${e(title)}" tabindex="-1"><h2>${e(title)}</h2>${body}</section>`;
// One row of a group. It shows the current value and opens in place.
export const row = (label, value, body) =>
  `<details class="setting"><summary><span>${e(label)}</span><span class="setting-value">${value}</span></summary><div class="setting-body">${body}</div></details>`;
export const rowGroup = (title, rows) =>
  `<section class="setting-group" data-section="${e(title)}" tabindex="-1"><h2>${e(title)}</h2><div class="card">${rows.join("")}</div></section>`;
// A list entry with one line of facts. Its details and actions open in place.
export const entryRow = ({
  title,
  meta,
  value = "",
  body,
  lead = "",
  attributes = "",
}) =>
  `<details class="entry" ${attributes}><summary>${lead}<span class="entry-text"><strong>${title}</strong><span class="small">${meta}</span></span>${value}</summary><div class="entry-body">${body}</div></details>`;
export function progressBar(total, target, label, unit = "min") {
  const fill = percent(total, target);
  return `<div class="progress" role="progressbar" aria-label="${e(label)}" aria-valuenow="${fill}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="${e(`${total} of ${target} ${unit} (${goalPercentage(total, target)} %)`)}"><span style="width:${fill}%"></span></div>`;
}
const icon = (path) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
export const icons = {
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  check: icon('<path d="m6 12.5 4 4 8-9"/>'),
  back: icon('<path d="m15 5-7 7 7 7"/>'),
  forward: icon('<path d="m9 5 7 7-7 7"/>'),
  scan: icon(
    '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M12 9v6M16 9v6"/>',
  ),
};
