import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { useTheme } from "@/src/theme";
import type { LiveDriver } from "@/src/components/admin/LiveMap";

// Web (computer): real street map — Leaflet + OpenStreetMap in a sandboxed frame; positions are posted in, no page reloads.
const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<style>html,body,#m{margin:0;height:100%;background:#eee}.pin{position:absolute;transform:translate(-50%,-50%);font:700 12px monospace;color:#fff;padding:5px 8px;border:2px solid #fff;white-space:nowrap}</style>
</head><body><div id="m"></div><script>
var map=L.map('m').setView([43.45,-80.49],12);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap contributors'}).addTo(map);
var layer=L.layerGroup().addTo(map),fitted=false;
window.addEventListener('message',function(e){var d=e.data;if(!d||d.type!=='drivers')return;layer.clearLayers();var pts=[];
 d.drivers.forEach(function(x){if(x.stops.length){var line=[[x.lat,x.lng]].concat(x.stops);
   L.polyline(line,{color:x.color,weight:x.active?4:3,opacity:x.active?0.9:0.55,dashArray:x.active?null:'6 6'}).addTo(layer);
   x.stops.forEach(function(p,i){pts.push(p);L.circleMarker(p,{radius:i===0?7:5,color:'#fff',weight:2,fillColor:x.color,fillOpacity:1}).addTo(layer)})}});
 d.drivers.forEach(function(x){pts.push([x.lat,x.lng]);L.marker([x.lat,x.lng],{icon:L.divIcon({className:'',iconSize:[0,0],
  html:'<div class="pin" style="background:'+x.color+'">'+x.label.replace(/</g,'&lt;')+'</div>'})}).addTo(layer)});
 if(pts.length&&!fitted){fitted=true;if(pts.length===1)map.setView(pts[0],14);else map.fitBounds(pts,{padding:[50,50],maxZoom:15})}});
parent.postMessage({type:'live-map-ready'},'*');
</script></body></html>`;

export default function LiveMap({ drivers, height }: { drivers: LiveDriver[]; height: number }) {
  const { colors } = useTheme();
  const ref = useRef<HTMLIFrameElement | null>(null);
  const placed = drivers.filter((d) => d.lat != null && d.lng != null).sort((a, b) => Number(a.active) - Number(b.active)); // active drawn last = on top
  const seen: Record<string, number> = {};
  const payload = {
    type: "drivers",
    drivers: placed.map((d) => {
      const key = `${(d.lat as number).toFixed(4)},${(d.lng as number).toFixed(4)}`;
      const n = (seen[key] = (seen[key] ?? -1) + 1); // drivers at the same spot (e.g. all at the depot) fan out downwards
      return { lat: (d.lat as number) - n * 0.0012, lng: d.lng, label: d.name, active: d.active, stops: d.remaining.map((p) => [p.lat, p.lng]),
        color: d.active ? colors.brandPrimary : colors.surfaceInverse };
    }),
  };
  const json = JSON.stringify(payload);
  const latest = useRef(json);
  latest.current = json;

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "live-map-ready" && e.source === ref.current?.contentWindow) ref.current?.contentWindow?.postMessage(JSON.parse(latest.current), "*");
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);
  useEffect(() => { ref.current?.contentWindow?.postMessage(JSON.parse(json), "*"); }, [json]);

  return (
    <View style={{ height, borderWidth: 2, borderColor: colors.border }} testID="live-map">
      {React.createElement("iframe", { ref, srcDoc: HTML, title: "Live driver map", sandbox: "allow-scripts", style: { border: 0, width: "100%", height: "100%" } })}
    </View>
  );
}
