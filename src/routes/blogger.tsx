import { createFileRoute, Link, Outlet, redirect, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Newspaper, PlumpTicket, Bot, Settings, CircleDollarSign, type LucideIcon } from "@/components/ui/icons";
import type { QueryClient } from "@tanstack/react-query";
import { HellhoundPlaqueLarge } from "@/components/club/HellhoundPlaque";
import { BloggerMobileTopBar } from "@/components/blogger/BloggerMobileTopBar";
import { BloggerMobileTabBar } from "@/components/blogger/BloggerMobileTabBar";
import { MobileTransition } from "@/components/club/MobileTransition";
import { PullToRefresh } from "@/components/club/PullToRefresh";
import { useEdgeSwipeBack } from "@/hooks/use-edge-swipe-back";
import { useBloggerProfile } from "@/data/blogger-profile";
import { useIsMobile } from "@/hooks/use-mobile";
import { useViewer } from "@/hooks/use-viewer";
import { apiFetch, ApiError } from "@/lib/api";

type MeUser = { id: string; email: string; nick: string; role: "user" | "admin" | "blogger" };

async function fetchMeSafe(): Promise<MeUser | null> {
  try {
    const res = await apiFetch<{ user: MeUser }>("/api/v1/auth/me");
    return res.user;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null;
    // Сетевой сбой/5xx не значит «разлогинен»: не кладём null в общий кеш
    // ["auth","me"], иначе кабинет выкидывает на /login посреди прокрута.
    throw e;
  }
}

export const Route = createFileRoute("/blogger")({
  head: () => ({
    meta: [
      { title: "Кабинет блогера — HELLHOUND" },
      { name: "description", content: "Личный кабинет блогера HELLHOUND." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Жёстко проверяем роль до рендера. useEffect-редирект давал вспышку
  // блогерского UI у обычного юзера, открывшего /blogger вручную.
  beforeLoad: async ({ context, location }) => {
    if (typeof window === "undefined") return; // SSR: cookie нет, доверяем клиенту
    const queryClient = (context as { queryClient?: QueryClient }).queryClient;
    let user: MeUser | null;
    try {
      user = queryClient
        ? await queryClient.ensureQueryData({
            queryKey: ["auth", "me"],
            queryFn: fetchMeSafe,
            staleTime: 60_000,
          })
        : await fetchMeSafe();
    } catch {
      return; // сеть моргнула — пускаем, роль перепроверит layout по /me
    }
    if (!user) {
      throw redirect({ to: "/login", search: { redirect: location.href } as never });
    }
    if (user.role === "admin") {
      throw redirect({ to: "/admin" });
    }
    if (user.role !== "blogger") {
      throw redirect({ to: "/club" });
    }
  },
  component: BloggerLayout,
});

const NAV: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Лента", href: "/blogger", icon: Newspaper },
  { label: "Hell AI", href: "/blogger/hell-ai", icon: Bot },
  { label: "Розыгрыши", href: "/blogger/raffles", icon: PlumpTicket },
  { label: "БАБЛО", href: "/blogger/money", icon: CircleDollarSign },
  { label: "Настройки", href: "/blogger/settings", icon: Settings },
];

function BloggerLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const { pathname } = useLocation();
  const isMobile = useIsMobile();
  const viewer = useViewer();
  const navigate = useNavigate();
  useEdgeSwipeBack(true);

  const goToSettings = () => navigate({ to: "/blogger/settings" });

  // Страховка на случай разлогина или смены роли уже внутри кабинета.
  useEffect(() => {
    if (!viewer.hydrated) return;
    if (!viewer.user) {
      navigate({ to: "/login", replace: true });
      return;
    }
    if (viewer.user.role === "admin") {
      navigate({ to: "/admin", replace: true });
      return;
    }
    if (viewer.user.role !== "blogger") {
      navigate({ to: "/club", replace: true });
    }
  }, [viewer.hydrated, viewer.user, navigate]);

  if (!viewer.hydrated || !viewer.user || viewer.user.role !== "blogger") {
    return <div className="min-h-screen bg-background" />;
  }

  // Иммерсивный чат — прячем верхний бар и таб-бар, чтобы окно чата
  // занимало весь экран без свободного места снизу.
  const isChatRoute = /^\/blogger\/chats\/[^/]+$/.test(pathname);

  // Mobile shell — iOS-app feel: top bar + push/pop transition + bottom tab bar.
  if (isMobile) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        {!isChatRoute && <BloggerMobileTopBar onPlaqueClick={goToSettings} />}
        <main
          className="relative"
          style={{
            paddingBottom: isChatRoute
              ? 0
              : "calc(64px + env(safe-area-inset-bottom) + 8px)",
          }}
        >
          {isChatRoute ? (
            <MobileTransition>
              <Outlet />
            </MobileTransition>
          ) : (
            <PullToRefresh>
              <MobileTransition>
                <Outlet />
              </MobileTransition>
            </PullToRefresh>
          )}
        </main>
        {!isChatRoute && <BloggerMobileTabBar />}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-[0.025]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg, var(--primary) 0, var(--primary) 1px, transparent 0, transparent 22px)",
        }}
      />

      <div className="relative flex min-h-screen">
        <aside
          aria-hidden={sidebarHidden}
          inert={sidebarHidden}
          className={`sticky top-0 hidden h-screen w-80 shrink-0 flex-col overflow-hidden border-r border-white/[0.06] bg-black/40 backdrop-blur-md transition-[margin] duration-300 ease-in-out lg:flex ${
            sidebarHidden ? "-ml-80" : "ml-0"
          }`}
        >
          <SidebarBody pathname={pathname} onHide={() => setSidebarHidden(true)} />
        </aside>

        <MobileDrawer open={menuOpen} onClose={() => setMenuOpen(false)} pathname={pathname} />

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            onMenu={() => {
              setMenuOpen(true);
              setSidebarHidden(false);
            }}
            onPlaqueClick={goToSettings}
            desktopMenuHidden={sidebarHidden}
          />
          <Outlet />
        </div>
      </div>
    </div>
  );
}

function SidebarBody({
  pathname,
  onNavigate,
  onHide,
}: {
  pathname: string;
  onNavigate?: () => void;
  onHide?: () => void;
}) {
  const activeIndex = NAV.findIndex((item) =>
    item.href === "/blogger" ? pathname === "/blogger" : pathname.startsWith(item.href),
  );
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.12]">
        <div className="absolute -right-16 -top-10 h-64 w-64 rounded-full bg-primary/60 blur-[100px]" />
        <div className="absolute -bottom-10 -left-16 h-64 w-64 rounded-full bg-primary/30 blur-[100px]" />
      </div>

      <div className="relative z-10 px-6 pb-3 pt-7">
        {onHide && (
          <button
            type="button"
            onClick={onHide}
            aria-label="Скрыть меню"
            title="Скрыть меню"
            className="absolute right-4 top-5 flex h-9 w-9 items-center justify-center border border-border/60 text-muted-foreground transition-colors hover:border-primary/60 hover:text-primary"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M4 5v14M15 6l-6 6 6 6" />
            </svg>
          </button>
        )}
        <Link to="/" onClick={onNavigate} className="block" aria-label="HELLHOUND home">
          <span
            className="block font-display text-3xl font-black tracking-tight text-foreground"
            style={{ textShadow: "0 0 8px color-mix(in oklab, var(--primary) 25%, transparent)" }}
          >
            HELL<span className=" text-primary">HOUND</span>
          </span>
        </Link>
        <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.3em] text-primary">
          Кабинет блогера
        </div>
      </div>

      <nav className="relative z-10 flex-1 overflow-y-auto px-4 py-4">
        <ul className="flex flex-col gap-3">
          {NAV.map((item, idx) => {
            const isActive = idx === activeIndex;
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  to={item.href}
                  onClick={onNavigate}
                  className="group relative flex h-14 items-center transition-transform duration-300 hover:translate-x-1"
                >
                  <div
                    aria-hidden
                    className={`absolute inset-0 -skew-x-12 transition-all duration-300 ${
                      isActive
                        ? "scale-x-[1.02] bg-primary shadow-[0_10px_24px_-6px_color-mix(in_oklab,var(--primary)_45%,transparent)]"
                        : "border border-white/[0.08] bg-white/[0.02] group-hover:border-primary/60 group-hover:bg-white/[0.05]"
                    }`}
                  />
                  <div className="relative flex w-full items-center px-6">
                    <Icon
                      className={`mr-4 h-5 w-5 transition-colors ${
                        isActive ? "text-black" : "text-muted-foreground group-hover:text-primary"
                      }`}
                      strokeWidth={isActive ? 2.5 : 2}
                    />
                    <span
                      className={`font-display uppercase tracking-tighter transition-colors ${
                        isActive
                          ? "text-lg font-black  text-black"
                          : "text-sm font-bold text-muted-foreground group-hover:text-foreground"
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div
        aria-hidden
        className="h-1 w-full bg-gradient-to-r from-primary via-primary/40 to-transparent opacity-60"
      />
    </>
  );
}

function MobileDrawer({
  open,
  onClose,
  pathname,
}: {
  open: boolean;
  onClose: () => void;
  pathname: string;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      className={`fixed inset-0 z-50 lg:hidden ${open ? "pointer-events-auto" : "pointer-events-none"}`}
    >
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0"
        }`}
      />
      <aside
        className={`absolute left-0 top-0 flex h-full w-80 flex-col overflow-hidden border-r border-white/[0.06] bg-black transition-transform duration-300 ease-out ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <SidebarBody pathname={pathname} onNavigate={onClose} />
      </aside>
    </div>
  );
}

function TopBar({
  onMenu,
  onPlaqueClick,
  desktopMenuHidden,
}: {
  onMenu: () => void;
  onPlaqueClick: () => void;
  desktopMenuHidden: boolean;
}) {
  const profile = useBloggerProfile();
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/80 backdrop-blur-md">
      <div className="flex h-16 items-center gap-3 px-4 md:px-8">
        <button
          type="button"
          onClick={onMenu}
          aria-label="Открыть меню"
          className={`flex h-10 w-10 items-center justify-center border border-white/[0.08] text-muted-foreground transition-colors hover:text-primary ${
            desktopMenuHidden ? "" : "lg:hidden"
          }`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>

        <HellhoundPlaqueLarge
          nick={profile.nick}
          initials={profile.initials}
          avatarUrl={profile.avatarUrl}
          onClick={onPlaqueClick}
        />

        <div className="flex-1" />
      </div>
    </header>
  );
}
