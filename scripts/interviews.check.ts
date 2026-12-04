// Self-check for the Interviews page grouping and step summary. Run: node scripts/interviews.check.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_PX,
  MIN_PX,
  daysBetween,
  groupProcesses,
  rowsInWindow,
  stepSummary,
  timelineRows,
  zoomAt,
} from "../src/lib/interviews.ts";
import type { InterviewStep, Job } from "../src/types.ts";

const TODAY = "2026-12-03";

function job(over: Partial<Job> = {}): Job {
  return {
    id: over.company ?? "x",
    user_id: "u",
    company: "x",
    role: "SWE",
    date_applied: null,
    location: null,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    company_size: null,
    oa_status: "none",
    status: "pending",
    interviews: 0,
    pinned: false,
    extra_info: null,
    interview_steps: [],
    on_hold_until: null,
    job_url: null,
    job_description: null,
    notes: null,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

const step = (name: string, result: InterviewStep["result"], date: string | null = null): InterviewStep => ({
  name,
  date,
  result,
});

function sectionOf(j: Job): string {
  const g = groupProcesses([j], TODAY);
  return (Object.keys(g) as (keyof typeof g)[]).find((k) => g[k].length) ?? "excluded";
}

test("groupProcesses: which jobs have a process", () => {
  assert.equal(sectionOf(job({ interviews: 1 })), "active");
  assert.equal(sectionOf(job({ oa_status: "submitted" })), "oa");
  assert.equal(sectionOf(job({ oa_status: "pending" })), "oa");
  assert.equal(sectionOf(job({ oa_status: "dropped" })), "excluded");
  assert.equal(sectionOf(job({ status: "interviewing", oa_status: "pending" })), "active");
  assert.equal(sectionOf(job({ interviews: 1, oa_status: "submitted" })), "oa");
  assert.equal(sectionOf(job({ interview_steps: [step("OA", "not_done")] })), "active");
  assert.equal(sectionOf(job({ status: "interviewing" })), "active");
  assert.equal(sectionOf(job({ status: "pending" })), "excluded");
  assert.equal(sectionOf(job()), "excluded");
});

test("groupProcesses: rejected and past", () => {
  assert.equal(sectionOf(job({ status: "rejected", interviews: 2 })), "rejected");
  assert.equal(sectionOf(job({ status: "rejected", oa_status: "submitted" })), "rejected");
  assert.equal(sectionOf(job({ status: "rejected" })), "excluded");
  assert.equal(sectionOf(job({ status: "offer", interview_steps: [step("Onsite", "passed")] })), "past");
  assert.equal(sectionOf(job({ status: "ghosted", interviews: 1 })), "rejected");
  assert.equal(sectionOf(job({ status: "dropped", interviews: 1 })), "past");
});

test("groupProcesses: on hold boundary", () => {
  assert.equal(sectionOf(job({ interviews: 1, on_hold_until: "2027-01-05" })), "onHold");
  assert.equal(sectionOf(job({ interviews: 1, on_hold_until: TODAY })), "active");
  assert.equal(sectionOf(job({ interviews: 1, on_hold_until: "2026-11-01" })), "active");
  assert.equal(sectionOf(job({ interviews: 1, on_hold_until: null })), "active");
});

test("groupProcesses: interviewing first, then most recent first", () => {
  const a = job({ company: "a", interviews: 1, date_applied: "2026-11-30" });
  const b = job({
    company: "b",
    status: "interviewing",
    date_applied: "2026-10-01",
    interview_steps: [step("x", "passed", "2026-11-02"), step("y", "not_done")],
  });
  const c = job({ company: "c", status: "interviewing", interviews: 1, date_applied: "2026-11-20" });
  const d = job({ company: "d", interviews: 1, date_applied: null });
  assert.deepEqual(groupProcesses([a, b, c, d], TODAY).active.map((j) => j.company), ["c", "b", "a", "d"]);
});

test("groupProcesses: OA list pending first, then most recent first", () => {
  const a = job({ company: "a", oa_status: "submitted", date_applied: "2026-11-30" });
  const b = job({ company: "b", oa_status: "pending", date_applied: "2026-10-01" });
  const c = job({ company: "c", oa_status: "pending", date_applied: "2026-11-15" });
  const d = job({ company: "d", oa_status: "submitted", date_applied: "2026-09-01" });
  assert.deepEqual(groupProcesses([a, b, c, d], TODAY).oa.map((j) => j.company), ["c", "b", "a", "d"]);
});

test("groupProcesses: rejected list interviews first, then latest completed step", () => {
  const a = job({ company: "a", status: "rejected", interviews: 1, date_applied: "2026-09-01" });
  const b = job({ company: "b", status: "ghosted", interviews: 1, date_applied: "2026-10-01" });
  // Completed step on 11-10 beats b's date applied; the scheduled 12-20 step is ignored.
  const c = job({
    company: "c",
    status: "rejected",
    date_applied: "2026-08-01",
    interview_steps: [step("Screen", "failed", "2026-11-10"), step("Onsite", "not_done", "2026-12-20")],
  });
  const d = job({ company: "d", status: "rejected", oa_status: "submitted", date_applied: "2026-11-30" });
  assert.deepEqual(groupProcesses([a, b, c, d], TODAY).rejected.map((j) => j.company), ["c", "b", "a", "d"]);
});

test("stepSummary", () => {
  assert.equal(stepSummary(job({ interviews: 1 }), TODAY), "No steps yet");
  assert.equal(stepSummary(job({ interview_steps: null as unknown as InterviewStep[] }), TODAY), "No steps yet");
  assert.equal(stepSummary(job({ interview_steps: undefined }), TODAY), "No steps yet");
  assert.equal(
    stepSummary(job({ interview_steps: [step("OA", "passed"), step("Tech screen", "waiting"), step("Onsite", "not_done")] }), TODAY),
    "Awaiting result: Tech screen",
  );
  assert.match(
    stepSummary(job({ interview_steps: [step("Onsite", "not_done", "2026-12-12")] }), TODAY),
    /^Next: Onsite · /,
  );
  assert.equal(stepSummary(job({ interview_steps: [step("Onsite", "not_done")] }), TODAY), "Next: Onsite (not scheduled)");
  assert.equal(stepSummary(job({ interview_steps: [step("Final round", "failed")] }), TODAY), "Failed: Final round");
  assert.equal(stepSummary(job({ interview_steps: [step("OA", "passed")] }), TODAY), "All steps passed");
  assert.match(stepSummary(job({ interviews: 1, on_hold_until: "2027-01-05" }), TODAY), /^On hold until /);
});

test("stepSummary: malformed step does not throw", () => {
  const bad = [{ date: null }, null] as unknown as InterviewStep[];
  assert.equal(stepSummary(job({ interview_steps: bad }), TODAY), "Next: Untitled step (not scheduled)");
});

test("timelineRows: dated steps only, ended behind the toggle", () => {
  const undated = job({ company: "u", interviews: 1, interview_steps: [step("Call", "passed")] });
  const mixed = job({
    company: "m",
    status: "interviewing",
    interview_steps: [
      step("Onsite", "not_done", "2026-12-20"),
      step("Call", "not_done"),
      step("Screen", "passed", "2026-11-02"),
      null as unknown as InterviewStep,
      { name: "x", result: "passed" } as unknown as InterviewStep,
    ],
  });
  const rejected = job({ company: "r", status: "rejected", interview_steps: [step("OA", "failed", "2026-10-01")] });
  const ghosted = job({ company: "g", status: "ghosted", interview_steps: [step("OA", "waiting", "2026-09-01")] });
  const offer = job({ company: "o", status: "offer", interview_steps: [step("Final", "passed", "2026-08-01")] });
  const none = job({ company: "n" });
  const all = [undated, mixed, rejected, ghosted, offer, none];

  const off = timelineRows(all, TODAY, false);
  assert.deepEqual(off.map((r) => r.job.company), ["m"]);
  assert.deepEqual(off[0].steps.map((s) => s.name), ["Screen", "Onsite"]);
  assert.equal(off[0].ended, false);

  const on = timelineRows(all, TODAY, true);
  assert.deepEqual(on.map((r) => r.job.company), ["o", "g", "r", "m"]);
  assert.deepEqual(on.map((r) => r.ended), [true, true, true, false]);
});

test("rowsInWindow: keeps rows whose span overlaps the window", () => {
  const rows = timelineRows(
    [
      job({ company: "in", interview_steps: [step("x", "passed", "2026-12-01")] }),
      job({ company: "before", interview_steps: [step("x", "passed", "2026-11-01")] }),
      job({ company: "after", interview_steps: [step("x", "not_done", "2027-01-20")] }),
      job({
        company: "span",
        interview_steps: [step("a", "passed", "2026-10-01"), step("b", "not_done", "2027-02-01")],
      }),
      job({ company: "onFrom", interview_steps: [step("x", "passed", "2026-11-26")] }),
      job({ company: "onTo", interview_steps: [step("x", "not_done", "2026-12-10")] }),
    ],
    TODAY,
    false,
  );
  const kept = rowsInWindow(rows, "2026-11-26", "2026-12-10").map((r) => r.job.company);
  assert.deepEqual(kept.sort(), ["in", "onFrom", "onTo", "span"]);
  assert.deepEqual(rowsInWindow([], "2026-11-26", "2026-12-10"), []);
});

test("zoomAt: date under the cursor stays put, px is clamped", () => {
  const v = { start: -7, px: 60 };
  const dayAt = (view: { start: number; px: number }, x: number) => view.start + x / view.px;
  for (const f of [1.5, 1 / 1.5, 10, 0.01]) {
    const z = zoomAt(v, f, 300);
    assert.ok(Math.abs(dayAt(z, 300) - dayAt(v, 300)) < 1e-9);
  }
  assert.equal(zoomAt(v, 1000, 0).px, MAX_PX);
  assert.equal(zoomAt(v, 0.0001, 0).px, MIN_PX);
  assert.deepEqual(zoomAt({ start: 2, px: MAX_PX }, 2, 400), { start: 2, px: MAX_PX });
});

test("daysBetween", () => {
  assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2); // across US DST start
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2); // leap year
  assert.equal(daysBetween("2026-12-04", "2026-12-04"), 0);
  assert.equal(daysBetween("2026-12-31", "2026-01-01"), -364);
});
