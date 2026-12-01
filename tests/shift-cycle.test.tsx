import { expect, test } from "vitest";
import {
  initialShiftCycle,
  planShiftCopies,
  planShiftCycle,
} from "../src/shift-cycle";
import { shift } from "./fixtures/calendar";

test("2/2 заполняет остаток февраля, включая 29-е, и исключает исходный день", () => {
  const date = "2028-02-28";
  const cycle = { ...initialShiftCycle(date), mode: "2/2" as const };
  const plan = planShiftCycle(cycle, date);

  expect(plan.error).toBe("");
  expect(plan.dates).toEqual(["2028-02-29"]);
  expect(
    planShiftCycle({ ...cycle, period: "custom", to: "2028-03-08" }, date)
      .dates,
  ).toEqual([
    "2028-02-29",
    "2028-03-03",
    "2028-03-04",
    "2028-03-07",
    "2028-03-08",
  ]);
});

test("1/1 сохраняет шаг при переходе на летнее время", () => {
  const date = "2026-03-27";
  const cycle = {
    ...initialShiftCycle(date),
    mode: "1/1" as const,
    period: "custom" as const,
    from: "2026-03-23",
    to: "2026-04-04",
  };
  expect(planShiftCycle(cycle, date).dates).toEqual([
    "2026-03-23",
    "2026-03-25",
    "2026-03-29",
    "2026-03-31",
    "2026-04-02",
    "2026-04-04",
  ]);
});

test("3/1 даёт три рабочих дня подряд и позволяет настроить число выходных", () => {
  const date = "2026-10-23";
  const cycle = { ...initialShiftCycle(date), mode: "custom" as const };
  expect(planShiftCycle(cycle, date).dates).toEqual([
    "2026-10-24",
    "2026-10-25",
    "2026-10-27",
    "2026-10-28",
    "2026-10-29",
    "2026-10-31",
  ]);
  expect(planShiftCycle({ ...cycle, daysOff: "0" }, date).dates).toHaveLength(
    8,
  );
  expect(
    planShiftCycle({ ...cycle, workdays: "2.5" }, date).error,
  ).toBeTruthy();
  expect(
    planShiftCycle({ ...cycle, workdays: "1", daysOff: "60" }, date).error,
  ).toMatch(/нет дат/);
});

test("свой период проверяет обе даты и границы", () => {
  const date = "2026-10-23";
  const cycle = {
    ...initialShiftCycle(date),
    mode: "2/2" as const,
    period: "custom" as const,
  };
  for (const to of ["", "2026-02-30", "2026-10-22"]) {
    expect(planShiftCycle({ ...cycle, to }, date)).toMatchObject({
      range: null,
      dates: [],
      error: expect.stringContaining("Укажите начало и конец периода"),
    });
  }
});

test("копирование группирует одинаковые наборы смен на даты и пропускает совпадения", () => {
  const second = { ...shift, id: 302, employee_id: 102 };
  const dates = ["2026-11-01", "2026-11-02", "2026-11-03"];
  const firstCopy = { ...shift, id: 345, start_time: "09:00" };
  const plan = planShiftCopies(dates, [shift, second], {
    [dates[0]]: [{ ...firstCopy, date: dates[0] }],
    [dates[2]]: [{ ...firstCopy, date: dates[2] }],
  });

  expect(plan.count).toBe(4);
  expect(plan.batches).toEqual([
    { shift_ids: [302], dates: [dates[0], dates[2]] },
    { shift_ids: [301, 302], dates: [dates[1]] },
  ]);
});
