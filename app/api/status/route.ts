import { llmInfo } from "@/src/ai/llm";
export const dynamic = "force-dynamic";
export function GET() { return Response.json(llmInfo()); }
