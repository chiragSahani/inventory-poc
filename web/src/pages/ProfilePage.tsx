import { useState, type ReactElement } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useScrollSpy } from "../hooks/useScrollSpy";
import { NOTIFICATIONS_KEY, PROFILE_KEY, SESSIONS_KEY, STORE_KEY, notificationsOptions, profileOptions, servicesOptions, sessionsOptions, storeOptions, type Profile, type StoreSettings } from "../lib/profile";
import { DangerCard } from "../components/profile/DangerCard";
import { LabelDialog, type LabelSource } from "../components/parts/LabelDialog";
import { NotificationsCard } from "../components/profile/NotificationsCard";
import { PasswordCard } from "../components/profile/PasswordCard";
import { PersonalCard } from "../components/profile/PersonalCard";
import { PreferencesCard } from "../components/profile/PreferencesCard";
import { ProfileHeader } from "../components/profile/ProfileHeader";
import { ServicesCard } from "../components/profile/ServicesCard";
import { SessionsCard } from "../components/profile/SessionsCard";
import { SettingsNav, type NavSection } from "../components/profile/SettingsNav";
import { StoreCard } from "../components/profile/StoreCard";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Skeleton } from "../components/ui/Skeleton";

const SECTIONS: NavSection[] = [
  { id: "profile", label: "Profile", icon: "userCircle" },
  { id: "security", label: "Password & security", icon: "lock" },
  { id: "notifications", label: "Notifications", icon: "bell" },
  { id: "preferences", label: "Preferences", icon: "sliders" },
  { id: "services", label: "Connected services", icon: "plug" },
  { id: "sessions", label: "Sessions", icon: "devices" },
];

// Only the owner sees these two.
const ADMIN_SECTIONS: NavSection[] = [
  { id: "store", label: "Store", icon: "store" },
  { id: "danger", label: "Danger zone", icon: "danger" },
];

function LoadingCards(): ReactElement {
  return (
    <div aria-hidden="true" className="grid gap-6">
      <Skeleton className="h-52 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export function ProfilePage(): ReactElement {
  const client = useQueryClient();
  const toast = useToast();
  const wide = useMediaQuery("(min-width: 1024px)");
  const profile = useQuery(profileOptions());
  const notifications = useQuery(notificationsOptions());
  const sessions = useQuery(sessionsOptions());
  const role = profile.data?.role;
  const owner = role === "admin";
  const staff = owner || role === "manager";
  const services = useQuery({ ...servicesOptions(), enabled: staff });
  const store = useQuery({ ...storeOptions(), enabled: owner });
  const [printing, setPrinting] = useState<LabelSource | null>(null);
  const sections = owner ? [...SECTIONS, ...ADMIN_SECTIONS] : SECTIONS;
  const [active, setActive] = useScrollSpy(sections.map((s) => s.id));

  const go = (id: string): void => {
    setActive(id);
    const section = document.getElementById(id);
    // jsdom, which the tests run in, has no scrollIntoView.
    if (typeof section?.scrollIntoView === "function") section.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    section?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    window.history.replaceState(null, "", `#${id}`);
  };

  const me = profile.data;
  const saved = (next: Profile): void => {
    client.setQueryData(PROFILE_KEY, next);
    toast("Profile updated");
  };

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8">
      <header>
        <nav aria-label="Breadcrumb">
          <ol className="m-0 flex list-none gap-1 p-0 t-footnote text-(--text-tertiary)">
            <li>Settings</li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">Profile</li>
          </ol>
        </nav>
        <h1 className="m-0 mt-1 text-[28px] leading-9 font-semibold text-(--text-primary)">Profile</h1>
        <p className="m-0 mt-1 t-callout text-(--text-secondary)">Your details, password, notifications and the services the store is connected to.</p>
      </header>

      <div className={`mt-6 ${wide ? "grid grid-cols-[220px_minmax(0,880px)] gap-8" : "grid grid-cols-[minmax(0,1fr)] gap-4"}`}>
        <SettingsNav sections={sections} active={active} onGo={go} wide={wide} />
        <div className="grid min-w-0 gap-6">
          {profile.isError ? <Alert message={profile.error.message} onRetry={() => void profile.refetch()} /> : null}
          {profile.isPending ? <LoadingCards /> : null}
          {me ? (
            <>
              <ProfileHeader profile={me} onPhotoChanged={() => void client.invalidateQueries({ queryKey: PROFILE_KEY })} />
              <PersonalCard key={`${me.firstName}|${me.lastName}|${me.phone}|${me.jobTitle}`} profile={me} onSaved={saved} />
              <PasswordCard
                profile={me}
                onChanged={() => {
                  toast("Password updated. Other devices were signed out.");
                  void client.invalidateQueries({ queryKey: SESSIONS_KEY });
                }}
              />
              {notifications.data ? <NotificationsCard role={me.role} value={notifications.data} /> : null}
              {notifications.isError ? <Alert message={notifications.error.message} onRetry={() => void client.invalidateQueries({ queryKey: NOTIFICATIONS_KEY })} /> : null}
              <PreferencesCard value={me.preferences} />
              <ServicesCard services={services.data ?? null} canCheck={owner} onTestLabel={() => setPrinting({ kind: "test" })} />
              {sessions.data ? <SessionsCard sessions={sessions.data.items} /> : null}
              {sessions.isError ? <Alert message={sessions.error.message} onRetry={() => void sessions.refetch()} /> : null}
              {owner && store.data ? (
                <StoreCard
                  key={JSON.stringify(store.data)}
                  store={store.data}
                  onSaved={(next: StoreSettings) => {
                    client.setQueryData(STORE_KEY, next);
                    toast("Store details saved");
                  }}
                />
              ) : null}
              {owner ? <DangerCard /> : null}
            </>
          ) : null}
        </div>
      </div>
      <LabelDialog source={printing} onClose={() => setPrinting(null)} />
    </main>
  );
}
