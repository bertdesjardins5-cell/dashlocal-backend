import React from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollView, View } from "react-native";
import DispatchPanel from "@/src/components/admin/DispatchPanel";
import { queryClient } from "@/src/query-client";
import { Header, useToast } from "@/src/ui";
import { makeStyles, spacing } from "@/src/theme";

export default function AdminDispatch() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  return (
    <View style={s.root} testID="admin-dispatch-screen">
      <Header title="DISPATCH" subtitle="Auto dispatch by zone · manual batches · any day this week" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl, maxWidth: 980, width: "100%" }}>
        <DispatchPanel onDone={() => { queryClient.invalidateQueries({ queryKey: ["routes"] }); queryClient.invalidateQueries({ queryKey: ["analytics"] }); }} notify={toast.show} />
      </ScrollView>
      {toast.node}
    </View>
  );
}

const useStyles = makeStyles((c) => ({ root: { flex: 1, backgroundColor: c.surface } }));
