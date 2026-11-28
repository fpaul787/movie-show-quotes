import { useState, type ReactNode } from "react";
import { currentUsername, errorText, getCsrfToken } from "./api";

type ActivePage = "login" | "signup" | null;

function SiteHeader({ active }: { active: ActivePage }) {
  const [username] = useState(currentUsername);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const csrfToken = await getCsrfToken("Could not start logout. Please try again.");
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRFToken": csrfToken },
      });
      if (!response.ok) throw new Error("Could not log out. Please try again.");
      window.location.assign("/");
    } catch (error) {
      setLogoutError(errorText(error, "Could not log out. Please try again."));
      setLoggingOut(false);
    }
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">”</span>
          Movie &amp; Show Quotes
        </a>
        <nav className="header-nav" aria-label="Main navigation">
          {username ? (
            <>
              <a className="nav-user" href="/profile/" title={username}>Hi {username}</a>
              <button className="nav-link" type="button" onClick={logout} disabled={loggingOut}>
                {loggingOut ? "Logging out…" : "Log out"}
              </button>
            </>
          ) : (
            <>
              <a
                className={`nav-link${active === "login" ? " is-active" : ""}`}
                href="/login/"
                aria-current={active === "login" ? "page" : undefined}
              >
                Log in
              </a>
              <a
                className={`nav-link${active === "signup" ? " is-active" : ""}`}
                href="/signup/"
                aria-current={active === "signup" ? "page" : undefined}
              >
                Sign up
              </a>
            </>
          )}
        </nav>
      </div>
      {logoutError && (
        <p className="container alert alert-error header-alert" role="alert">{logoutError}</p>
      )}
    </header>
  );
}

function Layout({ active = null, children }: { active?: ActivePage; children: ReactNode }) {
  return (
    <div className="page">
      <SiteHeader active={active} />
      <main className="page-main">{children}</main>
      <footer className="site-footer">
        <div className="container">Movie &amp; Show Quotes</div>
      </footer>
    </div>
  );
}

export default Layout;
