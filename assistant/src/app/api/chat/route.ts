import previewResult from "@/generated/preview-result.json";
import librarySpec from "@/generated/spec.json";
import { buildAnswer } from "@/lib/archway/answer";
import { draftAndCheck, type ArchwayResult } from "@/lib/archway/client";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  stepCountIs,
  streamText,
  tool,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { z } from "zod";

// The generated spec carries the library and its prompt options; generateSystemPrompt takes them separately.
const { promptOptions, ...library } = librarySpec;

export const runtime = "nodejs";
// Archway's draft-and-check loop can take a few minutes.
export const maxDuration = 300;

const ARCHWAY_RULES = [
  "You are the Archway Assistant. Archway is an architecture canvas with its own rule engine. You never score, grade or judge a design yourself.",
  "When the user asks to design, draft, build, connect, redraw or check a system, call draft_and_check once with their request in their own words. Do not answer such a request from your own knowledge.",
  "draft_and_check returns answer_openui, a finished openui-lang program built from the rule engine's result. Your whole reply must be answer_openui exactly as returned: same statements, same numbers, same titles. Add nothing before or after it.",
  "For any other question, such as what a finding means, answer normally and briefly. Never state a health score, a count or a finding that did not come from draft_and_check in this conversation.",
];

const tools = {
  draft_and_check: tool({
    description:
      "Ask Archway to draft an architecture for the request, check it with Archway's rule engine and repair it. " +
      "Returns answer_openui: the graded result, ready to show. Use for every request to design or check a system.",
    inputSchema: z.object({
      request: z.string().trim().min(1).max(2000).describe("The user's request, in their own words."),
    }),
    execute: async ({ request }, { abortSignal }) => {
      const outcome = await draftAndCheck(request, { signal: abortSignal });
      return { answer_openui: buildAnswer(outcome, { request }) };
    },
  }),
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * No OpenAI key: no model runs. The answer is Archway's built-in template as graded by the real
 * rule engine (src/generated/preview-result.json, written by `npm run preview:data`), streamed
 * line by line the way a model's answer would arrive, and labelled "Preview mode" on screen.
 */
function previewResponse(signal: AbortSignal) {
  const answer = buildAnswer({ kind: "result", result: previewResult as ArchwayResult }, { preview: true });
  const id = generateId();
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: "start" });
      writer.write({ type: "text-start", id });
      for (const line of answer.split("\n")) {
        if (signal.aborted) break;
        writer.write({ type: "text-delta", id, delta: line + "\n" });
        await sleep(25);
      }
      writer.write({ type: "text-end", id });
      writer.write({ type: "finish" });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

export async function POST(req: Request) {
  const payload = (await req.json()) as { messages?: UIMessage[] };
  if (!Array.isArray(payload.messages)) {
    return Response.json({ error: "messages must be an array" }, { status: 400 });
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return previewResponse(req.signal);

  const openai = createOpenAI({ baseURL: process.env.OPENAI_BASE_URL, apiKey });
  const result = streamText({
    model: openai.chat(process.env.OPENAI_MODEL ?? "gpt-5.2"),
    system: generateSystemPrompt({
      library,
      promptOptions: {
        ...promptOptions,
        additionalRules: [...(promptOptions.additionalRules ?? []), ...ARCHWAY_RULES],
      },
    }),
    messages: await convertToModelMessages(payload.messages),
    tools,
    stopWhen: stepCountIs(5),
    abortSignal: req.signal,
  });

  // Preserve the AI SDK's native UIMessage stream. The frontend adapter uses
  // the AI SDK itself to decode it before mapping chunks into OpenUI events.
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
