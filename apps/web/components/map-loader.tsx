"use client";

import dynamic from "next/dynamic";

// Leaflet needs the browser's window object, so the map is never rendered on the server.
export const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <div className="h-[440px] animate-pulse rounded-xl bg-bg" />,
});
