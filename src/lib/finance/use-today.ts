import { useEffect, useState } from "react";
import { format, startOfTomorrow } from "date-fns";

/**
 * Returns the current local Date and automatically updates across calendar day
 * boundaries (midnight timer) as well as when the app regains visibility or focus.
 */
export function useToday(): Date {
  const [today, setToday] = useState<Date>(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const syncIfChanged = () => {
      const now = new Date();
      setToday((prev) => (format(prev, "yyyy-MM-dd") === format(now, "yyyy-MM-dd") ? prev : now));
    };

    const scheduleMidnight = () => {
      if (timer) clearTimeout(timer);
      const now = new Date();
      const msUntilTomorrow = Math.max(100, startOfTomorrow().getTime() - now.getTime() + 50);
      timer = setTimeout(() => {
        setToday(new Date());
        scheduleMidnight();
      }, msUntilTomorrow);
    };

    syncIfChanged();
    scheduleMidnight();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        syncIfChanged();
        scheduleMidnight();
      }
    };
    const onFocus = () => {
      syncIfChanged();
      scheduleMidnight();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  return today;
}
