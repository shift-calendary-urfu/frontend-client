import { expect, test, type Page } from "@playwright/test";
import { calendarFixture, shift, tokens } from "./fixtures/calendar";

test.use({ timezoneId: "Europe/Berlin" });

async function openCopy(page: Page, failSecondRequest = false) {
  const fixture = calendarFixture();
  const writes: {
    path: string;
    body: { shift_ids: number[]; dates: string[] };
  }[] = [];
  if (failSecondRequest) {
    fixture.state.shifts.push({ ...shift, id: 385, date: "2026-10-24" });
  }
  await page.addInitScript((session) => {
    sessionStorage.setItem("shift-calendar.session", JSON.stringify(session));
  }, tokens);
  await page.route("**/backend/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postData() ? request.postDataJSON() : undefined;
    if (request.method() === "POST") {
      writes.push({ path: url.pathname + url.search, body });
      if (failSecondRequest && writes.length === 2) {
        return route.fulfill({
          status: 503,
          json: { detail: "Ошибка копирования" },
        });
      }
    }
    return route.fulfill(
      fixture.respond(request.url(), request.method(), body),
    );
  });
  await page.goto("/calendar/2026-10-23/duplicate?workplace=11");
  return { writes, fixture };
}

test("2 через 2 до конца месяца показывает даты, позволяет убрать и вернуть их", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { writes } = await openCopy(page);
  await page
    .getByRole("checkbox", { name: /Смирнова Анна 15:30–21:00/ })
    .click();
  await page.getByText("Автозаполнение", { exact: true }).click();
  await page.getByText("2 через 2", { exact: true }).click();
  const grid = page.getByRole("group", { name: "Календарь копирования" });
  const dates = page.getByRole("list", { name: "Выбранные даты" });

  await expect(page.getByText("Параметры копирования")).toHaveCount(0);
  await expect(
    page.getByRole("radio", { name: "До конца месяца" }),
  ).toBeChecked();
  await expect(grid.getByRole("button", { name: /^3 октября/ })).toBeDisabled();
  await expect(
    grid.getByRole("button", { name: /^23 октября/ }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    grid.getByRole("button", { name: /^31 октября/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(grid.locator('button[aria-pressed="true"]')).toHaveCount(4);
  const remove = dates.getByRole("button", { name: /^Убрать дату 27 октября/ });
  await remove.click();
  await expect(dates.getByRole("listitem")).toHaveCount(3);
  await expect(
    grid.getByRole("button", { name: /^27 октября/ }),
  ).toHaveAttribute("aria-pressed", "false");
  await grid.getByRole("button", { name: /^27 октября/ }).click();
  await expect(remove).toBeVisible();
  await remove.click();

  await page.getByRole("button", { name: "Следующий месяц" }).click();
  await expect(grid.getByRole("button", { name: /^1 ноября/ })).toBeDisabled();
  await expect(dates.getByRole("listitem")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.getByRole("button", { name: "Предыдущий месяц" }).click();

  await page.getByRole("button", { name: "Сохранить копии смен" }).click();
  await expect(
    page.getByText("Создано копий смен: 3.", { exact: true }),
  ).toBeVisible();
  expect(writes).toEqual([
    {
      path: "/backend/shifts/duplicate/?workplace_id=11",
      body: {
        shift_ids: [shift.id],
        dates: ["2026-10-24", "2026-10-28", "2026-10-31"],
      },
    },
  ]);
});

test("свой график на несколько месяцев копирует оставшиеся смены после сбоя", async ({
  page,
}) => {
  const { writes, fixture } = await openCopy(page, true);
  await page.getByText("Автозаполнение", { exact: true }).click();
  await page.getByText("Свой график", { exact: true }).click();
  await page.getByLabel("Рабочих дней подряд").fill("3");
  await page.getByLabel("Выходных подряд").fill("1");
  const save = page.getByRole("button", { name: "Сохранить копии смен" });
  await page.getByText("Свой период", { exact: true }).click();
  await page.getByLabel("Конец периода").fill("2026-10-22");
  await expect(page.getByRole("alert")).toContainText(
    "Конец не может быть раньше начала.",
  );
  await expect(save).toBeDisabled();
  await page.getByLabel("Конец периода").fill("2026-11-05");
  await expect(
    page
      .getByRole("list", { name: "Выбранные даты" })
      .getByRole("button", { name: /^Убрать дату 5 ноября/ }),
  ).toBeVisible();
  await expect(page.locator(".copy-summary")).toContainText("Новых смен: 19");

  await save.click();
  await expect(page.getByRole("alert")).toContainText("Сохранено смен: 1.");
  await expect(page.locator(".copy-summary")).toContainText("Новых смен: 18");
  expect(writes).toHaveLength(2);
  expect(writes[0].body).toEqual({ shift_ids: [302], dates: ["2026-10-24"] });

  await save.click();
  await expect(page.getByText(/Создано копий смен: 18/)).toBeVisible();
  expect(writes).toHaveLength(3);
  expect(writes[2]).toEqual(writes[1]);
  expect(writes[2].body.dates).toHaveLength(9);
  expect(writes[2].body.dates).toContain("2026-11-05");
  expect(writes[2].body.dates).not.toContain("2026-10-23");
  expect(
    fixture.state.shifts.filter((item) => item.date === "2026-10-24"),
  ).toHaveLength(2);
});
