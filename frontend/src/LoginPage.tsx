import { useState, type FormEvent } from "react";
import Layout from "./Layout";
import { errorText, fieldErrorMessage, getCsrfToken, readJson } from "./api";

const FAILED = "Could not log in. Please try again.";

function LoginPage() {
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const csrfToken = await getCsrfToken("Could not start login. Please try again.");
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken },
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error(fieldErrorMessage(await readJson(response), FAILED));
      window.location.assign("/");
    } catch (requestError) {
      setError(errorText(requestError, FAILED));
      setLoading(false);
    }
  }

  return (
    <Layout active="login">
      <section className="container auth" aria-labelledby="login-title">
        <form className="card auth-card" onSubmit={submitLogin}>
          <h1 id="login-title" className="auth-title">Log in</h1>
          <p className="card-description">Welcome back.</p>

          <label className="field">
            <span className="field-label">Username</span>
            <input
              type="text"
              name="username"
              autoComplete="username"
              required
              maxLength={150}
              value={form.username}
              onChange={(event) => updateField("username", event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={form.password}
              onChange={(event) => updateField("password", event.target.value)}
            />
          </label>

          {error && <p className="alert alert-error" role="alert">{error}</p>}

          <button className="button button-primary button-block" type="submit" disabled={loading}>
            {loading ? "Logging in…" : "Log in"}
          </button>

          <p className="auth-switch">Don’t have an account? <a href="/signup/">Sign up</a></p>
        </form>
      </section>
    </Layout>
  );
}

export default LoginPage;
