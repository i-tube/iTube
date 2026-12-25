import { tr } from "./locale";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronRight,
  Palette,
  PanelsTopLeft,
  CirclePlay,
  ShieldCheck,
  Activity,
  Smartphone,
  LockKeyhole,
  RefreshCw,
  LogIn,
  LogOut,
} from "lucide-react";
import { Sheet } from "./library";
import type { useUpdates } from "./updates";
import { version } from "../package.json";
import "./settings.css";

const sections = {
  appearance: ["Appearance and gestures", Palette, "#8e5ceb"],
  feed: ["Feed and previews", PanelsTopLeft, "#2678e5"],
  playback: ["Playback and data", CirclePlay, "#e52a4c"],
  community: ["SponsorBlock and DeArrow", ShieldCheck, "#16976b"],
  privacy: ["Privacy and storage", LockKeyhole, "#536780"],
  diagnostics: ["Diagnostics", Activity, "#d86d19"],
  links: ["Open links from iPhone", Smartphone, "#2678e5"],
} as const;
type Section = keyof typeof sections;

export function SettingsSheet({
  pages,
  guest,
  logout,
  close,
  updates,
  imports,
}: {
  pages: Record<Section, ReactNode>;
  guest: boolean;
  logout: () => void;
  close: () => void;
  updates: ReturnType<typeof useUpdates>;
  imports: ReactNode;
}) {
  const [page, go] = useState<Section>();
  const body = useRef<HTMLDivElement>(null);
  const last = useRef<{ section: Section; scroll: number } | undefined>(
    undefined,
  );
  useLayoutEffect(() => {
    const dialog = body.current!.closest("dialog")!;
    if (!last.current) return;
    const target = page
      ? dialog.querySelector<HTMLElement>("header strong")
      : dialog.querySelector<HTMLElement>(
          '[data-page="' + last.current.section + '"]',
        );
    target?.focus({ preventScroll: true });
    dialog.scrollTop = page ? 0 : last.current.scroll;
  }, [page]);
  function entry(key: Section) {
    const [label, Icon, color] = sections[key];
    return (
      <button
        key={key}
        data-page={key}
        onClick={() => {
          last.current = {
            section: key,
            scroll: body.current!.closest("dialog")!.scrollTop,
          };
          go(key);
        }}
      >
        <Icon className="settingIcon" style={{ backgroundColor: color }} />
        {tr(label)}
        <ChevronRight aria-hidden="true" className="settingArrow" />
      </button>
    );
  }
  return (
    <Sheet
      title={page ? tr(sections[page][0]) : tr("Settings")}
      close={close}
      back={page ? () => go(undefined) : undefined}
    >
      <div className="preferences" ref={body}>
        {page ? (
          <div key={page} className="settingPage">
            {pages[page]}
          </div>
        ) : (
          <>
            <h3>{tr("Preferences")}</h3>
            <section>
              {entry("appearance")}
              {entry("feed")}
              {entry("playback")}
              {entry("community")}
            </section>
            <h3>{tr("Tools and support")}</h3>
            <section>
              {entry("links")}
              {entry("diagnostics")}
              <button
                aria-label={
                  updates.available
                    ? "Reload for iTube " + updates.available
                    : tr("Check for updates")
                }
                disabled={updates.status === "Checking…"}
                onClick={
                  updates.available
                    ? updates.install
                    : () => void updates.check()
                }
              >
                <RefreshCw
                  className="settingIcon"
                  style={{ backgroundColor: "#64748b" }}
                />
                {updates.available
                  ? "Reload for iTube " + updates.available
                  : tr("Check for updates")}
                <span className="build">
                  {tr("iTube ")}
                  {version}
                </span>
              </button>
              {updates.status && (
                <small role="status">{tr(updates.status)}</small>
              )}
            </section>
            <h3>{tr("Account")}</h3>
            <section>
              {entry("privacy")}
              {imports}
              <button onClick={logout}>
                {guest ? (
                  <LogIn className="settingIcon" />
                ) : (
                  <LogOut className="settingIcon" />
                )}
                {guest
                  ? tr("Sign in to YouTube")
                  : tr("Sign out of YouTube on this device")}
              </button>
            </section>
          </>
        )}
      </div>
    </Sheet>
  );
}
