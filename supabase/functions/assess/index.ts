// Guided fault assessment. Two stages:
//   "questions"  -> symptoms + targeted follow-up questions
//   "assessment" -> ordered possible causes tied to catalog components
// The Anthropic key stays server-side (ANTHROPIC_API_KEY function secret).
// There are no fixtures here: when the key is missing the function says so
// and the web app offers clearly labelled demo scenarios instead.
import Anthropic from "npm:@anthropic-ai/sdk";
import { corsHeaders, fail, json, requireUser, str } from "../_shared/http.ts";
import { getCatalogModel, type CatalogModel } from "../_shared/catalog.ts";
import type {
  AssessmentResult, AssessRequest, FollowUpQuestion, PossibleCause, QuestionsResult,
} from "../_shared/assessment-types.ts";

const MODEL = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-opus-5-5";
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const arr = (items: Record<string, unknown>) => ({ type: "array", items });
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const S = { type: "string" };
const SA = arr(S);

const QUESTIONS_SCHEMA = obj({
  symptoms: SA,
  questions: arr(obj({ id: S, question: S, why: S, options: SA })),
  notes: SA,
});

const ASSESSMENT_SCHEMA = obj({
  summary: S,
  possibleCauses: arr(obj({
    cause: S,
    componentId: { type: ["string", "null"] },
    componentName: S,
    explanation: S,
    supportingSymptoms: SA,
    additionalInfoNeeded: SA,
    recommendedNextStep: S,
    status: { type: "string", enum: ["possible_cause", "needs_inspection", "insufficient_information"] },
    professionalInspection: { type: "string", enum: ["required", "recommended", "optional"] },
    replacementNote: S,
  })),
  safeChecks: arr(obj({ check: S, why: S, reference: S })),
  informationGaps: SA,
  limitations: SA,
  safetyNotice: S,
});

const SYSTEM = `You are the fault-investigation engine inside RepairPassport, an app that helps owners understand an appliance fault before contacting a repair professional.

Rules you must follow:
- Ground every statement in the product context, the component catalog provided, and what the user reported. If the product has no catalog entry, say that component-level detail is unavailable for this model and keep causes at the level of general component types.
- Only use componentId values that appear in the catalog provided. Use null when no catalog component fits or there is no catalog.
- Never claim a confirmed diagnosis. Use the wording "possible cause", "needs inspection", "insufficient information", and "replacement may be necessary if confirmed".
- Never give numeric confidence, probabilities or percentages. Order causes from most to least consistent with the evidence instead.
- Never recommend buying replacement parts before the fault and model compatibility are confirmed by inspection.
- Safe checks must be things an owner can do with the machine switched off and unplugged, or plain observations (listening, looking, checking a tap is open, checking a hose is not kinked, cleaning an accessible filter as described in the user manual). Never suggest opening the cabinet, touching wiring, live electrical testing, measuring mains voltage, bypassing the door interlock or any safety device, or running the machine with panels removed.
- If anything suggests an electrical hazard (burning smell, smoke, tripping RCD, sparks, water near electrics), say to stop using the appliance, unplug it if safe, and contact a qualified technician.
- Be concise and plain-spoken. The audience is a non-technical owner.`;

function catalogBlock(cat: CatalogModel | null): string {
  if (!cat) return "No catalog entry exists for this product. Component-level detail is unavailable.";
  return JSON.stringify({
    model: `${cat.brand} ${cat.model} (${cat.family})`,
    architectureNote: cat.architectureNote,
    components: cat.components.map((c) => ({
      id: c.id, name: c.name, purpose: c.purpose, symptoms: c.symptoms, failureReasons: c.failureReasons,
    })),
  });
}

function userBlock(body: AssessRequest, cat: CatalogModel | null): string {
  const p = body.product;
  const parts = [
    `Product: ${p.brand} ${p.model}${p.variant ? ` (variant ${p.variant})` : " (variant unknown)"}, category ${p.category}.`,
    `Component catalog: ${catalogBlock(cat)}`,
    `User's description: """${body.description}"""`,
  ];
  if (body.errorCode) parts.push(`Error code shown: ${body.errorCode}. Do not assert what it means unless it is in the catalog; suggest checking the user manual.`);
  if (body.observations) parts.push(`User observations: """${body.observations}"""`);
  if (body.answers?.length) {
    parts.push("Answers to follow-up questions:\n" + body.answers.map((a) => `- ${a.question} -> ${a.answer}`).join("\n"));
  }
  if (body.stage === "questions") {
    parts.push("Task: list the symptoms you can identify, then ask 3 to 5 targeted follow-up questions that would best separate the likely causes. Give each question a short id (q1, q2, ...), say why it matters, and offer 2 to 5 short answer options that include \"Not sure\".");
  } else {
    parts.push("Task: produce the assessment. Give 2 to 5 possible causes ordered from most to least consistent with the evidence, safe preliminary checks, what information is still missing, and the limitations of this assessment.");
  }
  return parts.join("\n\n");
}

const PCT = /\b\d{1,3}(\.\d+)?\s?%(\s*(confiden|likel|probab|chance|certain))?/gi;
const clean = (s: unknown, max = 1200) => str(s, max).replace(PCT, "").replace(/\s{2,}/g, " ").trim();
const cleanList = (v: unknown, n = 8) => (Array.isArray(v) ? v.slice(0, n).map((x) => clean(x, 400)).filter(Boolean) : []);

function sanitiseQuestions(raw: Record<string, unknown>): QuestionsResult {
  const qs = Array.isArray(raw.questions) ? raw.questions.slice(0, 6) : [];
  return {
    symptoms: cleanList(raw.symptoms),
    questions: qs.map((q: Record<string, unknown>, i: number): FollowUpQuestion => ({
      id: clean(q.id, 20) || `q${i + 1}`,
      question: clean(q.question, 300),
      why: clean(q.why, 300),
      options: cleanList(q.options, 6),
    })).filter((q) => q.question),
    notes: cleanList(raw.notes, 4),
  };
}

function sanitiseAssessment(raw: Record<string, unknown>, cat: CatalogModel | null): AssessmentResult {
  const ids = new Set(cat?.components.map((c) => c.id) ?? []);
  const statuses = ["possible_cause", "needs_inspection", "insufficient_information"];
  const needs = ["required", "recommended", "optional"];
  const causes = Array.isArray(raw.possibleCauses) ? raw.possibleCauses.slice(0, 6) : [];
  return {
    summary: clean(raw.summary, 800),
    possibleCauses: causes.map((c: Record<string, unknown>): PossibleCause => {
      const cid = typeof c.componentId === "string" && ids.has(c.componentId) ? c.componentId : null;
      return {
        cause: clean(c.cause, 200),
        componentId: cid,
        componentName: clean(c.componentName, 120) || (cid ? cat!.components.find((x) => x.id === cid)!.name : "Unspecified component"),
        explanation: clean(c.explanation),
        supportingSymptoms: cleanList(c.supportingSymptoms),
        additionalInfoNeeded: cleanList(c.additionalInfoNeeded),
        recommendedNextStep: clean(c.recommendedNextStep, 600),
        status: statuses.includes(c.status as string) ? (c.status as PossibleCause["status"]) : "needs_inspection",
        professionalInspection: needs.includes(c.professionalInspection as string) ? (c.professionalInspection as PossibleCause["professionalInspection"]) : "recommended",
        replacementNote: clean(c.replacementNote, 400) || "Replacement may be necessary if confirmed by inspection. Confirm model compatibility before ordering parts.",
      };
    }).filter((c) => c.cause),
    safeChecks: (Array.isArray(raw.safeChecks) ? raw.safeChecks.slice(0, 6) : []).map((s: Record<string, unknown>) => ({
      check: clean(s.check, 400), why: clean(s.why, 400), reference: clean(s.reference, 300),
    })).filter((s) => s.check),
    informationGaps: cleanList(raw.informationGaps),
    limitations: cleanList(raw.limitations),
    safetyNotice: clean(raw.safetyNotice, 600) ||
      "Unplug the appliance before any check. Do not open panels or test electrical parts; contact a qualified technician.",
  };
}

function parseImage(dataUrl: string | null | undefined) {
  if (!dataUrl) return null;
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error("Image must be a JPEG, PNG, WebP or GIF.");
  if (m[2].length * 0.75 > MAX_IMAGE_BYTES) throw new Error("Image is larger than 4 MB.");
  return { media_type: m[1] as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: m[2] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");

  const userId = await requireUser(req);
  if (!userId) return fail(req, 401, "unauthorized", "Sign in to run an assessment.");

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) {
    return fail(req, 503, "ai_unconfigured", "Live AI assessment is not configured on the server (ANTHROPIC_API_KEY is not set).");
  }

  let raw: Record<string, unknown>;
  try { raw = await req.json(); } catch { return fail(req, 400, "bad_json", "Request body must be JSON."); }

  const product = (raw.product ?? {}) as Record<string, unknown>;
  const body: AssessRequest = {
    stage: raw.stage === "assessment" ? "assessment" : "questions",
    product: {
      brand: str(product.brand, 80), model: str(product.model, 80),
      variant: str(product.variant, 80) || null, category: str(product.category, 40),
      catalogId: str(product.catalogId, 80) || null,
    },
    description: str(raw.description, 2000),
    errorCode: str(raw.errorCode, 40),
    observations: str(raw.observations, 2000),
    answers: Array.isArray(raw.answers)
      ? raw.answers.slice(0, 8).map((a: Record<string, unknown>) => ({
        questionId: str(a.questionId, 20), question: str(a.question, 300), answer: str(a.answer, 300),
      }))
      : [],
    image: typeof raw.image === "string" ? raw.image : null,
  };
  if (!body.product.brand || !body.product.model) return fail(req, 400, "missing_product", "Select a product first.");
  if (body.description.length < 8) return fail(req, 400, "missing_description", "Describe the problem in a sentence or two.");

  let image;
  try { image = parseImage(body.image); } catch (e) { return fail(req, 400, "bad_image", (e as Error).message); }

  const cat = getCatalogModel(body.product.catalogId);
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (image) {
    content.push({ type: "image", source: { type: "base64", ...image } });
    content.push({ type: "text", text: "The photo above was supplied by the user. Describe only what is visible; do not over-interpret it." });
  }
  content.push({ type: "text", text: userBlock(body, cat) });

  const client = new Anthropic({ apiKey });
  try {
    // deno-lint-ignore no-explicit-any
    const params: any = {
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: body.stage === "questions" ? QUESTIONS_SCHEMA : ASSESSMENT_SCHEMA },
      },
      messages: [{ role: "user", content }],
    };
    const msg = await client.beta.messages.create(params);
    if (msg.stop_reason === "refusal") {
      return fail(req, 422, "ai_refused", "The AI service declined this request. Try rephrasing the description.");
    }
    if (msg.stop_reason === "max_tokens") {
      return fail(req, 502, "ai_truncated", "The AI response was cut off. Please retry.");
    }
    const text = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
    let parsed: Record<string, unknown>;
    try { parsed = JSON.parse(text); } catch {
      return fail(req, 502, "ai_bad_output", "The AI response could not be read. Please retry.");
    }
    if (body.stage === "questions") {
      return json(req, 200, { ok: true, mode: "live", model: msg.model, stage: "questions", result: sanitiseQuestions(parsed) });
    }
    return json(req, 200, { ok: true, mode: "live", model: msg.model, stage: "assessment", result: sanitiseAssessment(parsed, cat) });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return fail(req, 429, "ai_rate_limited", "The AI service is busy. Please retry shortly.");
    if (e instanceof Anthropic.AuthenticationError) return fail(req, 503, "ai_auth", "The server's AI credentials were rejected.");
    if (e instanceof Anthropic.APIError) return fail(req, 502, "ai_error", `AI service error (${e.status ?? "network"}).`);
    console.error("assess failed", e);
    return fail(req, 500, "internal", "Assessment failed unexpectedly.");
  }
});
