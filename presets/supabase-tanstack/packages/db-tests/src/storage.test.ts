import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, createUser, deleteUser, sql, type TestUser } from "./helpers";

const BUCKET = "avatars";
const WEBP = new Uint8Array([
  ...new TextEncoder().encode("RIFF"),
  0x1a,
  0,
  0,
  0,
  ...new TextEncoder().encode("WEBPVP8 "),
]);

let alice: TestUser;
let bob: TestUser;
let alicePath: string;

beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser(), createUser()]);
  // The server writes with the secret key after checking and re-encoding the bytes.
  alicePath = `${alice.id}/${randomUUID()}.webp`;
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(alicePath, WEBP, { contentType: "image/webp" });
  if (error) throw error;
});

afterAll(async () => {
  await admin.storage.from(BUCKET).remove([alicePath]);
  await Promise.all([alice, bob].map(deleteUser));
});

describe("avatars bucket", () => {
  it("is private, WebP only and size limited", async () => {
    const [bucket] = await sql`
      select public, file_size_limit, allowed_mime_types from storage.buckets where id = ${BUCKET}`;
    expect(bucket).toMatchObject({
      public: false,
      file_size_limit: "524288",
      allowed_mime_types: ["image/webp"],
    });
  });

  it("lets the owner sign a read of their own photo", async () => {
    const signed = await alice.client.storage.from(BUCKET).createSignedUrl(alicePath, 60);
    expect(signed.error).toBeNull();
  });

  it("hides one person's photo from another", async () => {
    const signed = await bob.client.storage.from(BUCKET).createSignedUrl(alicePath, 60);
    expect(signed.error).not.toBeNull();
    const download = await bob.client.storage.from(BUCKET).download(alicePath);
    expect(download.error).not.toBeNull();
    const listed = await bob.client.storage.from(BUCKET).list(alice.id);
    expect(listed.data ?? []).toEqual([]);
  });

  it("has no public URL that works", async () => {
    const { data } = admin.storage.from(BUCKET).getPublicUrl(alicePath);
    expect((await fetch(data.publicUrl)).ok).toBe(false);
  });

  it("refuses every write made with a person's token, even into their own folder", async () => {
    const own = await alice.client.storage
      .from(BUCKET)
      .upload(`${alice.id}/${randomUUID()}.webp`, WEBP, { contentType: "image/webp" });
    expect(own.error).not.toBeNull();
    const overwrite = await bob.client.storage
      .from(BUCKET)
      .upload(alicePath, WEBP, { contentType: "image/webp", upsert: true });
    expect(overwrite.error).not.toBeNull();
    const removed = await bob.client.storage.from(BUCKET).remove([alicePath]);
    expect(removed.data ?? []).toEqual([]);
    const [still] =
      await sql`select 1 as ok from storage.objects where bucket_id = ${BUCKET} and name = ${alicePath}`;
    expect(still?.["ok"]).toBe(1);
  });

  it("refuses an SVG with script, even from the server key", async () => {
    const svg = new TextEncoder().encode(
      `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
    );
    const result = await admin.storage
      .from(BUCKET)
      .upload(`${alice.id}/${randomUUID()}.svg`, svg, { contentType: "image/svg+xml" });
    expect(result.error).not.toBeNull();
  });

  it("refuses HTML declared as HTML", async () => {
    const result = await admin.storage
      .from(BUCKET)
      .upload(
        `${alice.id}/${randomUUID()}.png.html`,
        new TextEncoder().encode("<script>1</script>"),
        {
          contentType: "text/html",
        },
      );
    expect(result.error).not.toBeNull();
  });

  it("refuses an oversized file", async () => {
    const big = new Uint8Array(524_289);
    big.set(WEBP);
    const result = await admin.storage
      .from(BUCKET)
      .upload(`${alice.id}/${randomUUID()}.webp`, big, { contentType: "image/webp" });
    expect(result.error).not.toBeNull();
  });
});

describe("profiles.avatar_path", () => {
  it("accepts only <owner id>/<uuid>.webp", async () => {
    await expect(
      sql`update public.profiles set avatar_path = ${`${bob.id}/${randomUUID()}.webp`} where id = ${alice.id}`,
    ).rejects.toThrow(/check constraint/);
    await expect(
      sql`update public.profiles set avatar_path = ${`${alice.id}/photo.png.exe`} where id = ${alice.id}`,
    ).rejects.toThrow(/check constraint/);
    await sql`update public.profiles set avatar_path = ${alicePath} where id = ${alice.id}`;
  });

  it("cannot be set through the API", async () => {
    const result = await alice.client
      .from("profiles")
      .update({ avatar_path: alicePath })
      .eq("id", alice.id);
    expect(result.error?.code).toBe("42501");
  });
});
