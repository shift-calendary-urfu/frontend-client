import {
  api,
  ApiError,
  request,
  type ActualTimes,
  type Methods,
  type Shift,
  type Workplace,
} from "../api";

export type MarkType = "check_in" | "check_out";
type Person = { id: number; first_name: string; second_name: string };
type Point = Pick<Workplace, "id" | "name" | "address">;
export type Plan = Pick<
  Shift,
  | "id"
  | "date"
  | "start_time"
  | "end_time"
  | "actual_start_at"
  | "actual_end_at"
>;
export type QRShift = Plan & { available_action: MarkType | null };
type QRCode = { token: string; expires_at: string };
type Page<T> = { items: T[]; total: number; limit: number; offset: number };
type Entry = {
  id: number;
  shift_id: number;
  attendance_type: MarkType;
  workplace: Point;
  created_at: string;
  reason: string | null;
};
export type Correction = Entry &
  Pick<ActualTimes, "actual_start_at" | "actual_end_at"> & {
    employee: Person;
    shift_date: string;
    start_time: string;
    end_time: string;
    requested_at: string;
    status: "approved" | "pending" | "rejected" | "cancelled";
    reviewed_by: Person | null;
    reviewed_at: string | null;
    rejection_reason: string | null;
    reason: string;
  };
export type EventRecord = Entry & {
  employee: Person;
  actor: Person;
  date: string;
  action: "registered" | "corrected";
  old_value: string | null;
  new_value: string;
  method: "qr" | "manual" | "manager";
};
export type SettingEvent = {
  id: number;
  date: string | null;
  created_at: string;
  actor: Person;
  action: "created" | "updated" | "deleted";
  override_id: number | null;
  old_qr_enabled: boolean | null;
  new_qr_enabled: boolean | null;
  old_manual_enabled: boolean | null;
  new_manual_enabled: boolean | null;
};
export type Scope = { point?: number; team: boolean };
const root = "/attendance/shifts";
const teamRoot = (id: number) => `${root}/workplaces/${id}`;
const settings = (id: number) => `/workplaces/${id}/attendance/settings`;

export type DayOverride = Methods & { id: number; date: string };

function listPath({ team, point }: Scope, resource: string, offset: number) {
  if (team && !point) throw new Error("Выберите рабочую точку.");
  const params = new URLSearchParams({ limit: "20", offset: String(offset) });
  if (!team && point) params.set("workplace_id", String(point));
  return `${team && point ? teamRoot(point) : root}/${resource}?${params}`;
}

export const attendance = {
  settings: (id: number, date: string): Promise<Methods> =>
    request(`${settings(id)}?date=${date}`),
  overrides: (
    id: number,
    { from, to }: { from: string; to: string },
  ): Promise<DayOverride[]> =>
    request(`${settings(id)}/overrides?date_from=${from}&date_to=${to}`),
  settingsHistory: (id: number): Promise<SettingEvent[]> =>
    request(settings(id) + "/history"),
  saveDay: (
    id: number,
    date: string,
    methods: Methods,
    override: number | null,
  ): Promise<Methods & { id: number }> =>
    override === null
      ? request(settings(id), "POST", { date, ...methods })
      : request(`${settings(id)}/${override}`, "PUT", methods),
  resetDay: (id: number, override: number): Promise<void> =>
    request(`${settings(id)}/${override}`, "DELETE"),
  qr: (id: number): Promise<QRCode> => request(teamRoot(id) + "/qr"),
  resolve: (
    token: string,
  ): Promise<{ workplace_id: number; shifts: QRShift[] }> =>
    request(root + "/qr/resolve", "POST", { token }),
  register: (shift: number, type: MarkType, token?: string): Promise<Shift> =>
    request(
      `${root}/${shift}/${type === "check_in" ? "check-in" : "check-out"}`,
      "POST",
      token ? { method: "qr", qr_token: token } : { method: "manual" },
    ),
  manager: (
    point: number,
    shift: number,
    attendance_type: MarkType,
    actual_at: string,
    reason: string,
  ): Promise<Shift> =>
    request(`${root}/${shift}/manager?workplace_id=${point}`, "POST", {
      attendance_type,
      actual_at,
      ...(reason && { reason }),
    }),
  create: (
    shift_id: number,
    attendance_type: MarkType,
    requested_at: string,
    reason: string,
  ): Promise<Correction> =>
    request(root + "/correction-requests", "POST", {
      shift_id,
      attendance_type,
      requested_at,
      reason,
    }),
  requests: (scope: Scope, offset: number): Promise<Page<Correction>> =>
    request(listPath(scope, "correction-requests", offset)),
  cancel: (id: number): Promise<Correction> =>
    request(`${root}/correction-requests/${id}/cancel`, "POST"),
  review: (
    point: number,
    id: number,
    decision:
      { status: "approved" } | { status: "rejected"; rejection_reason: string },
  ): Promise<Correction> =>
    request(`${teamRoot(point)}/correction-requests/${id}`, "PUT", decision),
  history: (scope: Scope, offset: number): Promise<Page<EventRecord>> =>
    request(listPath(scope, "events", offset)),
};

// A lost response can follow a committed transaction. Never replay a mark.
// Confirm a matching value by GET, and distinguish this from a successful POST.
export async function submitMark(
  point: number,
  shift: Plan,
  type: MarkType,
  write: () => Promise<Shift>,
  expected?: string,
  method: "manual" | "qr" | "manager" = "manual",
) {
  try {
    return { saved: await write(), recovered: false };
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      (error.status !== 0 && error.status < 500)
    )
      throw error;
    const saved = await api.shifts.get(point, shift.id).catch(() => null);
    const field = type === "check_in" ? "actual_start_at" : "actual_end_at";
    const value = saved?.[field];
    const savedMethod =
      type === "check_in" ? saved?.check_in_method : saved?.check_out_method;
    if (
      saved &&
      saved.id === shift.id &&
      saved.workplace_id === point &&
      savedMethod === method &&
      value &&
      (!shift[field] || Date.parse(value) !== Date.parse(shift[field])) &&
      (!expected || Date.parse(value) === Date.parse(expected))
    )
      return { saved, recovered: true };
    throw new ApiError(
      "Сервер не подтвердил запись. Проверьте текущее время отметки перед повторной отправкой.",
      error.status,
    );
  }
}
