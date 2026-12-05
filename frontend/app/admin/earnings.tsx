import React, { useEffect, useState } from "react";
import { Linking, Platform, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addDays, api, BACKEND_URL, dayLabel, depotToday } from "@/src/api";
import { Btn, ErrorBlock, Header, Loading, Mono, useToast } from "@/src/ui";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

type Earnings = { start: string; end: string; pay: { share_pct: number; failed_pct: number }; total: number;
  drivers: { driver_id: string; driver_name: string; delivered: number; failed: number; km: number; fees: number; earnings: number }[] };

const money = (n: number) => `CA$${n.toFixed(2)}`;
const monday = (d: string) => { const wd = (new Date(`${d}T12:00:00`).getDay() + 6) % 7; return addDays(d, -wd); };

// Admin: estimated driver pay per week — a share of each drop + distance fee; failed attempts earn part of that.
export default function AdminEarnings() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const [week, setWeek] = useState(0); // 0 = this week, -1 = last week ...
  const start = addDays(monday(depotToday()), week * 7);
  const end = week === 0 ? depotToday() : addDays(start, 6);
  const q = useQuery({ queryKey: ["driver-earnings", start, end], queryFn: () => api<Earnings>(`/admin/driver-earnings?start=${start}&end=${end}`) });
  const [share, setShare] = useState("");
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState(false);
  useEffect(() => {
    if (q.data) { setShare(String(q.data.pay.share_pct)); setFailed(String(q.data.pay.failed_pct)); }
  }, [q.data?.pay.share_pct, q.data?.pay.failed_pct]); // eslint-disable-line react-hooks/exhaustive-deps

  const download = async () => {
    // Safari blocks window.open after an await, so open the tab synchronously inside the tap
    const popup = Platform.OS === "web" ? window.open("", "_blank") : null;
    setDl(true);
    try {
      const r = await api<{ path: string }>("/admin/driver-earnings/link", { method: "POST", body: { start, end } });
      const url = `${BACKEND_URL}${r.path}`;
      if (Platform.OS === "web") {
        if (popup) popup.location.href = url;
        else window.location.href = url;
      } else await Linking.openURL(url);
      toast.show("SPREADSHEET DOWNLOADING", "green");
    } catch (e: any) {
      popup?.close();
      toast.show(e.message, "red");
    } finally {
      setDl(false);
    }
  };

  const save = async () => {
    const sp = Number(share), fp = Number(failed);
    if (!share.trim() || !failed.trim() || !(sp >= 0 && sp <= 100 && fp >= 0 && fp <= 100)) return toast.show("ENTER PERCENTAGES BETWEEN 0 AND 100", "red");
    setBusy(true);
    try {
      await api("/admin/driver-pay", { method: "PUT", body: { share_pct: sp, failed_pct: fp } });
      toast.show("PAY RULE SAVED", "green");
      q.refetch();
    } catch (e: any) {
      toast.show(e.message, "red");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.root} testID="admin-earnings-screen">
      <Header title="DRIVER EARNINGS" subtitle="Estimated pay · not tax or payroll advice" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
        <View style={s.weekBar}>
          <Pressable testID="earnings-prev-week" onPress={() => setWeek((w) => w - 1)} style={s.navBtn}><Mono style={s.navText}>← PREV</Mono></Pressable>
          <Mono style={s.week} testID="earnings-week-label">{week === 0 ? "THIS WEEK" : week === -1 ? "LAST WEEK" : "WEEK"} · {dayLabel(start)} – {dayLabel(end)} {start.slice(0, 4)}</Mono>
          <Pressable testID="earnings-next-week" disabled={week === 0} onPress={() => setWeek((w) => Math.min(0, w + 1))} style={[s.navBtn, week === 0 && { opacity: 0.4 }]}><Mono style={s.navText}>NEXT →</Mono></Pressable>
        </View>
        {q.isLoading ? <Loading /> : q.error ? <ErrorBlock message={(q.error as Error).message} onRetry={q.refetch} /> : (
          <>
            <View style={[s.row, s.head]}>
              <Mono style={[s.cell, { flex: 2 }]}>DRIVER</Mono><Mono style={s.cell}>DELIVERED</Mono><Mono style={s.cell}>FAILED</Mono>
              <Mono style={s.cell}>KM</Mono><Mono style={s.cell}>DROP + KM FEES</Mono><Mono style={[s.cell, { textAlign: "right" }]}>EST. PAY</Mono>
            </View>
            {q.data?.drivers.length === 0 ? <Mono style={s.empty}>No completed drops this week yet.</Mono> : null}
            {q.data?.drivers.map((d) => (
              <View key={d.driver_id} style={s.row} testID={`earnings-${d.driver_id}`}>
                <Mono style={[s.cell, s.bold, { flex: 2 }]}>{d.driver_name}</Mono><Mono style={s.cell}>{d.delivered}</Mono><Mono style={s.cell}>{d.failed}</Mono>
                <Mono style={s.cell}>{d.km}</Mono><Mono style={s.cell}>{money(d.fees)}</Mono>
                <Mono style={[s.cell, s.bold, { textAlign: "right", color: colors.brandPrimary }]} testID={`earnings-${d.driver_id}-pay`}>{money(d.earnings)}</Mono>
              </View>
            ))}
            <View style={[s.row, s.head]}>
              <Mono style={[s.cell, s.bold, { flex: 2 }]}>TOTAL</Mono><Mono style={[s.cell, { flex: 4 }]} />
              <Mono style={[s.cell, s.bold, { textAlign: "right" }]} testID="earnings-total">{money(q.data?.total ?? 0)}</Mono>
            </View>
            <Mono style={s.note}>
              Pay = {q.data?.pay.share_pct}% of the drop fee + distance fee for each delivered drop. A failed attempt earns {q.data?.pay.failed_pct}% of that. Priority surcharges and tax aren&apos;t included.
            </Mono>
            <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
              <Btn testID="earnings-download" label="DOWNLOAD SPREADSHEET (CSV)" icon="download" variant="dark" loading={dl} disabled={!q.data?.drivers.length} onPress={download} />
            </View>
          </>
        )}
        <Mono style={s.section}>PAY RULE</Mono>
        <View style={s.form}>
          <View style={s.field}><Mono style={s.label}>DRIVER SHARE %</Mono>
            <TextInput testID="earnings-share-input" value={share} onChangeText={setShare} keyboardType="decimal-pad" style={s.input} /></View>
          <View style={s.field}><Mono style={s.label}>FAILED ATTEMPT % OF THAT</Mono>
            <TextInput testID="earnings-failed-input" value={failed} onChangeText={setFailed} keyboardType="decimal-pad" style={s.input} /></View>
          <Btn testID="earnings-save" label="SAVE PAY RULE" loading={busy} onPress={save} style={{ alignSelf: "flex-end" }} />
        </View>
      </ScrollView>
      {toast.node}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  weekBar: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderBottomWidth: 2, borderColor: c.border },
  navBtn: { height: 44, paddingHorizontal: spacing.md, borderWidth: 2, borderColor: c.border, justifyContent: "center" },
  navText: { fontSize: 12, fontWeight: "700" },
  week: { flex: 1, textAlign: "center", fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 2, borderColor: c.border },
  head: { backgroundColor: c.surfaceSecondary },
  cell: { flex: 1, fontSize: 12 },
  bold: { fontWeight: "700" },
  empty: { padding: spacing.lg, fontSize: 13, color: c.muted },
  note: { padding: spacing.lg, fontSize: 11, color: c.muted },
  section: { padding: spacing.lg, fontSize: 12, fontWeight: "700", letterSpacing: 2, borderBottomWidth: 2, borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  form: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, padding: spacing.lg, alignItems: "flex-end" },
  field: { gap: spacing.xs, minWidth: 200 },
  label: { fontSize: 11, fontWeight: "700", color: c.muted },
  input: { height: 48, borderWidth: 2, borderColor: c.border, paddingHorizontal: spacing.md, fontFamily: fonts.mono, fontSize: 16, color: c.onSurface },
}));
