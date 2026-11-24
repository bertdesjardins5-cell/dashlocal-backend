import React from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, depotToday, Driver } from "@/src/api";
import AutoDispatch from "@/src/components/AutoDispatch";
import DailyDigest from "@/src/components/DailyDigest";
import LowRatingAlerts from "@/src/components/LowRatingAlerts";
import RatingsCard from "@/src/components/RatingsCard";
import DriverAwardCard from "@/src/components/DriverAwardCard";
import { queryClient } from "@/src/query-client";
import { Display, Mono, Pill, statusTone, useToast } from "@/src/ui";
import { makeStyles, spacing, useTheme } from "@/src/theme";

type RouteRow = { id: string; name: string; status: string; total: number; completed: number; driver: Driver | null; service_date: string };
type Analytics = { delivered: number; failed: number; total_orders: number; unassigned: number; drops_per_hour: number; success_rate: number; avg_rating: number | null };

// Desktop Control Center overview: today's numbers across the top, dispatch and driver activity side by side.
export default function OverviewDesktop() {
  const s = useStyles();
  const router = useRouter();
  const { colors } = useTheme();
  const toast = useToast();
  const an = useQuery({ queryKey: ["analytics"], queryFn: () => api<Analytics>("/analytics"), refetchInterval: 10000 });
  const routes = useQuery({ queryKey: ["routes"], queryFn: () => api<RouteRow[]>("/routes"), refetchInterval: 10000 });
  const refresh = () => { an.refetch(); routes.refetch(); queryClient.invalidateQueries({ queryKey: ["dispatch-preview"] }); queryClient.invalidateQueries({ queryKey: ["zones"] }); };

  const today = (routes.data ?? []).filter((r) => r.service_date === depotToday());
  const inTransit = today.filter((r) => r.status === "active").reduce((n, r) => n + (r.total - r.completed), 0);
  const a = an.data;
  const stats = [
    { k: "Orders", v: a?.total_orders, id: "stat-orders" },
    { k: "Unassigned", v: a?.unassigned, id: "stat-unassigned", red: true },
    { k: "In transit", v: a ? inTransit : undefined, id: "stat-in-transit" },
    { k: "Delivered", v: a?.delivered, id: "stat-delivered" },
    { k: "Failed", v: a?.failed, id: "stat-failed" },
    { k: "Drops / hr", v: a?.drops_per_hour, id: "stat-drops-hr" },
  ];

  return (
    <View style={{ flex: 1 }} testID="admin-dashboard-screen">
      <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}>
        <Display style={s.h1}>Today&apos;s operations</Display>
        <View style={s.stats}>
          {stats.map((x) => (
            <View key={x.k} style={s.stat} testID={x.id}>
              <Mono style={s.statLabel}>{x.k.toUpperCase()}</Mono>
              <Display style={[s.statVal, x.red && !!x.v && { color: colors.brandPrimary }]}>{x.v ?? "—"}</Display>
            </View>
          ))}
        </View>

        <View style={s.cols}>
          <View style={[s.card, { flex: 3 }]} testID="overview-dispatch">
            <View style={s.cardHead}>
              <Mono style={s.cardTitle}>DISPATCH BY ZONE · TODAY</Mono>
              <Pressable testID="overview-open-dispatch" onPress={() => router.navigate("/admin/dispatch")}><Mono style={s.link}>MANUAL & OTHER DAYS →</Mono></Pressable>
            </View>
            <AutoDispatch day={depotToday()} onDone={refresh} notify={toast.show} />
          </View>
          <View style={[s.card, { flex: 2 }]} testID="overview-driver-activity">
            <View style={s.cardHead}>
              <Mono style={s.cardTitle}>DRIVER ACTIVITY</Mono>
              <Pressable testID="overview-open-live" onPress={() => router.navigate("/admin/live")}><Mono style={s.link}>LIVE MAP →</Mono></Pressable>
            </View>
            {routes.data && !routes.data.length ? <Mono style={s.empty}>No routes yet today.</Mono> : null}
            {routes.data?.map((r) => (
              <Pressable key={r.id} testID={`activity-${r.id}`} onPress={() => router.push(`/admin/route/${r.id}`)}
                style={({ hovered }: any) => [s.row, hovered && { backgroundColor: colors.surfaceTertiary }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Display style={s.rowTitle}>{r.driver?.name ?? "Unassigned"}</Display>
                  <Mono style={s.meta}>{r.name} · {r.completed}/{r.total} stops{r.service_date !== depotToday() ? ` · ${r.service_date}` : ""}</Mono>
                </View>
                <Pill label={r.status === "active" ? "on route" : r.status} tone={statusTone(r.status)} />
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.cols}>
          <View style={[s.card, { flex: 1 }]}><Mono style={[s.cardTitle, s.pad]}>DAILY OPS DIGEST</Mono><DailyDigest /><LowRatingAlerts notify={toast.show} /></View>
          <View style={[s.card, { flex: 1 }]}><Mono style={[s.cardTitle, s.pad]}>CUSTOMER RATINGS</Mono><RatingsCard /><Mono style={[s.cardTitle, s.pad]}>DRIVER OF THE MONTH</Mono><DriverAwardCard notify={toast.show} /></View>
        </View>
      </ScrollView>
      {toast.node}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  page: { padding: spacing.xl, gap: spacing.lg, paddingBottom: spacing.xxxl },
  h1: { fontSize: 26 },
  stats: { flexDirection: "row", gap: spacing.md },
  stat: { flex: 1, borderWidth: 2, borderColor: c.border, padding: spacing.lg, gap: spacing.xs },
  statLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 1, color: c.muted },
  statVal: { fontSize: 34, letterSpacing: -1 },
  cols: { flexDirection: "row", gap: spacing.lg, alignItems: "flex-start" },
  card: { borderWidth: 2, borderColor: c.border, overflow: "hidden" },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.lg, borderBottomWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  cardTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 2 },
  pad: { padding: spacing.lg, borderBottomWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  link: { fontSize: 12, fontWeight: "700", color: c.brandPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 2, borderColor: c.border },
  rowTitle: { fontSize: 16 },
  meta: { fontSize: 11, color: c.muted },
  empty: { padding: spacing.lg, fontSize: 13, color: c.muted },
}));
