// Form drafts live in memory only. They are never written to browser storage.
export const isDirty = (el) => {
  if (el.type === "checkbox" || el.type === "radio")
    return el.checked !== el.defaultChecked;
  if (el.tagName === "SELECT") {
    const initial = Array.from(el.options).findIndex((o) => o.defaultSelected);
    return el.selectedIndex !== Math.max(0, initial);
  }
  return el.value !== el.defaultValue;
};
const namedFields = (form) =>
  Array.from(form.elements).filter(
    (el) => el.name && el.type !== "password" && el.tagName !== "BUTTON",
  );
export const formKey = (form) => {
  const target = namedFields(form).find(
    (el) => el.type === "hidden" && el.name === "id",
  );
  return form.dataset.form + (target ? ":" + target.value : "");
};
// Captures every edited form. Passwords are deliberately left out.
export function captureDrafts(root) {
  return Array.from(root.querySelectorAll("form[data-form]"))
    .filter((form) => namedFields(form).some(isDirty))
    .map((form) => ({
      key: formKey(form),
      submissionId: form.dataset.submissionId,
      values: Object.fromEntries(
        namedFields(form)
          .filter((el) => el.type !== "radio" || el.checked)
          .map((el) => [
            el.name,
            el.type === "checkbox" ? el.checked : el.value,
          ]),
      ),
    }));
}
// Applies drafts to the matching rendered forms and returns the drafts without one.
export function applyDrafts(root, drafts) {
  if (!drafts.length) return drafts;
  const forms = Array.from(root.querySelectorAll("form[data-form]"));
  return drafts.filter((draft) => {
    const form = forms.find((candidate) => formKey(candidate) === draft.key);
    if (!form) return true;
    if (draft.submissionId) form.dataset.submissionId = draft.submissionId;
    for (const el of namedFields(form)) {
      if (!Object.hasOwn(draft.values, el.name)) continue;
      if (el.type === "checkbox") el.checked = draft.values[el.name];
      else if (el.type === "radio")
        el.checked = el.value === draft.values[el.name];
      else el.value = draft.values[el.name];
    }
    const details = form.closest("details");
    if (details) details.open = true;
    return false;
  });
}
export const newSubmissionId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
// The same identifier accompanies every attempt to save one entry, so that a retry
// after a lost response cannot create a duplicate.
export function submissionId(form) {
  form.dataset.submissionId ||= newSubmissionId();
  return form.dataset.submissionId;
}
// Splits drafts into those the server already stored and those still unsaved.
export function reconcileDrafts(drafts, data) {
  const stored = new Set(
    [
      "workouts",
      "weights",
      "dates",
      "meals",
      "mealPosts",
      "savedMeals",
      "mealPlan",
      "encouragements",
      "reactions",
    ].flatMap((collection) =>
      (data[collection] ?? []).map((entry) => entry.id),
    ),
  );
  const isStored = (draft) =>
    Boolean(draft.submissionId && stored.has(draft.submissionId));
  return {
    saved: drafts.filter(isStored),
    unsaved: drafts.filter((draft) => !isStored(draft)),
  };
}
