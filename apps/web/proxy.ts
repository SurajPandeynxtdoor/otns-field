import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { publicEnvProblems, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./lib/env";

// Runs before every page: keeps the Supabase login fresh and sends signed-out visitors to /login.
export async function proxy(request: NextRequest) {
  // If the Supabase settings are missing or mistyped, let /setup explain what to do instead of crashing.
  if (publicEnvProblems().length) {
    return request.nextUrl.pathname.startsWith("/setup") ? NextResponse.next() : NextResponse.redirect(new URL("/setup", request.url));
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  const p = request.nextUrl.pathname;
  const isLogin = p.startsWith("/login") || p.startsWith("/setup");
  if (!data.user && !isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
