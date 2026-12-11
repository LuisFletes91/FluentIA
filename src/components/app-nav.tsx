"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavActive, NAV_ITEMS } from "@/lib/navigation";

function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex min-w-max gap-1 px-2 py-2 md:min-w-0 md:flex-col">
      {NAV_ITEMS.map((item) => {
        const active = pathname !== null && isNavActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`block min-h-11 rounded-md px-3 py-2.5 text-sm font-medium ${
                active ? "bg-accent text-accent-contrast" : "hover:bg-surface"
              }`}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

export function AppNav() {
  return (
    <nav aria-label="Main" className="overflow-x-auto">
      {/* The static links prerender; the active highlight streams in. */}
      <Suspense fallback={<NavLinks pathname={null} />}>
        <ActiveNavLinks />
      </Suspense>
    </nav>
  );
}
