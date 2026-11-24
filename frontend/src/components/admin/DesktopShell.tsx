import React, { useState } from "react";
import { Platform, Pressable, TextInput, useWindowDimensions, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import Logo from "@/src/components/brand/Logo";
import { clearSession } from "@/src/session";
import { Mono } from "@/src/ui";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

// Wide browser windows (computer) get the desktop Control Center; phones and tablets keep the phone layout.
export function useDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= 1024;
}

type Icon = React.ComponentProps<typeof Ionicons>["name"];
const NAV: { label: string; href: string; icon: Icon; match?: string[] }[] = [
  { label: "Overview", href: "/admin", icon: "grid-outline" },
  { label: "Deliveries", href: "/admin/deliveries", icon: "cube-outline" },
  { label: "Dispatch", href: "/admin/dispatch", icon: "git-network-outline", match: ["/admin/route"] },
  { label: "Live tracking", href: "/admin/live", icon: "navigate-outline" },
  { label: "Drivers", href: "/admin/drivers", icon: "car-outline" },
  { label: "Merchants", href: "/admin/merchants", icon: "storefront-outline" },
  { label: "Invoices", href: "/admin/invoices", icon: "document-text-outline" },
  { label: "Driver earnings", href: "/admin/earnings", icon: "cash-outline" },
  { label: "Settings", href: "/admin/settings", icon: "settings-outline",
    match: ["/admin/pricing", "/admin/payments", "/admin/privacy", "/admin/terms", "/admin/crashes", "/admin/launch", "/admin/reviewer", "/admin/reviews", "/admin/signups", "/admin/setup"] },
];

export default function DesktopShell({ children }: { children: React.ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");
  const active = (n: (typeof NAV)[number]) =>
    n.href === "/admin" ? path === "/admin" : path === n.href || path.startsWith(`${n.href}/`) || !!n.match?.some((m) => path.startsWith(m));
  const search = () => {
    const t = q.trim();
    if (t.length >= 2) router.push(`/admin/deliveries?q=${encodeURIComponent(t)}`);
  };
  return (
    <View style={s.root} testID="desktop-shell">
      <View style={s.side}>
        <View style={s.brand}><Logo size={30} /><Mono style={s.brandSub}>CONTROL CENTER</Mono></View>
        {NAV.map((n) => {
          const on = active(n);
          return (
            <Pressable key={n.href} testID={`nav-${n.href.split("/").pop() || "overview"}`} onPress={() => router.navigate(n.href as any)}
              style={({ hovered, pressed }: any) => [s.item, on && s.itemOn, !on && (hovered || pressed) && { backgroundColor: colors.surfaceTertiary }]}>
              <Ionicons name={n.icon} size={20} color={on ? colors.onBrandPrimary : colors.onSurface} />
              <Mono style={[s.itemText, on && { color: colors.onBrandPrimary }]}>{n.label}</Mono>
            </Pressable>
          );
        })}
        <View style={{ flex: 1 }} />
        <Pressable testID="nav-sign-out" onPress={() => clearSession()} style={s.item}>
          <Ionicons name="log-out-outline" size={20} color={colors.muted} />
          <Mono style={[s.itemText, { color: colors.muted }]}>Sign out</Mono>
        </Pressable>
      </View>
      <View style={{ flex: 1 }}>
        <View style={s.top}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput testID="global-search-input" value={q} onChangeText={setQ} onSubmitEditing={search} returnKeyType="search"
            placeholder="Search deliveries by customer name, address or tracking number…" placeholderTextColor={colors.muted} style={s.search} />
          <Pressable testID="global-search-button" onPress={search} style={s.searchBtn}><Mono style={s.searchBtnText}>SEARCH</Mono></Pressable>
        </View>
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, flexDirection: "row", backgroundColor: c.surface },
  side: { width: 232, borderRightWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingVertical: spacing.md, gap: 2 },
  brand: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: 6, marginBottom: spacing.sm, borderBottomWidth: 2, borderColor: c.border },
  brandSub: { fontSize: 10, fontWeight: "700", letterSpacing: 2, color: c.muted },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, height: 44, paddingHorizontal: spacing.lg, marginHorizontal: spacing.sm },
  itemOn: { backgroundColor: c.brandPrimary },
  itemText: { fontSize: 14, fontWeight: "700", color: c.onSurface },
  top: { height: 60, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, borderBottomWidth: 2, borderColor: c.border },
  search: { flex: 1, height: 42, fontFamily: fonts.mono, fontSize: 14, color: c.onSurface, borderWidth: 2, borderColor: c.border, paddingHorizontal: spacing.md },
  searchBtn: { height: 42, paddingHorizontal: spacing.lg, justifyContent: "center", backgroundColor: c.surfaceInverse },
  searchBtnText: { color: c.onSurfaceInverse, fontWeight: "700", fontSize: 12, letterSpacing: 1 },
}));
