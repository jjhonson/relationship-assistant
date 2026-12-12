"use client";

import InterfaceIcon from "./InterfaceIcon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { workspaceSection } from "@/lib/workspace-presentation";

const destinations = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/relationships", label: "People", icon: "family" },
  { href: "/moments", label: "You", icon: "user" },
] as const;

export default function WorkspaceNavigation({ personal, onDestination }: { personal: boolean; onDestination: () => void }) {
  const pathname = usePathname();
  const active = workspaceSection(pathname);
  return (
    <header className="ra-rail">
      <Link onNavigate={onDestination} href="/" className="ra-wordmark">Relationship Agent</Link>
      <nav className="ra-navigation" aria-label="Primary navigation">
        {destinations.map(({href,label,icon}) => (
          <Link onNavigate={onDestination} key={href} href={href} className="ra-nav-link"
            aria-current={active === href ? pathname === href ? "page" : "location" : undefined}>
            <InterfaceIcon name={icon} className="size-5" />{label}
          </Link>
        ))}
      </nav>
      <Link href="/settings" onNavigate={onDestination} aria-current={pathname === "/settings" ? "page" : undefined} className="ra-settings-link" aria-label="Settings" title="Settings"><InterfaceIcon name="settings" className="size-5"/></Link>
      <p className="ra-dataset-label">{personal ? "Personal alpha" : "Fictional development"}</p>
    </header>
  );
}
