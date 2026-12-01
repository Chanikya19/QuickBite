import React from "react";
import { CheckCircle2, Database, HelpCircle, Radio, Sparkles } from "lucide-react";

export function ProvenanceChip({ provenance }: { provenance: string }) {
  const p = provenance.toLowerCase();
  if (p === "partner") {
    return (
      <span className="inline-flex items-center gap-1 rounded-control bg-success-bg px-2 py-0.5 text-[11px] font-medium text-success">
        <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
        Verified partner
      </span>
    );
  }
  if (p === "osm") {
    return (
      <span className="inline-flex items-center gap-1 rounded-control border border-border bg-panel px-2 py-0.5 text-[11px] font-medium text-secondary">
        <Database className="h-3 w-3" strokeWidth={1.5} />
        OpenStreetMap
      </span>
    );
  }
  if (p === "sample") {
    return (
      <span className="inline-flex items-center gap-1 rounded-control bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-text">
        <Sparkles className="h-3 w-3" strokeWidth={1.5} />
        Sample
      </span>
    );
  }
  if (p === "live") {
    return (
      <span className="inline-flex items-center gap-1 rounded-control bg-success-bg px-2 py-0.5 text-[11px] font-medium text-success">
        <Radio className="h-3 w-3" strokeWidth={1.75} />
        Live
      </span>
    );
  }
  if (p === "modelled") {
    return (
      <span className="inline-flex items-center gap-1 rounded-control bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-text">
        Modelled
      </span>
    );
  }
  if (p === "assumed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-control bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-text">
        <HelpCircle className="h-3 w-3" strokeWidth={1.5} />
        Assumed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-control border border-border bg-panel px-2 py-0.5 text-[11px] font-medium text-secondary capitalize">
      {provenance}
    </span>
  );
}
