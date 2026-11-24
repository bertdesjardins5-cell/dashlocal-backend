import React from "react";
import RouteMap, { MapMarker } from "@/src/components/RouteMap";

export type LiveDriver = { id: string; name: string; lat: number | null; lng: number | null; active: boolean };

// Phone: the app's normal map (Apple Maps on iOS, OpenStreetMap on Android).
export default function LiveMap({ drivers, height }: { drivers: LiveDriver[]; height: number }) {
  const markers: MapMarker[] = drivers.filter((d) => d.lat != null && d.lng != null)
    .map((d) => ({ id: d.id, lat: d.lat as number, lng: d.lng as number, label: d.name.split(" ")[0].toUpperCase(), tone: d.active ? "red" : "dark" }));
  return <RouteMap testID="live-map" markers={markers} height={height} />;
}
