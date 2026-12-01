import { useId } from "react";
import type { Shift, ShiftCalendar, ShiftDuplicate } from "./api";
import { dateLabel, monthBounds, parseDate } from "./calendar-utils";
import { Notice } from "./ui";

const presets = {
  "2/2": [2, 2],
  "1/1": [1, 1],
} as const;

export type ShiftCycle = {
  mode: "manual" | keyof typeof presets | "custom";
  workdays: string;
  daysOff: string;
  period: "month" | "custom";
  from: string;
  to: string;
};

const options: { mode: ShiftCycle["mode"]; title: string }[] = [
  { mode: "manual", title: "Вручную" },
  { mode: "2/2", title: "2 через 2" },
  { mode: "1/1", title: "1 через 1" },
  { mode: "custom", title: "Свой график" },
];

const periodOptions = [
  { period: "month", title: "До конца месяца" },
  { period: "custom", title: "Свой период" },
] as const;

export function initialShiftCycle(date: string): ShiftCycle {
  return {
    mode: "manual",
    workdays: "3",
    daysOff: "1",
    period: "month",
    from: date,
    to: monthBounds(date.slice(0, 7)).to,
  };
}

type DateRange = { from: string; to: string };
type CyclePlan = { range: DateRange | null; dates: string[]; error: string };
const dayMs = 86_400_000;

// UTC midnights let us count calendar days across daylight-saving changes.
function dayNumber(date: string) {
  return Date.parse(date) / dayMs;
}

export function planShiftCycle(
  cycle: ShiftCycle,
  sourceDate: string,
): CyclePlan {
  if (cycle.mode === "manual") return { range: null, dates: [], error: "" };

  const [work, rest] =
    cycle.mode === "custom"
      ? [cycle.workdays, cycle.daysOff].map((value) =>
          /^\d+$/.test(value) ? Number(value) : NaN,
        )
      : presets[cycle.mode];
  const length = work + rest;
  if (!Number.isSafeInteger(length) || work < 1 || rest < 0)
    return {
      range: null,
      dates: [],
      error: "Укажите целые числа. Минимум один рабочий день и ноль выходных.",
    };

  const range =
    cycle.period === "custom"
      ? { from: cycle.from, to: cycle.to }
      : { from: sourceDate, to: monthBounds(sourceDate.slice(0, 7)).to };
  if (!parseDate(range.from) || !parseDate(range.to) || range.from > range.to)
    return {
      range: null,
      dates: [],
      error:
        "Укажите начало и конец периода. Конец не может быть раньше начала.",
    };

  const source = dayNumber(sourceDate);
  const end = dayNumber(range.to);
  const dates: string[] = [];
  for (let day = dayNumber(range.from); day <= end; day++) {
    const offset = (day - source) % length;
    if (day !== source && (offset < 0 ? offset + length : offset) < work)
      dates.push(new Date(day * dayMs).toISOString().slice(0, 10));
  }
  return {
    range,
    dates,
    error: dates.length
      ? ""
      : "В этом периоде нет дат для копирования по выбранному циклу.",
  };
}

function slotKey(shift: Shift) {
  const [start, end] = [shift.start_time, shift.end_time].map((time) =>
    time.length === 5 ? `${time}:00` : time,
  );
  return `${shift.employee_id}/${start}/${end}`;
}

export function planShiftCopies(
  dates: string[],
  sources: Shift[],
  calendar: ShiftCalendar,
) {
  const copies = new Map<string, Shift[]>();
  const batches = new Map<string, ShiftDuplicate>();
  let count = 0;
  for (const date of dates) {
    const seen = new Set((calendar[date] ?? []).map(slotKey));
    const missing = sources.filter((source) => {
      const key = slotKey(source);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    copies.set(date, missing);
    count += missing.length;
    if (!missing.length) continue;

    // The existing API copies every requested shift onto every requested date.
    const shiftIds = missing.map(({ id }) => id);
    const group = shiftIds.join(",");
    const batch = batches.get(group);
    if (batch) batch.dates.push(date);
    else batches.set(group, { shift_ids: shiftIds, dates: [date] });
  }
  return { copies, batches: Array.from(batches.values()), count };
}

export function ShiftCycleEditor({
  value,
  plan,
  sourceDate,
  dates,
  excludedCount,
  removeDate,
  restoreDates,
  onChange,
}: {
  value: ShiftCycle;
  plan: CyclePlan;
  sourceDate: string;
  dates: string[];
  excludedCount: number;
  removeDate: (date: string) => void;
  restoreDates: () => void;
  onChange: (value: ShiftCycle) => void;
}) {
  const group = useId();
  const repeating = value.mode !== "manual";
  const modeTitle =
    value.mode === "custom"
      ? plan.error
        ? "Свой график"
        : `${value.workdays}/${value.daysOff}`
      : value.mode;

  return (
    <section className="shift-cycle" aria-labelledby={`${group}-title`}>
      <details className="calendar-extra">
        <summary id={`${group}-title`}>
          Автозаполнение
          {repeating && ` · ${modeTitle}`}
        </summary>
        <div className="shift-cycle-panel">
          <fieldset className="shift-cycle-patterns">
            <legend className="sr-only">График</legend>
            {options.map(({ mode, title }) => (
              <label key={mode}>
                <input
                  className="sr-only"
                  type="radio"
                  name={group}
                  checked={value.mode === mode}
                  onChange={() => onChange({ ...value, mode })}
                />
                <span>{title}</span>
              </label>
            ))}
          </fieldset>
          {repeating && (
            <>
              {value.mode === "custom" && (
                <div className="shift-cycle-fields">
                  <label className="field">
                    <span>Рабочих дней подряд</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={value.workdays}
                      onChange={(event) =>
                        onChange({ ...value, workdays: event.target.value })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Выходных подряд</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={value.daysOff}
                      onChange={(event) =>
                        onChange({ ...value, daysOff: event.target.value })
                      }
                    />
                  </label>
                </div>
              )}
              <fieldset className="shift-cycle-patterns shift-cycle-period">
                <legend>Период</legend>
                {periodOptions.map(({ period, title }) => (
                  <label key={period}>
                    <input
                      className="sr-only"
                      type="radio"
                      name={`${group}-period`}
                      checked={value.period === period}
                      onChange={() => onChange({ ...value, period })}
                    />
                    <span>{title}</span>
                  </label>
                ))}
              </fieldset>
              {value.period === "custom" && (
                <div className="shift-cycle-fields">
                  <label className="field">
                    <span>Начало периода</span>
                    <input
                      type="date"
                      value={value.from}
                      onChange={(event) =>
                        onChange({ ...value, from: event.target.value })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Конец периода</span>
                    <input
                      type="date"
                      value={value.to}
                      onChange={(event) =>
                        onChange({ ...value, to: event.target.value })
                      }
                    />
                  </label>
                </div>
              )}
              <p className="hint">Исходный день — {dateLabel(sourceDate)}</p>
            </>
          )}
        </div>
      </details>
      <Notice text={plan.error} error />
      {(dates.length > 0 || excludedCount > 0) && (
        <div className="shift-cycle-selection">
          <h3>Даты копирования · {dates.length}</h3>
          {dates.length > 0 && (
            <ul className="copy-date-list" aria-label="Выбранные даты">
              {dates.map((date) => (
                <li key={date}>
                  <button
                    type="button"
                    onClick={() => removeDate(date)}
                    aria-label={`Убрать дату ${dateLabel(date)}`}
                  >
                    <time dateTime={date}>{dateLabel(date)}</time>
                    <span aria-hidden="true"> ×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {excludedCount > 0 && (
            <button
              type="button"
              className="restore-copy-dates"
              onClick={restoreDates}
            >
              Восстановить исключённые даты ({excludedCount})
            </button>
          )}
        </div>
      )}
    </section>
  );
}
