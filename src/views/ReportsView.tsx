"use client";

import { useMemo, useState } from "react";
import { FileDown, FileJson, FileText, Printer, RefreshCw } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useSimulationBundle } from "@/hooks/useSimulation";
import { COMPARISON_METRICS } from "@/lib/simulation/engine";
import { Badge, Button, GlassPanel, SectionHeader } from "@/components/ui/Primitives";
import { buildReport, reportToJson, reportZonesToCsv } from "@/lib/reports";
import { downloadText } from "@/lib/utils";
import { fmtDateTime } from "@/lib/format";

export function ReportsView() {
  const { city, scenario, baseline, recommendations } = useSimulationBundle();
  const pushToast = useAppStore((s) => s.pushToast);
  const [stamp, setStamp] = useState<string>(() => new Date().toISOString());

  const report = useMemo(() => buildReport(city, scenario, recommendations, stamp), [city, scenario, recommendations, stamp]);
  const comparison = useMemo(
    () =>
      COMPARISON_METRICS.map((m) => {
        const before = m.read(baseline);
        const after = m.read(scenario);
        return { label: m.label, unit: m.unit, before, after, change: after - before, reduction: before > 0 ? ((before - after) / before) * 100 : null };
      }),
    [baseline, scenario],
  );
  const hasInterventions = Object.values(scenario.interventions).some((v) => v > 0);
  const vulnRows = (Object.keys(scenario.summary.vulnerabilityCounts) as Array<keyof typeof scenario.summary.vulnerabilityCounts>).map((k) => ({
    label: k,
    value: scenario.summary.vulnerabilityCounts[k],
  }));

  const regenerate = () => {
    setStamp(new Date().toISOString());
    pushToast("success", "Report regenerated from the current simulation results.");
  };

  const safeName = `citypulse-${city.id.replace(/[^a-z0-9]+/gi, "-")}-${stamp.slice(0, 16).replace(/[^0-9]/g, "")}`;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Reports & Export"
        subtitle="Reports use the same simulation results as the dashboard. Export as CSV or JSON, or print a clean copy."
        icon={<FileText className="h-5 w-5 text-cyan-300" aria-hidden="true" />}
        actions={
          <div data-tour="reports-export">
          <>
            <Button variant="secondary" icon={RefreshCw} onClick={regenerate}>Regenerate</Button>
            <Button variant="secondary" icon={FileDown} onClick={() => downloadText(`${safeName}-zones.csv`, reportZonesToCsv(report), "text/csv")}>
              Zone table (CSV)
            </Button>
            <Button variant="secondary" icon={FileJson} onClick={() => downloadText(`${safeName}.json`, reportToJson(report), "application/json")}>
              Full report (JSON)
            </Button>
            <Button variant="primary" icon={Printer} onClick={() => window.print()}>
              Print report
            </Button>
          </>
          </div>
        }
      />

      <div className="no-print flex flex-wrap gap-2 text-[11px] text-slate-400">
        <Badge tone="violet">Simulation output · illustrative</Badge>
        <Badge tone={scenario.conservation.passed ? "ok" : "bad"}>Water balance {scenario.conservation.passed ? "passed" : "failed"}</Badge>
        <span>Generated {fmtDateTime(stamp)}</span>
      </div>

      <article className="print-area glass space-y-6 p-6 sm:p-8" aria-label="Report preview" data-tour="reports-summary">
        <header className="space-y-2 border-b border-cyan-300/10 pb-4">
          <p className="text-[11px] uppercase tracking-[0.18em] text-cyan-300">CITYPULSE AI</p>
          <h2 className="font-display text-xl font-semibold text-white">{report.title}</h2>
          <p className="text-xs text-slate-400">Generated {fmtDateTime(report.generatedAt)} · Engine: fixed {scenario.timeStepMin}-minute steps · deterministic</p>
          <p className="rounded-lg bg-amber-400/5 px-3 py-2 text-xs leading-relaxed text-amber-100/90">{report.dataNotice}</p>
        </header>

        <section aria-labelledby="rep-params" className="space-y-2">
          <h3 id="rep-params" className="font-display text-sm font-semibold text-white">1 · Scenario parameters</h3>
          <Table rows={report.parameterRows.map((r) => [r.label, r.value, r.provenance])} head={["Parameter", "Value", "Provenance"]} />
        </section>

        <section aria-labelledby="rep-iv" className="space-y-2">
          <h3 id="rep-iv" className="font-display text-sm font-semibold text-white">2 · Hypothetical interventions</h3>
          <Table rows={report.interventionRows.map((r) => [r.label, r.value, r.provenance])} head={["Intervention", "Setting", "Status"]} />
        </section>

        <section aria-labelledby="rep-sum" className="space-y-2">
          <h3 id="rep-sum" className="font-display text-sm font-semibold text-white">3 · Results summary</h3>
          <Table rows={report.summaryRows.map((r) => [r.label, r.value, r.provenance])} head={["Metric", "Value", "Provenance"]} />
        </section>

        <section aria-labelledby="rep-zones" className="space-y-2">
          <h3 id="rep-zones" className="font-display text-sm font-semibold text-white">4 · Zone results (representative 5×5 grid)</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[60rem] text-left text-[11px]">
              <caption className="sr-only">Zone-level results</caption>
              <thead>
                <tr className="text-slate-400">
                  {["Zone", "Locality", "Elev. m", "Peak depth m", "Peak vol. m³", "Final depth m", "Drained m³", "Class", "Vulnerability", "Road"].map((h) => (
                    <th key={h} scope="col" className="border-b border-cyan-300/10 py-1.5 pr-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.zoneRows.map((z) => (
                  <tr key={z.zone_id} className="border-b border-cyan-300/5">
                    <td className="mono py-1 pr-2 text-slate-200">{z.zone_id}</td>
                    <td className="py-1 pr-2 text-slate-300">{z.locality}</td>
                    <td className="mono py-1 pr-2">{z.elevation_m}</td>
                    <td className="mono py-1 pr-2">{z.peak_depth_m}</td>
                    <td className="mono py-1 pr-2">{Math.round(z.peak_volume_m3).toLocaleString("en-IN")}</td>
                    <td className="mono py-1 pr-2">{z.final_depth_m}</td>
                    <td className="mono py-1 pr-2">{Math.round(z.drained_m3).toLocaleString("en-IN")}</td>
                    <td className="py-1 pr-2">{z.depth_class}</td>
                    <td className="py-1 pr-2">{z.vulnerability}</td>
                    <td className="py-1 pr-2">{z.road_access}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="rep-risk" className="space-y-2">
          <h3 id="rep-risk" className="font-display text-sm font-semibold text-white">5 · Risk distribution</h3>
          <Table
            head={["Vulnerability class", "Zones", "Share"]}
            rows={vulnRows.map((r) => [r.label, String(r.value), `${Math.round((r.value / Math.max(1, scenario.summary.zoneCount)) * 100)}%`])}
          />
          <p className="text-[11px] text-slate-400">Illustrative classes from depth and building density. Zones potentially inaccessible (model): {scenario.summary.inaccessibleRoadZones}.</p>
        </section>

        <section aria-labelledby="rep-compare" className="space-y-2">
          <h3 id="rep-compare" className="font-display text-sm font-semibold text-white">6 · Before / after hypothetical interventions</h3>
          {hasInterventions ? (
            <Table
              head={["Metric", "Baseline", "With interventions", "Reduction"]}
              rows={comparison.map((c) => [c.label, `${c.before.toFixed(2)} ${c.unit}`, `${c.after.toFixed(2)} ${c.unit}`, c.reduction === null ? "—" : `${c.reduction.toFixed(1)}%`])}
            />
          ) : (
            <p className="text-xs text-slate-400">No hypothetical intervention is applied. The baseline equals the scenario. Apply suggestions in the Advisor to populate this section.</p>
          )}
          <p className="text-[11px] text-slate-400">All values are calculated by the same engine at export time; nothing is hard-coded.</p>
        </section>

        <section aria-labelledby="rep-recs" className="space-y-2">
          <h3 id="rep-recs" className="font-display text-sm font-semibold text-white">7 · Explainable recommendations (top 10)</h3>
          {report.recommendations.length === 0 ? (
            <p className="text-xs text-slate-400">No zone exceeds the moderate depth threshold in this scenario.</p>
          ) : (
            <ol className="list-decimal space-y-1.5 pl-5 text-xs text-slate-300">
              {report.recommendations.map((r) => (
                <li key={`${r.zone}-${r.title}`}>
                  <span className="font-medium text-slate-100">{r.title}</span> · {r.zone} · priority {r.priority}: {r.rationale}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="rep-ass" className="space-y-2">
          <h3 id="rep-ass" className="font-display text-sm font-semibold text-white">8 · Assumptions, limitations & checks</h3>
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-300">
            {report.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="text-xs text-slate-300"><span className="font-semibold text-slate-100">Water-volume conservation: </span>{report.conservation}</p>
          <p className="text-[11px] text-slate-400">
            Sources: weather via Open-Meteo (live or bundled snapshot); earthquakes via USGS recorded catalogue (live or bundled snapshot); city coordinates approximate; DEM elevation from Open-Meteo; all zone parameters, terrain and buildings synthetic/procedural. Road accessibility classes are illustrative and must not be used as evacuation guidance.
          </p>
        </section>
      </article>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-left text-xs">
        <thead>
          <tr className="text-slate-400">
            {head.map((h) => (
              <th key={h} scope="col" className="border-b border-cyan-300/10 py-1.5 pr-3 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={`${row[0]}-${i}`} className="border-b border-cyan-300/5 align-top">
              {row.map((cell, j) => (
                <td key={j} className={`py-1.5 pr-3 ${j === 1 ? "mono text-slate-100" : "text-slate-400"}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const REPORT_GLASS = GlassPanel;
