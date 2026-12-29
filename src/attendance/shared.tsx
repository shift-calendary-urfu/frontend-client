import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { dateLabel, dateString, timeLabel } from "../calendar-utils";
import { lockBodyScroll } from "../scroll-lock";
import type { MarkType, Plan } from "./api";

export const denied =
  "У вас нет прав для выполнения этого действия на выбранной точке.";
export const markNames = {
  check_in: "Начало смены",
  check_out: "Окончание смены",
};
export const actions = {
  check_in: "Начать смену",
  check_out: "Завершить смену",
};
export const recoveredMessage =
  "Ответ на запись не получен. Отметка подтверждена при повторной загрузке смены.";
export function stamp(value: string | null | undefined) {
  return value
    ? new Date(value).toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";
}
export function localInput(value: string) {
  const d = new Date(value);
  return dateString(d) + "T" + d.toTimeString().slice(0, 8);
}
export function planLabel(p: Pick<Plan, "date" | "start_time" | "end_time">) {
  return `${dateLabel(p.date)} · ${timeLabel(p.start_time)}–${timeLabel(p.end_time)}`;
}
export function current(
  p: Pick<Plan, "actual_start_at" | "actual_end_at">,
  type: MarkType,
) {
  return type === "check_in" ? p.actual_start_at : p.actual_end_at;
}
export function Facts({ shift }: { shift: Plan }) {
  return (
    <div className="att-facts">
      {(["check_in", "check_out"] as const).map((type) => {
        const value = current(shift, type);
        const sameDay = value && dateString(new Date(value)) === shift.date;
        return (
          <span key={type}>
            {type === "check_in" ? "Приход" : "Уход"}{" "}
            <strong>
              {sameDay
                ? new Date(value!).toLocaleTimeString("ru-RU")
                : stamp(value)}
            </strong>
          </span>
        );
      })}
    </div>
  );
}
export function useClock(period = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, period);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [period]);
  return now;
}
export function Modal({
  title,
  busy,
  close,
  children,
}: {
  title: string;
  busy: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const prior = document.activeElement;
    const unlock = lockBodyScroll();
    dialog.showModal();
    return () => {
      dialog.close();
      unlock();
      if (prior instanceof HTMLElement && prior.isConnected)
        prior.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog
      className="picker-dialog"
      aria-labelledby={titleId}
      aria-busy={busy}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <section className="picker-panel att-modal">
        <header className="picker-heading">
          <h2 id={titleId}>{title}</h2>
          <button
            className="picker-close"
            type="button"
            disabled={busy}
            onClick={close}
            aria-label="Закрыть"
          >
            ×
          </button>
        </header>
        {children}
      </section>
    </dialog>,
    document.body,
  );
}
export function Pages({
  page,
  move,
  disabled,
}: {
  page: { total: number; offset: number; limit: number };
  move: (offset: number) => void;
  disabled: boolean;
}) {
  const { total, offset, limit } = page;
  if (total <= limit && !offset) return null;
  return (
    <nav className="att-pages" aria-label="Страницы списка">
      <button
        className="att-btn"
        disabled={disabled || offset === 0}
        onClick={() => move(Math.max(0, offset - limit))}
      >
        Назад
      </button>
      <span>
        {offset + 1}–{Math.min(total, offset + limit)} из {total}
      </span>
      <button
        className="att-btn"
        disabled={disabled || offset + limit >= total}
        onClick={() => move(offset + limit)}
      >
        Далее
      </button>
    </nav>
  );
}
