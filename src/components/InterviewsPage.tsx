import { useState } from "react";
import type { InterviewStep, Job, StepResult } from "../types";
import { updateJob } from "../lib/jobs";
import { formatDate, todayISO } from "../lib/format";
import { RESULTS, currentStepIndex, groupProcesses, isOnHold, stepSummary, stepsOf } from "../lib/interviews";
import InterviewsTimeline from "./InterviewsTimeline";

interface Props {
  jobs: Job[];
  activeId: string | null;
  onSelect: (job: Job) => void;
  onSaved: (updated: Job) => void;
}

export default function InterviewsPage({ jobs, activeId, onSelect, onSaved }: Props) {
  const today = todayISO();
  const g = groupProcesses(jobs, today);
  const [mode, setMode] = useState<"list" | "timeline">("list");
  const [showEnded, setShowEnded] = useState(true);
  const card = (j: Job) => (
    <ProcessCard
      key={j.id}
      job={j}
      today={today}
      active={j.id === activeId}
      onSelect={onSelect}
      onSaved={onSaved}
    />
  );

  if (g.active.length + g.onHold.length + g.oa.length + g.rejected.length + g.past.length === 0) {
    return (
      <div className="empty-state">
        <p className="muted">No applications in an interview process.</p>
      </div>
    );
  }

  const toolbar = (
    <div className="interviews-toolbar">
      <div className="view-tabs" role="tablist">
        {(["list", "timeline"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            className={mode === m ? "view-tab is-active" : "view-tab"}
            onClick={() => setMode(m)}
          >
            {m === "list" ? "List" : "Timeline"}
          </button>
        ))}
      </div>
      {mode === "timeline" && (
        <label className="ended-toggle">
          <input
            type="checkbox"
            role="switch"
            checked={showEnded}
            onChange={(e) => setShowEnded(e.target.checked)}
          />
          Show ended processes
        </label>
      )}
    </div>
  );

  if (mode === "timeline") {
    return (
      <InterviewsTimeline jobs={jobs} today={today} showEnded={showEnded} onSelect={onSelect} toolbar={toolbar} />
    );
  }

  return (
    <div className="process-list">
      {toolbar}
      {g.active.map(card)}
      {g.onHold.length > 0 && <h3 className="process-heading">On hold</h3>}
      {g.onHold.map(card)}
      {g.oa.length > 0 && (
        <details className="process-group">
          <summary>OA / HireVue ({g.oa.length})</summary>
          {g.oa.map(card)}
        </details>
      )}
      {g.rejected.length > 0 && (
        <details className="process-group">
          <summary>Rejected / ghosted ({g.rejected.length})</summary>
          {g.rejected.map(card)}
        </details>
      )}
      {g.past.length > 0 && (
        <details className="process-group">
          <summary>Past ({g.past.length})</summary>
          {g.past.map(card)}
        </details>
      )}
    </div>
  );
}

function ProcessCard({
  job,
  today,
  active,
  onSelect,
  onSaved,
}: {
  job: Job;
  today: string;
  active: boolean;
  onSelect: (job: Job) => void;
  onSaved: (updated: Job) => void;
}) {
  const [editing, setEditing] = useState(false);
  const steps = stepsOf(job);
  const current = currentStepIndex(steps);

  return (
    <div className={active ? "process-card is-active" : "process-card"}>
      <div className="process-head">
        <button className="process-title" onClick={() => onSelect(job)} title="Open details">
          <strong>{job.company || "Untitled"}</strong>
          {job.role && <span className="muted"> · {job.role}</span>}
        </button>
        {isOnHold(job, today) && <span className="hold-badge">on hold</span>}
        <span className="process-summary">{stepSummary(job, today)}</span>
        {!editing && (
          <button className="link-btn" onClick={() => setEditing(true)}>
            Edit steps
          </button>
        )}
      </div>

      {steps.length > 0 && (
        <ol className="step-line">
          {steps.map((s, i) => (
            <li
              key={i}
              className={`step step-${s?.result ?? "not_done"}${i === current ? " is-current" : ""}`}
            >
              <span className="step-dot" />
              <span className="step-name">{s?.name || "Untitled step"}</span>
              {s?.date && <span className="step-date muted">{formatDate(s.date)}</span>}
            </li>
          ))}
        </ol>
      )}

      {editing && (
        <StepEditor
          job={job}
          onCancel={() => setEditing(false)}
          onSaved={(u) => {
            onSaved(u);
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}

function StepEditor({
  job,
  onCancel,
  onSaved,
}: {
  job: Job;
  onCancel: () => void;
  onSaved: (updated: Job) => void;
}) {
  const [steps, setSteps] = useState<InterviewStep[]>(() =>
    stepsOf(job).map((s) => ({ name: s?.name ?? "", date: s?.date ?? null, result: s?.result ?? "not_done" })),
  );
  const [holdUntil, setHoldUntil] = useState(job.on_hold_until ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function patch(i: number, p: Partial<InterviewStep>) {
    setSteps((prev) => prev.map((s, j) => (j === i ? { ...s, ...p } : s)));
  }

  function move(i: number, d: -1 | 1) {
    setSteps((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateJob(job.id, {
        interview_steps: steps.map((s) => ({ ...s, name: s.name.trim() })),
        on_hold_until: holdUntil || null,
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
      setSaving(false);
    }
  }

  return (
    <div className="step-editor">
      {error && <p className="auth-error">{error}</p>}
      {steps.map((s, i) => (
        <div className="step-row" key={i}>
          <input
            value={s.name}
            onChange={(e) => patch(i, { name: e.target.value })}
            placeholder="e.g. Recruiter call, OA, Onsite"
            maxLength={100}
          />
          <input
            type="date"
            value={s.date ?? ""}
            onChange={(e) => patch(i, { date: e.target.value || null })}
          />
          <select value={s.result} onChange={(e) => patch(i, { result: e.target.value as StepResult })}>
            {RESULTS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <button className="btn btn-ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
            ↑
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => move(i, 1)}
            disabled={i === steps.length - 1}
            aria-label="Move down"
          >
            ↓
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => setSteps((prev) => prev.filter((_, j) => j !== i))}
            aria-label="Remove step"
          >
            ✕
          </button>
        </div>
      ))}
      <div className="step-editor-foot">
        <button
          className="btn"
          onClick={() => setSteps((prev) => [...prev, { name: "", date: null, result: "not_done" }])}
          disabled={steps.length >= 30}
        >
          + Add step
        </button>
        <label className="field hold-field">
          <span>On hold until</span>
          <input type="date" value={holdUntil} onChange={(e) => setHoldUntil(e.target.value)} />
        </label>
        <button className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button className="btn btn-ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  );
}
