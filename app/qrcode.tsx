/**
 * BimPay · Recevoir — mon QR code, avec un montant facultatif. Celui qui paie le
 * scanne (Android ou iPhone) ; la confirmation arrive ici en direct.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, AppState, ScrollView, TextInput, Vibration, View } from "react-native";
import { nearbyAvailable, nearbyStartAdvertising, nearbyStopAdvertising, nfcCanEmit, nfcIsOff, nfcOnRead, nfcStartEmitting, nfcStopEmitting } from "@/modules/bim-nfc";
import { getSocket } from "@/services/socketService";
import { normalizeDecimal } from "@/utils/normalizeDecimal.util";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BimIcon } from "@/components/bim/icons";
import { F, ec, useTh } from "@/components/bim/theme";
import { Appear, BimBackground, Glass, Glow, Header, PillButton, ScanLine, SectionLabel, StatusOverlay, T } from "@/components/bim/ui";
import { useGetUserByIdQuery } from "@/services/userService";
import { Text } from "react-native";

export default function MonQrScreen() {
  const th = useTh();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => { AsyncStorage.getItem("userId").then(setUserId); }, []);
  const { data: user } = useGetUserByIdQuery(userId!, { skip: !userId });
  // BimPay : montant demandé (facultatif). S'il est saisi, il est inscrit dans le
  // QR et celui qui scanne n'a plus qu'à confirmer.
  const [amount, setAmount] = useState("");
  const asked = Number(normalizeDecimal(amount || "0")) || 0;
  const value = user ? JSON.stringify({ userId: user.id, accountNumber: user.accountNumber, ...(asked > 0 ? { amount: asked } : {}) }) : null;

  // Sans contact (Android ↔ Android) : tant que cet écran est ouvert et l'app au
  // premier plan, le téléphone transmet les mêmes informations que le QR au
  // téléphone qui s'en approche.
  const [canTap] = useState(() => nfcCanEmit());
  const [nfcOff] = useState(() => nfcIsOff());
  useEffect(() => {
    if (!value || !canTap) return;
    const apply = (state?: string | null) => { if (state === "active") nfcStartEmitting(value); else nfcStopEmitting(); };
    apply(AppState.currentState);
    const sub = AppState.addEventListener("change", apply);
    const read = nfcOnRead(() => Vibration.vibrate(40));
    return () => { sub.remove(); read.remove(); nfcStopEmitting(); };
  }, [value, canTap]);

  // À proximité (iPhone ↔ iPhone) : tant que cet écran est ouvert, l'iPhone
  // annonce les mêmes informations que le QR aux iPhone voisins qui ont ouvert
  // le scanner BimPay.
  const [canNearby] = useState(() => nearbyAvailable());
  const myName = user?.fullname || (user?.username && !String(user.username).startsWith("quick_") ? user.username : "") || "Membre BIMNEXT";
  useEffect(() => {
    if (!value || !canNearby) return;
    const apply = (state?: string | null) => { if (state === "active") nearbyStartAdvertising(myName, value); else nearbyStopAdvertising(); };
    apply(AppState.currentState);
    const sub = AppState.addEventListener("change", apply);
    return () => { sub.remove(); nearbyStopAdvertising(); };
  }, [value, canNearby, myName]);

  // Confirmation en direct quand l'argent arrive (événement envoyé par le serveur au destinataire).
  const [received, setReceived] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let socket: any = null;
    const onNotif = (n: { title?: string; message?: string }) => {
      if (String(n?.title ?? "").trim().toLowerCase().startsWith("fonds reçus")) {
        Vibration.vibrate([0, 80, 40, 80]);
        setReceived(n?.message || "Tu as reçu un paiement.");
      }
    };
    // Le socket peut ne pas être encore prêt à l'ouverture de l'écran.
    const attach = () => { socket = getSocket(); if (socket) { socket.on("notification", onNotif); return true; } return false; };
    const timer = attach() ? null : setInterval(() => { if (attach() && timer) clearInterval(timer); }, 1000);
    return () => { if (timer) clearInterval(timer); socket?.off("notification", onNotif); };
  }, [userId]);

  return (
    <BimBackground>
      <Glow top={120} size={460} opacity={0.2} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, alignItems: "center", paddingTop: 28 + insets.top, paddingHorizontal: 20, paddingBottom: 40 + insets.bottom }} showsVerticalScrollIndicator={false}>
        <View style={{ alignSelf: "stretch" }}>
          <Header title="BimPay · Recevoir" backLabel="Retour à l'accueil" onBack={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)" as any))} />
        </View>

        <Appear kind="rise" delay={60}>
          <View style={{ marginTop: 30, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, backgroundColor: th.glassFill(0.16), borderWidth: 1, borderColor: th.glass(0.22), boxShadow: th.glassFx }}>
            <BimIcon name="wifiOff" size={15} color={th.fg} strokeWidth={2} />
            <T size={13}>Fonctionne sans internet</T>
          </View>
        </Appear>

        <Appear kind="pop" delay={140}>
          <View style={{ marginTop: 26, width: 296, height: 296, padding: 28, borderRadius: 30, backgroundColor: "#FFFFFF",
            boxShadow: "0 24px 50px rgba(0,0,0,0.3)" }} accessibilityLabel="QR code de paiement BIMNEXT">
            <View style={{ width: 240, height: 240, alignItems: "center", justifyContent: "center" }}>
              {value ? <QRCode value={value} size={240} color="#1E2125" backgroundColor="#FFFFFF" ecl="H" /> : <ActivityIndicator color="#1E2125" />}
            </View>
            <ScanLine travel={236} inset={20} top={28} />
            <View style={{ position: "absolute", top: "50%", left: "50%", width: 46, height: 46, marginTop: -23, marginLeft: -23, borderRadius: 13, backgroundColor: th.ink,
              borderWidth: 4, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: F.bold, fontSize: 19, color: th.onInk }}>B<Text style={{ color: th.dot }}>.</Text></Text>
            </View>
          </View>
        </Appear>

        <Appear kind="rise" delay={240} style={{ alignItems: "center" }}>
          <T size={13} color={th.muted} style={{ marginTop: 24 }}>Identifiant membre</T>
          <T w="bold" size={22} style={{ marginTop: 4, letterSpacing: 0.9 }} selectable>{user?.accountNumber ?? "…"}</T>
          <T size={14} color={th.muted} style={{ marginTop: 12, maxWidth: 300, textAlign: "center", lineHeight: 21 }}>
            {asked > 0
              ? `Fais scanner ce code : la personne paie ${ec(asked)} EC en un geste.`
              : "Fais scanner ce code avec l'app BIMNEXT pour recevoir un paiement ou un transfert."}
          </T>
        </Appear>

        {(canTap || nfcOff || canNearby) && (
          <Appear kind="rise" delay={280}>
            <View style={{ marginTop: 16, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, backgroundColor: th.glassFill(0.16), borderWidth: 1, borderColor: th.glass(0.22) }}>
              <BimIcon name="qr" size={15} color={th.fg} strokeWidth={2} />
              <T size={13}>{canNearby ? "Visible par les iPhone à côté de toi (scanner BimPay)" : canTap ? "Android : rapproche les deux téléphones, dos à dos" : "Active le NFC dans les réglages pour payer sans contact"}</T>
            </View>
          </Appear>
        )}

        <Appear kind="rise" delay={300} style={{ alignSelf: "stretch", marginTop: 22 }}>
          <SectionLabel>MONTANT À RECEVOIR (FACULTATIF)</SectionLabel>
          <Glass a={0.14} b={0.2} radius={18} style={{ marginTop: 8, height: 60, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 }}>
            <T w="light" size={18}>EC</T>
            <TextInput value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, "").slice(0, 10))} keyboardType="decimal-pad"
              placeholder="Laisse vide : le payeur choisit" placeholderTextColor={th.muted} accessibilityLabel="Montant à recevoir"
              style={{ flex: 1, fontFamily: F.bold, fontSize: asked > 0 ? 24 : 15, color: th.fg, paddingVertical: 0 }} />
          </Glass>
        </Appear>

        <Appear kind="fade" delay={340} style={{ alignSelf: "stretch", marginTop: "auto", paddingTop: 30 }}>
          <SectionLabel>ACCEPTÉ CHEZ</SectionLabel>
          <View style={{ marginTop: 10, flexDirection: "row", gap: 10 }}>
            {["Citadelle", "TRILEX"].map((n) => (
              <Glass key={n} a={0.14} b={0.2} radius={26} style={{ flex: 1, height: 52, alignItems: "center", justifyContent: "center" }}><T w="bold" size={14}>{n}</T></Glass>
            ))}
            <Glass a={0.14} b={0.2} radius={26} style={{ flex: 1, height: 52, alignItems: "center", justifyContent: "center" }}><T size={14} color={th.muted}>+ autres</T></Glass>
          </View>
        </Appear>
      </ScrollView>
      {!!received && (
        <StatusOverlay phase="done" title="Paiement reçu !" text={received}>
          <PillButton variant="accent" label="OK" onPress={() => { setReceived(null); setAmount(""); }} />
        </StatusOverlay>
      )}
    </BimBackground>
  );
}
