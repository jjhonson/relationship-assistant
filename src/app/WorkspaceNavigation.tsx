"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { workspaceSection } from "@/lib/workspace-presentation";

const destinations = [
  { href: "/", label: "Home" },
  { href: "/relationships", label: "People" },
  { href: "/moments", label: "Moments" },
] as const;

export default function WorkspaceNavigation({ personal, onDestination }: { personal: boolean; onDestination: () => void }) {
  const pathname = usePathname();
  const active = workspaceSection(pathname);
  return (
    <header className="ra-rail">
      <Link onNavigate={onDestination} href="/" className="ra-wordmark">Relationship Agent</Link>
      <nav className="ra-navigation" aria-label="Primary navigation">
        {destinations.map(({href,label}) => (
          <Link onNavigate={onDestination} key={href} href={href} className="ra-nav-link"
            aria-current={active === href ? pathname === href ? "page" : "location" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <p className="ra-dataset-label">{personal ? "Personal alpha" : "Fictional development"}</p>
    </header>
  );
}
