import React from "react";
import RouteMap, { MapMarker } from "@/src/components/RouteMap";

export type LiveDriver = { id: string; name: string; lat: number | null; lng: number | null; active: boolean; remaining: { lat: number; lng: number }[] };

// Phone: the app's normal map (Apple Maps on iOS, OpenStreetMap on Android). It draws one line, so it shows the
// first on-route driver's remaining stops; the computer map draws every driver's.
export default function LiveMap({ drivers, height }: { drivers: LiveDriver[]; height: number }) {
  const markers: MapMarker[] = drivers.filter((d) => d.lat != null && d.lng != null)
    .map((d) => ({ id: d.id, lat: d.lat as number, lng: d.lng as number, label: d.name.split(" ")[0].toUpperCase(), tone: d.active ? "red" : "dark" }));
  const lead = drivers.find((d) => d.active && d.lat != null && d.remaining.length);
  const path = lead ? [{ lat: lead.lat as number, lng: lead.lng as number }, ...lead.remaining] : [];
  return <RouteMap testID="live-map" markers={markers} path={path} height={height} />;
}
