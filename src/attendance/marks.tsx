import { useState } from "react";
import { Link } from "react-router-dom";
import {
  api,
  ApiError,
  type PersonalShift,
  type Profile,
  type Shift,
  type WorkplaceDetailData,
} from "../api";
import { dateLabel, dateString, parseDate, shiftName } from "../calendar-utils";
import { LoadState, useMutation, useResource } from "../management-ui";
import { Notice } from "../ui";
import { attendance, submitMark, type MarkType, type Plan } from "./api";
import {
  current,
  Facts,
  localInput,
  markNames,
  Modal,
  planLabel,
  recoveredMessage,
  stamp,
} from "./shared";

function offset(day: string, days: number) {
  const d = parseDate(day)!;
  d.setDate(d.getDate() + days);
  return dateString(d);
}
export type Viewer = {
  point?: WorkplaceDetailData;
  me: Profile;
  manager: boolean;
};
type Row = {
  shift: Shift | PersonalShift;
  name: string;
  pointName: string;
  mine: boolean;
};
type Editor = Row & { type: MarkType; manager: boolean };

export function Marks({
  viewer,
  requestCreated,
}: {
  viewer: Viewer;
  requestCreated?: () => void;
}) {
  const { me, point } = viewer;
  const manager = !!point && viewer.manager && !requestCreated;
  const today = dateString(new Date());
  const [from, setFrom] = useState(today);
  const [message, setMessage] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const to = offset(from, 6);
  const list = useResource<Row[]>(
    `${point?.id}-${manager}-${from}`,
    async () => {
      if (point && manager) {
        const byDay = await api.shifts.calendar(point.id, from, to);
        const mine = new Set(
          point.employees
            .filter(
              (e) =>
                e.is_active &&
                e.user_id === me.id &&
                e.workplace_id === point.id,
            )
            .map((e) => e.id),
        );
        return Object.values(byDay)
          .flat()
          .map((shift) => ({
            shift,
            name: shiftName(shift),
            pointName: point.name,
            mine: mine.has(shift.employee_id),
          }));
      }
      const { shifts } = await api.shifts.mine(from, 7);
      return shifts
        .filter((s) => !point || s.workplace.id === point.id)
        .map((shift) => ({
          shift,
          name: shiftName(me),
          pointName: shift.workplace.name,
          mine: true,
        }));
    },
    { keepData: true },
  );
  const rows = list.data
    ?.slice()
    .sort(
      (a, b) =>
        a.shift.date.localeCompare(b.shift.date) ||
        a.shift.start_time.localeCompare(b.shift.start_time) ||
        a.name.localeCompare(b.name, "ru"),
    );
  function change(day: string) {
    if (!parseDate(day) || !parseDate(offset(day, 6))) return;
    setFrom(day);
    setMessage("");
  }
  return (
    <section>
      <div className="att-week">
        <label className="field">
          Показать неделю с
          <input
            type="date"
            value={from}
            max="9999-12-25"
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <div className="att-actions">
          <button
            className="att-btn"
            aria-label="Предыдущая неделя"
            onClick={() => change(offset(from, -7))}
          >
            ‹
          </button>
          <button className="att-btn" onClick={() => change(today)}>
            Сегодня
          </button>
          <button
            className="att-btn"
            aria-label="Следующая неделя"
            onClick={() => change(offset(from, 7))}
          >
            ›
          </button>
        </div>
      </div>
      <div className="att-list-title">
        <h2>
          {requestCreated
            ? "Выберите свою смену"
            : manager
              ? "Смены сотрудников"
              : "Мои смены"}
        </h2>
        <span>по {dateLabel(to)}</span>
      </div>
      <Notice text={message} />
      <LoadState {...list} />
      {rows && !rows.length && (
        <p className="empty-state">
          За эту неделю смен нет. Выберите другую дату.
        </p>
      )}
      <div className="att-list">
        {rows?.map((row) => {
          const s = row.shift;
          const cancelled = "status" in s && s.status === "cancelled";
          return (
            <article className="att-card" key={s.id}>
              <h3>{manager ? row.name : row.pointName}</h3>
              <p>{planLabel(s)}</p>
              <Facts shift={s} />
              {cancelled ? (
                <p className="hint">Смена отменена</p>
              ) : (
                <div className="att-actions">
                  {manager &&
                    (["check_in", "check_out"] as const).map((type) => (
                      <button
                        type="button"
                        className="att-btn"
                        key={type}
                        disabled={
                          list.loading ||
                          !!list.error ||
                          (type === "check_out" && !s.actual_start_at)
                        }
                        onClick={() =>
                          setEditor({ ...row, manager: true, type })
                        }
                      >
                        {current(s, type) ? "Исправить" : "Добавить"}{" "}
                        {type === "check_in" ? "приход" : "уход"}
                      </button>
                    ))}
                  {row.mine && (
                    <button
                      className="att-btn"
                      disabled={list.loading || !!list.error}
                      onClick={() =>
                        setEditor({ ...row, type: "check_in", manager: false })
                      }
                    >
                      Запросить корректировку
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
      {message && !requestCreated && (
        <Link className="detail-link" to="/attendance/requests">
          К запросам на корректировку
        </Link>
      )}
      {editor && (
        <MarkForm
          editor={{
            ...editor,
            shift:
              rows?.find((row) => row.shift.id === editor.shift.id)?.shift ??
              editor.shift,
          }}
          close={() => setEditor(null)}
          reload={list.retry}
          saved={(text) => {
            setEditor(null);
            setMessage(text);
            list.retry();
            requestCreated?.();
          }}
        />
      )}
    </section>
  );
}

export function timeError(shift: Plan, type: MarkType, value: string) {
  if (!value || !Number.isFinite(Date.parse(value)))
    return "Укажите дату и время отметки.";
  if (type === "check_out" && !shift.actual_start_at)
    return "Сначала нужно зарегистрировать приход.";
  if (
    (type === "check_out" &&
      shift.actual_start_at &&
      Date.parse(value) < Date.parse(shift.actual_start_at)) ||
    (type === "check_in" &&
      shift.actual_end_at &&
      Date.parse(value) > Date.parse(shift.actual_end_at))
  )
    return "Окончание смены не может быть раньше начала.";
  return "";
}

function MarkForm({
  editor,
  close,
  saved,
  reload,
}: {
  editor: Editor;
  close: () => void;
  saved: (text: string) => void;
  reload: () => void;
}) {
  const { shift, manager, name, pointName } = editor;
  const initial = editor.type;
  const [type, setType] = useState(initial);
  const [values, setValues] = useState<Partial<Record<MarkType, string>>>({});
  const [reason, setReason] = useState("");
  const action = useMutation();
  const actual = current(shift, type);
  const value =
    values[type] ??
    (actual
      ? localInput(actual)
      : shift.date +
        "T" +
        (type === "check_in" ? shift.start_time : shift.end_time));
  const error = timeError(shift, type, value);
  const title = manager
    ? actual
      ? "Исправить отметку"
      : "Добавить отметку"
    : "Запрос на корректировку";
  const valid = !error && (manager || !!reason.trim());
  return (
    <Modal title={title} busy={action.busy} close={close}>
      <p>
        <strong>{name}</strong>
        <br />
        {pointName}
        <br />
        {planLabel(shift)}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          const iso = new Date(value).toISOString();
          void action.run(async () => {
            try {
              if (manager && "workplace_id" in shift) {
                const result = await submitMark(
                  shift.workplace_id,
                  shift,
                  type,
                  () =>
                    attendance.manager(
                      shift.workplace_id,
                      shift.id,
                      type,
                      iso,
                      reason.trim(),
                    ),
                  iso,
                  "manager",
                );
                return result.recovered
                  ? recoveredMessage
                  : "Фактическое время сохранено.";
              }
              await attendance.create(shift.id, type, iso, reason.trim());
              return "Запрос отправлен на рассмотрение.";
            } catch (error) {
              if (
                error instanceof ApiError &&
                [404, 409].includes(error.status)
              )
                reload();
              throw error;
            }
          }, saved);
        }}
      >
        <fieldset className="fields" disabled={action.busy}>
          <label className="field">
            Тип отметки
            <select
              aria-label="Тип отметки"
              value={type}
              onChange={(e) => {
                setType(e.target.value as MarkType);
                action.setError("");
              }}
            >
              <option value="check_in">{markNames.check_in}</option>
              <option value="check_out" disabled={!shift.actual_start_at}>
                {markNames.check_out}
              </option>
            </select>
          </label>
          <div>Текущее время отметки · {stamp(actual)}</div>
          <label className="field">
            {manager ? "Фактические дата и время" : "Предлагаемые дата и время"}
            <input
              type="datetime-local"
              step="1"
              value={value}
              required
              onChange={(e) => setValues({ ...values, [type]: e.target.value })}
            />
          </label>
          <label className="field">
            {manager ? "Причина (необязательно)" : "Причина корректировки"}
            <textarea
              value={reason}
              required={!manager}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Notice error text={error || action.error} />
          <button className="primary" disabled={!valid}>
            {action.busy
              ? "Отправляем…"
              : manager
                ? "Сохранить"
                : "Отправить запрос"}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
