const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
    });
    const url = process.env.TEST_URL || "http://127.0.0.1:4173";
    const click = (p, name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const wait = (p, text) =>
      p.getByText(text, { exact: true }).first().waitFor({ timeout: 45000 });
    page.on("pageerror", (e) => console.error(e.message));
    await page.goto(url);
    await wait(page, "Hiring overview");
    await page.waitForTimeout(1600);
    await page.screenshot({ path: "preview.png", fullPage: true });
    await click(page, "Post a job");
    for (const [key, v] of Object.entries({
      title: "Kotlin Specialist",
      team: "Mobile",
      description: "Build sample apps",
      location: "Remote",
    }))
      await page.locator("[name=" + key + "]").fill(v);
    await click(page, "Publish job");
    await wait(page, "Changes saved");
    await page.locator(".nav").filter({ hasText: "Jobs" }).click();
    await click(page, "Share careers page");
    const link = await page.locator("dialog input").inputValue();
    await click(page, "Close");
    const guest = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await guest.goto(link);
    await wait(guest, "Kotlin Specialist");
    await guest.getByText("Kotlin Specialist").first().click();
    await guest.locator("[name=name]").fill("Test Applicant");
    await guest.locator("[name=email]").fill("test@example.org");
    await guest
      .locator("[name=file]")
      .setInputFiles({
        name: "sample.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n%%EOF"),
      });
    await click(guest, "Submit application");
    await wait(guest, "Changes saved");
    await click(guest, "Menu");
    await click(guest, "My applications");
    await wait(guest, "Applied");
    await page.reload();
    await wait(page, "Test Applicant");
    await page.getByText("Test Applicant").first().click();
    await page.locator("dialog select").selectOption("Screening");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.getByText("Test Applicant").first().click();
    const d = new Date(Date.now() + 172800000);
    await page
      .locator("[name=slot]")
      .fill(d.toISOString().slice(0, 10) + "T13:00");
    await click(page, "Schedule interview");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await guest.reload();
    await click(guest, "Menu");
    await click(guest, "My applications");
    await wait(guest, "Interview");
    await click(page, "Change theme");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(700);
    assert.equal(await page.locator(".error").count(), 0);
    await page.screenshot({ path: "mobile.png" });
    await click(page, "Menu");
    await click(page, "Candidate portal");
    await page.getByRole("heading", { name: "Open roles" }).waitFor();
    await click(page, "Menu");
    await click(page, "Recruiter view");
    await wait(page, "Hiring overview");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(
      "PASS: post, share, mobile apply with PDF, stage, interview, reload, theme, mobile width",
    );
  } finally {
    await browser.close();
  }
})();
