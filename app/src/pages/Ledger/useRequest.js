import { useCallback } from "react";

const API = `${import.meta.env.VITE_API_URL || "https://api.charliedahle.me"}/api/budget`;

// request(path, method, body) → the answer as JSON. Throws a message fit to show.
export function useRequest(token, onSignOut) {
  return useCallback(
    async (path, method = "GET", body) => {
      const res = await fetch(`${API}${path}`, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401 || res.status === 403) {
        onSignOut();
        throw new Error("Your session ended. Sign in again.");
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "That didn't save. Try again.");
      return json;
    },
    [token, onSignOut],
  );
}
