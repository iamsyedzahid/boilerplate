"use client";

import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { uploadAvatarAction, type ActionState } from "./actions";

const initial: ActionState = { error: null };

export function AvatarForm({ avatarKey }: { avatarKey: string | null }) {
  const [state, upload, pending] = useActionState(uploadAvatarAction, initial);
  return (
    <form action={upload}>
      {/* next/image would re-fetch through its optimizer without the session cookie; the file is already 512px WebP. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {avatarKey ? <img className="avatar" src={`/api/avatars/${avatarKey}`} alt="Your profile picture" /> : <p>No profile picture yet.</p>}
      <label>
        PNG, JPEG or WebP, up to 2 MB
        {/* accept only narrows the file picker; the server checks the bytes. */}
        <input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" required />
      </label>
      <FormError message={state.error} returnTo="/account" />
      <button type="submit" disabled={pending}>
        {pending ? "Uploading" : "Upload picture"}
      </button>
    </form>
  );
}
