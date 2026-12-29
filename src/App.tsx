import React, { useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  Outlet,
  matchPath,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  api,
  hasSession,
  logout,
  type Profile,
  type ProfileInput,
} from "./api";
import "./style.css";
import "./attendance/style.css";
import { AttendanceSettings } from "./attendance/settings";
import { Attendance } from "./attendance/section";
import { ScanQR } from "./attendance/qr";
import { AppNavigation, Field, LegalLinks, Notice } from "./ui";
import { Workplaces, WorkplaceDetail, WorkplaceEditor } from "./management";
import { Employees, EmployeeEditor } from "./employees";
import { useMutation } from "./management-ui";
import { MonthlyReports } from "./reports";
import { Chats } from "./chats";
import { Home } from "./home";
import { BulkShiftRemoval } from "./bulk-shift-removal";
import {
  CalendarLayout,
  CalendarMonth,
  CalendarDay,
  ShiftEditor,
  DuplicateShifts,
} from "./calendar";
const empty: ProfileInput = {
  first_name: "",
  second_name: "",
  third_name: "",
  email: "",
  phone: "",
};
function profileData(data: ProfileInput): ProfileInput {
  return {
    first_name: data.first_name.trim(),
    second_name: data.second_name.trim(),
    third_name: data.third_name?.trim() || null,
    email: data.email.trim(),
    phone: data.phone.trim(),
  };
}
function validate(data: ProfileInput) {
  if (!data.first_name.trim() || !data.second_name.trim())
    throw new Error("Заполните имя и фамилию.");
}
function ProfileFields({
  value,
  set,
}: {
  value: ProfileInput;
  set: (v: ProfileInput) => void;
}) {
  return (
    <div className="fields">
      {(
        [
          ["second_name", "Фамилия", "text", "family-name"],
          ["first_name", "Имя", "text", "given-name"],
          ["third_name", "Отчество (необязательно)", "text", "additional-name"],
          ["email", "Email", "email", "email"],
          ["phone", "Телефон", "tel", "tel"],
        ] as const
      ).map(([name, label, type, autoComplete]) => (
        <Field
          key={name}
          {...{ name, label, type, autoComplete }}
          value={value[name] || ""}
          onChange={(v) => set({ ...value, [name]: v })}
          required={name !== "third_name"}
          placeholder={name === "phone" ? "+7XXXXXXXXXX" : ""}
        />
      ))}
      <p className="sr-only">Телефон: +7XXXXXXXXXX или 8XXXXXXXXXX</p>
    </div>
  );
}
function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const scan = location.state?.scan;
  const destination = typeof scan === "string" && scan.startsWith("#")
    ? "/attendance/scan" + scan : "/";
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (hasSession()) return <Navigate to={destination} replace />;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.login(email.trim(), password);
      navigate(destination, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="page auth login">
      <header className="login-heading">
        <h1>Войдите в аккаунт</h1>
        <p>Чтобы получить доступ к календарю смен</p>
      </header>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy}>
          <div className="fields">
            <Field
              label="Email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="name@example.com"
              value={email}
              onChange={setEmail}
            />
            <Field
              label="Пароль"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder=""
              value={password}
              onChange={setPassword}
            />
          </div>
          <Notice text={location.state?.message || ""} />
          <Notice text={error} error />
          <div className="auth-actions">
            <Link to="/register" state={{scan}}>Создать аккаунт</Link>
            <button className="primary" type="submit">
              {busy ? "Входим…" : "Войти"}
            </button>
            <LegalLinks policyOnly />
          </div>
        </fieldset>
      </form>
    </main>
  );
}
function Register() {
  const scan = useLocation().state?.scan;
  const navigate = useNavigate();
  const [data, setData] = useState(empty);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (hasSession()) return <Navigate to="/" replace />;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    try {
      validate(data);
      if (password !== confirm) throw new Error("Пароли не совпадают.");
      setBusy(true);
      await api.register({ ...profileData(data), password });
      navigate("/login", {
        replace: true,
        state: {
          scan,
          email: data.email.trim(),
          message: "Аккаунт создан. Войдите с вашим паролем.",
        },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="page auth register">
      <Link className="back" to="/login" state={{scan}}>
        Назад
      </Link>
      <h1>Регистрация</h1>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy}>
          <ProfileFields value={data} set={setData} />
          <div className="fields">
            <Field
              label="Пароль"
              name="password"
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
              placeholder="Не менее 8 символов"
            />
            <Field
              label="Повторите пароль"
              name="confirm"
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={confirm}
              onChange={setConfirm}
              placeholder=""
            />
            <p className="sr-only">Не менее 8 символов</p>
          </div>
          <Notice text={error} error />
          <div className="auth-actions">
            <button className="primary" type="submit">
              {busy ? "Регистрируем…" : "Зарегистрироваться"}
            </button>
          </div>
        </fieldset>
      </form>
    </main>
  );
}
function Settings() {
  const navigate = useNavigate();
  const location = useLocation();
  const [original, setOriginal] = useState<Profile | null>(null);
  const [data, setData] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const mounted = useRef(true);
  function fail(e: unknown) {
    if (!hasSession()) {
      navigate("/login", {
        replace: true,
        state: { message: "Сессия истекла. Войдите снова." },
      });
    } else setError((e as Error).message);
  }
  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const p = await api.me();
      if (mounted.current) {
        setOriginal(p);
        setData(p);
      }
    } catch (e) {
      if (mounted.current) {
        if (!hasSession()) fail(e);
        else setLoadError((e as Error).message);
      }
    } finally {
      if (mounted.current) setLoading(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (location.state?.passwordChanged === true) {
      setMessage("Пароль изменён.");
      navigate(".", { replace: true, state: null });
    }
  }, [location.state, navigate]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    try {
      validate(data);
      setBusy(true);
      const p = await api.update(profileData(data));
      if (p.email !== original?.email) {
        logout();
        navigate("/login", {
          replace: true,
          state: {
            email: p.email,
            message: "Email изменён. Войдите снова с новым адресом.",
          },
        });
        return;
      }
      setOriginal(p);
      setData(p);
      setMessage("Изменения сохранены.");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <main className="page settings">
        <Link className="back" to="/workplaces">
          Назад
        </Link>
        <h1>Настройки</h1>
        {loading ? (
          <p role="status">Загружаем профиль…</p>
        ) : loadError ? (
          <>
            <Notice text={loadError} error />
            <button className="primary" onClick={() => void load()}>
              Повторить
            </button>
          </>
        ) : (
          <>
            <form onSubmit={save} aria-busy={busy}>
              <fieldset disabled={busy}>
                <ProfileFields value={data} set={setData} />
                {data.email.trim() !== original?.email && (
                  <p className="hint">
                    После изменения email потребуется повторный вход.
                  </p>
                )}
                <button className="primary" type="submit">
                  {busy ? "Подождите…" : "Сохранить"}
                </button>
              </fieldset>
            </form>
            <div className="settings-actions">
              <Link
                className="text-button"
                to="/settings/password"
                aria-disabled={busy || undefined}
                tabIndex={busy ? -1 : undefined}
                onClick={(event) => {
                  if (busy) event.preventDefault();
                }}
              >
                Изменить пароль
              </Link>
              <button
                className="text-button logout"
                disabled={busy}
                onClick={() => {
                  logout();
                  navigate("/login", { replace: true });
                }}
              >
                Выйти из аккаунта
              </button>
            </div>
          </>
        )}
        <Notice text={error} error />
        <Notice text={message} />
        <LegalLinks />
      </main>
    </>
  );
}
function ChangePassword() {
  const navigate = useNavigate();
  const { busy, error, setError, run } = useMutation();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (newPassword !== confirm) {
      setError("Новые пароли не совпадают.");
      return;
    }
    void run(
      () => api.password(oldPassword, newPassword),
      () =>
        navigate("/settings", {
          replace: true,
          state: { passwordChanged: true },
        }),
    );
  }

  return (
    <main className="page password-page">
      <Link
        className="back"
        to="/settings"
        replace
        aria-disabled={busy || undefined}
        tabIndex={busy ? -1 : undefined}
        onClick={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        Назад
      </Link>
      <h1>Смена пароля</h1>
      <form className="password-form" onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy}>
          <div className="fields">
            <Field
              label="Текущий пароль"
              name="old_password"
              type="password"
              autoComplete="current-password"
              minLength={8}
              value={oldPassword}
              onChange={setOldPassword}
              placeholder=""
            />
            <Field
              label="Новый пароль"
              name="new_password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={setNewPassword}
              placeholder="Не менее 8 символов"
            />
            <Field
              label="Повторите новый пароль"
              name="confirm"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirm}
              onChange={setConfirm}
              placeholder=""
            />
          </div>
          <Notice text={error} error />
          <button className="primary" type="submit">
            {busy ? "Сохраняем…" : "Обновить пароль"}
          </button>
        </fieldset>
      </form>
    </main>
  );
}
function ProtectedLayout() {
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, "");
  const editor =
    [
      "/workplaces/new",
      "/workplaces/:id/edit",
      "/workplaces/:workplaceId/employees/new",
      "/workplaces/:workplaceId/employees/:employeeId/edit",
    ].some((path) => matchPath(path, pathname)) ||
    pathname === "/settings/password" ||
    /^\/calendar\/.+/.test(pathname);
  const editorRoute = editor && !pathname.startsWith("/calendar/");
  const calendarDialog = editor && !editorRoute;
  useEffect(() => {
    if (editorRoute && document.scrollingElement)
      document.scrollingElement.scrollTop = 0;
  }, [editorRoute, pathname]);
  return hasSession() ? (
    <div
      className={
        editorRoute
          ? "editor-shell"
          : calendarDialog
            ? "calendar-dialog-shell"
            : "protected-shell"
      }
    >
      <Outlet />
      {!editorRoute && <AppNavigation inactive={calendarDialog} />}
    </div>
  ) : (
    <Navigate to="/login" replace state={pathname === "/attendance/scan" ? {scan: location.hash} : undefined} />
  );
}
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<ProtectedLayout />}>
        <Route index element={<Home />} />
        <Route path="/attendance/scan" element={<ScanQR />} />
        <Route path="/attendance/:section?" element={<Attendance />} />
        <Route path="/workplaces/:id/attendance" element={<AttendanceSettings />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/settings/password" element={<ChangePassword />} />
        <Route path="/workplaces" element={<Workplaces />} />
        <Route path="/workplaces/new" element={<WorkplaceEditor key="new" />} />
        <Route path="/workplaces/:id" element={<WorkplaceDetail />} />
        <Route
          path="/workplaces/:id/edit"
          element={<WorkplaceEditor key="edit" />}
        />
        <Route path="/employees" element={<Employees />} />
        <Route path="/chats/:chatId?" element={<Chats />} />
        <Route path="/reports/monthly" element={<MonthlyReports />} />
        <Route path="/calendar" element={<CalendarLayout />}>
          <Route index element={<CalendarMonth />} />
          <Route path="bulk-delete" element={<BulkShiftRemoval />} />
          <Route path=":date" element={<CalendarDay />} />
          <Route path=":date/shift/add" element={<ShiftEditor />} />
          <Route path=":date/shift/:shiftId/edit" element={<ShiftEditor />} />
          <Route path=":date/duplicate" element={<DuplicateShifts />} />
        </Route>
        <Route
          path="/workplaces/:workplaceId/employees/new"
          element={<EmployeeEditor />}
        />
        <Route
          path="/workplaces/:workplaceId/employees/:employeeId/edit"
          element={<EmployeeEditor />}
        />
      </Route>
      <Route
        path="*"
        element={
          <Navigate to={hasSession() ? "/" : "/login"} replace />
        }
      />
    </Routes>
  );
}
