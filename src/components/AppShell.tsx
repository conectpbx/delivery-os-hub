import { PwaInstall } from "@/components/PwaInstall";
import { VehicleSettings } from "@/components/VehicleSettings";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Route as RouteIcon,
  Wallet,
  Wrench,
  Target,
  FileBarChart,
  ScanLine,
  LogOut,
  Menu,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BrandLoading } from "@/components/BrandLoader";
import { useSystemAccess } from "@/lib/admin";
import { useProfile } from "@/lib/data";
import { moduleIsDisabled, visibleModules } from "@/lib/system-access";

const moduleIcons = {
  dashboard: LayoutDashboard,
  deliveries: RouteIcon,
  finance: Wallet,
  maintenance: Wrench,
  goals: Target,
  scanner: ScanLine,
  reports: FileBarChart,
};

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { session, loading } = useAuth();
  const profile = useProfile(Boolean(session));
  const access = useSystemAccess(Boolean(session));
  const isSuperAdmin = access.data?.role === "super_admin";
  const visibleNav = visibleModules(access.data).map((item) => ({
    ...item,
    icon: moduleIcons[item.module],
  }));
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const moduleDisabled = moduleIsDisabled(pathname, access.data);
  const fallbackRoute = visibleNav[0]?.to ?? (isSuperAdmin ? "/admin" : null);
  const allowedActions = moduleDisabled ? undefined : actions;

  useEffect(() => {
    if (!loading && !session) void navigate({ to: "/auth" });
  }, [loading, session, navigate]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  if (loading || !session || profile.isLoading || access.isPending) {
    return <BrandLoading vehicle={profile.data?.vehicle} />;
  }

  if (!access.data) {
    return (
      <div className="surface-card mx-auto mt-12 max-w-lg p-8 text-center" role="alert">
        <h2 className="text-lg font-semibold">Não foi possível verificar os módulos disponíveis</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Verifique sua conexão e tente novamente.
        </p>
        <Button className="mt-5" onClick={() => void access.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:p-3 focus:text-primary-foreground"
      >
        Ir para o conteúdo
      </a>
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar px-3 py-5 lg:flex">
        <Brand />
        <nav aria-label="Navegação principal" className="mt-6 flex flex-1 flex-col gap-1">
          {visibleNav.map((item) => (
            <NavItem key={item.to} {...item} active={pathname === item.to} />
          ))}
          {isSuperAdmin ? (
            <NavItem
              to="/admin"
              label="Administração"
              icon={ShieldCheck}
              active={pathname === "/admin"}
            />
          ) : null}
        </nav>
        <Button
          variant="ghost"
          className="justify-start gap-2 text-muted-foreground"
          onClick={async () => {
            await supabase.auth.signOut();
            void navigate({ to: "/auth" });
          }}
        >
          <LogOut className="size-4" /> Sair
        </Button>
      </aside>

      <div className="lg:pl-60">
        <header className="no-print sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 lg:hidden"
              onClick={() => setOpen((v) => !v)}
              aria-label="Abrir menu"
              aria-expanded={open}
              aria-controls="app-module-menu"
            >
              <Menu className="size-5" />
            </Button>
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-base font-semibold tracking-tight sm:text-lg">
                {title}
              </h1>
              {subtitle ? (
                <p className="line-clamp-2 text-xs text-muted-foreground" title={subtitle}>
                  {subtitle}
                </p>
              ) : null}
            </div>
            <VehicleSettings profile={profile.data} userId={session.user.id} />
          </div>

          {open ? (
            <nav
              id="app-module-menu"
              aria-label="Todos os módulos"
              className="grid max-h-[70svh] gap-1 overflow-y-auto border-t border-border p-3 lg:hidden"
            >
              {visibleNav.map((item) => (
                <NavItem key={item.to} {...item} active={pathname === item.to} />
              ))}
              {isSuperAdmin ? (
                <NavItem
                  to="/admin"
                  label="Administração"
                  icon={ShieldCheck}
                  active={pathname === "/admin"}
                />
              ) : null}
              <Button
                variant="ghost"
                className="justify-start gap-2 text-muted-foreground"
                onClick={async () => {
                  await supabase.auth.signOut();
                  void navigate({ to: "/auth" });
                }}
              >
                <LogOut className="size-4" /> Sair
              </Button>
            </nav>
          ) : null}
        </header>
        <main
          id="app-main"
          tabIndex={-1}
          className="outline-none mx-auto w-full max-w-6xl px-4 pb-24 pt-5 sm:px-6 lg:pb-10"
        >
          {allowedActions ? (
            <div className="no-print mb-4 min-w-0 [&>*]:max-w-full">{allowedActions}</div>
          ) : null}
          <PwaInstall />
          {moduleDisabled ? (
            <div className="surface-card mx-auto mt-12 max-w-lg p-8 text-center">
              <ShieldCheck className="mx-auto size-10 text-muted-foreground" />
              <h2 className="mt-4 text-lg font-semibold">Módulo temporariamente indisponível</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Este recurso foi desativado pela administração do sistema.
              </p>
              {fallbackRoute ? (
                <Button className="mt-5" onClick={() => void navigate({ to: fallbackRoute })}>
                  {fallbackRoute === "/admin"
                    ? "Ir para Administração"
                    : "Ir para módulo disponível"}
                </Button>
              ) : (
                <p className="mt-5 text-sm text-muted-foreground">
                  Nenhum módulo está disponível no momento.
                </p>
              )}
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      <nav
        aria-label="Atalhos dos módulos"
        className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {visibleNav.slice(0, 5).map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            preload="intent"
            aria-current={pathname === to ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-col items-center gap-1 px-1 py-2 text-[10px] font-medium",
              pathname === to ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" />
            <span className="w-full truncate text-center">{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

function versionIsOlder(current: string, minimum: string) {
  const left = current.split(".").map(Number);
  const right = minimum.split(".").map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if ((left[index] ?? 0) !== (right[index] ?? 0)) return (left[index] ?? 0) < (right[index] ?? 0);
  }
  return false;
}

function NavItem({
  to,
  label,
  icon: Icon,
  active,
}: {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  active: boolean;
}) {
  return (
    <Link
      to={to}
      preload="intent"
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      <Icon className="size-4" />
      {label}
    </Link>
  );
}

export function Brand() {
  return (
    <div className="flex items-center gap-2 px-2">
      <span className="brand-gradient grid size-9 place-items-center rounded-xl text-sm font-bold text-primary-foreground">
        DO
      </span>
      <div className="leading-tight">
        <p className="text-sm font-semibold">Delivery OS</p>
        <p className="text-[11px] text-muted-foreground">Gestão do entregador</p>
      </div>
    </div>
  );
}
