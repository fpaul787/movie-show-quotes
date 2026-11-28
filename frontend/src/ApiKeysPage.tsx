import { useEffect, useState } from "react";
import Layout from "./Layout";
import { errorText, getCsrfToken, isRecord } from "./api";

type UserApiKey = {
  name: string;
  is_active: boolean;
  created_at: string;
  last_used_at: string | null;
  key?: string;
};

const LOAD_FAILED = "Could not load your API key. Please try again.";

function parseApiKey(data: unknown): UserApiKey | null {
  if (!isRecord(data) || !("api_key" in data)) throw new Error(LOAD_FAILED);
  if (data.api_key === null) return null;

  const key = data.api_key;
  if (
    !isRecord(key) ||
    typeof key.name !== "string" ||
    typeof key.is_active !== "boolean" ||
    typeof key.created_at !== "string" ||
    !(key.last_used_at === null || typeof key.last_used_at === "string") ||
    ("key" in key && typeof key.key !== "string")
  ) {
    throw new Error(LOAD_FAILED);
  }

  return {
    name: key.name,
    is_active: key.is_active,
    created_at: key.created_at,
    last_used_at: key.last_used_at,
    ...(typeof key.key === "string" ? { key: key.key } : {}),
  };
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** Sends a key request with a CSRF token. Returns null after redirecting a logged-out user. */
async function keyRequest(method: "POST" | "DELETE", failure: string): Promise<Response | null> {
  const csrfToken = await getCsrfToken(failure);
  const response = await fetch("/api/keys", {
    method,
    credentials: "same-origin",
    headers: { "X-CSRFToken": csrfToken },
  });
  if (response.status === 401) {
    window.location.replace("/login/");
    return null;
  }
  return response;
}

function ApiKeysPage() {
  const [apiKey, setApiKey] = useState<UserApiKey | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const response = await fetch("/api/keys", { credentials: "same-origin" });
        if (response.status === 401) {
          window.location.replace("/login/");
          return;
        }
        if (!response.ok) throw new Error(LOAD_FAILED);
        setApiKey(parseApiKey(await response.json()));
      } catch (requestError) {
        setLoadError(errorText(requestError, LOAD_FAILED));
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  function clearKey() {
    setApiKey(null);
    setSecret(null);
    setRevealed(false);
    setConfirmDelete(false);
    setCopyMessage("");
  }

  async function createKey() {
    const failure = "Could not create your API key. Please try again.";
    setCreating(true);
    setError("");
    setCopyMessage("");
    try {
      const response = await keyRequest("POST", failure);
      if (!response) return;
      if (response.status === 409) throw new Error("An API key already exists for your account.");
      if (!response.ok) throw new Error(failure);

      const created = parseApiKey(await response.json());
      if (!created?.key) throw new Error(failure);
      setApiKey(created);
      setSecret(created.key);
      setRevealed(false);
    } catch (requestError) {
      setError(errorText(requestError, failure));
    } finally {
      setCreating(false);
    }
  }

  async function copyKey() {
    if (!secret) return;
    setError("");
    setCopyMessage("");
    try {
      await navigator.clipboard.writeText(secret);
      setCopyMessage("Copied to clipboard.");
    } catch {
      setError("Could not copy the API key. Reveal it to copy it manually, or allow clipboard access and try again.");
    }
  }

  async function deleteKey() {
    const failure = "Could not delete your API key. Please try again.";
    setDeleting(true);
    setError("");
    try {
      const response = await keyRequest("DELETE", failure);
      if (!response) return;
      if (!response.ok && response.status !== 404) throw new Error(failure);
      clearKey();
    } catch (requestError) {
      setError(errorText(requestError, failure));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Layout>
      <section className="container account" aria-labelledby="api-keys-title">
        <p className="eyebrow">Account</p>
        <h1 id="api-keys-title" className="page-title">API Keys</h1>
        <p className="page-description">Manage your API key.</p>

        {loadError && <p className="alert alert-error" role="alert">{loadError}</p>}
        {loading && <p className="muted">Loading your API key…</p>}

        {!loading && !loadError && !apiKey && (
          <div className="card">
            <h2 className="card-title">No API key yet</h2>
            <p className="card-description">
              Create an API key to use the quotes endpoint. You can have one key at a time.
            </p>
            {error && <p className="alert alert-error" role="alert">{error}</p>}
            <div className="card-actions">
              <button className="button button-primary" type="button" onClick={createKey} disabled={creating}>
                {creating ? "Creating…" : "Create API key"}
              </button>
            </div>
          </div>
        )}

        {apiKey && (
          <div className="card">
            <h2 className="card-title">{secret ? "API key created" : "Your API key"}</h2>

            {secret ? (
              <>
                <p className="alert alert-notice">
                  Copy this key now. The full key won’t be shown again after you leave this page.
                </p>
                <p className="detail-label">Key name</p>
                <p className="detail-value">{apiKey.name}</p>
                <code className="key-value" id="new-api-key" aria-label={revealed ? "API key" : "Hidden API key"}>
                  {revealed ? secret : "••••••••••••••••••••••••••••••••"}
                </code>
                <div className="button-row">
                  <button
                    className="button button-secondary"
                    type="button"
                    aria-expanded={revealed}
                    aria-controls="new-api-key"
                    onClick={() => setRevealed(!revealed)}
                  >
                    {revealed ? "Hide" : "Reveal"}
                  </button>
                  <button className="button button-secondary" type="button" onClick={copyKey}>Copy</button>
                  {copyMessage && <span className="copy-message" role="status">{copyMessage}</span>}
                </div>
              </>
            ) : (
              <>
                <p className="detail-label">Key name</p>
                <p className="detail-value">{apiKey.name}</p>
                <p className="card-description">The full key is only shown when it’s first created.</p>
              </>
            )}

            <dl className="key-details">
              <div>
                <dt className="detail-label">Status</dt>
                <dd className="detail-value">{apiKey.is_active ? "Active" : "Inactive"}</dd>
              </div>
              <div>
                <dt className="detail-label">Created</dt>
                <dd className="detail-value">{formatDate(apiKey.created_at)}</dd>
              </div>
              <div>
                <dt className="detail-label">Last used</dt>
                <dd className="detail-value">{apiKey.last_used_at ? formatDate(apiKey.last_used_at) : "Never"}</dd>
              </div>
            </dl>

            {error && <p className="alert alert-error" role="alert">{error}</p>}

            {confirmDelete ? (
              <div className="confirm-box" role="group" aria-labelledby="confirm-delete-title">
                <p id="confirm-delete-title" className="confirm-title">Are you sure?</p>
                <p className="card-description">
                  Deleting this key revokes it immediately. You can create a new key afterward.
                </p>
                <div className="button-row">
                  <button className="button button-danger" type="button" onClick={deleteKey} disabled={deleting}>
                    {deleting ? "Deleting…" : "Confirm"}
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="card-actions">
                <button
                  className="button button-danger"
                  type="button"
                  onClick={() => {
                    setError("");
                    setConfirmDelete(true);
                  }}
                >
                  Delete key
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </Layout>
  );
}

export default ApiKeysPage;
