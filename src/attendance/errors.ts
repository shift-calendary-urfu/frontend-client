export const missingMethod = "Необходимо выбрать хотя бы один способ отметки";
export const expiredCode =
  "QR-код недействителен или устарел. Отсканируйте актуальный код ещё раз.";

export function isQrFailure(detail: unknown) {
  return typeof detail === "string" && /\bqr\b|qr_?token/i.test(detail);
}

export function attendanceError(
  detail: unknown,
  status: number,
  path: string,
  method: string,
) {
  const text = typeof detail === "string" ? detail : "";
  if (
    status === 422 &&
    Array.isArray(detail) &&
    detail.some((item) => /способ отметки|методов отметки/i.test(item?.msg))
  )
    return missingMethod;
  if (
    /способ отметки|методов отметки|InvalidAttendanceSettings|Invalid attendance settings/i.test(
      text,
    )
  )
    return missingMethod;
  if (path.startsWith("/shifts/") && status < 500) {
    if (/ShiftTimeConflict|overlap|пересека|конфликт времени/i.test(text))
      return "Время пересекается с другой сменой сотрудника. Выберите другое время.";
    if (/attendance|отметк|посещаемост|actual_/i.test(text)) {
      if (method === "PUT")
        return "Нельзя менять плановое время смены после регистрации посещаемости.";
      if (method === "DELETE")
        return "Нельзя удалить смены, по которым уже есть фактические отметки. Проверьте выбранные смены.";
    }
  }
  if (/\/attendance\//.test(path) && status < 500) {
    if (status === 403)
      return "У вас нет прав для выполнения этого действия на выбранной точке.";
    if (/QR attendance is disabled/i.test(text))
      return "На эту дату отметка по QR-коду отключена.";
    if (isQrFailure(text)) return expiredCode;
    if (/manual attendance|method is not allowed/i.test(text))
      return "Этот способ отметки недоступен на дату смены.";
    if (/already registered/i.test(text))
      return "Эта отметка уже зарегистрирована.";
    if (/check-in is not registered|check-in must be registered/i.test(text))
      return "Сначала нужно зарегистрировать начало смены.";
    if (/earlier than 30/i.test(text))
      return "Начать смену можно за 30 минут до её начала.";
    if (/planned shift end/i.test(text))
      return "Дождитесь планового окончания смены.";
    if (/earlier than|later than/i.test(text))
      return "Окончание смены не может быть раньше начала.";
    if (/correction request already exists/i.test(text))
      return "Запрос по этой отметке уже на рассмотрении.";
    if (/only pending/i.test(text))
      return "Запрос уже рассмотрен или отменён. Список обновлён.";
    if (/settings already exists/i.test(text))
      return "Настройки этой даты уже созданы. Проверьте актуальные значения.";
    if (/inactive|not planned|cancelled/i.test(text))
      return "Смена больше недоступна для отметки.";
    if (status === 409)
      return "Данные изменились. Проверьте актуальное состояние перед повторной отправкой.";
    if (status === 404) return "Запись не найдена или уже удалена.";
    if (status === 422) return "Проверьте тип отметки, дату, время и причину.";
    if (status !== 401)
      return /[а-яё]/i.test(text) && !/exception|traceback/i.test(text)
        ? text
        : "Не удалось выполнить действие. Проверьте данные и повторите попытку.";
  }
  if (/exception|traceback/i.test(text))
    return "Не удалось выполнить действие. Проверьте данные и повторите попытку.";
}
