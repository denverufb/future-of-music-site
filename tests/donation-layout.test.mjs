import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("donation form is the first major section and retains the Zeffy fallback", async () => {
  const page = await readFile(new URL("../app/donate/page.tsx", import.meta.url), "utf8");
  const embed = await readFile(new URL("../app/donate/ZeffyEmbed.tsx", import.meta.url), "utf8");
  assert.ok(page.indexOf("<ZeffyEmbed />") < page.indexOf('aria-label="About your gift"'));
  assert.match(page, /zeffy\.com\/embed\/donation-form\/future-of-music/);
  assert.match(embed, /data-form-url="\/embed\/donation-form\/future-of-music"/);
  assert.match(embed, /<iframe/);
  assert.doesNotMatch(page, /\$25|\$100|\$500|suggested donation amount/i);
});
