"use client";

import { recordAction } from "@/app/explorer-actions";
import { SlidersHorizontal } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { StateSummary } from "@/lib/types";
import type { WorkspaceTabId } from "@/lib/workspace-layout";
import {
  notifyWorkspaceContextChange,
  workspaceContextChangeEvent,
  workspaceNavigationContextFromSearchParams,
  workspaceNavigationHref,
  workspaceStateHref,
  workspaceTabSupportsHistoricalYear,
  type WorkspaceContextChangeDetail,
  type WorkspaceMapMode,
  type WorkspaceNavigationContext,
} from "@/lib/workspace-navigation";
import { supportedPresidentialYears, type SupportedPresidentialYear } from "@/lib/api-version";

type GeographyOption = {
  code: string;
  name: string;
};

type WorkspaceContextBarProps = {
  races: { id: string; label: string }[];
  activeTab: WorkspaceTabId;
  countyLabel: string;
  electionYear: SupportedPresidentialYear;
  equipmentAvailable: boolean;
  geographies: GeographyOption[];
  initialFips?: string;
  initialMapMode?: WorkspaceMapMode;
  securityAvailable: boolean;
  selectedStateCode: string;
  selectedStateName: string;
  states: StateSummary[];
  voteMethodAvailable: boolean;
};

const yearOptions: SupportedPresidentialYear[] = [...supportedPresidentialYears].reverse();
const baseMapModeOptions: Array<{ label: string; value: WorkspaceMapMode }> = [
  { label: "Winner", value: "winner" },
  { label: "Margin", value: "margin" },
  { label: "Vote volume", value: "volume" },
  { label: "3D votes", value: "votes-3d" },
];

export function WorkspaceContextBar({
  races,
  activeTab,
  countyLabel,
  electionYear,
  equipmentAvailable,
  geographies,
  initialFips,
  initialMapMode,
  securityAvailable,
  selectedStateCode,
  selectedStateName,
  states,
  voteMethodAvailable,
}: WorkspaceContextBarProps) {
  const validInitialFips = initialFips && geographies.some((geography) => geography.code === initialFips)
    ? initialFips
    : undefined;
  const [selectedFips, setSelectedFips] = useState(validInitialFips ?? "");
  const [selectedMapMode, setSelectedMapMode] = useState<WorkspaceMapMode>(initialMapMode ?? "winner");
  const search = useSearchParams();
  const router = useRouter();
  const in3D = selectedMapMode === "votes-3d";
  const contest = in3D ? races.find(r => r.id === search.get("race"))?.label ?? "President" : "President";
  const fallbackContext: WorkspaceNavigationContext = {
    fips: validInitialFips,
    mode: initialMapMode,
    state: selectedStateCode,
    tab: activeTab,
    year: electionYear,
  };
  const mapModeOptions: Array<{ disabled: boolean; label: string; value: WorkspaceMapMode }> = [
    ...baseMapModeOptions.map((option) => ({
      ...option,
      disabled: false,
    })),
    {
      disabled: electionYear !== 2024 || !voteMethodAvailable,
      label: "Vote method",
      value: "method",
    },
    {
      disabled: electionYear !== 2024 || !equipmentAvailable,
      label: "Equipment",
      value: "equipment",
    },
    {
      disabled: electionYear !== 2024 || !securityAvailable,
      label: "Security records",
      value: "security",
    },
  ];

  useEffect(() => {
    const syncContext = (event: Event) => {
      const detail = (event as CustomEvent<WorkspaceContextChangeDetail>).detail;
      if (detail.fips !== undefined) {
        setSelectedFips(detail.fips ?? "");
      }
      if (detail.mode !== undefined) {
        setSelectedMapMode(detail.mode ?? "winner");
      }
    };

    window.addEventListener(workspaceContextChangeEvent, syncContext);
    return () => window.removeEventListener(workspaceContextChangeEvent, syncContext);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const urlFips = url.searchParams.get("fips");

    if (selectedMapMode === "votes-3d" || !urlFips || geographies.some((geography) => geography.code === urlFips)) {
      return;
    }

    url.searchParams.delete("fips");
    window.history.replaceState(null, "", url);
    setSelectedFips("");
    notifyWorkspaceContextChange({ fips: null });
  }, [geographies, selectedMapMode]);

  const currentContext = () => {
    const context = workspaceNavigationContextFromSearchParams(
      new URL(window.location.href).searchParams,
      fallbackContext,
    );

    return !in3D && context.fips && !geographies.some((geography) => geography.code === context.fips)
      ? { ...context, fips: undefined }
      : context;
  };
  const navigate = (href: ReturnType<typeof workspaceNavigationHref>) => router.push(href, { scroll: false });

  return (
    <section aria-label="Election workspace context" className="workspace-context-bar">
      <div className="workspace-context-summary">
        <SlidersHorizontal aria-hidden size={18} />
        <div>
          <span>Current context</span>
          <h1>
            {selectedStateName} · <small>{electionYear} {contest}</small>
          </h1>
        </div>
        {activeTab === "map" && !in3D && <a className="workspace-map-jump" href="#workspace-map">Jump to map</a>}
      </div>

      <div className="workspace-context-controls">
        <label className="workspace-context-control is-wide">
          <span>State</span>
          <select
            aria-label="Workspace state"
            onChange={(event) => {
              recordAction("state_change");
              navigate(workspaceStateHref(currentContext(), event.target.value));
            }}
            value={selectedStateCode}
          >
            {states.map((state) => (
              <option key={state.code} value={state.code}>{state.name}</option>
            ))}
          </select>
        </label>

        <label className="workspace-context-control">
          <span>Election</span>
          <select
            aria-label="Workspace election year"
            onChange={(event) => {
              const year = Number(event.target.value) as SupportedPresidentialYear;
              navigate(workspaceNavigationHref({
                ...currentContext(),
                fips: undefined,
                race: undefined,
                tab: workspaceTabSupportsHistoricalYear(activeTab) ? activeTab : "map",
                year,
              }));
            }}
            value={electionYear}
          >
            {yearOptions.map((year) => <option key={year} value={year}>{year} General</option>)}
          </select>
        </label>

        <div className="workspace-context-control" data-fixed-contest={!in3D}>
          <span>Contest</span>
          <div className="workspace-context-readonly">
            {in3D ? <a href="#county-vote-race">{contest}</a> : <strong>President</strong>}
          </div>
        </div>

        {in3D ? <div className="workspace-context-control is-wide">
          <span>Geography</span>
          <div className="workspace-context-readonly"><a href="#county-vote-selection">Inspect county on map</a></div>
        </div> : <label className="workspace-context-control is-wide">
          <span>Geography</span>
          <select
            aria-label="Workspace geography"
            onChange={(event) => {
              if (event.target.value) recordAction("county_select");
              navigate(workspaceNavigationHref({
                ...currentContext(), fips: event.target.value || undefined, tab: "map",
              }));
            }}
            value={selectedFips}
          >
            <option value="">All {countyLabel.toLowerCase()} results</option>
            {geographies.map((geography) => (
              <option key={geography.code} value={geography.code}>{geography.name}</option>
            ))}
          </select>
        </label>}

        <label className="workspace-context-control">
          <span>Map layer</span>
          <select
            aria-label="Workspace map layer"
            onChange={(event) => {
              recordAction("layer_change");
              navigate(workspaceNavigationHref({
                ...currentContext(), mode: event.target.value as WorkspaceMapMode, tab: "map",
              }));
            }}
            value={selectedMapMode}
          >
            {mapModeOptions.map((option) => (
              <option disabled={option.disabled} key={option.value} value={option.value}>
                {option.label}{option.disabled ? " (not available)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
