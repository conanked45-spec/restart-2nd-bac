import React from "react";
import { GraduationCap, Home, ShieldCheck, Users } from "lucide-react";

export type AppSection = "home" | "student" | "parent" | "admin";

interface SiteNavProps {
  current: AppSection;
  showAdmin?: boolean;
  onNavigate: (section: AppSection) => void;
}

interface NavLinkItem {
  key: AppSection;
  href: string;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const PUBLIC_LINKS: NavLinkItem[] = [
  { key: "home", href: "/home.html", label: "الرئيسية", Icon: Home },
  { key: "student", href: "/student.html", label: "واجهة الطلاب", Icon: GraduationCap },
  { key: "parent", href: "/parent.html", label: "لوحة ولي الأمر", Icon: Users },
];

const ADMIN_LINK: NavLinkItem = {
  key: "admin",
  href: "/admin.html",
  label: "لوحة التحكم",
  Icon: ShieldCheck,
};

export const SiteNav: React.FC<SiteNavProps> = ({ current, showAdmin = false, onNavigate }) => {
  const links = showAdmin ? [...PUBLIC_LINKS, ADMIN_LINK] : PUBLIC_LINKS;
  return (
    <nav id="site-bottom-nav" className="site-bottom-nav" aria-label="التنقل بين صفحات المنصة">
      <div
        className={`site-bottom-nav__inner ${
          showAdmin ? "site-bottom-nav__inner--4" : "site-bottom-nav__inner--3"
        }`}
      >
        {links.map((link) => {
          const active = link.key === current;
          const IconComponent = link.Icon;
          return (
            <a
              key={link.key}
              href={link.href}
              className="site-bottom-nav__link min-w-0 overflow-hidden"
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(link.key);
              }}
            >
              <span className="site-bottom-nav__icon" aria-hidden="true">
                <IconComponent className="w-[18px] h-[18px]" strokeWidth={2.2} />
              </span>
              <span className="whitespace-nowrap truncate max-w-full">{link.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
};
