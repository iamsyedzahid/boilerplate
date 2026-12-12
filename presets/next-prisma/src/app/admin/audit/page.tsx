import Link from "next/link";
import { adminListQuery, listAuditLogs } from "@/server/admin";
import { requireAdmin } from "@/server/guards";

export const metadata = { title: "Audit log" };

const actionLabels = {
  role_changed: "Role changed",
  user_suspended: "User suspended",
  user_reinstated: "User reinstated",
} as const;

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AuditPage({ searchParams }: Props) {
  await requireAdmin();
  const { cursor } = adminListQuery.parse(await searchParams);
  const page = await listAuditLogs({ cursor });

  return (
    <section>
      <h1>Audit log</h1>
      {page.items.length === 0 ? (
        <p>No admin actions recorded yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">When (UTC)</th>
              <th scope="col">Action</th>
              <th scope="col">By</th>
              <th scope="col">Target</th>
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((entry) => (
              <tr key={entry.id}>
                <td>{entry.createdAt.toISOString().replace("T", " ").slice(0, 19)}</td>
                <td>{actionLabels[entry.action]}</td>
                <td>{entry.actor?.email ?? "Deleted user"}</td>
                <td>{entry.target?.email ?? "Deleted user"}</td>
                <td>
                  <code>{JSON.stringify(entry.details)}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <nav aria-label="Pagination" className="pager">
        {cursor ? <Link href="/admin/audit">First page</Link> : null}
        {page.nextCursor ? <Link href={`/admin/audit?${new URLSearchParams({ cursor: page.nextCursor })}`}>Next page</Link> : null}
      </nav>
    </section>
  );
}
