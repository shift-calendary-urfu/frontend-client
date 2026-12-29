import { useState } from "react";
import { ApiError } from "../api";
import { dateLabel, shiftName } from "../calendar-utils";
import { LoadState, useMutation, useResource } from "../management-ui";
import { Notice } from "../ui";
import { attendance, type Correction, type Scope } from "./api";
import { Marks, type Viewer } from "./marks";
import { current, markNames, Modal, Pages, planLabel, stamp } from "./shared";

const statuses = {
  pending: "На рассмотрении",
  approved: "Одобрен",
  rejected: "Отклонён",
  cancelled: "Отменён",
};
const methods = {
  manual: "Ручная отметка",
  qr: "По QR-коду",
  manager: "Отметка руководителем",
};

export function History({ scope }: { scope: Scope }) {
  const [offset, setOffset] = useState(0);
  const list = useResource(String(offset), () =>
    attendance.history(scope, offset),
  );
  const page = list.data;
  return (
    <section>
      <h2>{scope.team ? "История рабочей точки" : "Личная история"}</h2>
      <LoadState {...list} />
      {page && (
        <>
          {!page.items.length && (
            <p className="empty-state">В истории пока нет отметок</p>
          )}
          <div className="att-list">
            {page.items.map((entry) => (
              <article className="att-card" key={entry.id}>
                <div className="att-line">
                  <h3>{markNames[entry.attendance_type]}</h3>
                  <span className="att-pill" data-kind={entry.action}>
                    {entry.action === "registered"
                      ? "Регистрация"
                      : "Корректировка"}
                  </span>
                </div>
                <p>
                  {entry.workplace.name} · {dateLabel(entry.date)}
                </p>
                <dl>
                  {scope.team && (
                    <>
                      <dt>Сотрудник</dt>
                      <dd>{shiftName(entry.employee)}</dd>
                    </>
                  )}
                  <dt>Выполнил</dt>
                  <dd>{shiftName(entry.actor)}</dd>
                  <dt>Способ</dt>
                  <dd>{methods[entry.method]}</dd>
                  {entry.action === "corrected" && (
                    <>
                      <dt>Прежнее время</dt>
                      <dd>{stamp(entry.old_value)}</dd>
                    </>
                  )}
                  <dt>Фактическое время</dt>
                  <dd>{stamp(entry.new_value)}</dd>
                  <dt>Дата действия</dt>
                  <dd>{stamp(entry.created_at)}</dd>
                  {entry.reason && (
                    <>
                      <dt>Причина</dt>
                      <dd>{entry.reason}</dd>
                    </>
                  )}
                </dl>
              </article>
            ))}
          </div>
          <Pages page={page} disabled={list.loading} move={setOffset} />
        </>
      )}
    </section>
  );
}
type Decision = "approved" | "rejected" | "cancelled";
export function Requests({ scope, viewer }: { scope: Scope; viewer: Viewer }) {
  const [offset, setOffset] = useState(0);
  const list = useResource(
    String(offset),
    () => attendance.requests(scope, offset),
    { keepData: true },
  );
  const page = list.data;
  const [create, setCreate] = useState(false);
  const [reject, setReject] = useState<Correction | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const action = useMutation();
  const disabled = list.loading || !!list.error || action.busy;
  function refresh(text: string) {
    setMessage(text);
    setReject(null);
    setReason("");
    list.retry();
  }
  function decide(row: Correction, status: Decision) {
    if (
      disabled ||
      row.status !== "pending" ||
      (status === "rejected" && !reason.trim())
    )
      return;
    if (
      scope.team
        ? !viewer.manager ||
          row.workplace.id !== scope.point ||
          status === "cancelled"
        : status !== "cancelled"
    )
      return;
    setMessage("");
    void action.run(
      async () => {
        try {
          return status === "cancelled"
            ? await attendance.cancel(row.id)
            : await attendance.review(
                row.workplace.id,
                row.id,
                status === "approved"
                  ? { status }
                  : { status, rejection_reason: reason.trim() },
              );
        } catch (error) {
          if (
            error instanceof ApiError &&
            [403, 404, 409].includes(error.status)
          ) {
            setReject(null);
            list.retry();
          }
          throw error;
        }
      },
      (result) =>
        refresh("Запрос №" + result.id + " · " + statuses[result.status]),
    );
  }
  return (
    <section>
      <div className="att-list-title">
        <h2>
          {scope.team ? "Запросы сотрудников" : "Мои запросы на корректировку"}
        </h2>
        {!scope.team && (
          <button
            className="att-btn"
            disabled={disabled}
            onClick={() => {
              action.setError("");
              setMessage("");
              setCreate(!create);
            }}
          >
            {create ? "Скрыть выбор смены" : "+ Новый запрос"}
          </button>
        )}
      </div>
      {create && (
        <div className="att-choose">
          <Marks
            viewer={viewer}
            requestCreated={() => {
              setCreate(false);
              setOffset(0);
              refresh("Запрос отправлен на рассмотрение.");
            }}
          />
        </div>
      )}
      {!reject && <Notice text={action.error} error />}
      <Notice text={message} />
      <LoadState {...list} />
      {page && (
        <>
          {!page.items.length && (
            <p className="empty-state">Запросов пока нет</p>
          )}
          <div className="att-list">
            {page.items.map((row) => (
              <article className="att-card" key={row.id}>
                <div className="att-line">
                  <h3>{row.workplace.name}</h3>
                  <span className="att-pill" data-kind={row.status}>
                    {statuses[row.status]}
                  </span>
                </div>
                <p>{planLabel({ ...row, date: row.shift_date })}</p>
                <dl>
                  {scope.team && (
                    <>
                      <dt>Сотрудник</dt>
                      <dd>{shiftName(row.employee)}</dd>
                    </>
                  )}
                  <dt>Тип отметки</dt>
                  <dd>{markNames[row.attendance_type]}</dd>
                  <dt>Текущее время</dt>
                  <dd>{stamp(current(row, row.attendance_type))}</dd>
                  <dt>Запрошено</dt>
                  <dd>
                    <strong>{stamp(row.requested_at)}</strong>
                  </dd>
                  <dt>Причина</dt>
                  <dd>{row.reason}</dd>
                  <dt>Создан</dt>
                  <dd>{stamp(row.created_at)}</dd>
                  {row.reviewed_at && (
                    <>
                      <dt>Рассмотрен</dt>
                      <dd>{stamp(row.reviewed_at)}</dd>
                    </>
                  )}
                  {row.reviewed_by && (
                    <>
                      <dt>Рассмотрел</dt>
                      <dd>{shiftName(row.reviewed_by)}</dd>
                    </>
                  )}
                  {row.rejection_reason && (
                    <>
                      <dt>Причина отказа</dt>
                      <dd>{row.rejection_reason}</dd>
                    </>
                  )}
                </dl>
                {row.status === "pending" && (
                  <div className="att-actions">
                    {scope.team ? (
                      <>
                        <button
                          className="primary"
                          disabled={disabled}
                          onClick={() => decide(row, "approved")}
                        >
                          Одобрить
                        </button>
                        <button
                          className="att-btn danger"
                          disabled={disabled}
                          onClick={() => {
                            action.setError("");
                            setReason("");
                            setReject(row);
                          }}
                        >
                          Отклонить
                        </button>
                      </>
                    ) : (
                      <button
                        className="att-btn"
                        disabled={disabled}
                        onClick={() => decide(row, "cancelled")}
                      >
                        Отменить запрос
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
          <Pages
            page={page}
            disabled={disabled}
            move={(next) => {
              setMessage("");
              action.setError("");
              setOffset(next);
            }}
          />
        </>
      )}
      {reject && (
        <Modal
          title="Отклонить запрос"
          busy={action.busy}
          close={() => {
            setReject(null);
            action.setError("");
          }}
        >
          <p>
            {shiftName(reject.employee)} · {markNames[reject.attendance_type]} ·{" "}
            {stamp(reject.requested_at)}
          </p>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              decide(reject, "rejected");
            }}
          >
            <label className="field">
              Причина отклонения
              <textarea
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={disabled}
              />
            </label>
            <Notice error text={action.error} />
            <button
              className="primary danger-fill"
              disabled={!reason.trim() || disabled}
            >
              {action.busy ? "Отправляем…" : "Отклонить запрос"}
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
