import { useState, type FormEvent } from "react";
import Layout from "./Layout";
import { errorText, fieldErrorMessage, getCsrfToken, readJson } from "./api";

const FAILED = "Could not create your account. Please try again.";

type SignupPayload = {
  username: string;
  email: string;
  password1: string;
  password2: string;
};

function SignupPage() {
  const [form, setForm] = useState<SignupPayload>({
    username: "",
    email: "",
    password1: "",
    password2: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function updateField(field: keyof SignupPayload, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submitSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const csrfToken = await getCsrfToken("Could not start signup. Please try again.");
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken },
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error(fieldErrorMessage(await readJson(response), FAILED));
      window.location.assign("/login/");
    } catch (requestError) {
      setError(errorText(requestError, FAILED));
      setLoading(false);
    }
  }

  return (
    <Layout active="signup">
      <section className="container auth" aria-labelledby="signup-title">
        <form className="card auth-card" onSubmit={submitSignup}>
          <h1 id="signup-title" className="auth-title">Sign up</h1>
          <p className="card-description">Create your account.</p>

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
            <span className="field-label">Email <span className="field-optional">(optional)</span></span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              value={form.email}
              onChange={(event) => updateField("email", event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              type="password"
              name="password1"
              autoComplete="new-password"
              required
              value={form.password1}
              onChange={(event) => updateField("password1", event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Confirm password</span>
            <input
              type="password"
              name="password2"
              autoComplete="new-password"
              required
              value={form.password2}
              onChange={(event) => updateField("password2", event.target.value)}
            />
          </label>

          {error && <p className="alert alert-error" role="alert">{error}</p>}

          <button className="button button-primary button-block" type="submit" disabled={loading}>
            {loading ? "Creating account…" : "Create account"}
          </button>

          <p className="auth-switch">Already have an account? <a href="/login/">Log in</a></p>
        </form>
      </section>
    </Layout>
  );
}

export default SignupPage;
