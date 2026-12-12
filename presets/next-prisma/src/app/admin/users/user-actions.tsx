"use client";

import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { changeRoleAction, setSuspendedAction, type ActionState } from "../actions";

const initial: ActionState = { error: null };

// The key is minted per submission and travels in the request body, so a
// transport-level retry of the same request is recorded only once.
function withIdempotencyKey(run: (form: FormData) => void) {
  return (form: FormData) => {
    form.set("idempotencyKey", crypto.randomUUID());
    run(form);
  };
}

export function UserActions({ userId, role, suspended }: { userId: string; role: string; suspended: boolean }) {
  const [roleState, runRole, rolePending] = useActionState(changeRoleAction, initial);
  const [suspendState, runSuspend, suspendPending] = useActionState(setSuspendedAction, initial);
  const error = roleState.error ?? suspendState.error;

  return (
    <div className="row-actions">
      <form action={withIdempotencyKey(runRole)}>
        <input type="hidden" name="userId" value={userId} />
        <input type="hidden" name="role" value={role === "admin" ? "user" : "admin"} />
        <button type="submit" disabled={rolePending}>
          {role === "admin" ? "Make user" : "Make admin"}
        </button>
      </form>
      <form action={withIdempotencyKey(runSuspend)}>
        <input type="hidden" name="userId" value={userId} />
        <input type="hidden" name="suspended" value={suspended ? "false" : "true"} />
        <button type="submit" disabled={suspendPending} className={suspended ? undefined : "danger"}>
          {suspended ? "Reinstate" : "Suspend"}
        </button>
      </form>
      <FormError message={error} returnTo="/admin/users" />
    </div>
  );
}
