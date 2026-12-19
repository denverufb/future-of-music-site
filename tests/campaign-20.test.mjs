import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateImpact } from "../app/20/impact-model.ts";

test("the estimator handles gifts without inventing partial students or live progress", () => {
  assert.equal(calculateImpact(""), null);
  assert.equal(calculateImpact("-1"), null);
  assert.equal(calculateImpact("Infinity"), null);
  assert.deepEqual(calculateImpact("0"), { amount:0, places:0, studentPercent:0, goalPercent:0 });
  assert.equal(calculateImpact("19.99").studentPercent, 99);
  assert.equal(calculateImpact("20").places, 1);
  assert.equal(calculateImpact("40").places, 2);
  assert.equal(calculateImpact("400").places, 20);
  assert.equal(calculateImpact("800").places, 40);
  assert.equal(calculateImpact("800").goalPercent, 100);
  assert.equal(calculateImpact("1000").goalPercent, 100);
});

test("the campaign connects the donation page to the requested giving form", async () => {
  const page = await readFile(new URL("../app/20/page.tsx",import.meta.url),"utf8");
  const calculator = await readFile(new URL("../app/20/ImpactCalculator.tsx",import.meta.url),"utf8");
  const donation = await readFile(new URL("../app/donate/page.tsx",import.meta.url),"utf8");
  assert.match(page, /https:\/\/www\.zeffy\.com\/en-US\/donation-form\/future-of-music/);
  assert.match(page, /not a live fundraising total/);
  assert.match(calculator, /doesn’t track gifts or transfer your amount/);
  assert.match(donation, /href="\/20\/"/);
});
