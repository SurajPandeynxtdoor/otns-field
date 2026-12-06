"use client";

import "leaflet/dist/leaflet.css";

import type { LatLngBoundsExpression } from "leaflet";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from "react-leaflet";

export type MapOutlet = { id: string; name: string; lat: number; lng: number; color?: string; flag?: boolean; label?: string };
export type MapTrail = { id: string; name: string; color: string; points: [number, number][] };

/** OpenStreetMap with rep GPS trails and outlet dots. Loaded only in the browser (see map-loader.tsx). */
export default function RouteMap({ outlets: all, trails, height = 440 }: { outlets: MapOutlet[]; trails: MapTrail[]; height?: number }) {
  const outlets = all.filter((o) => Number.isFinite(o.lat) && Number.isFinite(o.lng) && (o.lat !== 0 || o.lng !== 0));
  const pts: [number, number][] = [...outlets.map((o) => [o.lat, o.lng] as [number, number]), ...trails.flatMap((t) => t.points)];
  if (!pts.length) return <div className="grid place-items-center rounded-xl bg-bg text-sm text-muted" style={{ height }}>No locations yet</div>;
  const lats = pts.map((p) => p[0]);
  const lngs = pts.map((p) => p[1]);
  const bounds: LatLngBoundsExpression = [
    [Math.min(...lats), Math.min(...lngs)],
    [Math.max(...lats), Math.max(...lngs)],
  ];

  return (
    <MapContainer bounds={bounds} boundsOptions={{ padding: [24, 24] }} style={{ height, borderRadius: 12 }} scrollWheelZoom={false}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {outlets.map((o) => (
        <CircleMarker key={o.id} center={[o.lat, o.lng]} radius={o.color ? 6 : 4} pathOptions={{ color: o.flag ? "#e09a00" : o.color ?? "#6b5d63", weight: o.flag ? 3 : 1, fillColor: o.color ?? "#6b5d63", fillOpacity: o.color ? 0.95 : 0.35 }}>
          <Tooltip>{o.label ?? o.name}</Tooltip>
        </CircleMarker>
      ))}
      {trails.map((t) =>
        t.points.length ? (
          <Polyline key={t.id} positions={t.points} pathOptions={{ color: t.color, weight: 3, opacity: 0.85 }}>
            <Tooltip sticky>{t.name}</Tooltip>
          </Polyline>
        ) : null,
      )}
      {trails.map((t) =>
        t.points.length ? (
          <CircleMarker key={t.id + "-now"} center={t.points[t.points.length - 1]} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: t.color, fillOpacity: 1 }}>
            <Tooltip permanent direction="top" offset={[0, -8]}>
              {t.name}
            </Tooltip>
          </CircleMarker>
        ) : null,
      )}
    </MapContainer>
  );
}
