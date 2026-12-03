export type OaStatus = "none" | "pending" | "submitted" | "dropped";

export type StepResult = "not_done" | "waiting" | "passed" | "failed";

/** One interview or assessment in a job's process. */
export interface InterviewStep {
  name: string;
  date: string | null; // ISO date (yyyy-mm-dd)
  result: StepResult;
}

/** One row of public.jobs. Mirrors the Postgres schema. */
export interface Job {
  id: string;
  user_id: string;

  // table columns
  company: string;
  role: string;
  date_applied: string | null; // ISO date (yyyy-mm-dd)
  location: string[] | null; // multi-select; values from LOCATIONS
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  company_size: string | null;
  oa_status: OaStatus;
  status:
    | "rejected"
    | "ghosted"
    | "pending"
    | "interviewing"
    | "offer"
    | "dropped"
    | "oa"
    | null;
  interviews: number;
  pinned: boolean; // sticks the row to the top of the table

  // application materials prepared (multi-select stored as comma-joined text)
  extra_info: string | null;

  // interview process (Interviews page)
  interview_steps: InterviewStep[];
  on_hold_until: string | null; // ISO date; process paused until then

  // big text (side panel)
  job_url: string | null;
  job_description: string | null;
  notes: string | null;

  created_at: string;
  updated_at: string;
}

/** Fields the AI parse step may return. */
export interface ParsedJob {
  company: string | null;
  role: string | null;
  location: string[] | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  company_size: string | null;
  job_description: string | null;
}
