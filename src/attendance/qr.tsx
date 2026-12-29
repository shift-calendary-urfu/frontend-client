import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { api, ApiError, type Workplace, type Shift } from "../api";
import { LoadState, useMutation, useResource } from "../management-ui";
import { Notice } from "../ui";
import { attendance, submitMark, type QRShift } from "./api";
import { expiredCode } from "./errors";
import {
  actions,
  Facts,
  planLabel,
  recoveredMessage,
  useClock,
} from "./shared";

export function DisplayQR({ point }: { point: Workplace }) {
  const code = useResource("code-" + point.id, () => attendance.qr(point.id), {
    keepData: true,
  });
  const now = useClock();
  const remaining = code.data
    ? Math.ceil((Date.parse(code.data.expires_at) - now) / 1000)
    : 0;
  useEffect(() => {
    const interval = setInterval(code.retry, 30000);
    function refresh() {
      if (document.visibilityState === "visible") code.retry();
    }
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [code.retry]);
  return (
    <section className="att-card att-qr">
      <h2>{point.name}</h2>
      <p className="hint">{point.address}</p>
      {code.data && remaining > 0 ? (
        <>
          <QRCodeSVG
            value={
              window.location.origin +
              "/attendance/scan#" +
              new URLSearchParams({ token: code.data.token })
            }
            size={340}
            level="M"
            marginSize={4}
            title="QR-код рабочей точки"
          />
          <div className="att-ttl">
            <progress max="60" value={remaining} /> Действует ещё {remaining} с
          </div>
          <p>
            Откройте камеру телефона, отсканируйте код и подтвердите отметку.
          </p>
          <p className="hint">Код обновляется каждые 30 секунд</p>
          {code.error && <Notice text={code.error} error />}
        </>
      ) : code.data && !code.loading && !code.error ? (
        <>
          <Notice text="Срок действия кода истёк." error />
          <button className="att-btn" onClick={code.retry}>
            Обновить код
          </button>
        </>
      ) : (
        <LoadState {...code} />
      )}
    </section>
  );
}
export function ScanQR() {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get("token");
  return (
    <main className="page workspace-page att-page">
      <div className="att-body att-scan">
        <Link className="back" to="/">
          ‹ Главная
        </Link>
        <h1>Отметка по QR-коду</h1>
        {token ? (
          <ResolveQR key={token} token={token} />
        ) : (
          <Notice text={expiredCode} error />
        )}
      </div>
    </main>
  );
}
function ResolveQR({ token }: { token: string }) {
  const resource = useResource(token, async () => {
    const result = await attendance.resolve(token);
    const points = await api.workplaces.list();
    return {
      ...result,
      point: points.find((item) => item.id === result.workplace_id),
    };
  });
  const action = useMutation();
  const [result, setResult] = useState<{
    saved: Shift;
    recovered: boolean;
    message: string;
  } | null>(null);
  const data = resource.data;
  function confirm(shift: QRShift) {
    const type = shift.available_action;
    if (!data || !type) return;
    void action.run(
      async () => {
        try {
          return await submitMark(
            data.workplace_id,
            shift,
            type,
            () => attendance.register(shift.id, type, token),
            undefined,
            "qr",
          );
        } catch (error) {
          if (error instanceof ApiError && [404, 409].includes(error.status))
            resource.retry();
          throw error;
        }
      },
      (response) =>
        setResult({
          ...response,
          message:
            type === "check_in"
              ? "Начало смены зарегистрировано."
              : "Окончание смены зарегистрировано.",
        }),
    );
  }
  if (result)
    return (
      <section className="att-card">
        <h2>{data?.point?.name}</h2>
        <Notice text={result.recovered ? recoveredMessage : result.message} />
        <p>{planLabel(result.saved)}</p>
        <Facts shift={result.saved} />
        <Link className="detail-link" to="/" replace>
          Открыть личный календарь
        </Link>
      </section>
    );
  if (resource.error === expiredCode || action.error === expiredCode)
    return <Notice text={expiredCode} error />;
  return (
    <>
      <LoadState {...resource} />
      <Notice text={action.error} error />
      {data && (
        <section className="att-card">
          <h2>{data.point?.name ?? "Точка №" + data.workplace_id}</h2>
          <p className="hint">{data.point?.address}</p>
          {!data.shifts.length && (
            <p>На сегодня у вас нет смен в этой точке.</p>
          )}
          {data.shifts.map((shift) => (
            <article key={shift.id} className="att-qr-item">
              <strong>{planLabel(shift)}</strong>
              <Facts shift={shift} />
              {shift.available_action ? (
                <button
                  className="primary"
                  disabled={action.busy}
                  onClick={() => confirm(shift)}
                >
                  {action.busy ? "Отмечаем…" : actions[shift.available_action]}
                </button>
              ) : (
                <p className="hint">
                  {shift.actual_end_at
                    ? "Смена завершена"
                    : "Отметка сейчас недоступна"}
                </p>
              )}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
