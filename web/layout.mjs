import { escape as e } from "./domain.mjs";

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
