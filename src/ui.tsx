import { NavLink } from "react-router-dom";
import { icons } from "./assets";
export function Field({
  label,
  name,
  type = "text",
  value,
  onChange,
  required = true,
  autoComplete,
  minLength,
  maxLength,
  placeholder = label,
}: {
  label: string;
  name: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name={name}
        aria-label={label}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={maxLength}
        placeholder={placeholder}
        pattern={name === "phone" ? "(\\+7[0-9]{10}|8[0-9]{10})" : undefined}
        title={name === "phone" ? "+7XXXXXXXXXX или 8XXXXXXXXXX" : undefined}
      />
    </label>
  );
}
export function Notice({
  text,
  error = false,
}: {
  text: string;
  error?: boolean;
}) {
  return text ? (
    <p
      className={`notice ${error ? "error" : ""}`}
      role={error ? "alert" : "status"}
    >
      {text}
    </p>
  ) : null;
}
export function Icon({ name }: { name: string }) {
  const asset = icons[name];
  return (
    <span
      className={`icon icon-${name}`}
      style={asset ? {
        maskImage: `url(${asset})`,
        WebkitMaskImage: `url(${asset})`,
      } : undefined}
      aria-hidden="true"
    />
  );
}
export function AddMark() {
  return (
    <span className="add-mark" aria-hidden="true">
      +
    </span>
  );
}
export function LegalLinks({ policyOnly = false }: { policyOnly?: boolean }) {
  const links = [
    { label: "Написать в поддержку", url: import.meta.env.VITE_SUPPORT_URL },
    {
      label: "Политика конфиденциальности",
      url: import.meta.env.VITE_PRIVACY_URL,
    },
    { label: "Оферта", url: import.meta.env.VITE_OFFER_URL },
  ].filter(
    ({ url }, index) =>
      (!policyOnly || index === 1) &&
      typeof url === "string" &&
      /^(https?:\/\/|mailto:)/i.test(url),
  );
  if (!links.length) return null;
  return (
    <div className={policyOnly ? "legal-links policy-only" : "legal-links"}>
      {links.map(({ label, url }) => (
        <a key={label} href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
      ))}
    </div>
  );
}
export function AppNavigation({ inactive = false }: { inactive?: boolean }) {
  const entries = [
    { label: "Главная", icon: "home", to: "/" },
    { label: "Точки", icon: "point", to: "/workplaces" },
    { label: "Сотрудники", icon: "people", to: "/employees" },
    { label: "Календарь", icon: "calendar", to: "/calendar" },
    { label: "Чаты", icon: "chat", to: "/chats" },
    { label: "Настройки", icon: "settings", to: "/settings" },
  ];
  return (
    <nav
      className="bottom-nav"
      aria-label="Разделы приложения"
      aria-hidden={inactive || undefined}
      inert={inactive}
    >
      <div className="navigation-brand" aria-hidden="true">
        <span className="navigation-brand-icon"><Icon name="calendar" /></span>
        <span>Календарь смен</span>
      </div>
      {entries.map((item) => (
        <NavLink key={item.icon} to={item.to}>
          <Icon name={item.icon} />
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
