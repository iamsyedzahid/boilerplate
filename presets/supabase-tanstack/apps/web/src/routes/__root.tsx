import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Starter" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: Document,
  component: Shell,
  notFoundComponent: () => <p className="text-muted">Page not found.</p>,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function Shell() {
  const link = "rounded-md px-3 py-2 text-sm hover:bg-surface [&.active]:text-primary";
  return (
    <div className="mx-auto grid min-h-screen max-w-3xl content-start gap-8 px-4 py-6">
      <nav aria-label="Main" className="flex gap-1">
        <Link to="/" className={link} activeOptions={{ exact: true }}>
          Home
        </Link>
        <Link to="/account" className={link}>
          Account
        </Link>
        <Link to="/admin" className={link}>
          Admin
        </Link>
      </nav>
      <main className="grid gap-6">
        <Outlet />
      </main>
    </div>
  );
}
