import Link from "next/link";
import { adminListQuery, listUsers } from "@/server/admin";
import { requireAdmin } from "@/server/guards";
import { UserActions } from "./user-actions";

export const metadata = { title: "Users" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminUsersPage({ searchParams }: Props) {
  // Layouts and pages render in parallel, so the page checks access itself too.
  const admin = await requireAdmin();
  const { q, cursor } = adminListQuery.parse(await searchParams);
  const page = await listUsers({ search: q, cursor });
  const nextParams = new URLSearchParams({ ...(q ? { q } : {}), ...(page.nextCursor ? { cursor: page.nextCursor } : {}) });

  return (
    <section>
      <h1>Users</h1>
      <form role="search" className="search">
        <label htmlFor="q">Search by name or email</label>
        <input id="q" name="q" type="search" defaultValue={q} />
        <button type="submit">Search</button>
      </form>
      {page.items.length === 0 ? (
        <p>{q ? "No users match that search." : "No users yet."}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Role</th>
              <th scope="col">Status</th>
              <th scope="col">Joined</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((user) => (
              <tr key={user.id}>
                <td>{user.name}</td>
                <td>{user.email}</td>
                <td>{user.role}</td>
                <td>{user.suspended ? "Suspended" : user.emailVerified ? "Active" : "Unverified"}</td>
                <td>{user.createdAt.toISOString().slice(0, 10)}</td>
                <td>{user.id === admin.id ? "You" : <UserActions userId={user.id} role={user.role} suspended={user.suspended} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <nav aria-label="Pagination" className="pager">
        {cursor ? <Link href={q ? `/admin/users?${new URLSearchParams({ q })}` : "/admin/users"}>First page</Link> : null}
        {page.nextCursor ? <Link href={`/admin/users?${nextParams}`}>Next page</Link> : null}
      </nav>
    </section>
  );
}
