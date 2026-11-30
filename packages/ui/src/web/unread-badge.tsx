import { t, useLocale } from "@domos/ui/use-locale";
export function UnreadBadge({ count }: { count: number }) {
  useLocale();
  if (count <= 0) return null;
  return (
    <span
      className="unread-badge"
      aria-label={t("{0} 条未读", [count])}
      role="status"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
