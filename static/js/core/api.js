
export function apiFetch(url, options = {}) {
  return fetch(url, {
    credentials: "same-origin",
    ...options,
  });
}
