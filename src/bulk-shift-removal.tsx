import { useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type Shift } from "./api";
import { CalendarSheet, useCalendar } from "./calendar-ui";
import {
  calendarPath,
  dateLabel,
  dateString,
  monthBounds,
  parseDate,
  shiftName,
  timeLabel,
  validMonth,
} from "./calendar-utils";
import {
  DeleteDialog,
  Empty,
  LoadState,
  useMutation,
  useResource,
} from "./management-ui";
import { Notice } from "./ui";

const title = "Массовое удаление";

export function BulkShiftRemoval() {
  const { point, canManage } = useCalendar();
  const [search] = useSearchParams();
  const requestedMonth = search.get("month") ?? "";
  const month = validMonth(requestedMonth)
    ? requestedMonth
    : dateString(new Date()).slice(0, 7);
  if (!canManage)
    return (
      <CalendarSheet title={title} closeTo={calendarPath(point.id, month)}>
        <Notice
          text="Удалять смены может только владелец или администратор этой точки."
          error
        />
      </CalendarSheet>
    );
  return <RemovalForm key={month} month={month} />;
}

function RemovalForm({ month }: { month: string }) {
  const { point, refreshCalendar } = useCalendar();
  const [draft, setDraft] = useState(() => monthBounds(month));
  const [range, setRange] = useState(draft);
  const [employee, setEmployee] = useState<{ id: number; name: string } | null>(
    null,
  );
  const [selection, setSelection] = useState(() => new Set<number>());
  const [confirmation, setConfirmation] = useState<number[] | null>(null);
  const [rangeError, setRangeError] = useState("");
  const [message, setMessage] = useState("");
  const action = useMutation();
  const periodEdited = draft.from !== range.from || draft.to !== range.to;
  const calendar = useResource(
    `bulk-removal-${point.id}-${range.from}-${range.to}`,
    () => api.shifts.calendar(point.id, range.from, range.to),
  );
  const loaded = !periodEdited && calendar.data;
  // Inactive employees can still have shifts in the calendar.
  const names = new Map<number, string>();
  const days: { date: string; shifts: Shift[] }[] = [];
  for (const [date, dateShifts] of Object.entries(loaded || {}).sort(
    ([first], [second]) => first.localeCompare(second),
  )) {
    if (date < range.from || date > range.to) continue;
    const available: Shift[] = [];
    for (const shift of dateShifts) {
      if (shift.workplace_id !== point.id || shift.date !== date) continue;
      names.set(shift.employee_id, shiftName(shift));
      if (!employee || employee.id === shift.employee_id) available.push(shift);
    }
    if (available.length)
      days.push({
        date,
        shifts: available.sort((first, second) =>
          first.start_time.localeCompare(second.start_time),
        ),
      });
  }
  if (employee && !names.has(employee.id))
    names.set(employee.id, employee.name);
  const ids = days.flatMap(({ shifts }) => shifts.map(({ id }) => id));
  const selectedIds = ids.filter((id) => selection.has(id));

  function resetSelection() {
    setSelection(new Set());
    setMessage("");
    action.setError("");
  }
  function applyPeriod(event: FormEvent) {
    event.preventDefault();
    if (
      !parseDate(draft.from) ||
      !parseDate(draft.to) ||
      draft.from > draft.to
    ) {
      setRangeError(
        "Укажите начало и конец периода. Конец не может быть раньше начала.",
      );
      return;
    }
    setRange(draft);
  }
  function toggle(ids: number[], checked: boolean) {
    setMessage("");
    setSelection((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }
  function remove() {
    if (!confirmation) return;
    setMessage("");
    void action.run(
      () => api.shifts.removeMany(point.id, confirmation),
      () => {
        setSelection(new Set());
        setMessage("Выбранные смены удалены.");
      },
      () => {
        setConfirmation(null);
        calendar.retry();
        refreshCalendar();
      },
    );
  }

  return (
    <>
      <CalendarSheet
        title={title}
        subtitle={point.name}
        closeTo={calendarPath(point.id, month)}
        closeLabel="Закрыть"
        className="bulk-removal-sheet"
        returnFocus="bulk-delete"
        fullScreen
        busy={action.busy}
        suspended={!!confirmation}
        footer={
          <>
            <p className="sr-only" role="status">
              Выбрано смен: {selectedIds.length}
            </p>
            <Notice text={message} />
            {action.error !== calendar.error && (
              <Notice text={action.error} error />
            )}
            <button
              type="button"
              className="primary danger-fill"
              disabled={!selectedIds.length || action.busy}
              onClick={() => setConfirmation(selectedIds)}
            >
              Удалить выбранные ({selectedIds.length})
            </button>
          </>
        }
      >
        <form className="bulk-period" onSubmit={applyPeriod} noValidate>
          <fieldset className="bulk-period-fields" disabled={action.busy}>
            <legend className="sr-only">Период удаления</legend>
            {(
              [
                ["from", "Начало периода"],
                ["to", "Конец периода"],
              ] as const
            ).map(([field, label]) => (
              <label className="field" key={field}>
                <span>{label}</span>
                <input
                  type="date"
                  value={draft[field]}
                  onChange={(event) => {
                    setDraft({ ...draft, [field]: event.target.value });
                    setRangeError("");
                    resetSelection();
                  }}
                />
              </label>
            ))}
            <button
              type="submit"
              className="bulk-period-apply"
              disabled={!periodEdited}
            >
              Показать смены
            </button>
          </fieldset>
        </form>
        <Notice text={rangeError} error />
        {!periodEdited && <LoadState {...calendar} />}
        {loaded && (
          <>
            {names.size > 0 && (
              <div className="field bulk-employee-filter">
                <label htmlFor="bulk-employee">Сотрудник</label>
                <select
                  id="bulk-employee"
                  value={employee?.id ?? ""}
                  disabled={action.busy}
                  onChange={(event) => {
                    const id = Number(event.target.value);
                    const name = names.get(id);
                    setEmployee(name === undefined ? null : { id, name });
                    resetSelection();
                  }}
                >
                  <option value="">Все сотрудники</option>
                  {[...names.entries()]
                    .sort((first, second) =>
                      first[1].localeCompare(second[1], "ru"),
                    )
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            {ids.length > 0 ? (
              <fieldset className="bulk-shift-selection" disabled={action.busy}>
                <legend className="sr-only">Смены для удаления</legend>
                <div className="bulk-selection-toolbar">
                  <SelectionCheckbox
                    ids={ids}
                    selection={selection}
                    toggle={toggle}
                  >
                    <strong>Выбрать все найденные смены</strong>
                  </SelectionCheckbox>
                  <span className="hint">Найдено: {ids.length}</span>
                </div>
                <ul className="bulk-removal-days" aria-label="Смены по датам">
                  {days.map(({ date, shifts }) => (
                    <li key={date}>
                      <SelectionCheckbox
                        ids={shifts.map(({ id }) => id)}
                        selection={selection}
                        toggle={toggle}
                        label={`Выбрать смены за ${dateLabel(date)}`}
                      >
                        <strong>
                          <time dateTime={date}>{dateLabel(date)}</time>
                        </strong>
                      </SelectionCheckbox>
                      <ul
                        className="bulk-removal-shifts"
                        aria-label={`Смены за ${dateLabel(date)}`}
                      >
                        {shifts.map((shift) => (
                          <li key={shift.id}>
                            <SelectionCheckbox
                              ids={[shift.id]}
                              selection={selection}
                              toggle={toggle}
                            >
                              <span className="bulk-shift-label">
                                <span>{shiftName(shift)}</span>
                                <span className="hint">
                                  {timeLabel(shift.start_time)}–
                                  {timeLabel(shift.end_time)}
                                </span>
                              </span>
                            </SelectionCheckbox>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ) : (
              <Empty>
                <p>
                  {employee
                    ? "У сотрудника нет смен за этот период."
                    : "На выбранный период смен нет."}
                </p>
              </Empty>
            )}
          </>
        )}
      </CalendarSheet>
      {confirmation && (
        <DeleteDialog
          title="Удалить выбранные смены?"
          description={`${point.name}. ${employee ? `${names.get(employee.id)}. ` : ""}${dateLabel(range.from)} – ${dateLabel(range.to)}. Будет удалено смен: ${confirmation.length}.`}
          busy={action.busy}
          cancel={() => setConfirmation(null)}
          confirm={remove}
        />
      )}
    </>
  );
}

function SelectionCheckbox({
  ids,
  selection,
  toggle,
  label,
  children,
}: {
  ids: number[];
  selection: Set<number>;
  toggle: (ids: number[], checked: boolean) => void;
  label?: string;
  children: ReactNode;
}) {
  const count = ids.filter((id) => selection.has(id)).length;
  const checked = count === ids.length;
  return (
    <label className="calendar-delete-choice">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        ref={(input) => {
          if (input) input.indeterminate = count > 0 && !checked;
        }}
        onChange={(event) => toggle(ids, event.target.checked)}
      />
      {children}
    </label>
  );
}
