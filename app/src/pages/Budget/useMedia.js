import { useCallback, useSyncExternalStore } from "react";

// Matches the narrow layout in phone.css.
export const PHONE = "(max-width: 720px)";
// Anything used by finger, a phone on its side included.
export const TOUCH = "(max-width: 720px), (hover: none)";

export function useMedia(query) {
  const subscribe = useCallback(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
