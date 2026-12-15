"use client";

import { useMemo, useRef, useState } from "react";
import { Bookmark, Copy, Download, FileUp, GitCompare, Pencil, Play, Save, Trash2 } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { Badge, Button, EmptyState, GlassPanel, SectionHeader, Toggle } from "@/components/ui/Primitives";
import { ConfirmDialog } from "@/components/ui/Overlays";
import { CITY_PROFILES } from "@/lib/cities";
import { RAIN_PRESETS } from "@/lib/simulation/presets";
import { exportScenariosJson, importScenariosJson, scenariosToCsv, summariseScenario, type ScenarioSummaryRow } from "@/lib/scenarios";
import { downloadText } from "@/lib/utils";
import { fmtDateTime, fmtDepth, fmtDuration, fmtInt, fmtVolume } from "@/lib/format";
import type { Scenario } from "@/lib/types";

const MAX_COMPARE = 3;

export function ScenariosView() {
  const scenarios = useAppStore((s) => s.scenarios);
  const recovery = useAppStore((s) => s.scenarioRecovery);
  const saveScenario = useAppStore((s) => s.saveScenario);
  const duplicate = useAppStore((s) => s.duplicateScenarioById);
  const remove = useAppStore((s) => s.deleteScenario);
  const rename = useAppStore((s) => s.renameScenario);
  const load = useAppStore((s) => s.loadScenario);
  const importList = useAppStore((s) => s.importScenarios);
  const pushToast = useAppStore((s) => s.pushToast);
  const prefs = useAppStore((s) => s.prefs);
  const cityId = useAppStore((s) => s.cityId);
  const activeLocation = useAppStore((s) => s.activeLocation);
  const params = useAppStore((s) => s.params);
  const interventions = useAppStore((s) => s.interventions);
  const clearRecovery = useAppStore((s) => s.clearScenarioRecovery);

  const [newName, setNewName] = useState("");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<Scenario | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importRejects, setImportRejects] = useState<string[]>([]);
  const [showExplain, setShowExplain] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const selected = scenarios.filter((s) => compareIds.includes(s.id));
  const summaries = useMemo<ScenarioSummaryRow[]>(() => selected.map(summariseScenario), [selected]);

  const toggleCompare = (id: string) => {
    setCompareIds((ids) => {
      if (ids.includes(id)) return ids.filter((x) => x !== id);
      if (ids.length >= MAX_COMPARE) {
        pushToast("warning", `You can compare up to ${MAX_COMPARE} scenarios at once.`);
        return ids;
      }
      return [...ids, id];
    });
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) {
      setImportMsg("File is larger than 2 MB and was not read.");
      return;
    }
    const text = await file.text();
    const result = importScenariosJson(text);
    if (result.error) {
      setImportMsg(result.error);
      setImportRejects([]);
      return;
    }
    const added = importList(result.valid);
    setImportMsg(`Imported ${added} valid scenario(s). ${result.rejected.length} rejected.`);
    setImportRejects(result.rejected.map((r) => `Item ${r.index + 1}: ${r.reason}`));
    pushToast(added > 0 ? "success" : "warning", `Imported ${added} scenario(s).`);
    if (fileRef.current) fileRef.current.value = "";
  };

  const cityName = (s: Scenario) => s.location?.name ?? (s.cityId ? CITY_PROFILES[s.cityId].name : "Unsaved location");
  const presetLabel = (s: Scenario) => RAIN_PRESETS.find((p) => p.id === s.params.presetId)?.label ?? "Custom";

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Scenario Manager"
        subtitle="Create, name, save, duplicate, load, compare and export scenarios. Scenarios are stored in this browser under a versioned schema (v1) and validated when read."
        icon={<Bookmark className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={() => downloadText("citypulse-scenarios.json", exportScenariosJson(scenarios), "application/json")} disabled={scenarios.length === 0}>
              Export all (JSON)
            </Button>
            <Button variant="secondary" icon={FileUp} onClick={() => fileRef.current?.click()}>
              Import (JSON)
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Import scenario JSON file" onChange={(e) => void onImport(e.target.files?.[0])} />
          </>
        }
      />

      {recovery ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/25 bg-amber-400/5 px-4 py-3 text-sm text-amber-100">
          <span>Some stored scenarios were invalid and were skipped: {recovery}.</span>
          <Button size="sm" variant="ghost" onClick={clearRecovery}>Dismiss</Button>
        </div>
      ) : null}

      <GlassPanel className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end" data-tour="scenarios-save">
        <label className="block flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-300">New scenario name</span>
          <input
            value={newName}
            maxLength={80}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={`${activeLocation.name} · ${RAIN_PRESETS.find((p) => p.id === params.presetId)?.label ?? "Custom"} ${params.rainfallIntensityMmH} mm/h`}
            className="focusable w-full rounded-xl border border-cyan-300/15 bg-[#0a1a2e]/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
          />
        </label>
        <div className="text-[11px] text-slate-400">
          Saves: {activeLocation.name}, {params.rainfallIntensityMmH} mm/h × {params.rainfallDurationMin} min, horizon {params.horizonMin} min
          {Object.values(interventions).some((v) => v > 0) ? ", with hypothetical interventions" : ""}.
        </div>
        <Button
          variant="primary"
          icon={Save}
          onClick={() => {
            saveScenario(newName || `${activeLocation.name} scenario`);
            setNewName("");
          }}
        >
          Save current scenario
        </Button>
      </GlassPanel>

      {importMsg ? (
        <GlassPanel className="space-y-2 p-4 text-sm">
          <p className="text-slate-200">{importMsg}</p>
          {importRejects.length ? (
            <ul className="list-disc pl-5 text-xs text-red-200/90">
              {importRejects.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
        </GlassPanel>
      ) : null}

      {scenarios.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No saved scenarios yet"
          text="Save the current 3D simulator settings to keep a named scenario, or import a previously exported JSON file. Saved scenarios can be compared side by side."
        />
      ) : (
        <GlassPanel className="overflow-hidden p-0" data-tour="scenarios-list">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-xs">
              <caption className="sr-only">Saved scenarios</caption>
              <thead>
                <tr className="border-b border-cyan-300/10 text-slate-400">
                  <th scope="col" className="px-4 py-2.5 font-medium">Name</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">City</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Rainfall</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Horizon</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Interventions</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Updated</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Actions</th>
                  <th scope="col" className="px-3 py-2.5 text-center font-medium">Compare</th>
                </tr>
              </thead>
              <tbody>
                {scenarios.map((s) => (
                  <ScenarioRow
                    key={s.id}
                    scenario={s}
                    cityLabel={cityName(s)}
                    presetLabel={presetLabel(s)}
                    compared={compareIds.includes(s.id)}
                    onToggleCompare={() => toggleCompare(s.id)}
                    onLoad={() => load(s.id)}
                    onDuplicate={() => duplicate(s.id)}
                    onDelete={() => setPendingDelete(s)}
                    onRename={(name) => rename(s.id, name)}
                    onExport={() => downloadText(`${s.name.replace(/[^\w-]+/g, "_")}.json`, exportScenariosJson([s]), "application/json")}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </GlassPanel>
      )}

      {selected.length > 0 ? (
        <GlassPanel className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display flex items-center gap-2 text-sm font-semibold text-white">
              <GitCompare className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Scenario comparison ({selected.length})
            </h2>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" icon={Download} onClick={() => downloadText("citypulse-scenario-comparison.csv", scenariosToCsv(selected), "text/csv")}>
                Export comparison (CSV)
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCompareIds([])}>Clear</Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-xs">
              <caption className="sr-only">Summary metrics of compared scenarios, calculated by the engine</caption>
              <thead>
                <tr className="text-slate-400">
                  <th scope="col" className="pb-2 font-medium">Metric</th>
                  {summaries.map((r) => (
                    <th key={r.id} scope="col" className="pb-2 text-right font-medium text-slate-200">{r.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ["Peak accumulated water", (r: ScenarioSummaryRow) => fmtVolume(r.peakTotalVolumeM3, prefs.volumeUnit)],
                  ["Maximum simulated depth", (r: ScenarioSummaryRow) => fmtDepth(r.maxDepthM, prefs.depthUnit)],
                  ["Average depth at peak", (r: ScenarioSummaryRow) => fmtDepth(r.peakMeanDepthM, prefs.depthUnit)],
                  ["Affected zones", (r: ScenarioSummaryRow) => `${r.affectedZones}`],
                  ["Roads potentially inaccessible (model)", (r: ScenarioSummaryRow) => `${r.inaccessibleRoadZones}`],
                  ["Drainage utilisation", (r: ScenarioSummaryRow) => `${Math.round(r.drainageUtilisation * 100)}%`],
                  ["Water balance check", (r: ScenarioSummaryRow) => (r.conservationPassed ? "Passed" : "Failed")],
                ].map(([label, fn]) => (
                  <tr key={label as string} className="border-t border-cyan-300/10">
                    <th scope="row" className="py-1.5 pr-3 font-normal text-slate-300">{label as string}</th>
                    {summaries.map((r) => (
                      <td key={r.id} className="mono py-1.5 text-right text-slate-100">{(fn as (r: ScenarioSummaryRow) => string)(r)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassPanel>
      ) : null}

      <GlassPanel className="space-y-2 p-4" data-tour="scenarios-actions">
        <Toggle label="Explain storage format" checked={showExplain} onChange={setShowExplain} description="Show how scenarios are stored and validated." />
        {showExplain ? (
          <p className="text-xs leading-relaxed text-slate-400">
            Storage key <span className="mono">citypulse.scenarios</span> holds an envelope <span className="mono">{"{ schemaVersion: 1, savedAt, data }"}</span>.
            Each scenario is validated with a zod schema on read. Invalid entries are skipped and reported, and valid entries still load. Import accepts only files with format
            <span className="mono"> citypulse-scenarios</span> and schema version 1. Parameter limits match the simulator controls.
          </p>
        ) : null}
      </GlassPanel>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete scenario?"
        message={`“${pendingDelete?.name ?? ""}” will be removed from this browser. This cannot be undone.`}
        confirmLabel="Delete scenario"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            remove(pendingDelete.id);
            setCompareIds((ids) => ids.filter((x) => x !== pendingDelete.id));
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}

function ScenarioRow({
  scenario,
  cityLabel,
  presetLabel,
  compared,
  onToggleCompare,
  onLoad,
  onDuplicate,
  onDelete,
  onRename,
  onExport,
}: {
  scenario: Scenario;
  cityLabel: string;
  presetLabel: string;
  compared: boolean;
  onToggleCompare: () => void;
  onLoad: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onRename: (name: string) => void;
  onExport: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(scenario.name);
  const applied = Object.values(scenario.interventions).some((v) => v > 0);
  return (
    <tr className="border-t border-cyan-300/10 transition hover:bg-cyan-400/[0.03]">
      <th scope="row" className="px-4 py-2.5 font-normal">
        {editing ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              onRename(draft);
              setEditing(false);
            }}
          >
            <input
              autoFocus
              value={draft}
              maxLength={80}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Scenario name"
              className="focusable w-40 rounded-lg border border-cyan-300/30 bg-[#06111f] px-2 py-1 text-xs text-slate-100"
            />
            <Button type="submit" size="sm" variant="primary">Save</Button>
          </form>
        ) : (
          <span className="flex items-center gap-2">
            <span className="text-sm text-slate-100">{scenario.name}</span>
            <button type="button" aria-label={`Rename ${scenario.name}`} onClick={() => { setDraft(scenario.name); setEditing(true); }} className="focusable rounded p-0.5 text-slate-500 hover:text-cyan-200">
              <Pencil className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        )}
      </th>
      <td className="px-3 py-2.5 text-slate-300">{cityLabel}</td>
      <td className="mono px-3 py-2.5 text-slate-300">{scenario.params.rainfallIntensityMmH} mm/h · {presetLabel}</td>
      <td className="px-3 py-2.5 text-slate-300">{fmtDuration(scenario.params.horizonMin)}</td>
      <td className="px-3 py-2.5">{applied ? <Badge tone="warn">Hypothetical</Badge> : <Badge tone="muted">Baseline</Badge>}</td>
      <td className="mono px-3 py-2.5 text-[10px] text-slate-400">{fmtDateTime(scenario.updatedAt)}</td>
      <td className="px-3 py-2.5">
        <div className="flex flex-wrap justify-end gap-1">
          <Button size="sm" variant="secondary" icon={Play} onClick={onLoad}>Load</Button>
          <Button size="sm" variant="ghost" icon={Copy} onClick={onDuplicate}>Duplicate</Button>
          <Button size="sm" variant="ghost" icon={Download} onClick={onExport}>JSON</Button>
          <Button size="sm" variant="danger" icon={Trash2} onClick={onDelete}>Delete</Button>
        </div>
      </td>
      <td className="px-3 py-2.5 text-center">
        <input type="checkbox" checked={compared} onChange={onToggleCompare} aria-label={`Include ${scenario.name} in comparison`} className="h-4 w-4 accent-cyan-400" />
      </td>
    </tr>
  );
}

export const SCENARIO_COMPARE_LIMIT = MAX_COMPARE;
export const SCENARIO_DATE_SAMPLE = fmtInt(0);
