"use client";

// The contact form: the page hands every word in as props (the words the
// chrome writes come from lib/ui-strings.ts by key, never literals here).
// The form posts to the site's own Worker, which stores the message in D1.

import { useState } from "react";
import type { FormEvent } from "react";

export type ContactFormWords = {
  emailLabel: string;
  emailPlaceholder?: string;
  messageLabel: string;
  messagePlaceholder?: string;
  submit: string;
  sending: string;
  ok: string;
  error: string;
};

type Status = "idle" | "sending" | "ok" | "error";

export default function ContactForm({ words }: { words: ContactFormWords }) {
  const [status, setStatus] = useState<Status>("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setStatus("sending");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
          path: window.location.pathname,
        }),
      });
      if (!res.ok) throw new Error(`contact POST failed: ${res.status}`);
      setStatus("ok");
      form.reset();
    } catch {
      setStatus("error");
    }
  }

  const statusText =
    status === "sending"
      ? words.sending
      : status === "ok"
        ? words.ok
        : status === "error"
          ? words.error
          : "";

  return (
    <form data-shipsite-contact onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="contact-email">{words.emailLabel}</label>
        <input
          id="contact-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder={words.emailPlaceholder || undefined}
        />
      </div>
      <div className="field">
        <label htmlFor="contact-message">{words.messageLabel}</label>
        <textarea
          id="contact-message"
          name="message"
          rows={7}
          required
          placeholder={words.messagePlaceholder || undefined}
        />
      </div>
      <div className="ss-action-row">
        <button className="ss-primary" type="submit" disabled={status === "sending"}>
          {status === "sending" ? words.sending : words.submit}
        </button>
      </div>
      <p
        data-shipsite-status
        role="status"
        aria-live="polite"
        className={
          status === "ok"
            ? "contact-status is-ok"
            : status === "error"
              ? "contact-status is-error"
              : "contact-status"
        }
      >
        {statusText}
      </p>
    </form>
  );
}
