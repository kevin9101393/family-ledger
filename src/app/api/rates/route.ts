import { NextResponse } from "next/server";
import { getRatesToBase } from "@/lib/rates";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const base = (searchParams.get("base") || "TWD").toUpperCase();
  const data = await getRatesToBase(base);
  return NextResponse.json(data);
}
