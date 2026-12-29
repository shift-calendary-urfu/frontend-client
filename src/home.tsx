import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type PersonalShift } from "./api";
import { dayTitle } from "./calendar-ui";
import { dateLabel, dateString, parseDate, timeLabel } from "./calendar-utils";
import { Empty, LoadState, MarketBadge, useResource } from "./management-ui";
import { ManualMark, shiftStatus } from "./attendance/manual";
import { useClock } from "./attendance/shared";
import { Notice } from "./ui";
import { workplaceTypeName } from "./workplace-types";

const weekLength = 7;
function offsetDate(value: string, days: number) {
  const date = parseDate(value)!;
  date.setDate(date.getDate() + days);
  return dateString(date);
}

function periodLabel(from: string, to: string) {
  const start = parseDate(from)!;
  const first =
    from.slice(0, 7) === to.slice(0, 7)
      ? start.getDate()
      : start.toLocaleDateString("ru-RU", {
          day: "numeric",
          month: "long",
          ...(from.slice(0, 4) !== to.slice(0, 4) && { year: "numeric" }),
        });
  return `${first} – ${dateLabel(to)}`;
}

export function Home() {
  const now = useClock();
  const today = dateString(new Date(now));
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const [start, setStart] = useState(today);
  const [workplace, setWorkplace] = useState<PersonalShift["workplace"] | null>(
    null,
  );
  const calendar = useResource(
    `my-shifts-${start}`,
    () => api.shifts.mine(start, weekLength),
    { keepData: true },
  );
  const points = new Map<number, PersonalShift["workplace"]>();
  const byDate = new Map<string, PersonalShift[]>();
  for (const shift of calendar.data?.shifts ?? []) {
    points.set(shift.workplace.id, shift.workplace);
    if (!workplace || workplace.id === shift.workplace.id) {
      const shifts = byDate.get(shift.date);
      if (shifts) shifts.push(shift);
      else byDate.set(shift.date, [shift]);
    }
  }
  if (workplace && !points.has(workplace.id))
    points.set(workplace.id, workplace);
  const dates = Array.from({ length: weekLength }, (_, index) =>
    offsetDate(start, index),
  );

  return (
    <main className="page workspace-page personal-page">
      <header className="page-heading">
        <h1>Личный календарь</h1>
        <Link className="att-btn att-entry" to="/attendance/marks">
          Управление посещаемостью
        </Link>
      </header>
      <div className="personal-schedule">
        <div className="personal-toolbar">
          <div
            className="personal-week"
            role="group"
            aria-label="Период личного календаря"
          >
            <button
              type="button"
              aria-label="Предыдущая неделя"
              onClick={() => {
                setMessage(null);
                setStart(offsetDate(start, -weekLength));
              }}
            >
              <span aria-hidden="true">‹</span>
            </button>
            <button
              type="button"
              className="personal-week-label"
              title="Вернуться к текущей неделе"
              onClick={() => setStart(today)}
            >
              {periodLabel(start, dates[weekLength - 1])}
            </button>
            <button
              type="button"
              aria-label="Следующая неделя"
              onClick={() => {
                setMessage(null);
                setStart(offsetDate(start, weekLength));
              }}
            >
              <span aria-hidden="true">›</span>
            </button>
          </div>
          {calendar.data && (
            <div className="field personal-filter">
              <label htmlFor="personal-workplace">Рабочая точка</label>
              <select
                id="personal-workplace"
                value={workplace?.id ?? ""}
                onChange={(event) =>
                  setWorkplace(points.get(Number(event.target.value)) ?? null)
                }
              >
                <option value="">Все рабочие точки</option>
                {[...points.values()].map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {message && <Notice {...message} />}
        <LoadState {...calendar} />
        {calendar.data &&
          (byDate.size ? (
            <ol className="personal-days" aria-label="Личные смены по дням">
              {dates.map((date) => {
                const shifts = byDate.get(date) ?? [];
                return (
                  <li
                    className="personal-day"
                    key={date}
                    data-today={date === today || undefined}
                  >
                    <h2>
                      <time dateTime={date}>{dayTitle(date)}</time>
                    </h2>
                    {shifts.length ? (
                      <ul
                        className="personal-shifts"
                        aria-label={`Смены на ${dateLabel(date)}`}
                      >
                        {shifts.map((shift) => (
                          <li key={shift.id}>
                            <MarketBadge
                              type={shift.workplace.workplace_type}
                            />
                            <div className="personal-shift-detail">
                              <strong>{shift.workplace.name}</strong>
                              <span className="hint">
                                {[
                                  workplaceTypeName(
                                    shift.workplace.workplace_type,
                                  ),
                                  shift.workplace.address,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                              <div className="personal-shift-time">
                                <span>
                                  {timeLabel(shift.start_time)}–
                                  {timeLabel(shift.end_time)}
                                </span>
                                <span
                                  className="personal-shift-status"
                                  data-status={shiftStatus(shift).code}
                                >
                                  {shiftStatus(shift).title}
                                </span>
                              </div>
                              <p
                                className={
                                  shift.notes?.trim() ? "shift-notes" : "hint"
                                }
                              >
                                <span className="hint">Описание · </span>
                                {shift.notes?.trim() || "Отсутствует"}
                              </p>
                              <ManualMark
                                shift={shift}
                                now={now}
                                refreshing={
                                  calendar.loading || !!calendar.error
                                }
                                report={(text, error) => {
                                  setMessage({ text, error });
                                  calendar.retry();
                                }}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="hint">На этот день смен нет</p>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <Empty>
              <p>
                {workplace
                  ? "На выбранный период нет смен в этой рабочей точке"
                  : "На выбранный период смен нет"}
              </p>
            </Empty>
          ))}
      </div>
    </main>
  );
}
