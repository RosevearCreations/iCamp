"use client";

import { useState } from "react";

import styles from "./login-password-field.module.css";

export function LoginPasswordField() {
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? "Hide password" : "Show password";

  return (
    <div className={styles.field}>
      <label htmlFor="login-password">Password</label>
      <div className={styles.row}>
        <input
          id="login-password"
          autoCapitalize="none"
          autoComplete="current-password"
          autoCorrect="off"
          maxLength={128}
          minLength={12}
          name="password"
          required
          spellCheck={false}
          type={visible ? "text" : "password"}
        />
        <button
          aria-controls="login-password"
          aria-label={toggleLabel}
          className={styles.toggle}
          onClick={() => setVisible((value) => !value)}
          title={toggleLabel}
          type="button"
        >
          <svg
            aria-hidden="true"
            fill="none"
            focusable="false"
            height="24"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
            width="24"
          >
            {visible ? (
              <>
                <path d="m3 3 18 18" />
                <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                <path d="M6.5 6.5C3.6 8.3 2 12 2 12s3.6 7 10 7c1.9 0 3.5-.6 4.9-1.5M10 5.2a11 11 0 0 1 2-.2c6.4 0 10 7 10 7s-.7 1.4-2 2.9" />
              </>
            ) : (
              <>
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </>
            )}
          </svg>
        </button>
      </div>
    </div>
  );
}
