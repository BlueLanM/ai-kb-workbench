import { NextResponse } from "next/server";
import { getServerSettingsStatus } from "@/lib/llm";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(getServerSettingsStatus());
}
