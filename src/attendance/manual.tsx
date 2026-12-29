import { ApiError, type PersonalShift } from "../api";
import { useMutation } from "../management-ui";
import { Notice } from "../ui";
import { attendance, submitMark, type MarkType } from "./api";
import { methodsLabel } from "./methods";
import { actions, Facts, recoveredMessage, stamp } from "./shared";

export function shiftStatus(shift: PersonalShift) {
  if (shift.status === "cancelled")
    return { code: "cancelled", title: "Отменена" };
  if (shift.status === "completed" || shift.actual_end_at)
    return { code: "completed", title: "Завершена" };
  if (shift.actual_start_at) return { code: "active", title: "В процессе" };
  return { code: "planned", title: "Запланирована" };
}

export function manualWindow(shift: PersonalShift) {
  if (shift.status !== "planned" || shift.actual_end_at) return null;
  const type: MarkType = shift.actual_start_at ? "check_out" : "check_in";
  const planned = (time: string) => Date.parse(shift.date + "T" + time);
  const from = shift.actual_start_at
    ? Math.max(planned(shift.end_time), Date.parse(shift.actual_start_at))
    : planned(shift.start_time) - 30 * 60000;
  return Number.isFinite(from) ? { type, from } : null;
}

export function ManualMark({
  shift,
  now,
  refreshing,
  report,
}: {
  shift: PersonalShift;
  now: number;
  refreshing: boolean;
  report: (text: string, error: boolean) => void;
}) {
  const operation = useMutation();
  const available = shift.manual_enabled ? manualWindow(shift) : null;
  function submit() {
    if (!available || Date.now() < available.from || refreshing) return;
    const { type } = available;
    void operation.run(
      async () => {
        try {
          return await submitMark(shift.workplace.id, shift, type, () =>
            attendance.register(shift.id, type),
          );
        } catch (error) {
          if (
            error instanceof ApiError &&
            [403, 404, 409].includes(error.status)
          ) {
            report(error.message, true);
            return;
          }
          throw error;
        }
      },
      (result) => {
        if (!result) return;
        const text =
          type === "check_in"
            ? "Начало смены зарегистрировано."
            : "Окончание смены зарегистрировано.";
        report(result.recovered ? recoveredMessage : text, false);
      },
    );
  }
  return (
    <>
      <Facts shift={shift} />
      <div className="att-channels">
        Способы отметки · {methodsLabel(shift)}
      </div>
      {available && (
        <div className="att-actions">
          <button
            type="button"
            className="primary"
            disabled={operation.busy || refreshing || now < available.from}
            onClick={submit}
          >
            {operation.busy ? "Отмечаем…" : actions[available.type]}
          </button>
          {now < available.from && (
            <span className="hint">
              Доступно с {stamp(new Date(available.from).toISOString())}
            </span>
          )}
        </div>
      )}
      <Notice text={operation.error} error />
    </>
  );
}
