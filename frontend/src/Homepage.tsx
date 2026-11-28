import { useState, type FormEvent } from "react";
import Layout from "./Layout";
import { errorText, isRecord, readJson } from "./api";
import type { Quote } from "./models";

const ENDPOINT = "/api/v1/quotes/random/";

function Homepage() {
  const [apiKey, setApiKey] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const curlExample = [
    "curl -X GET \\",
    `  '${window.location.origin}${ENDPOINT}' \\`,
    "  -H 'X-API-Key: YOUR_API_KEY'",
  ].join("\n");

  async function fetchQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiKey.trim()) {
      setQuote(null);
      setError("Enter an API key to try the endpoint.");
      return;
    }

    setLoading(true);
    setError("");
    setQuote(null);
    try {
      const response = await fetch(ENDPOINT, { headers: { "X-API-Key": apiKey.trim() } });
      const data = await readJson(response);
      if (!response.ok) {
        const message =
          isRecord(data) && isRecord(data.error) && typeof data.error.message === "string"
            ? data.error.message
            : `Request failed (${response.status}).`;
        throw new Error(message);
      }
      setQuote(data as Quote);
    } catch (requestError) {
      setError(errorText(requestError, "Could not reach the quotes API. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(curlExample);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Layout>
      <section className="container hero" aria-labelledby="hero-title">
        <p className="eyebrow">A REST API for memorable lines</p>
        <h1 id="hero-title" className="hero-title">Movie &amp; Show Quotes.</h1>
        <p className="hero-description">Get quotes from movies and TV shows with a simple REST API.</p>
        <div className="button-row">
          <a className="button button-primary" href="#try-it">Try it <span aria-hidden="true">→</span></a>
          <a className="button button-secondary" href="/api/v1/docs/">Docs <span aria-hidden="true">↗</span></a>
        </div>
      </section>

      <section className="container try-grid" id="try-it" aria-label="Try the API">
        <form className="card" onSubmit={fetchQuote} noValidate>
          <h2 className="card-title">Try it</h2>
          <p className="card-description">Send a request and see the response.</p>
          <p className="endpoint"><span className="endpoint-method">GET</span> {ENDPOINT}</p>

          <label className="field">
            <span className="field-label">API key</span>
            <input
              type="password"
              autoComplete="off"
              placeholder="Paste your API key"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              aria-describedby="key-help"
            />
          </label>
          <p className="field-help" id="key-help">
            Use a key from your <a href="/profile/api-keys/">API Keys page</a>. It’s only sent with this
            request and never saved.
          </p>

          <button className="button button-primary" type="submit" disabled={loading}>
            {loading ? "Sending…" : <>Send request <span aria-hidden="true">→</span></>}
          </button>

          <div className="response" aria-live="polite">
            <p className="label">Response</p>
            {loading && <p className="muted">Sending request…</p>}
            {!loading && error && <p className="alert alert-error" role="alert">{error}</p>}
            {!loading && quote && (
              <figure className="quote-card">
                <blockquote>“{quote.text}”</blockquote>
                <figcaption>
                  {quote.character && <strong>{quote.character.name}</strong>}
                  {quote.character && <span aria-hidden="true"> · </span>}
                  <span className="muted">{quote.media.title}</span>
                </figcaption>
                <p className="quote-meta">
                  {quote.media.media_type === "MOVIE" ? "Movie" : "TV Show"} · {quote.media.release_year}
                </p>
                {quote.tags.length > 0 && (
                  <ul className="tag-list" aria-label="Tags">
                    {quote.tags.map((tag) => <li key={tag}>{tag}</li>)}
                  </ul>
                )}
              </figure>
            )}
            {!loading && !error && !quote && <p className="muted">Your response will appear here.</p>}
          </div>
        </form>

        <div className="card">
          <div className="card-head">
            <h2 className="card-title">Quick start</h2>
            <button className="button button-secondary button-small" type="button" onClick={copyExample}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="card-description">Make your first request with curl.</p>
          <pre className="code-block"><code>{curlExample}</code></pre>
          <p className="field-help">Returns a random quote as JSON.</p>
        </div>
      </section>
    </Layout>
  );
}

export default Homepage;
