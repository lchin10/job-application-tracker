import type { InterviewStep, Job } from "../types";
// Explicit extension so scripts/interviews.check.ts can run this file under plain node.
import { formatDate } from "./format.ts";

export interface ProcessGroups {
  active: Job[];
  onHold: Job[];
  oa: Job[];
  rejected: Job[];
  past: Job[];
}

/** A job's steps; older rows (before the column existed) may have none. */
export function stepsOf(job: Job): InterviewStep[] {
  return Array.isArray(job.interview_steps) ? job.interview_steps : [];
}

/** The step the process is on: the first one not passed. */
export function currentStepIndex(steps: InterviewStep[]): number {
  return steps.findIndex((s) => s?.result !== "passed");
}

const hasOa = (job: Job) => job.oa_status === "pending" || job.oa_status === "submitted";

function hasProcess(job: Job): boolean {
  return job.status === "interviewing" || (job.interviews ?? 0) > 0 || hasOa(job) || stepsOf(job).length > 0;
}

export function isOnHold(job: Job, today: string): boolean {
  return job.on_hold_until != null && job.on_hold_until > today;
}

/** Date of the latest completed step (not "not_done"), else date applied. */
function recentDate(job: Job): string {
  let d = job.date_applied ?? "";
  for (const s of stepsOf(job)) {
    if (s?.date && s.result && s.result !== "not_done" && s.date > d) d = s.date;
  }
  return d;
}

const hasInterviews = (job: Job) => (job.interviews ?? 0) > 0 || stepsOf(job).length > 0;

const byRecent = (a: Job, b: Job) => recentDate(b).localeCompare(recentDate(a));

/** Split jobs with an interview process into the Interviews page sections. */
export function groupProcesses(jobs: Job[], today: string): ProcessGroups {
  const g: ProcessGroups = { active: [], onHold: [], oa: [], rejected: [], past: [] };
  for (const j of jobs) {
    if (!hasProcess(j)) continue;
    if (j.status === "rejected" || j.status === "ghosted") g.rejected.push(j);
    else if (j.status === "offer" || j.status === "dropped") g.past.push(j);
    else if (isOnHold(j, today)) g.onHold.push(j);
    else if (j.status !== "interviewing" && hasOa(j)) g.oa.push(j);
    else g.active.push(j);
  }
  // Interviewing first, then the rest; most recent first within each.
  const rank = (j: Job) => (j.status === "interviewing" ? 0 : 1);
  g.active.sort((a, b) => rank(a) - rank(b) || byRecent(a, b));
  g.onHold.sort(byRecent);
  // Pending OAs above submitted ones.
  const oaRank = (j: Job) => (j.oa_status === "pending" ? 0 : 1);
  g.oa.sort((a, b) => oaRank(a) - oaRank(b) || byRecent(a, b));
  // Ones that got to interviews / assessments above OA-only rejections.
  const rejRank = (j: Job) => (hasInterviews(j) ? 0 : 1);
  g.rejected.sort((a, b) => rejRank(a) - rejRank(b) || byRecent(a, b));
  g.past.sort(byRecent);
  return g;
}

/** One-line status for a process card. */
export function stepSummary(job: Job, today: string): string {
  if (isOnHold(job, today)) return `On hold until ${formatDate(job.on_hold_until)}`;
  const steps = stepsOf(job);
  if (steps.length === 0) return "No steps yet";
  const step = steps[currentStepIndex(steps)];
  if (!step) return "All steps passed";
  const name = step.name?.trim() || "Untitled step";
  if (step.result === "waiting") return `Awaiting result: ${name}`;
  if (step.result === "failed") return `Failed: ${name}`;
  return step.date ? `Next: ${name} · ${formatDate(step.date)}` : `Next: ${name} (not scheduled)`;
}
