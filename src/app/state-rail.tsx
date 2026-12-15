"use client";

import { MapPinned, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";

const stateRailStorageKey = "crm-state-rail-collapsed";

type StateRailProps = {
  children: ReactNode;
  loadedCount: number;
  selectedState: string;
};

export function StateRail({ children, loadedCount, selectedState }: StateRailProps) {
  const contentId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(stateRailStorageKey) === "true");
  }, []);

  function closeMobile() {
    setMobileOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    const desktop = window.matchMedia("(min-width: 981px)");
    const leaveMobile = () => {
      if (desktop.matches) setMobileOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobile();
        return;
      }
      if (event.key !== "Tab" || !railRef.current) return;
      const controls = Array.from(railRef.current.querySelectorAll<HTMLElement>(
        "button:enabled, a[href], select:enabled, input:enabled",
      )).filter(node => node.tabIndex >= 0 && node.getClientRects().length);
      const first = controls[0];
      const last = controls.at(-1);
      if (first && last && document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };

    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    desktop.addEventListener("change", leaveMobile);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      desktop.removeEventListener("change", leaveMobile);
      window.removeEventListener("keydown", handleKey);
    };
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem(stateRailStorageKey, String(next));
      return next;
    });
  };

  return (
    <>
      <button
        aria-controls={contentId}
        ref={triggerRef}
        aria-expanded={mobileOpen}
        className="state-rail-mobile-trigger"
        onClick={() => setMobileOpen(true)}
        type="button"
      >
        <PanelLeftOpen aria-hidden size={17} />
        <span>Choose a state</span>
        <strong>{selectedState}</strong>
      </button>

      {mobileOpen && (
        <button
          aria-label="Close state selector"
          className="state-rail-backdrop"
          tabIndex={-1}
          aria-hidden="true"
          onClick={closeMobile}
          type="button"
        />
      )}

      <aside
        ref={railRef}
        aria-label="State coverage"
        className={`sidebar state-rail ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}
        data-tour="state-sidebar"
      >
        <div className="sidebar-header">
          <div className="state-rail-heading">
            <p className="section-label">States</p>
            <span>{loadedCount} loaded</span>
          </div>
          <button
            aria-controls={contentId}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand state selector" : "Collapse state selector"}
            className="state-rail-collapse-button"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand states" : "Collapse states"}
            type="button"
          >
            {collapsed ? <PanelLeftOpen aria-hidden size={17} /> : <PanelLeftClose aria-hidden size={17} />}
          </button>
          <button
            aria-label="Close state selector"
            ref={closeRef}
            className="state-rail-mobile-close"
            onClick={closeMobile}
            type="button"
          >
            <X aria-hidden size={18} />
          </button>
        </div>

        <button
          aria-label={`Expand state selector. ${selectedState} is selected.`}
          className="state-rail-collapsed-summary"
          onClick={toggleCollapsed}
          type="button"
        >
          <MapPinned aria-hidden size={19} />
          <strong>{selectedState}</strong>
          <span>{loadedCount}</span>
        </button>

        <div className="state-rail-content" id={contentId}>
          {children}
        </div>
      </aside>
    </>
  );
}
