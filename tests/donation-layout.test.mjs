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

test("20 for 20 explains the estimated student impact and keeps the mobile giving link", async () => {
  const page = await readFile(new URL("../app/donate/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/donate/donate.module.css", import.meta.url), "utf8");
  assert.match(page, /20 people give \$20/);
  assert.match(page, /four-week DJ program/);
  assert.match(page, /estimated \$20 per student/);
  assert.match(page, /Actual program costs and class sizes may vary/);
  assert.match(page, /Open the secure donation form/);
  assert.match(css, /max-width:600px/);
  assert.match(css, /zeffy-embed-shell/);
});
