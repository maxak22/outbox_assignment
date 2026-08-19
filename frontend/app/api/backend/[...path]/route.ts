import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";

/**
 * Same-origin proxy the browser actually talks to. The real Express API
 * (BACKEND_URL) is never called directly from client JS — this route runs
 * server-side, so it can check the NextAuth session (the browser only ever
 * holds an httpOnly cookie, never the raw token) and attach the internal
 * key that authorizes the request on the Express side. An unauthenticated
 * request never reaches Postgres/BullMQ at all.
 */
async function proxy(req: NextRequest, { params }: { params: { path: string[] } }) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // params.path already starts with "api" (client calls hit
  // /api/backend/api/schedule, etc.), so no extra "/api/" segment here.
  const targetUrl = `${BACKEND_URL}/${params.path.join("/")}${req.nextUrl.search}`;

  const init: RequestInit = {
    method: req.method,
    headers: {
      "Content-Type": "application/json",
      "x-internal-api-key": INTERNAL_API_KEY,
    },
  };

  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.text();
  }

  const backendRes = await fetch(targetUrl, init);
  const body = await backendRes.text();

  return new NextResponse(body, {
    status: backendRes.status,
    headers: { "Content-Type": backendRes.headers.get("content-type") ?? "application/json" },
  });
}

export { proxy as GET, proxy as POST };
