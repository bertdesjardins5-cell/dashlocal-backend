import React, { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, dayLabel, depotToday } from "@/src/api";
import { ErrorBlock, Header, Loading, Mono, Pill, statusTone } from "@/src/ui";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

type Delivery = { id: string; tracking_code: string; customer_name: string; address: string; status: string; route_id: string | null; route_name: string | null;
  driver_name: string | null; merchant_name: string | null; day: string | null; window_start?: string; window_end?: string; priority?: boolean };
const FILTERS = [["", "ALL"], ["unassigned", "UNASSIGNED"], ["pending", "PENDING"], ["arrived", "AT DOOR"], ["delivered", "DELIVERED"], ["failed", "FAILED"]] as const;

// Admin: today's deliveries, or search any day by customer name, address or tracking code (e.g. when someone calls).
export default function AdminDeliveries() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(params.q ?? "");
  const [q, setQ] = useState(params.q ?? "");
  const [status, setStatus] = useState("");
  useEffect(() => { setText(params.q ?? ""); setQ(params.q ?? ""); }, [params.q]);
  const list = useQuery({
    queryKey: ["admin-deliveries", q, status],
    queryFn: () => api<Delivery[]>(`/admin/deliveries?q=${encodeURIComponent(q)}${status ? `&status=${status}` : ""}`),
    refetchInterval: q ? false : 15000,
  });

  return (
    <View style={s.root} testID="admin-deliveries-screen">
      <Header title="DELIVERIES" subtitle={q ? `Search results for “${q}” · all days` : `Today · ${dayLabel(depotToday())}`} />
      <View style={s.bar}>
        <TextInput testID="deliveries-search-input" value={text} onChangeText={setText} onSubmitEditing={() => setQ(text.trim())} returnKeyType="search"
          placeholder="Customer name, address or tracking number" placeholderTextColor={colors.muted} style={s.input} />
        {q ? <Pressable testID="deliveries-clear" onPress={() => { setText(""); setQ(""); }} style={s.clear}><Mono style={s.clearText}>CLEAR</Mono></Pressable> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filters} contentContainerStyle={{ gap: spacing.sm, alignItems: "center", paddingHorizontal: spacing.lg }}>
        {FILTERS.map(([k, label]) => (
          <Pressable key={k || "all"} testID={`deliveries-filter-${k || "all"}`} onPress={() => setStatus(k)} style={[s.chip, status === k && { backgroundColor: colors.surfaceInverse }]}>
            <Mono style={[s.chipText, status === k && { color: colors.onSurfaceInverse }]}>{label}</Mono>
          </Pressable>
        ))}
      </ScrollView>
      {list.isLoading ? <Loading /> : list.error ? <ErrorBlock message={(list.error as Error).message} onRetry={list.refetch} /> : (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { list.refetch(); }} />}>
          <Mono style={s.count} testID="deliveries-count">{list.data?.length ?? 0} DELIVER{list.data?.length === 1 ? "Y" : "IES"}{list.data?.length === 100 ? " (FIRST 100)" : ""}</Mono>
          {list.data?.length === 0 ? <Mono style={s.empty}>{q ? "Nothing matches that search." : "No deliveries for today yet."}</Mono> : null}
          {list.data?.map((d) => (
            <Pressable key={d.id} testID={`delivery-${d.tracking_code}`} disabled={!d.route_id} onPress={() => d.route_id && router.push(`/admin/route/${d.route_id}`)}
              style={({ hovered }: any) => [s.row, hovered && d.route_id && { backgroundColor: colors.surfaceTertiary }]}>
              <Mono style={s.code}>{d.tracking_code}</Mono>
              <View style={{ flex: 2, gap: 2 }}>
                <Mono style={s.name}>{d.customer_name}{d.priority ? "  · PRIORITY" : ""}</Mono>
                <Mono style={s.meta} numberOfLines={1}>{d.address}</Mono>
              </View>
              <View style={{ flex: 1.4, gap: 2 }}>
                <Mono style={s.meta} numberOfLines={1}>{d.merchant_name ?? "Direct order"}</Mono>
                <Mono style={s.meta} numberOfLines={1}>{d.day ? dayLabel(d.day) : "—"}{d.window_start ? ` · ${d.window_start}–${d.window_end}` : ""}</Mono>
              </View>
              <View style={{ flex: 1.4, gap: 2 }}>
                <Mono style={s.meta} numberOfLines={1}>{d.driver_name ?? "No driver"}</Mono>
                <Mono style={s.meta} numberOfLines={1}>{d.route_name ?? "Not on a route"}</Mono>
              </View>
              <Pill label={!d.route_id && d.status === "pending" ? "unassigned" : d.status} tone={!d.route_id && d.status === "pending" ? "yellow" : statusTone(d.status)} />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  bar: { flexDirection: "row", gap: spacing.sm, padding: spacing.lg, borderBottomWidth: 2, borderColor: c.border },
  input: { flex: 1, height: 48, borderWidth: 2, borderColor: c.border, paddingHorizontal: spacing.md, fontFamily: fonts.mono, fontSize: 14, color: c.onSurface },
  clear: { height: 48, paddingHorizontal: spacing.lg, justifyContent: "center", borderWidth: 2, borderColor: c.border },
  clearText: { fontSize: 12, fontWeight: "700" },
  filters: { height: 60, flexGrow: 0, borderBottomWidth: 2, borderColor: c.border },
  chip: { height: 40, paddingHorizontal: spacing.md, borderWidth: 2, borderColor: c.border, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "700" },
  count: { padding: spacing.lg, fontSize: 11, fontWeight: "700", letterSpacing: 1, color: c.muted, borderBottomWidth: 2, borderColor: c.border },
  empty: { padding: spacing.lg, fontSize: 13, color: c.muted },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 2, borderColor: c.border, minHeight: 56 },
  code: { width: 80, fontSize: 13, fontWeight: "700" },
  name: { fontSize: 14, fontWeight: "700" },
  meta: { fontSize: 11, color: c.muted },
}));
