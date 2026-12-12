/**
 * Converts HTML `<input type="date">` values (`YYYY-MM-DD`) into ISO-8601
 * day boundaries expected by `@IsDateString()` query DTOs on the backend.
 */
export function toStartDateIso(dateValue: string): string | undefined {
  const trimmed = dateValue.trim();
  if (!trimmed) return undefined;
  return new Date(`${trimmed}T00:00:00`).toISOString();
}

export function toEndDateIso(dateValue: string): string | undefined {
  const trimmed = dateValue.trim();
  if (!trimmed) return undefined;
  return new Date(`${trimmed}T23:59:59.999`).toISOString();
}
