import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { addDays, api, dayLabel, depotToday, Driver } from "@/src/api";
import AutoDispatch from "@/src/components/AutoDispatch";
import { Btn, Display, Mono } from "@/src/ui";
import { makeStyles, spacing, useTheme } from "@/src/theme";

type Zone = { zone: string; postal_code: string; count: number };

// Admin dispatch: pick a day, auto dispatch N/S/E/W, or batch a neighbourhood to one driver by hand.
export default function DispatchPanel({ onDone, notify }: { onDone: () => void; notify: (m: string, tone?: "dark" | "red" | "green") => void }) {
  const s = useStyles();
  const router = useRouter();
  const { colors } = useTheme();
  const [day, setDay] = useState(depotToday());
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(depotToday(), i));
  const zones = useQuery({ queryKey: ["zones", day], queryFn: () => api<Zone[]>(`/zones?date=${day}`) });
  const drivers = useQuery({ queryKey: ["drivers"], queryFn: () => api<(Driver & { route: any })[]>("/drivers") });
  const done = () => { zones.refetch(); drivers.refetch(); onDone(); };

  const batch = async (zone: string) => {
    const driver_id = assign[zone];
    if (!driver_id) return notify("PICK A DRIVER FIRST", "red");
    setBusy(zone);
    try {
      const r = await api<{ id: string; name: string }>("/routes/batch", { method: "POST", body: { zone, driver_id, service_date: day } });
      notify(`${r.name} CREATED & OPTIMIZED`, "green");
      done();
      router.push(`/admin/route/${r.id}`);
    } catch (e: any) {
      notify(e.message, "red");
    } finally {
      setBusy(null);
    }
  };

  return (
    <View testID="dispatch-panel">
      <Mono style={s.section}>UNASSIGNED · DISPATCH BY DAY</Mono>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ height: 56, flexGrow: 0, borderBottomWidth: 2, borderColor: colors.border }} contentContainerStyle={{ gap: spacing.sm, alignItems: "center", paddingHorizontal: spacing.lg }}>
        {days.map((d, i) => (
          <Pressable key={d} testID={`batch-day-${i}`} onPress={() => setDay(d)} style={[s.chip, d === day && { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary }]}>
            <Mono style={[s.chipText, d === day && { color: colors.onBrandPrimary }]}>{i === 0 ? "TODAY" : i === 1 ? "TMRW" : dayLabel(d)}</Mono>
          </Pressable>
        ))}
      </ScrollView>
      <Mono style={s.section}>AUTO DISPATCH · NORTH / SOUTH / EAST / WEST</Mono>
      <AutoDispatch day={day} onDone={done} notify={notify} />
      <Mono style={s.section}>MANUAL · BATCH BY NEIGHBOURHOOD</Mono>
      {zones.data?.length === 0 ? <Mono style={s.emptyText}>ALL ORDERS ASSIGNED</Mono> : null}
      {zones.data?.map((z) => (
        <View key={z.zone} style={s.zone} testID={`zone-${z.zone}`}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Display style={s.rowTitle}>{z.zone.toUpperCase()}</Display>
            <Mono style={s.meta}>{z.postal_code} · {z.count} ORDERS</Mono>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} style={{ height: 40, flexGrow: 0 }}>
            {drivers.data?.map((d) => {
              const sel = assign[z.zone] === d.id;
              return (
                <Pressable key={d.id} testID={`zone-${z.zone}-driver-${d.id}`} onPress={() => setAssign((a) => ({ ...a, [z.zone]: d.id }))} style={[s.chip, sel && { backgroundColor: colors.surfaceInverse }]}>
                  <Mono style={[s.chipText, sel && { color: colors.onSurfaceInverse }]}>{d.name.split(" ")[0].toUpperCase()} · {d.vehicle}</Mono>
                </Pressable>
              );
            })}
          </ScrollView>
          <Btn testID={`zone-${z.zone}-batch-button`} label="BATCH & OPTIMIZE" icon="git-network" loading={busy === z.zone} onPress={() => batch(z.zone)} variant={assign[z.zone] ? "primary" : "outline"} />
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  section: { padding: spacing.lg, fontSize: 12, fontWeight: "700", letterSpacing: 2, borderBottomWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  rowTitle: { fontSize: 18 },
  meta: { fontSize: 11, color: c.muted },
  emptyText: { padding: spacing.lg, fontSize: 13, color: c.muted },
  zone: { padding: spacing.lg, gap: spacing.md, borderBottomWidth: 2, borderColor: c.border },
  chip: { height: 36, flexShrink: 0, paddingHorizontal: spacing.md, borderWidth: 2, borderColor: c.border, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "700" },
}));
