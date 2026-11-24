import React, { useCallback, useEffect } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { api, dayLabel, depotToday, Driver } from "@/src/api";
import LowRatingAlerts from "@/src/components/LowRatingAlerts";
import RatingsCard from "@/src/components/RatingsCard";
import DriverAwardCard from "@/src/components/DriverAwardCard";
import AlertTrends from "@/src/components/AlertTrends";
import ApologyCodes from "@/src/components/ApologyCodes";
import DailyDigest from "@/src/components/DailyDigest";
import { clearSession } from "@/src/session";
import DispatchPanel from "@/src/components/admin/DispatchPanel";
import OverviewDesktop from "@/src/components/admin/OverviewDesktop";
import { useDesktop } from "@/src/components/admin/DesktopShell";
import { queryClient } from "@/src/query-client";
import Badges, { Badge } from "@/src/components/Badges";
import type { SetupStatus } from "./setup";
import { Display, ErrorBlock, Header, Loading, Mono, Pill, statusTone, useToast } from "@/src/ui";
import { makeStyles, spacing, useTheme } from "@/src/theme";

type RouteRow = { id: string; name: string; status: string; total: number; completed: number; driver: Driver | null; planned_distance_m: number; service_date: string };
let setupOpened = false;
type Analytics = {
  drops_per_hour: number; avg_deviation_pct: number; delivered: number; failed: number; total_orders: number; unassigned: number;
  success_rate: number; geofence_arrival_pct: number; active_routes: number; avg_rating: number | null;
  routes: { id: string; name: string; drops_per_hour: number; deviation_pct: number | null; planned_km: number; actual_km: number }[];
};

export default function AdminDashboard() {
  return useDesktop() ? <OverviewDesktop /> : <PhoneDashboard />;
}

function PhoneDashboard() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const setup = useQuery({ queryKey: ["setup"], queryFn: () => api<SetupStatus>("/admin/setup") });
  useFocusEffect(useCallback(() => { setup.refetch(); }, [setup.refetch])); // banner count stays current
  useEffect(() => {
    // after the launch cleanup, open the setup guide automatically (once per app session) until it's done
    if (setup.data?.show && !setupOpened) {
      setupOpened = true;
      router.push("/admin/setup");
    }
  }, [setup.data?.show, router]);
  const an = useQuery({ queryKey: ["analytics"], queryFn: () => api<Analytics>("/analytics"), refetchInterval: 10000 });
  const routes = useQuery({ queryKey: ["routes"], queryFn: () => api<RouteRow[]>("/routes"), refetchInterval: 10000 });
  const cards = useQuery({
    queryKey: ["scorecards"],
    queryFn: () => api<{ driver: Driver; on_time_rate: number | null; drops_per_hour: number; delivered: number; avg_rating: number | null; trend: number[]; badges: Badge[] }[]>("/scorecards"),
  });

  const refresh = () => { an.refetch(); routes.refetch(); cards.refetch(); setup.refetch(); queryClient.invalidateQueries({ queryKey: ["dispatch-preview"] }); queryClient.invalidateQueries({ queryKey: ["zones"] }); };

  const reset = async () => {
    try {
      await api("/admin/reset", { method: "POST" });
      toast.show("DEMO DATA RESET");
      refresh();
    } catch (e: any) {
      toast.show(e.message, "red");
    }
  };

  const kpis = an.data ? [
    { k: "DROPS/HR", v: an.data.drops_per_hour, id: "kpi-drops-per-hour" },
    { k: "AVG DEVIATION", v: `${an.data.avg_deviation_pct}%`, id: "kpi-deviation" },
    { k: "DELIVERED", v: `${an.data.delivered}/${an.data.total_orders}`, id: "kpi-delivered" },
    { k: "SUCCESS", v: `${an.data.success_rate}%`, id: "kpi-success" },
    { k: "GEOFENCE ARRIVALS", v: `${an.data.geofence_arrival_pct}%`, id: "kpi-geofence" },
    { k: "UNASSIGNED", v: an.data.unassigned, id: "kpi-unassigned" },
    { k: "AVG RATING", v: an.data.avg_rating == null ? "—" : `${an.data.avg_rating}★`, id: "kpi-rating" },
  ] : [];

  return (
    <View style={s.root} testID="admin-dashboard-screen">
      <Header title="CONTROL CENTER" subtitle="Dispatch · Batching · Analytics" right={
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Pressable testID="admin-reset-button" onPress={reset} style={s.iconBtn}><Ionicons name="refresh" size={22} color={colors.onSurfaceInverse} /></Pressable>
          <Pressable testID="admin-sign-out-button" onPress={() => clearSession()} style={s.iconBtn}><Ionicons name="log-out" size={22} color={colors.onSurfaceInverse} /></Pressable>
        </View>
      } />
      {an.isLoading ? <Loading /> : an.error ? <ErrorBlock message={(an.error as Error).message} onRetry={refresh} /> : (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}>
          {setup.data?.show ? (
            <Pressable testID="admin-setup-banner" onPress={() => router.push("/admin/setup")} style={({ pressed }) => [s.row, { backgroundColor: pressed ? colors.surfaceTertiary : colors.brandPrimary }]}>
              <Ionicons name="flag" size={24} color={colors.onBrandPrimary} />
              <View style={{ flex: 1, gap: 2 }}>
                <Display style={[s.rowTitle, { color: colors.onBrandPrimary }]}>FINISH SETTING UP</Display>
                <Mono style={[s.meta, { color: colors.onBrandPrimary }]}>{Object.values(setup.data.steps).filter(Boolean).length} of 3 done · prices, first store, first driver</Mono>
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.onBrandPrimary} />
            </Pressable>
          ) : null}
          {([["/admin/deliveries", "cube", "DELIVERIES & SEARCH", "Find any order by name, address or tracking code"],
            ["/admin/live", "navigate", "LIVE TRACKING", "Every driver on a map"],
            ["/admin/earnings", "cash", "DRIVER EARNINGS", "Estimated weekly pay per driver"]] as const).map(([href, icon, title, meta]) => (
            <Pressable key={href} testID={`admin-link-${href.split("/").pop()}`} onPress={() => router.push(href)} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
              <Ionicons name={icon} size={24} color={colors.onSurface} />
              <View style={{ flex: 1, gap: 2 }}><Display style={s.rowTitle}>{title}</Display><Mono style={s.meta}>{meta}</Mono></View>
              <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
            </Pressable>
          ))}
          <Pressable testID="admin-merchant-accounts-link" onPress={() => router.push("/admin/merchants")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="storefront" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>MERCHANT ACCOUNTS</Display>
              <Mono style={s.meta}>Create store logins · reset passwords · admin sign-in</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-driver-accounts-link" onPress={() => router.push("/admin/drivers")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="key" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>DRIVER PINS</Display>
              <Mono style={s.meta}>Set or reset each driver&apos;s 6-digit sign-in PIN</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-pricing-link" onPress={() => router.push("/admin/pricing")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="pricetag" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>PRICING & BILLING</Display>
              <Mono style={s.meta}>Per-drop fee · distance · priority surcharge · store rates</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-invoices-link" onPress={() => router.push("/admin/invoices")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="receipt" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>INVOICES</Display>
              <Mono style={s.meta}>Mark paid · HST and business details</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-reviews-link" onPress={() => router.push("/admin/reviews")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="chatbubbles" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>SHOP REVIEWS</Display>
              <Mono style={s.meta}>Quotes shown on the public landing page</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-signups-link" onPress={() => router.push("/admin/signups")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="person-add" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>SIGN-UP REQUESTS</Display>
              <Mono style={s.meta}>Approve new shops and call back website visitors</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-privacy-link" onPress={() => router.push("/admin/privacy")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="shield-checkmark" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>PRIVACY & AUDIT LOG</Display>
              <Mono style={s.meta}>Who accessed what, and how long records are kept</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-crashes-link" onPress={() => router.push("/admin/crashes")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="bug" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>CRASH REPORTS</Display>
              <Mono style={s.meta}>Errors the app reported from phones</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-terms-link" onPress={() => router.push("/admin/terms")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="document-text" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>TERMS ACCEPTANCE</Display>
              <Mono style={s.meta}>Which stores and drivers accepted the latest terms</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-launch-cleanup-link" onPress={() => router.push("/admin/launch")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="rocket" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>LAUNCH CLEANUP</Display>
              <Mono style={s.meta}>Remove all sample data before going live</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-customer-payments-link" onPress={() => router.push("/admin/payments")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="cash" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>CUSTOMER PAYMENTS</Display>
              <Mono style={s.meta}>Order payments, refunds & store cards</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="admin-reviewer-kit-link" onPress={() => router.push("/admin/reviewer")} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="logo-google-playstore" size={24} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}>
              <Display style={s.rowTitle}>PLAY STORE REVIEWER</Display>
              <Mono style={s.meta}>Test store, driver and route for Google&apos;s review</Mono>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
          <Mono style={s.section}>DAILY OPS DIGEST</Mono>
          <DailyDigest />
          <LowRatingAlerts notify={toast.show} />
          <Mono style={s.section}>CUSTOMER RATINGS · ALL STORES</Mono>
          <RatingsCard />
          <Mono style={s.section}>DRIVER OF THE MONTH</Mono>
          <DriverAwardCard notify={toast.show} />
          <Mono style={s.section}>LOW RATING TRENDS · 7 DAYS</Mono>
          <AlertTrends notify={toast.show} />
          <Mono style={s.section}>APOLOGY CODES · USAGE & SPEND</Mono>
          <ApologyCodes notify={toast.show} />
          <Mono style={s.section}>ANALYTICS</Mono>
          <View style={s.grid}>
            {kpis.map((x, i) => (
              <View key={x.k} style={[s.kpi, i % 2 === 0 && { borderRightWidth: 2, borderColor: colors.border }]} testID={x.id}>
                <Mono style={s.kpiLabel}>{x.k}</Mono>
                <Display style={[s.kpiVal, i === 0 && { color: colors.brandPrimary }]}>{x.v}</Display>
              </View>
            ))}
          </View>

          <Mono style={s.section}>DRIVER SCORECARDS · LAST 7 DAYS</Mono>
          {cards.data?.map((c, i) => (
            <Pressable key={c.driver.id} testID={`scorecard-${c.driver.id}`} onPress={() => router.push(`/driver/summary/${c.driver.id}`)} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
              <Display style={[s.rank, i === 0 && { color: colors.brandPrimary }]}>{i + 1}</Display>
              <View style={{ flex: 1, gap: 4 }}>
                <Display style={s.rowTitle}>{c.driver.name}</Display>
                <Badges badges={c.badges} testIDPrefix={`scorecard-${c.driver.id}-badge`} />
                <Mono style={s.meta}>
                  {c.on_time_rate == null ? "—" : `${c.on_time_rate}%`} ON-TIME · {c.drops_per_hour}/HR · {c.delivered} DROPS · {c.avg_rating ? `${c.avg_rating}★` : "NO RATINGS"}
                </Mono>
              </View>
              <View style={s.spark}>
                {c.trend.map((v, j) => (
                  <View key={j} style={[s.sparkBar, { height: 4 + (v / Math.max(1, ...c.trend)) * 24, backgroundColor: j === c.trend.length - 1 ? colors.brandPrimary : colors.surfaceInverse }]} />
                ))}
              </View>
            </Pressable>
          ))}

          <Mono style={s.section}>ROUTES</Mono>
          {routes.data?.length === 0 ? <Mono style={s.emptyText}>NO ACTIVE ROUTES</Mono> : null}
          {routes.data?.map((r) => {
            const ar = an.data?.routes.find((x) => x.id === r.id);
            return (
              <Pressable key={r.id} testID={`admin-route-${r.name.split(" ")[0]}`} onPress={() => router.push(`/admin/route/${r.id}`)} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
                    <Display style={s.rowTitle}>{r.name}</Display>
                    <Pill label={r.status} tone={statusTone(r.status)} />
                  </View>
                  <Mono style={s.meta}>{r.service_date !== depotToday() ? `${dayLabel(r.service_date)} · ` : ""}{r.driver?.name ?? "UNASSIGNED"} · {r.completed}/{r.total} DROPS · {(r.planned_distance_m / 1000).toFixed(1)} KM PLAN</Mono>
                  {ar ? <Mono style={s.meta}>{ar.drops_per_hour} DROPS/HR · DEV {ar.deviation_pct ?? "—"}{ar.deviation_pct != null ? "%" : ""} · {ar.actual_km} KM DRIVEN</Mono> : null}
                </View>
                <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
              </Pressable>
            );
          })}

          <DispatchPanel onDone={refresh} notify={toast.show} />
        </ScrollView>
      )}
      {toast.node}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.onSurfaceInverse },
  section: { padding: spacing.lg, fontSize: 12, fontWeight: "700", letterSpacing: 2, borderBottomWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  kpi: { width: "50%", padding: spacing.lg, gap: spacing.xs, borderBottomWidth: 2, borderColor: c.border },
  kpiLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 1, color: c.muted },
  kpiVal: { fontSize: 30, letterSpacing: -1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderBottomWidth: 2, borderColor: c.border },
  rowTitle: { fontSize: 18 },
  rank: { fontSize: 26, width: 28 },
  spark: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 30 },
  sparkBar: { width: 5 },
  meta: { fontSize: 11, color: c.muted },
  emptyText: { padding: spacing.lg, fontSize: 13, color: c.muted },
  zone: { padding: spacing.lg, gap: spacing.md, borderBottomWidth: 2, borderColor: c.border },
  chip: { height: 36, flexShrink: 0, paddingHorizontal: spacing.md, borderWidth: 2, borderColor: c.border, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "700" },
}));
