import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyDrafts,
  captureDrafts,
  reconcileDrafts,
  submissionId,
} from "./drafts.mjs";

const input = (name, value, options = {}) => ({
  name,
  value,
  defaultValue: "",
  tagName: "INPUT",
  type: "text",
  ...options,
});
const form = (type, elements) => ({
  dataset: { form: type },
  elements,
  closest: () => null,
});
const view = (...forms) => ({ querySelectorAll: () => forms });

test("only edited forms are captured and passwords are never included", () => {
  const drafts = captureDrafts(
    view(
      form("login", [
        input("email", "a@example.test"),
        input("password", "secret", { type: "password" }),
        input("remember", "on", {
          type: "checkbox",
          checked: true,
          defaultChecked: false,
        }),
      ]),
      form("account-delete", [
        input("password", "secret", { type: "password" }),
      ]),
      form("profile", [input("name", "A", { defaultValue: "A" })]),
    ),
  );
  assert.deepEqual(drafts, [
    {
      key: "login",
      submissionId: undefined,
      values: { email: "a@example.test", remember: true },
    },
  ]);
});
test("a draft returns to the matching form with its submission and waits for other screens", () => {
  const edited = form("workout", [input("minutes", "42")]);
  const submission = submissionId(edited);
  assert.match(submission, /^[0-9a-f]{32}$/);
  assert.equal(submissionId(edited), submission);
  const drafts = captureDrafts(view(edited));
  assert.equal(applyDrafts(view(form("meal", [])), drafts).length, 1);
  const fresh = form("workout", [input("minutes", "")]);
  assert.deepEqual(applyDrafts(view(fresh), drafts), []);
  assert.equal(fresh.elements[0].value, "42");
  assert.equal(submissionId(fresh), submission);
});
test("drafts for one entry never apply to another entry", () => {
  const target = (id) => input("id", id, { type: "hidden", defaultValue: id });
  const drafts = captureDrafts(
    view(form("reschedule", [target("one"), input("minutes", "25")])),
  );
  const other = form("reschedule", [target("two"), input("minutes", "")]);
  assert.equal(applyDrafts(view(other), drafts).length, 1);
  assert.equal(other.elements[1].value, "");
});
test("an entry stored before the response was lost is not offered as unsaved", () => {
  const stored = { key: "workout", submissionId: "a", values: {} };
  const open = { key: "meal", submissionId: "b", values: {} };
  const untouched = { key: "goal", values: {} };
  assert.deepEqual(
    reconcileDrafts([stored, open, untouched], { workouts: [{ id: "a" }] }),
    { saved: [stored], unsaved: [open, untouched] },
  );
});
test("a chosen radio button is kept", () => {
  const radio = (value, checked, defaultChecked) =>
    input("mood", value, { type: "radio", checked, defaultChecked });
  const edited = form("checkin", [
    radio("good", false, true),
    radio("support", true, false),
  ]);
  const drafts = captureDrafts(view(edited));
  assert.equal(drafts[0].values.mood, "support");
  const fresh = form("checkin", [
    radio("good", true, true),
    radio("support", false, false),
  ]);
  applyDrafts(view(fresh), drafts);
  assert.deepEqual(
    fresh.elements.map((el) => el.checked),
    [false, true],
  );
});
