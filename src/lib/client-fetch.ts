export async function deckFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, { credentials: "same-origin", ...init });
  if (res.status !== 401) {
    return res;
  }
  const refreshRes = await fetch("/api/auth/refresh", {
    method: "POST",
    credentials: "same-origin",
  });
  if (!refreshRes.ok) {
    return res;
  }
  return fetch(input, { credentials: "same-origin", ...init });
}
