export type NavItem = { href: string; label: string; milestone: string };

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/home", label: "Home", milestone: "M0" },
  { href: "/practice/conversation", label: "Conversation", milestone: "M1" },
  { href: "/practice/review", label: "Review", milestone: "M2" },
  { href: "/practice/think", label: "Think", milestone: "M3" },
  { href: "/practice/pronunciation", label: "Pronunciation", milestone: "M3" },
  { href: "/practice/listening", label: "Listening", milestone: "M3" },
  { href: "/progress", label: "Progress", milestone: "M2" },
  { href: "/settings", label: "Settings", milestone: "M0" },
];

export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
