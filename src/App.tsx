import { useCallback, useEffect, useState } from "react";
import { OfflineIndicator } from "./components/PWAInstallButton.tsx";
import { AppSection, SiteNav } from "./components/SiteNav.tsx";
import { SupportChatWidget } from "./components/SupportChatWidget.tsx";
import { ThemeProvider } from "./context/ThemeContext.tsx";
import { AdminPage } from "./pages/AdminPage.tsx";
import { LandingPage } from "./pages/LandingPage.tsx";
import { ParentPage } from "./pages/ParentPage.tsx";
import { StudentPage } from "./pages/StudentPage.tsx";
import { apiGet } from "./utils/api.ts";

const ADMIN_NAV_FLAG = "rb_admin_session";

const PATH_TO_SECTION: Record<string, AppSection> = {
  "/": "home",
  "/home": "home",
  "/home.html": "home",
  "/student": "student",
  "/student.html": "student",
  "/index.html": "student",
  "/parent": "parent",
  "/parent.html": "parent",
  "/admin": "admin",
  "/admin.html": "admin",
};

const SECTION_TO_PATH: Record<AppSection, string> = {
  home: "/",
  student: "/student.html",
  parent: "/parent.html",
  admin: "/admin.html",
};

const SECTION_TITLES: Record<AppSection, string> = {
  home: "Restart Baccalureate — نظّم مذاكرتك",
  student: "Restart Baccalureate — واجهة الطلاب",
  parent: "Restart Baccalureate — لوحة متابعة ولي الأمر",
  admin: "Restart Baccalureate — لوحة التحكم والإدارة",
};

function resolveSectionFromLocation(): AppSection {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return PATH_TO_SECTION[path.toLowerCase()] || "home";
}

function readAdminNavFlag(): boolean {
  try {
    return (
      window.localStorage.getItem(ADMIN_NAV_FLAG) === "1" ||
      window.sessionStorage.getItem(ADMIN_NAV_FLAG) === "1"
    );
  } catch {
    return false;
  }
}

function AppShell() {
  const [section, setSection] = useState<AppSection>(() => resolveSectionFromLocation());
  const [isAdminAuthed, setIsAdminAuthed] = useState<boolean>(() => readAdminNavFlag());

  const handleAdminSessionChange = useCallback((authed: boolean) => {
    setIsAdminAuthed(authed);
    try {
      if (authed) {
        window.sessionStorage.setItem(ADMIN_NAV_FLAG, "1");
        window.localStorage.setItem(ADMIN_NAV_FLAG, "1");
      } else {
        window.sessionStorage.removeItem(ADMIN_NAV_FLAG);
        window.localStorage.removeItem(ADMIN_NAV_FLAG);
      }
    } catch {
      // ignore storage restriction
    }
  }, []);

  const navigate = useCallback((next: AppSection) => {
    setSection(next);
    const targetPath = SECTION_TO_PATH[next];
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ section: next }, "", targetPath);
    }
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, []);

  useEffect(() => {
    if (section === "admin" && !isAdminAuthed) {
      document.title = "Restart Baccalureate";
      return;
    }
    document.title = SECTION_TITLES[section];
  }, [section, isAdminAuthed]);

  useEffect(() => {
    let active = true;
    const hadFlag = readAdminNavFlag();
    if (!hadFlag && section !== "admin") return;
    apiGet<{ role?: string }>("/api/admin/session")
      .then((res) => {
        if (!active) return;
        const ok = Boolean(res.ok && (res.role === "system" || res.role === "team"));
        handleAdminSessionChange(ok);
      })
      .catch(() => {
        // Keep current nav state on transient network failure; clear only on explicit 401/logout
      });
    return () => {
      active = false;
    };
  }, [handleAdminSessionChange, section]);

  useEffect(() => {
    const onPopState = () => {
      setSection(resolveSectionFromLocation());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return (
    <>
      <div className="sky" aria-hidden="true" />
      {section === "home" && <LandingPage onNavigate={navigate} />}
      {section === "student" && <StudentPage onNavigate={navigate} />}
      {section === "parent" && <ParentPage onNavigate={navigate} />}
      {section === "admin" && (
        <AdminPage
          onAdminSessionChange={handleAdminSessionChange}
          onBackHome={() => navigate("home")}
        />
      )}
      <OfflineIndicator />
      {section !== "admin" && (
        <SupportChatWidget defaultRole={section === "parent" ? "parent" : "student"} />
      )}
      <SiteNav current={section} showAdmin={isAdminAuthed} onNavigate={navigate} />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}
