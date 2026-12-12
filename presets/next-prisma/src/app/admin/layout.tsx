import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdmin } from "@/server/guards";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="admin">
      <nav aria-label="Admin" className="subnav">
        <Link href="/admin/users">Users</Link>
        <Link href="/admin/audit">Audit log</Link>
      </nav>
      {children}
    </div>
  );
}
