import React from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/src/api";
import LiveMap from "@/src/components/admin/LiveMap";
import { useDesktop } from "@/src/components/admin/DesktopShell";
import { ErrorBlock, Header, Loading, Mono, Pill } from "@/src/ui";
import { makeStyles, spacing, useTheme } from "@/src/theme";

type Row = { id: string; name: string; vehicle: string | null; lat: number | null; lng: number | null; updated_at: string | null;
  route: { route_id: string; route_name: string; status: string; total: number; done: number; next_address: string | null; remaining: { lat: number; lng: number }[] } | null };

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// Admin: every driver on a live map (refreshes every 10 s). Positions only update while the driver's app is open.
export default function AdminLive() {
  const s = useStyles();
  const router = useRouter();
  const desktop = useDesktop();
  const { height } = useWindowDimensions();
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ["live-drivers"], queryFn: () => api<Row[]>("/admin/live-drivers"), refetchInterval: 10000 });
  const drivers = (q.data ?? []).map((d) => ({ id: d.id, name: d.name, lat: d.lat, lng: d.lng, active: d.route?.status === "active", remaining: d.route?.remaining ?? [] }));

  const list = (
    <ScrollView style={desktop ? s.sideList : undefined}>
      {q.data?.map((d) => (
        <Pressable key={d.id} testID={`live-driver-${d.id}`} disabled={!d.route} onPress={() => d.route && router.push(`/admin/route/${d.route.route_id}`)}
          style={({ hovered }: any) => [s.row, hovered && d.route && { backgroundColor: colors.surfaceTertiary }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Mono style={s.name}>{d.name}{d.vehicle ? ` · ${d.vehicle}` : ""}</Mono>
            <Mono style={s.meta}>{d.route ? `${d.route.route_name} · ${d.route.done}/${d.route.total} stops` : "No route today"}</Mono>
            {d.route?.next_address && d.route.status === "active" ? <Mono style={s.meta} numberOfLines={1}>Next: {d.route.next_address}</Mono> : null}
            <Mono style={s.meta}>Location {ago(d.updated_at)}</Mono>
          </View>
          <Pill label={d.route?.status === "active" ? "on route" : d.route ? "planned" : "off"} tone={d.route?.status === "active" ? "red" : "light"} />
        </Pressable>
      ))}
    </ScrollView>
  );

  return (
    <View style={s.root} testID="admin-live-screen">
      <Header title="LIVE TRACKING" subtitle="Red = on route, solid line = stops still to do · dashed = planned for today · updates every 10 s" />
      {q.isLoading ? <Loading /> : q.error ? <ErrorBlock message={(q.error as Error).message} onRetry={q.refetch} /> : desktop ? (
        <View style={{ flex: 1, flexDirection: "row", gap: spacing.lg, padding: spacing.lg }}>
          <View style={{ flex: 1 }}><LiveMap drivers={drivers} height={Math.max(420, height - 190)} /></View>
          <View style={{ width: 340, borderWidth: 2, borderColor: colors.border }}>{list}</View>
        </View>
      ) : (
        <ScrollView>
          <LiveMap drivers={drivers} height={320} />
          {list}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  sideList: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderBottomWidth: 2, borderColor: c.border },
  name: { fontSize: 14, fontWeight: "700" },
  meta: { fontSize: 11, color: c.muted },
}));
