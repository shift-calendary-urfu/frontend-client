import type { Methods } from "../api";
import { Notice } from "../ui";
import { missingMethod } from "./errors";

export const defaults: Methods = { qr_enabled: true, manual_enabled: false };
export function methodsLabel({ qr_enabled, manual_enabled }: Methods) {
  if (qr_enabled && manual_enabled) return "QR-код и вручную";
  if (manual_enabled) return "Вручную";
  if (qr_enabled) return "QR-код";
  return "Недоступны";
}

export function MethodSwitches({
  value,
  change,
}: {
  value: Methods;
  change: (next: Methods) => void;
}) {
  const { qr_enabled, manual_enabled } = value;
  return (
    <fieldset className="att-methods">
      <legend>Способы отметки</legend>
      {(
        [
          ["qr_enabled", "Отметка по QR-коду"],
          ["manual_enabled", "Ручная отметка сотрудником"],
        ] as const
      ).map(([field, label]) => (
        <label key={field}>
          {label}
          <input
            type="checkbox"
            role="switch"
            name={field}
            checked={value[field]}
            onChange={(event) =>
              change({
                qr_enabled,
                manual_enabled,
                [field]: event.target.checked,
              })
            }
          />
        </label>
      ))}
      {!qr_enabled && !manual_enabled && <Notice text={missingMethod} error />}
    </fieldset>
  );
}
