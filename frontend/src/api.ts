export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Fetches a CSRF token for a session-authenticated request, or throws `failureMessage`. */
export async function getCsrfToken(failureMessage: string): Promise<string> {
  const response = await fetch("/api/auth/csrf", { credentials: "same-origin" });
  const data = await readJson(response);
  if (!response.ok || !isRecord(data) || typeof data.csrfToken !== "string") {
    throw new Error(failureMessage);
  }
  return data.csrfToken;
}

/** Joins field errors shaped like `{ errors: { field: [{ message }] } }` into one message. */
export function fieldErrorMessage(data: unknown, fallback: string, withFieldNames = false): string {
  if (!isRecord(data)) return fallback;
  if (typeof data.error === "string") return data.error;
  if (!isRecord(data.errors)) return fallback;

  const messages = Object.entries(data.errors).flatMap(([field, errors]) =>
    Array.isArray(errors)
      ? errors.flatMap((error) =>
          isRecord(error) && typeof error.message === "string"
            ? [withFieldNames ? `${field}: ${error.message}` : error.message]
            : [],
        )
      : [],
  );
  return messages.length > 0 ? messages.join(" ") : fallback;
}

export function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function currentUsername(): string | null {
  return document.getElementById("root")?.getAttribute("data-username") || null;
}
