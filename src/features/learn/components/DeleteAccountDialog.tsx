import React, { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { functions } from "../../../../services/firebase";
import { mbtn } from "../../../marketing/ui";
import { Notice, Spinner } from "../../shared/ui";
import { Dialog } from "../../shared/Dialog";
import { TextField } from "../../join/ui";
import { useStudent } from "../StudentDataContext";

/** "Delete my account": the student types DELETE, then it's gone for good. */
export const DeleteAccountDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const s = useStudent();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmed = typed.trim().toUpperCase() === "DELETE";

  const close = () => {
    if (busy) return;
    setTyped("");
    setError("");
    onClose();
  };

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true);
    setError("");
    try {
      await httpsCallable(functions, "deleteMyAccount")({ confirm: "DELETE" });
      s.logout();
    } catch (err: any) {
      const text = String(err?.message || "");
      setError(text && !/^internal$/i.test(text) ? text : "We couldn't delete your account. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={close} title="Delete your account?" description="This can't be undone.">
      <form onSubmit={remove} noValidate className="space-y-4">
        <ul className="list-disc space-y-1.5 pl-5 text-sm font-medium text-slate-600 dark:text-slate-300">
          <li>Your profile, watch progress, badges, chat and screenshots are deleted.</li>
          {s.isEnrolled ? <li>You lose the weeks you've paid for. If you want a refund, ask Gideon first.</li> : null}
          <li>We keep your payment records for accounting.</li>
        </ul>
        <TextField label="Type DELETE to confirm" autoComplete="off" autoCapitalize="characters" value={typed} onChange={(e) => setTyped(e.target.value)} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <button type="submit" disabled={!confirmed || busy} className={mbtn({ kind: "danger", full: true })}>
            {busy ? <Spinner /> : null} Delete my account
          </button>
          <button type="button" onClick={close} disabled={busy} className={mbtn({ kind: "secondary", full: true })}>
            Keep my account
          </button>
        </div>
      </form>
    </Dialog>
  );
};
