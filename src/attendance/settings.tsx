import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, type Methods, type Workplace } from "../api";
import {
  dateLabel,
  dateString,
  monthBounds,
  monthCells,
  monthLabel,
  shiftName,
} from "../calendar-utils";
import { canManageEmployees } from "../employees";
import {
  LoadState,
  positiveId,
  useMutation,
  useResource,
} from "../management-ui";
import { Notice } from "../ui";
import { attendance, type DayOverride } from "./api";
import { MethodSwitches, methodsLabel, defaults } from "./methods";
import { denied, Modal, stamp } from "./shared";

const eventNames = {
  created: "Создание",
  updated: "Изменение",
  deleted: "Удаление",
};
function eventMethods(qr: boolean | null, manual: boolean | null) {
  return qr == null || manual == null
    ? "По умолчанию"
    : methodsLabel({ qr_enabled: qr, manual_enabled: manual });
}

function readDefaults(point: Workplace) {
  return {
    qr_enabled: point.qr_enabled ?? defaults.qr_enabled,
    manual_enabled: point.manual_enabled ?? defaults.manual_enabled,
  };
}
export function AttendanceSettings() {
  const id = positiveId(useParams().id);
  if (!id)
    return (
      <main className="page">
        <Link to="/workplaces">К точкам</Link>
        <Notice text="Точка не найдена." error />
      </main>
    );
  return <SettingsPage id={id} key={id} />;
}
function SettingsPage({ id }: { id: number }) {
  const [day, setDay] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const month = dateString(new Date()).slice(0, 7);
  const resource = useResource(
    `${id}-${month}`,
    async () => {
      const [point, me] = await Promise.all([api.workplaces.get(id), api.me()]);
      if (!canManageEmployees(point, me.id, point.employees))
        throw new Error(denied);
      const [history, days] = await Promise.all([
        attendance.settingsHistory(id),
        attendance.overrides(id, monthBounds(month)),
      ]);
      return { point, history, days, owner: point.owner_id === me.id };
    },
    { keepData: true },
  );
  const data = resource.data;
  const overrides = new Map(data?.days.map((item) => [item.date, item]));
  const selected = day ? overrides.get(day) : undefined;
  const saved = (text: string) => {
    setDay(null);
    setMessage(text);
    resource.retry();
  };
  return (
    <main className="page workspace-page att-page">
      <div className="att-body">
        <Link className="back" to={`/workplaces/${id}`}>
          ‹ К рабочей точке
        </Link>
        <h1>Настройка отметок</h1>
        <Notice text={message} />
        <LoadState {...resource} />
        {data && (
          <>
            <div className="att-settings-grid">
              <div>
                <DefaultForm
                  key={JSON.stringify(readDefaults(data.point))}
                  point={data.point}
                  disabled={resource.loading}
                  owner={data.owner}
                  saved={saved}
                />
                <details className="att-card att-log">
                  <summary>История изменения настроек</summary>
                  {!data.history.length && (
                    <p className="hint">Изменений пока нет</p>
                  )}
                  {data.history.map((e) => (
                    <article key={e.id}>
                      <strong>
                        {eventNames[e.action]} ·{" "}
                        {e.date ? dateLabel(e.date) : "По умолчанию"}
                      </strong>
                      <p>
                        {eventMethods(e.old_qr_enabled, e.old_manual_enabled)} →{" "}
                        {eventMethods(e.new_qr_enabled, e.new_manual_enabled)}
                      </p>
                      <small>
                        {shiftName(e.actor)} · {stamp(e.created_at)}
                      </small>
                    </article>
                  ))}
                </details>
              </div>
              <section className="att-card att-dates">
                <h2>{monthLabel(month)}</h2>
                <p className="hint">
                  Выберите день, чтобы изменить способы отметки только для этой
                  даты.
                </p>
                {monthCells(month).map((date) => {
                  if (!date) return null;
                  const item = overrides.get(date);
                  const value = item
                    ? methodsLabel(item)
                    : methodsLabel(readDefaults(data.point));
                  return (
                    <button
                      key={date}
                      type="button"
                      disabled={resource.loading}
                      onClick={() => {
                        setMessage("");
                        setDay(date);
                      }}
                    >
                      <span>
                        {dateLabel(date)}
                        <small data-custom={!!item}>
                          {item ? "Индивидуально" : "По умолчанию"}
                        </small>
                      </span>
                      <span>{value}</span>
                      <b aria-hidden="true">›</b>
                    </button>
                  );
                })}
              </section>
            </div>
            {day && (
              <DayForm
                key={day}
                day={day}
                point={id}
                override={selected}
                close={() => setDay(null)}
                saved={saved}
                reload={resource.retry}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}
type Saved = (message: string) => void;
function DefaultForm({
  point,
  disabled,
  saved,
  owner,
}: {
  point: Workplace;
  disabled: boolean;
  saved: Saved;
  owner: boolean;
}) {
  const initial = readDefaults(point);
  const [value, setValue] = useState(initial);
  const action = useMutation();
  const valid = value.qr_enabled || value.manual_enabled;
  const changed =
    initial.qr_enabled !== value.qr_enabled ||
    initial.manual_enabled !== value.manual_enabled;
  return (
    <form
      className="att-card"
      onSubmit={(event) => {
        event.preventDefault();
        if (owner && valid && changed && !disabled)
          void action.run(
            () => api.workplaces.update(point.id, value),
            () => saved("Настройки по умолчанию сохранены."),
          );
      }}
    >
      <h2>{point.name}</h2>
      <p className="hint">
        По умолчанию для всех дат без индивидуальных настроек
      </p>
      <fieldset disabled={!owner || disabled || action.busy}>
        <MethodSwitches value={value} change={setValue} />
        <Notice text={action.error} error />
        {owner ? (
          <button className="primary" disabled={!valid || !changed}>
            {action.busy ? "Сохраняем…" : "Сохранить по умолчанию"}
          </button>
        ) : (
          <p className="hint">
            Менять общие настройки может только владелец. Вы можете настроить
            отдельные даты.
          </p>
        )}
      </fieldset>
    </form>
  );
}
function DayForm({
  day,
  point,
  override,
  close,
  saved,
  reload,
}: {
  day: string;
  point: number;
  override?: DayOverride;
  close: () => void;
  saved: Saved;
  reload: () => void;
}) {
  const resource = useResource(day, () => attendance.settings(point, day));
  const [draft, setDraft] = useState<Methods | null>(null);
  const value = draft ?? resource.data;
  const action = useMutation();
  const id = override?.id ?? null;
  const valid = value && (value.qr_enabled || value.manual_enabled);
  function save(reset = false) {
    if (!value || (reset && !id) || (!reset && !valid)) return;
    const methods = {
      qr_enabled: value.qr_enabled,
      manual_enabled: value.manual_enabled,
    };
    void action.run(
      async () => {
        try {
          if (reset && id) await attendance.resetDay(point, id);
          else await attendance.saveDay(point, day, methods, id);
        } catch (error) {
          if (error instanceof ApiError && [404, 409].includes(error.status)) {
            reload();
            resource.retry();
          }
          throw error;
        }
      },
      () =>
        saved(
          reset
            ? "Восстановлены настройки по умолчанию."
            : "Настройки дня сохранены.",
        ),
    );
  }
  return (
    <Modal title={dateLabel(day)} busy={action.busy} close={close}>
      <LoadState {...resource} />
      {value && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <fieldset disabled={action.busy || resource.loading}>
            <p className="hint">
              {override
                ? "Индивидуальная настройка"
                : "Сейчас действуют настройки по умолчанию"}
            </p>
            <MethodSwitches value={value} change={setDraft} />
            <Notice text={action.error} error />
            <div className="att-actions">
              <button className="primary" disabled={!valid}>
                {action.busy ? "Сохраняем…" : "Сохранить на дату"}
              </button>
              {id && (
                <button
                  className="att-btn"
                  type="button"
                  onClick={() => save(true)}
                >
                  Сбросить
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </Modal>
  );
}
