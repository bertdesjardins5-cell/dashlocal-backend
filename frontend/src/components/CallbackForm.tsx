import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import BrandButton from "@/src/components/brand/BrandButton";
import { api } from "@/src/api";
import { fonts, makeStyles, useTheme } from "@/src/theme";

// Landing page: visitor asks dispatch to call them back (dispatch gets an email and a text).
export default function CallbackForm({ wide }: { wide: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  const [f, setF] = useState({ name: "", phone: "", business: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ message: string }>("/callback-requests", { method: "POST", body: f });
      setDone(r.message);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) return <Text style={s.done} testID="callback-done">{done}</Text>;
  const input = (k: keyof typeof f, placeholder: string, extra: object = {}) => (
    <TextInput testID={`callback-${k}`} value={f[k]} onChangeText={set(k)} placeholder={placeholder} placeholderTextColor={colors.brandMuted}
      style={[s.input, wide && k !== "message" && { flex: 1 }]} {...extra} />
  );
  return (
    <View style={{ gap: 12, maxWidth: 640 }} testID="callback-form">
      <View style={[{ gap: 12 }, wide && { flexDirection: "row" }]}>
        {input("name", "Your name", { autoComplete: "name" })}
        {input("phone", "Phone number", { keyboardType: "phone-pad", autoComplete: "tel" })}
      </View>
      {input("business", "Business name (optional)")}
      {input("message", "What would you like to talk about? (optional)", { multiline: true, maxLength: 500 })}
      {error ? <Text style={s.error} testID="callback-error">{error}</Text> : null}
      <BrandButton testID="callback-submit" label={busy ? "Sending…" : "Request a callback"} icon="call-outline" disabled={busy || f.name.trim().length < 2 || f.phone.replace(/\D/g, "").length < 10} onPress={send} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  input: { minHeight: 52, borderRadius: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.brandLine, paddingHorizontal: 16, paddingVertical: 12,
    fontFamily: fonts.brandBody, fontSize: 16, color: c.brandCharcoal },
  error: { fontFamily: fonts.brandBody, fontSize: 15, color: c.brandPrimary },
  done: { fontFamily: fonts.brandHeadingMedium, fontSize: 18, color: c.brandForest },
}));
