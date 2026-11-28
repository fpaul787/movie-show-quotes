import { useEffect, useState, type FormEvent } from "react";
import Layout from "./Layout";
import { errorText, fieldErrorMessage, getCsrfToken, isRecord, readJson } from "./api";

type Profile = {
  username: string;
  email: string | null;
};

type Editing = "email" | "password" | null;

const SAVE_FAILED = "Could not save. Please try again.";
const PASSWORD_FAILED = "Could not change password. Please try again.";

function parseProfile(data: unknown): Profile {
  if (
    !isRecord(data) ||
    typeof data.username !== "string" ||
    !(data.email === null || typeof data.email === "string")
  ) {
    throw new Error("Could not load your profile. Please try again.");
  }
  return { username: data.username, email: data.email };
}

function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  const [emailInput, setEmailInput] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const response = await fetch("/api/auth/profile", { credentials: "same-origin" });
        if (response.status === 401) {
          window.location.replace("/login/");
          return;
        }
        if (!response.ok) throw new Error();
        setProfile(parseProfile(await response.json()));
      } catch {
        setLoadError("Could not load your profile. Please try again.");
      }
    }
    void load();
  }, []);

  function startEditing(which: Exclude<Editing, null>) {
    setFormError("");
    setSuccess("");
    setEmailInput(profile?.email ?? "");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setEditing(which);
  }

  async function send(method: string, url: string, body: unknown, failure: string) {
    const csrfToken = await getCsrfToken(failure);
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken },
      body: JSON.stringify(body),
    });
    if (response.status === 401) {
      window.location.replace("/login/");
      return null;
    }
    const data = await readJson(response);
    if (!response.ok) throw new Error(fieldErrorMessage(data, failure));
    return data;
  }

  async function saveEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const data = await send("PATCH", "/api/auth/profile", { email: emailInput.trim() }, SAVE_FAILED);
      if (data === null) return;
      setProfile(parseProfile(data));
      setEditing(null);
      setSuccess("Your email has been updated.");
    } catch (error) {
      setFormError(errorText(error, SAVE_FAILED));
    } finally {
      setSaving(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (newPassword !== confirmPassword) {
      setFormError("New passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const data = await send(
        "POST",
        "/api/auth/password",
        { current_password: currentPassword, new_password: newPassword },
        PASSWORD_FAILED,
      );
      if (data === null) return;
      setEditing(null);
      setSuccess("Your password has been changed.");
    } catch (error) {
      setFormError(errorText(error, PASSWORD_FAILED));
    } finally {
      setSaving(false);
    }
  }

  const cancelButton = (
    <button className="button button-secondary" type="button" onClick={() => setEditing(null)} disabled={saving}>
      Cancel
    </button>
  );

  return (
    <Layout>
      <section className="container account" aria-labelledby="profile-title">
        <p className="eyebrow">Account</p>
        <h1 id="profile-title" className="page-title">Profile</h1>
        <p className="page-description">Your account details.</p>

        {loadError && <p className="alert alert-error" role="alert">{loadError}</p>}
        {!profile && !loadError && <p className="muted">Loading your profile…</p>}

        {profile && (
          <div className="card">
            {success && <p className="alert alert-success" role="status">{success}</p>}

            <div className="detail-row">
              <div>
                <p className="detail-label">Username</p>
                <p className="detail-value">{profile.username}</p>
              </div>
            </div>

            <div className="detail-row">
              <div>
                <p className="detail-label">Email</p>
                <p className="detail-value">{profile.email ?? "Not added"}</p>
              </div>
              {editing !== "email" && (
                <button className="button button-secondary" type="button" onClick={() => startEditing("email")}>
                  Edit email
                </button>
              )}
            </div>
            {editing === "email" && (
              <form className="inline-form" onSubmit={saveEmail}>
                <label className="field">
                  <span className="field-label">Email <span className="field-optional">(leave blank to remove)</span></span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    maxLength={254}
                    placeholder="name@example.com"
                    value={emailInput}
                    onChange={(event) => setEmailInput(event.target.value)}
                    autoFocus
                  />
                </label>
                {formError && <p className="alert alert-error" role="alert">{formError}</p>}
                <div className="button-row">
                  <button className="button button-primary" type="submit" disabled={saving}>
                    {saving ? "Saving…" : "Save"}
                  </button>
                  {cancelButton}
                </div>
              </form>
            )}

            <div className="detail-row">
              <div>
                <p className="detail-label">Password</p>
                <p className="detail-value" aria-label="Password hidden">••••••••</p>
              </div>
              {editing !== "password" && (
                <button className="button button-secondary" type="button" onClick={() => startEditing("password")}>
                  Change password
                </button>
              )}
            </div>
            {editing === "password" && (
              <form className="inline-form" onSubmit={savePassword}>
                <label className="field">
                  <span className="field-label">Current password</span>
                  <input
                    type="password"
                    name="current_password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    autoFocus
                  />
                </label>
                <label className="field">
                  <span className="field-label">New password</span>
                  <input
                    type="password"
                    name="new_password"
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Confirm new password</span>
                  <input
                    type="password"
                    name="confirm_password"
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </label>
                {formError && <p className="alert alert-error" role="alert">{formError}</p>}
                <div className="button-row">
                  <button className="button button-primary" type="submit" disabled={saving}>
                    {saving ? "Saving…" : "Save password"}
                  </button>
                  {cancelButton}
                </div>
              </form>
            )}

            <div className="card-actions">
              <a className="button button-primary" href="/profile/api-keys/">
                API Keys <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        )}
      </section>
    </Layout>
  );
}

export default ProfilePage;
