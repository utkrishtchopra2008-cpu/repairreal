// Contract types for the `assess` Edge Function, shared with the web app.

export interface ProductContext {
  brand: string;
  model: string;
  variant?: string | null;
  category: string;
  catalogId?: string | null;
}

export interface FollowUpQuestion {
  id: string;
  question: string;
  why: string;
  options: string[];
}

export interface QuestionsResult {
  symptoms: string[];
  questions: FollowUpQuestion[];
  notes: string[];
}

export type CauseStatus = "possible_cause" | "needs_inspection" | "insufficient_information";
export type InspectionNeed = "required" | "recommended" | "optional";

export interface PossibleCause {
  cause: string;
  componentId: string | null;
  componentName: string;
  explanation: string;
  supportingSymptoms: string[];
  additionalInfoNeeded: string[];
  recommendedNextStep: string;
  status: CauseStatus;
  professionalInspection: InspectionNeed;
  replacementNote: string;
}

export interface SafeCheck {
  check: string;
  why: string;
  reference: string;
}

export interface AssessmentResult {
  summary: string;
  possibleCauses: PossibleCause[];
  safeChecks: SafeCheck[];
  informationGaps: string[];
  limitations: string[];
  safetyNotice: string;
}

export interface AssessRequest {
  stage: "questions" | "assessment";
  product: ProductContext;
  description: string;
  errorCode?: string;
  observations?: string;
  answers?: { questionId: string; question: string; answer: string }[];
  /** data: URL of an optional photo, sent only after the user opts in. */
  image?: string | null;
}

export type AssessResponse =
  | { ok: true; mode: "live"; model: string; stage: "questions"; result: QuestionsResult }
  | { ok: true; mode: "live"; model: string; stage: "assessment"; result: AssessmentResult };

export interface ApiError {
  ok: false;
  error: { code: string; message: string };
}
