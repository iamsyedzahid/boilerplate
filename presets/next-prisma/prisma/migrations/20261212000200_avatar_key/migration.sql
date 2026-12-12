-- Server-generated key of the stored avatar file; never a user-supplied name.
ALTER TABLE "users" ADD COLUMN "avatar_key" TEXT;
