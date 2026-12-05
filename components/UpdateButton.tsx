import { usePathname } from "expo-router";
import React, { useEffect, useRef } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { checkOta, useOtaUpdate } from "@/hooks/useOtaUpdate";

/* Bouton « Mettre à jour l'app » — monté une seule fois à la racine, donc
 * visible sur tous les écrans, y compris la connexion.
 *
 * Il n'apparaît QUE lorsqu'une nouvelle version est publiée, et disparaît tout
 * seul une fois installée (l'app redémarre sur la nouvelle version).
 *
 * Vérification : à l'ouverture de l'app, à chaque changement de page et à
 * chaque retour dans l'app. Installation automatique, sans clic :
 *   - à l'ouverture de l'app ;
 *   - au retour dans l'app après l'avoir quittée.
 * Jamais de rechargement automatique pendant une course de taxi, une commande
 * ou un paiement : là, seul le bouton est proposé, pour ne rien interrompre. */
const SENSITIVE = /^\/(transport|commande|payment|recharge|transfert|retrait|qrcode|livreur|bim-sos)/;

export default function UpdateButton() {
  const { available, applying, failed, apply } = useOtaUpdate();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const pathRef = useRef(pathname);
  const first = useRef(true);

  useEffect(() => {
    pathRef.current = pathname;
    if (first.current) {
      // Ouverture de l'app : on installe directement s'il y a une mise à jour.
      first.current = false;
      checkOta(!SENSITIVE.test(pathname), true);
    } else {
      checkOta(false); // changement de page : on vérifie, le bouton apparaît s'il y a du nouveau
    }
  }, [pathname]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") checkOta(!SENSITIVE.test(pathRef.current), true);
    });
    return () => sub.remove();
  }, []);

  if (!available) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      <Pressable
        onPress={apply}
        disabled={applying}
        accessibilityRole="button"
        accessibilityLabel={applying ? "Mise à jour en cours" : "Mettre à jour l'application"}
        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}
      >
        {applying
          ? <ActivityIndicator size="small" color="#fff" />
          : <Text style={styles.icon}>↻</Text>}
        <Text style={styles.label} numberOfLines={1}>
          {applying ? "Mise à jour en cours…" : failed ? "Échec — réessayer la mise à jour" : "Mettre à jour l'app"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 9999, elevation: 20 },
  btn: {
    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 18, borderRadius: 22,
    backgroundColor: "#0062FF", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)",
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
  },
  icon: { color: "#fff", fontSize: 18, fontFamily: "LatoBold" },
  label: { color: "#fff", fontSize: 14, fontFamily: "LatoBold" },
});
