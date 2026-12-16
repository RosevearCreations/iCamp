import { expect, test } from "@playwright/test";

for (const path of [
  "/auth/login",
  "/auth/login?next=%2Fsysop",
  "/auth/login?next=%2Fcampground",
  "/auth/login?next=%2Fguest%2Fhub",
  "/auth/login?next=%2Fworkspaces%2Fmanagement%2Fcampgrounds%2Fcamp-rosevear-import",
]) {
  test(`Password visibility works without signing in: ${path}`, async ({
    page,
  }) => {
    await page.goto(path);
    const initialUrl = page.url();
    const password = page.getByLabel("Password", { exact: true });
    const sample = "synthetic-input-123";

    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveAttribute("name", "password");
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await password.fill(sample);

    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue(sample);
    await expect(page).toHaveURL(initialUrl);

    const hideButton = page.getByRole("button", { name: "Hide password" });
    await expect(hideButton).toHaveAttribute("type", "button");
    await hideButton.press("Enter");
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveValue(sample);
    await expect(page).toHaveURL(initialUrl);

    await page.reload();
    await expect(password).toHaveAttribute("type", "password");
    await expect(
      page.getByRole("button", { name: "Show password" }),
    ).toBeVisible();
  });
}
