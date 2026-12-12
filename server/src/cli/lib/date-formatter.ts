export function formatStoredDate(date: string | Date): string {
  try {
    const d = typeof date === "string" ? new Date(date) : date;

    if (isNaN(d.getTime())) return String(date);

    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {

    return String(date);
  }
}
