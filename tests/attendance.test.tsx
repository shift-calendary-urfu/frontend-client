import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  api,
  hasSession,
  logout,
  type PersonalShift,
} from "../src/api";
import { attendance, submitMark } from "../src/attendance/api";
import {
  attendanceError,
  expiredCode,
  missingMethod,
} from "../src/attendance/errors";
import { manualWindow, shiftStatus } from "../src/attendance/manual";
import { timeError } from "../src/attendance/marks";
import { point, shift, tokens } from "./fixtures/calendar";

const planned: PersonalShift = {
  ...shift,
  qr_enabled: true,
  manual_enabled: false,
  status: "planned",
  workplace: point,
};
const active = { ...planned, actual_start_at: shift.date + "T09:00:00" };
afterEach(() => {
  logout();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Личный календарь", () => {
  it("разрешает приход ровно за полчаса, без верхней границы", () => {
    expect(manualWindow(planned)).toEqual({
      from: Date.parse(shift.date + "T08:30:00"),
      type: "check_in",
    });
    expect(shiftStatus(planned).title).toBe("Запланирована");
  });
  it("разрешает уход после планового окончания и фактического начала", () => {
    expect(shiftStatus(active).title).toBe("В процессе");
    expect(manualWindow(active)).toEqual({
      from: Date.parse(shift.date + "T15:30:00"),
      type: "check_out",
    });
    const late = { ...active, actual_start_at: shift.date + "T16:34:00" };
    expect(manualWindow(late)?.from).toBe(Date.parse(late.actual_start_at));
  });
  it.each([
    ["cancelled", "Отменена"],
    ["completed", "Завершена"],
  ])("исключает повторную отметку при %s", (status, title) => {
    const row = { ...active, status };
    expect(manualWindow(row)).toBeNull();
    expect(shiftStatus(row).title).toBe(title);
  });
  it("отклоняет уход без прихода и обратный порядок отметок", () => {
    expect(timeError(planned, "check_out", shift.date + "T10:00")).toMatch(
      /приход/,
    );
    expect(timeError(active, "check_out", shift.date + "T08:59")).toMatch(
      /раньше/,
    );
    expect(timeError(active, "check_out", shift.date + "T09:00")).toBe("");
    expect(
      timeError(
        { ...active, actual_end_at: shift.date + "T09:00" },
        "check_in",
        shift.date + "T09:02",
      ),
    ).toMatch(/раньше/);
  });
});

describe("Сохранение и ошибки сервера", () => {
  it("проверяет фактическое время при ошибке после фиксации без повторного POST", async () => {
    const write = vi.fn().mockRejectedValue(new ApiError("Ошибка", 500));
    const saved = {
      ...shift,
      actual_start_at: active.actual_start_at,
      check_in_method: "manual",
    };
    const read = vi.spyOn(api.shifts, "get").mockResolvedValue(saved);
    expect(await submitMark(point.id, planned, "check_in", write)).toEqual({
      saved,
      recovered: true,
    });
    expect(read).toHaveBeenCalledWith(point.id, shift.id);
    expect(write).toHaveBeenCalledTimes(1);
  });
  it("не объявляет запись успешной при неподтверждённом времени", async () => {
    const write = vi.fn().mockRejectedValue(new ApiError("Ошибка", 500));
    vi.spyOn(api.shifts, "get").mockResolvedValue(shift);
    await expect(
      submitMark(point.id, planned, "check_in", write),
    ).rejects.toThrow(/не подтвердил/);
  });
  it("не повторяет запись при конфликте", async () => {
    const write = vi.fn().mockRejectedValue(new ApiError("Изменено", 409));
    const read = vi.spyOn(api.shifts, "get");
    await expect(
      submitMark(point.id, active, "check_out", write),
    ).rejects.toThrow("Изменено");
    expect(read).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
  });
  it("просроченный QR не разрывает сеанс и не вызывает refresh", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(tokens))
      .mockResolvedValueOnce(
        Response.json(
          { detail: "QR token invalid or expired" },
          { status: 401 },
        ),
      );
    vi.stubGlobal("fetch", fetch);
    await api.login("test@example.com", "test");
    await expect(attendance.resolve("expired")).rejects.toThrow(expiredCode);
    expect(hasSession()).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("переводит ограничения редактирования и удаления смен", () => {
    expect(
      attendanceError("ShiftTimeConflictException", 409, "/shifts/1", "PUT"),
    ).toMatch(/пересекается/);
    expect(
      attendanceError(
        "AttendanceAlreadyRegisteredException",
        409,
        "/shifts/1",
        "PUT",
      ),
    ).toMatch(/плановое время/);
    expect(
      attendanceError(
        "AttendanceAlreadyRegisteredException",
        409,
        "/shifts/bulk/",
        "DELETE",
      ),
    ).toMatch(/удалить/);
    expect(
      attendanceError(
        [{ msg: "Один из методов отметки должен быть включен." }],
        422,
        "/workplaces/",
        "POST",
      ),
    ).toBe(missingMethod);
  });
});
describe("Настройки и выборка", () => {
  it("передаёт пагинацию в запросах по точке и в личной истории", async () => {
    const fetch = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(Response.json({ items: [], total: 0 })),
      );
    vi.stubGlobal("fetch", fetch);
    await attendance.history({ team: true, point: 11 }, 20);
    await attendance.requests({ team: false }, 40);
    await attendance.history({ team: false, point: 12 }, 0);
    await attendance.requests({ team: false, point: 11 }, 20);
    await attendance.overrides(11, { from: "2026-10-01", to: "2026-10-31" });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/backend/attendance/shifts/workplaces/11/events?limit=20&offset=20",
      "/backend/attendance/shifts/correction-requests?limit=20&offset=40",
      "/backend/attendance/shifts/events?limit=20&offset=0&workplace_id=12",
      "/backend/attendance/shifts/correction-requests?limit=20&offset=20&workplace_id=11",
      "/backend/workplaces/11/attendance/settings/overrides?date_from=2026-10-01&date_to=2026-10-31",
    ]);
  });
});
