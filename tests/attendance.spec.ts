import { test, expect, type Page } from "@playwright/test";
import {
  calendarFixture,
  employee,
  owner,
  point,
  shift,
  tokens,
} from "./fixtures/calendar";
const root = "/attendance/shifts";
const midday = new Date(2026, 9, 23, 12);
type Mock = (
  path: string,
  method: string,
  body: any,
) => { json: unknown; status?: number } | undefined;

async function session(page: Page, mock: Mock, login = true) {
  const fixture = calendarFixture();
  if (login)
    await page.addInitScript(
      (value) =>
        sessionStorage.setItem("shift-calendar.session", JSON.stringify(value)),
      tokens,
    );
  await page.route("**/backend/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/backend/, "") + url.search;
    const body =
      req.postData() && req.headers()["content-type"]?.includes("json")
        ? req.postDataJSON()
        : undefined;
    const response =
      mock(path, req.method(), body) ??
      fixture.respond(req.url(), req.method(), body);
    await route.fulfill(response);
  });
  return fixture;
}

async function widths(page: Page) {
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 750 });
    expect(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll("main,dialog[open],.att-modal"),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
    ).toBe(true);
  }
}
test("создание точки требует хотя бы одного способа", async ({ page }) => {
  await session(page, () => undefined);
  await page.goto("/workplaces/new");
  const save = page.getByRole("button", { name: "Сохранить", exact: true });
  await page.getByRole("switch", { name: "Отметка по QR-коду" }).uncheck();
  await expect(save).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText(
    "Необходимо выбрать хотя бы один способ отметки",
  );
  await page
    .getByRole("switch", { name: "Ручная отметка сотрудником" })
    .check();
  await expect(save).toBeEnabled();
});

test("опоздавший сотрудник может начать и завершить смену, данные перечитываются", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 9, 23, 19));
  const row = {
    ...shift,
    workplace: point,
    status: "planned",
    manual_enabled: true,
    qr_enabled: false,
  };
  const writes: string[] = [];
  const f = await session(page, (path, method, body) => {
    if (path.startsWith("/shifts/my/")) return { json: { shifts: [row] } };
    if (method === "POST" && path.startsWith(root)) {
      expect(body).toEqual({ method: "manual" });
      writes.push(path);
      if (path.endsWith("check-in"))
        row.actual_start_at = "2026-10-23T18:52:00";
      else {
        row.actual_end_at = "2026-10-23T19:00:00";
        row.status = "completed";
      }
      return { json: row };
    }
  });
  f.state.me = { ...owner, ...employee.user };
  f.state.employees[0].role = "employee";
  await page.goto("/");
  await page.getByRole("button", { name: "Начать смену" }).click();
  await expect(page.getByText("В процессе")).toBeVisible();
  await page.getByRole("button", { name: "Завершить смену" }).click();
  await expect(page.getByText("Завершена")).toBeVisible();
  expect(writes).toEqual([root + "/301/check-in", root + "/301/check-out"]);
});

test("при смене точки сотрудник теряет доступ к отметкам команды", async ({
  page,
}) => {
  await page.clock.setFixedTime(midday);
  const f = await session(page, () => undefined);
  f.state.me = { ...owner, ...employee.user };
  f.state.employees.push({
    ...employee,
    id: 202,
    workplace_id: 12,
    role: "employee",
  });
  await page.goto("/attendance/marks?workplace=11");
  await page.getByRole("button", { name: "Добавить приход" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Тип отметки", { exact: true })).toBeVisible();
  await widths(page);
  await page.keyboard.press("Escape");
  await page.getByLabel("Рабочая точка", { exact: true }).selectOption("12");
  await expect(page.getByText("Мои смены")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Добавить приход" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "QR-код рабочей точки" }).click();
  await expect(page.getByRole("alert")).toContainText("нет прав");
  await expect(
    page.getByRole("link", { name: "История посещаемости" }),
  ).toBeVisible();
});

test("QR обновляется по таймеру каждые 30 секунд", async ({ page }) => {
  await page.clock.install({ time: midday });
  let calls = 0;
  await session(page, (path) => {
    if (path === root + "/workplaces/11/qr")
      return {
        json: {
          token: "code-" + ++calls,
          expires_at: new Date(
            +midday + 60000 + (calls - 1) * 30000,
          ).toISOString(),
        },
      };
  });
  await page.goto("/attendance/qr?workplace=11");
  const svg = page.locator(".att-qr svg");
  await expect(svg).toBeVisible();
  const first = await svg.innerHTML();
  await page.clock.fastForward(30000);
  await expect.poll(() => calls).toBe(2);
  await expect.poll(() => svg.innerHTML()).not.toBe(first);
  await widths(page);
});

test("после входа из QR отметка возможна только с подтверждением", async ({
  page,
}) => {
  const writes: string[] = [];
  await session(
    page,
    (path, method, body) => {
      if (path === root + "/qr/resolve") {
        expect(body).toEqual({ token: "sample" });
        return {
          json: {
            workplace_id: 11,
            shifts: [{ ...shift, available_action: "check_in" }],
          },
        };
      }
      if (path === root + "/301/check-in") {
        writes.push(method);
        expect(body).toEqual({ method: "qr", qr_token: "sample" });
        return { json: { ...shift, actual_start_at: midday.toISOString() } };
      }
    },
    false,
  );
  await page.goto("/attendance/scan#token=sample");
  await page.getByLabel("Email", { exact: true }).fill(owner.email);
  await page.getByLabel("Пароль", { exact: true }).fill("ValidPassword1");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  const confirm = page.getByRole("button", { name: "Начать смену" });
  await expect(confirm).toBeVisible();
  expect(writes).toHaveLength(0);
  await confirm.click();
  await expect(page.getByRole("status")).toContainText(
    "Начало смены зарегистрировано",
  );
  expect(writes).toEqual(["POST"]);
});
const item = {
  id: 6,
  shift_id: 301,
  shift_date: shift.date,
  workplace: point,
  employee: employee.user,
  attendance_type: "check_in",
  created_at: midday.toISOString(),
  requested_at: midday.toISOString(),
  reason: "Отметился позже",
  start_time: shift.start_time,
  end_time: shift.end_time,
  status: "pending",
};
test("при конфликте решение не повторяется, показывается новый статус", async ({
  page,
}) => {
  let writes = 0;
  await session(page, (path, method) => {
    if (path.startsWith(root + "/workplaces/11/correction-requests")) {
      if (method === "PUT") {
        writes++;
        return {
          status: 409,
          json: { detail: "Only pending requests can be reviewed" },
        };
      }
      return {
        json: {
          items: [{ ...item, status: writes ? "approved" : "pending" }],
          total: 1,
          offset: 0,
          limit: 20,
        },
      };
    }
  });
  await page.goto("/attendance/requests?workplace=11&scope=team");
  await page.getByRole("button", { name: "Одобрить" }).click();
  await expect(page.getByRole("alert")).toContainText("уже рассмотрен");
  await expect(page.getByText("Одобрен", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Одобрить" })).toHaveCount(0);
  expect(writes).toBe(1);
});

test("поле отказа обязательно, ошибка сохраняет текст", async ({ page }) => {
  await session(page, (path, method, body) => {
    if (path.startsWith(root + "/workplaces/11/correction-requests")) {
      if (method === "PUT") {
        expect(body).toEqual({
          status: "rejected",
          rejection_reason: "Проверка",
        });
        return { status: 500, json: {} };
      }
      return { json: { items: [item], total: 1, limit: 20, offset: 0 } };
    }
  });
  await page.goto("/attendance/requests?workplace=11&scope=team");
  await page.getByRole("button", { name: "Отклонить" }).click();
  const dialog = page.getByRole("dialog");
  const button = dialog.getByRole("button", { name: "Отклонить запрос" });
  await dialog.getByLabel("Причина отклонения").fill("   ");
  await expect(button).toBeDisabled();
  await dialog.getByLabel("Причина отклонения").fill("Проверка");
  await button.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Причина отклонения")).toHaveValue("Проверка");
});

test("равные общим настройки остаются индивидуальными до DELETE", async ({
  page,
}) => {
  const date = "2026-10-01";
  const base = "/workplaces/11/attendance/settings";
  const writes: string[] = [];
  const methods = { qr_enabled: true, manual_enabled: false };
  await page.clock.setFixedTime(midday);
  await session(page, (path, method, body) => {
    if (path === base + "/history") return { json: [] };
    if (path === base + "/overrides?date_from=2026-10-01&date_to=2026-10-31")
      return {
        json: writes.length === 1 ? [{ id: 125, date, ...methods }] : [],
      };
    if (path.startsWith(base + "?"))
      return { json: { ...methods, workplace_id: 11, date } };
    if (path === base && method === "POST") {
      expect(body).toEqual({ date, ...methods });
      writes.push(path);
      return { json: { id: 125, date, ...methods }, status: 201 };
    }
    if (path.startsWith(base + "/") && method === "DELETE") {
      writes.push(path);
      return { json: {} };
    }
  });
  await page.goto("/workplaces/11/attendance");
  const days = page.locator(".att-dates button");
  await expect(days).toHaveCount(31);
  await days.first().click();
  await page.getByRole("button", { name: "Сохранить на дату" }).click();
  await expect(days.first()).toContainText("Индивидуально");
  await days.first().click();
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(days.first()).toContainText("По умолчанию");
  expect(writes).toEqual([base, base + "/125"]);
  await widths(page);
});
test("при смене страницы личного списка сервер получает offset", async ({
  page,
}) => {
  const reads: string[] = [];
  await session(page, (path) => {
    if (path.startsWith(root + "/correction-requests?")) {
      reads.push(path);
      const offset = Number(
        new URL(path, "http://test").searchParams.get("offset"),
      );
      return {
        json: {
          items: [
            { ...item, id: offset + 1, reason: "Строка " + (offset + 1) },
          ],
          total: 21,
          limit: 20,
          offset,
        },
      };
    }
  });
  await page.goto("/attendance/requests");
  await page.getByRole("button", { name: "Далее" }).click();
  await expect(page.getByText("Строка 21")).toBeVisible();
  expect(reads).toEqual([
    root + "/correction-requests?limit=20&offset=0",
    root + "/correction-requests?limit=20&offset=20",
  ]);
});

test("администратор видит общие настройки и может менять только даты", async ({
  page,
}) => {
  await page.clock.setFixedTime(midday);
  const base = "/workplaces/11/attendance/settings";
  const f = await session(page, (path) => {
    if (path.startsWith(base + "/overrides?")) return { json: [] };
    if (path === base + "/history")
      return {
        json: [
          {
            id: 8,
            date: null,
            action: "updated",
            actor: owner,
            created_at: midday.toISOString(),
            old_manual_enabled: true,
            new_manual_enabled: false,
            old_qr_enabled: true,
            new_qr_enabled: true,
          },
        ],
      };
    if (path.startsWith(base + "?"))
      return { json: { manual_enabled: false, qr_enabled: true } };
  });
  f.state.me = { ...owner, ...employee.user };
  await page.goto("/workplaces/11/attendance");
  await expect(page.getByRole("switch").first()).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Сохранить по умолчанию" }),
  ).toHaveCount(0);
  await page.locator(".att-log summary").click();
  await expect(page.locator(".att-log")).toContainText(
    "Изменение · По умолчанию",
  );
  await expect(page.locator(".att-log")).toContainText(
    "QR-код и вручную → QR-код",
  );
  await page.locator(".att-dates button").first().click();
  await expect(
    page.getByRole("dialog").getByRole("switch").last(),
  ).toBeEnabled();
});

test("переключение между историей точки и личной сохраняет фильтр", async ({
  page,
}) => {
  const individual = root + "/events?limit=20&offset=0&workplace_id=11";
  const team = root + "/workplaces/11/events?limit=20&offset=0";
  const reads: string[] = [];
  await session(page, (path) => {
    if (path === individual || path === team) {
      reads.push(path);
      const items =
        path === team
          ? [
              {
                id: 1,
                shift_id: 301,
                employee: employee.user,
                actor: owner,
                date: shift.date,
                workplace: point,
                method: "manager",
                action: "registered",
                attendance_type: "check_in",
                created_at: midday.toISOString(),
                new_value: midday.toISOString(),
              },
            ]
          : [];
      return { json: { items, total: items.length, offset: 0, limit: 20 } };
    }
  });
  await page.goto("/attendance/history?workplace=11");
  await expect(page.getByText("В истории пока нет отметок")).toBeVisible();
  await page.getByRole("button", { name: "История точки" }).click();
  await expect(page.locator(".att-list")).toContainText("Петров");
  await expect(page.locator(".att-list")).toContainText("Иванов");
  await page.getByRole("button", { name: "Личная история" }).click();
  await expect(page.getByText("В истории пока нет отметок")).toBeVisible();
  await expect(page.getByLabel("Рабочая точка", { exact: true })).toHaveValue(
    "11",
  );
  expect(reads).toEqual([individual, team, individual]);
});
