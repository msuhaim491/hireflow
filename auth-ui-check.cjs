process.env.NODE_ENV = "test";
delete process.env.HIREFLOW_DEMO_MODE;
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
process.env.DEV_EMAIL_LINKS = "true";
const express = require("express");
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const app = express();
app.use(express.static("public"));
app.use(require("./backend.cjs"));
const server = app.listen(0, "127.0.0.1");
(async () => {
  let browser;
  try {
    await new Promise((resolve) =>
      server.listening ? resolve() : server.once("listening", resolve),
    );
    const base = "http://127.0.0.1:" + server.address().port;
    process.env.APP_URL = base;
    browser = await chromium.launch({
      ...(process.env.BROWSER_PATH
        ? { executablePath: process.env.BROWSER_PATH }
        : { channel: "chrome" }),
      headless: true,
    });
    const owner = await browser.newPage(),
      member = await browser.newPage();
    const errors = [];
    for (const page of [owner, member])
      page.on("pageerror", (e) => errors.push(e.message));
    async function signIn(page, email, url = base) {
      await page.goto(url);
      await page.locator("[name=email]").fill(email);
      await page.getByRole("button", { name: "Send sign-in link" }).click();
      const link = await page
        .getByRole("link", { name: "Open development sign-in link" })
        .getAttribute("href");
      await page.goto(link);
      await page.getByRole("button", { name: "Confirm sign in" }).click();
    }
    await signIn(owner, "owner@example.org");
    await owner.getByRole("heading", { name: "Hiring overview" }).waitFor();
    await owner.locator("aside .nav").filter({ hasText: "Settings" }).click();
    await owner.locator("[name=email]").fill("viewer@example.org");
    await owner.locator(".settings form select").selectOption("viewer");
    await owner.getByRole("button", { name: "Invite member" }).click();
    const invite = await owner
      .getByRole("link", { name: "Open development invitation link" })
      .getAttribute("href");
    await signIn(member, "viewer@example.org", invite);
    await member.getByRole("button", { name: "Accept invitation" }).click();
    await member.getByRole("heading", { name: "Hiring overview" }).waitFor();
    assert.equal(
      await member.getByRole("button", { name: "Post a job" }).count(),
      0,
    );
    assert.deepEqual(errors, []);
    console.log("Authenticated browser checks passed");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
