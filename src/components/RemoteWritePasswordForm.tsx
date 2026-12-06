"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  clearRemoteWritePassword,
  getRemoteWritePassword,
  saveRemoteWritePassword,
} from "@/lib/api-fetch";

export default function RemoteWritePasswordForm() {
  const [password, setPassword] = useState(getRemoteWritePassword);
  const [status, setStatus] = useState("");

  useEffect(() => {
    setPassword(getRemoteWritePassword());
    const handleAuthError = () =>
      setStatus("Password non valida o non configurata sul server.");
    window.addEventListener("mdp:remote-write-auth-error", handleAuthError);
    return () => window.removeEventListener("mdp:remote-write-auth-error", handleAuthError);
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password.trim()) {
      setStatus("Inserisci la password configurata sul server.");
      return;
    }

    saveRemoteWritePassword(password);
    setStatus("Password salvata per questa sessione del browser.");
  }

  function handleClear() {
    clearRemoteWritePassword();
    setPassword("");
    setStatus("Password rimossa da questa sessione.");
  }

  return (
    <form className="flex flex-wrap items-center gap-1.5 font-sans text-xs" onSubmit={handleSubmit}>
      <label htmlFor="remote-write-password" className="sr-only">
        Password per le modifiche remote
      </label>
      <input
        id="remote-write-password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          setStatus("");
        }}
        placeholder="Password modifiche remote"
        aria-label="Password per le modifiche remote"
        className="w-36 border border-[var(--rule)] bg-transparent rounded px-2 py-1"
      />
      <button type="submit" className="border border-[var(--rule)] rounded px-2 py-1">
        Salva password
      </button>
      {password && (
        <button type="button" onClick={handleClear} className="underline">
          Rimuovi
        </button>
      )}
      {status && (
        <span className="basis-full text-[10px]" role="status">
          {status}
        </span>
      )}
    </form>
  );
}
