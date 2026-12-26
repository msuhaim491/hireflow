// Optional browser regression check. Install playwright-core as described in README.
process.env.NODE_ENV = "test";
process.env.HIREFLOW_DEMO_MODE = "true";
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
const express = require("express");
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const app = express();
app.use(express.static("public"));
app.use(require("./api/index"));
const server = app.listen(0, "127.0.0.1");

(async () => {
  let browser;
  try {
    await new Promise((resolve) =>
      server.listening ? resolve() : server.once("listening", resolve),
    );
    browser = await chromium.launch({
      ...(process.env.BROWSER_PATH
        ? { executablePath: process.env.BROWSER_PATH }
        : { channel: "chrome" }),
      headless: true,
    });
    const base = "http://127.0.0.1:" + server.address().port;
    const recruiter = await browser.newPage();
    const candidate = await browser.newPage();
    const errors = [];
    for (const page of [recruiter, candidate])
      page.on("pageerror", (e) => errors.push(e.message));
    const click = (page, name) =>
      page.getByRole("button", { name, exact: true }).first().click();
    const dialog = (page) => page.locator("dialog");
    await recruiter.goto(base);
    await recruiter.getByRole("heading", { name: "Hiring overview" }).waitFor();
    await click(recruiter, "Post a job");
    for (const [name, value] of Object.entries({
      title: "UI Test Engineer",
      team: "Engineering",
      location: "Remote",
      description: "Test role",
    }))
      await dialog(recruiter)
        .locator("[name=" + name + "]")
        .fill(value);
    await click(recruiter, "Publish job");
    await dialog(recruiter).waitFor({ state: "hidden" });
    await recruiter.locator("aside .nav").filter({ hasText: "Jobs" }).click();
    await click(recruiter, "Share careers page");
    const link = await dialog(recruiter).locator("input").inputValue();
    await click(recruiter, "Close");
    await candidate.goto(link);
    await candidate.getByText("UI Test Engineer", { exact: true }).click();
    await dialog(candidate).locator("[name=name]").fill("Browser Applicant");
    await dialog(candidate).locator("[name=email]").fill("browser@example.org");
    await dialog(candidate)
      .locator("[name=file]")
      .setInputFiles({
        name: "sample.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n%%EOF"),
      });
    await click(candidate, "Submit application");
    await dialog(candidate).waitFor({ state: "hidden" });
    await click(candidate, "My applications");
    await candidate.getByText("Browser Applicant", { exact: true }).waitFor();
    await recruiter.reload();
    await click(recruiter, "Candidates");
    await recruiter.getByText("Browser Applicant", { exact: true }).click();
    await dialog(recruiter).locator("select").selectOption("Screening");
    await dialog(recruiter).waitFor({ state: "hidden" });
    await recruiter.getByText("Browser Applicant", { exact: true }).click();
    const future = new Date(Date.now() + 86400000);
    const local = new Date(
      future.getTime() - future.getTimezoneOffset() * 60000,
    )
      .toISOString()
      .slice(0, 16);
    await dialog(recruiter).locator("[name=slot]").fill(local);
    await click(recruiter, "Schedule interview");
    await dialog(recruiter).waitFor({ state: "hidden" });
    await candidate.reload();
    await click(candidate, "My applications");
    await candidate.getByText("Interview", { exact: true }).waitFor();
    await click(candidate, "Notifications");
    await candidate
      .getByText(/Interview scheduled for Browser Applicant/)
      .waitFor();
    await click(recruiter, "Change theme");
    assert.deepEqual(errors, []);
    console.log("Browser checks passed");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
