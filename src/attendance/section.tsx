import {
  Link,
  Navigate,
  NavLink,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api } from "../api";
import { canManageEmployees } from "../employees";
import { LoadState, positiveId, useResource } from "../management-ui";
import { Notice } from "../ui";
import { Marks } from "./marks";
import { DisplayQR } from "./qr";
import { History, Requests } from "./records";
import { denied } from "./shared";

const tabs = [
  ["marks", "Управление отметками"],
  ["requests", "Запросы на корректировку"],
  ["history", "История посещаемости"],
  ["qr", "QR-код рабочей точки"],
] as const;

export function Attendance() {
  const { section } = useParams();
  const [params, change] = useSearchParams();
  const id = positiveId(params.get("workplace"));
  const qr = section === "qr";
  const records = section === "requests" || section === "history";
  const all = useResource("attendance", async () => {
    const [points, me] = await Promise.all([api.workplaces.list(), api.me()]);
    return { points, me };
  });
  const pointId = id ?? (qr ? all.data?.points[0]?.id : undefined);
  const target = useResource(`point-${pointId}`, async () =>
    pointId ? api.workplaces.get(pointId) : null,
  );
  const point = target.data ?? undefined;
  const me = all.data?.me;
  const manager =
    !!point && !!me && canManageEmployees(point, me.id, point.employees);
  const team = records && params.get("scope") === "team";
  const scope = { point: pointId, team };
  if (!tabs.some(([path]) => path === section))
    return <Navigate to="/attendance/marks" replace />;
  const key = `${section}-${pointId}-${team}`;
  return (
    <main className="page workspace-page att-page">
      <div className="att-body">
        <Link to="/" className="back">
          ‹ Личный календарь
        </Link>
        <h1>Управление посещаемостью</h1>
        <nav className="att-tabs" aria-label="Посещаемость">
          {tabs.map(([path, label]) => (
            <NavLink
              key={path}
              to={`/attendance/${path}${id ? "?workplace=" + id : ""}`}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <LoadState {...all} />
        {all.data && (
          <>
            <div className="att-controls">
              <label className="field">
                Рабочая точка
                <select
                  aria-label="Рабочая точка"
                  value={pointId ?? ""}
                  onChange={(event) =>
                    change(
                      event.target.value
                        ? { workplace: event.target.value }
                        : {},
                    )
                  }
                >
                  {!qr && <option value="">Все рабочие точки</option>}
                  {all.data.points.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.address ? " · " + p.address : ""}
                    </option>
                  ))}
                </select>
              </label>
              {records && manager && point && (
                <div className="att-segment">
                  <button
                    type="button"
                    aria-pressed={!team}
                    onClick={() => change({ workplace: String(point.id) })}
                  >
                    {section === "history" ? "Личная история" : "Мои запросы"}
                  </button>
                  <button
                    type="button"
                    aria-pressed={team}
                    onClick={() =>
                      change({ workplace: String(point.id), scope: "team" })
                    }
                  >
                    {section === "history"
                      ? "История точки"
                      : "Запросы сотрудников"}
                  </button>
                </div>
              )}
              {manager && point && !records && (
                <Link
                  className="att-btn"
                  to={`/workplaces/${point.id}/attendance`}
                >
                  Настройка отметок
                </Link>
              )}
            </div>
            <LoadState {...target} />
            {!target.loading && !target.error && (
              <>
                {(qr || team) && !manager ? (
                  <>
                    <Notice text={denied} error />
                    {team && (
                      <button className="att-btn" onClick={() => change({})}>
                        Перейти к личным данным
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {qr && point && manager && (
                      <DisplayQR key={key} point={point} />
                    )}
                    {section === "marks" && (
                      <Marks
                        key={key}
                        viewer={{ point, manager, me: all.data.me }}
                      />
                    )}
                    {section === "requests" && (
                      <Requests
                        key={key}
                        viewer={{ point, manager, me: all.data.me }}
                        scope={scope}
                      />
                    )}
                    {section === "history" && (
                      <History key={key} scope={scope} />
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
