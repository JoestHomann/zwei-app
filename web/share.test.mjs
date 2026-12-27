import { test } from "node:test";
import assert from "node:assert/strict";
import { deliverFile, shareText } from "./share.mjs";

const file = { content: "{}", name: "data.json", type: "application/json" };
const failing = (name) => () =>
  Promise.reject(Object.assign(new Error(name), { name }));
const deliver = async (nav, touch = true) => {
  let downloads = 0;
  const result = await deliverFile(file, {
    nav,
    touch,
    download: () => downloads++,
  });
  return [result, downloads];
};

test("files use the share sheet on touch devices and fall back to a download", async () => {
  const canShare = () => true;
  const share = async () => {};
  assert.deepEqual(await deliver({ share, canShare }), ["shared", 0]);
  assert.deepEqual(await deliver({ share, canShare }, false), [
    "downloaded",
    1,
  ]);
  assert.deepEqual(await deliver({ share, canShare: () => false }), [
    "downloaded",
    1,
  ]);
  assert.deepEqual(await deliver({}), ["downloaded", 1]);
  assert.deepEqual(
    await deliver({ share: failing("NotAllowedError"), canShare }),
    ["downloaded", 1],
  );
});
test("closing the share sheet is not an error and never triggers a download", async () => {
  const nav = { share: failing("AbortError"), canShare: () => true };
  assert.deepEqual(await deliver(nav), ["cancelled", 0]);
  assert.equal(await shareText("code", nav), "cancelled");
  await assert.rejects(shareText("code", { share: failing("DataError") }));
});
