import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Display, Header, Mono } from "@/src/ui";
import { makeStyles, spacing, useTheme } from "@/src/theme";

type Icon = React.ComponentProps<typeof Ionicons>["name"];
const LINKS: { href: string; icon: Icon; title: string; meta: string }[] = [
  { href: "/admin/pricing", icon: "pricetag", title: "Pricing", meta: "Delivery fee, included km, per-km, priority, tax" },
  { href: "/admin/payments", icon: "card", title: "Customer payments", meta: "Payments collected at the door" },
  { href: "/admin/signups", icon: "person-add", title: "Sign-up & callback requests", meta: "Approve new shops · call back website visitors" },
  { href: "/admin/reviews", icon: "star", title: "Review requests", meta: "Ask happy customers for reviews" },
  { href: "/admin/setup", icon: "flag", title: "Setup guide", meta: "Prices, first store, first driver" },
  { href: "/admin/privacy", icon: "shield-checkmark", title: "Privacy & data requests", meta: "Consent, audit log, customer data requests" },
  { href: "/admin/terms", icon: "document", title: "Terms acceptance", meta: "Which stores accepted the latest terms" },
  { href: "/admin/crashes", icon: "bug", title: "Crash reports", meta: "Errors from the apps" },
  { href: "/admin/launch", icon: "rocket", title: "Launch cleanup", meta: "Remove demo data before going live" },
  { href: "/admin/reviewer", icon: "logo-google-playstore", title: "Store reviewer kit", meta: "Test store, driver and route for app review" },
];

// Admin: everything that isn't daily operations.
export default function AdminSettings() {
  const s = useStyles();
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <View style={s.root} testID="admin-settings-screen">
      <Header title="SETTINGS" subtitle="Pricing, payments, privacy and app tools" />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
        {LINKS.map((l) => (
          <Pressable key={l.href} testID={`settings-${l.href.split("/").pop()}`} onPress={() => router.push(l.href as any)}
            style={({ pressed, hovered }: any) => [s.row, (pressed || hovered) && { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name={l.icon} size={22} color={colors.onSurface} />
            <View style={{ flex: 1, gap: 2 }}><Display style={s.title}>{l.title}</Display><Mono style={s.meta}>{l.meta}</Mono></View>
            <Ionicons name="chevron-forward" size={20} color={colors.onSurface} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderBottomWidth: 2, borderColor: c.border },
  title: { fontSize: 17 },
  meta: { fontSize: 11, color: c.muted },
}));
