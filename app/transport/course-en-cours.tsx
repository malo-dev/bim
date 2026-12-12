import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/app/_layout";
import { API_URL_BASE } from "@/constants/api";
import LiveMap, { type RouteInfo } from "@/components/transport/LiveMap";
import { useChauffeurTracking } from "@/hooks/useChauffeurTracking";
import { useRideRoom } from "@/hooks/useRideRoom";
import {
  useGetRideByNumberQuery,
  useArrivedRideMutation,
  useCompleteRideMutation,
  useCancelRideByChauffeurMutation,
  useStartRideMutation,
} from "@/services/rideService";

const LIGHT = {
  bg: "#F8FAFC", canvas: "#EEF2F8",
  primary: "#0062FF", text: "#0F172A", textSub: "#475569", textMut: "#64748B",
  glass: "rgba(255,255,255,0.92)", glassBord: "rgba(255,255,255,0.7)",
  iconBtnBg: "rgba(0,98,255,0.08)", iconBtnBord: "rgba(0,98,255,0.15)",
  border: "#E2E8F0", white: "#FFFFFF", green: "#10B981", red: "#EF4444",
};
const DARK: typeof LIGHT = {
  bg: "#0B1220", canvas: "#0F1A2E",
  primary: "#3D7DFF", text: "#EAF0FF", textSub: "#A3B4D0", textMut: "#6B7A99",
  glass: "rgba(26,37,64,0.92)", glassBord: "rgba(31,42,68,0.9)",
  iconBtnBg: "rgba(61,125,255,0.14)", iconBtnBord: "rgba(61,125,255,0.22)",
  border: "#1F2A44", white: "#FFFFFF", green: "#34D399", red: "#F87171",
};

const STATUS_LABEL: Record<string, string> = {
  accepted: "Direction : point de prise en charge",
  arriving: "Vous êtes arrivé — en attente du passager",
  in_progress: "Course en cours vers la destination",
};

export default function CourseEnCoursScreen() {
  const { isDark } = useAppTheme();
  const C = isDark ? DARK : LIGHT;
  const s = useMemo(() => mkS(C), [isDark]);
  const router = useRouter();
  const { rideNumber } = useLocalSearchParams<{ rideNumber: string }>();
  const { height: winH } = useWindowDimensions();

  const { data, refetch } = useGetRideByNumberQuery(rideNumber, { skip: !rideNumber, pollingInterval: 8000 });
  const [arrivedRide, { isLoading: arriving }] = useArrivedRideMutation();
  const [completeRide, { isLoading: completing }] = useCompleteRideMutation();
  const [cancelRideByChauffeur, { isLoading: cancelling }] = useCancelRideByChauffeurMutation();
  const [startRide, { isLoading: starting }] = useStartRideMutation();
  const [code, setCode] = useState("");
  const ride = data?.data;

  // Compteur kilométrique/prix en direct — mis à jour à chaque position reçue
  // pendant que la course est "in_progress" (voir chauffeur.controller.updateLocation).
  const [liveTrip, setLiveTrip] = useState<{ distanceKm: number; fare: number } | null>(null);

  useRideRoom(rideNumber, {
    onStatus: () => refetch(),
    onLocation: (payload) => {
      if (payload.distanceKm != null && payload.liveFare != null) {
        setLiveTrip({ distanceKm: payload.distanceKm, fare: payload.liveFare });
      }
    },
  });

  useEffect(() => { if (ride?.status !== "in_progress") setLiveTrip(null); }, [ride?.status]);

  // Ma position en direct : affichée sur la carte et envoyée au passager. Le
  // suivi tourne ici aussi (pas seulement dans l'Espace Chauffeur) pour que la
  // course reste suivie même si cet écran a été ouvert directement.
  const live = ["accepted", "arriving", "in_progress"].includes(ride?.status);
  const { pos: myPos, error: gpsError } = useChauffeurTracking(live);

  // Distance / durée restantes jusqu'au prochain point, calculées par la carte.
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const toDest = ride?.status === "in_progress";
  const wantedLeg = toDest ? "to_dest" : "to_pickup";
  useEffect(() => { setRoute(null); }, [wantedLeg]);

  // Guidage vocal virage par virage : on ouvre Google Maps sur le prochain point.
  const openNavigation = () => {
    const lat = toDest ? ride?.destinationLat : ride?.pickupLat;
    const lng = toDest ? ride?.destinationLng : ride?.pickupLng;
    const address = toDest ? ride?.destinationAddress : ride?.pickupAddress;
    const target = lat && lng ? `${lat},${lng}` : address;
    if (!target) return;
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(target)}&travelmode=driving&dir_action=navigate`)
      .catch(() => Alert.alert("Navigation", "Impossible d'ouvrir Google Maps sur ce téléphone."));
  };

  useEffect(() => {
    if (ride?.status === "completed") {
      const amount = Number(ride?.finalFare ?? ride?.estimatedFare ?? 0).toFixed(2);
      Alert.alert("Course terminée", ride?.paymentStatus === "paid"
        ? `${amount} EC ont été crédités sur ton solde. Merci pour ton travail !`
        : `Le solde du passager était insuffisant : encaisse ${amount} EC en espèces.`, [
        { text: "OK", onPress: () => (router.canGoBack() ? router.back() : router.replace("/transport/mode-chauffeur" as any)) },
      ]);
    } else if (ride?.status === "cancelled") {
      Alert.alert("Course annulée", ride?.cancelReason || "Cette course a été annulée.", [
        { text: "OK", onPress: () => (router.canGoBack() ? router.back() : router.replace("/transport/mode-chauffeur" as any)) },
      ]);
    }
  }, [ride?.status]);

  const passenger = ride?.passenger;
  const avatarUri = passenger?.imageUrl
    ? (passenger.imageUrl.startsWith("http") ? passenger.imageUrl : `${API_URL_BASE}${passenger.imageUrl}`)
    : null;

  const doArrived = () => arrivedRide(rideNumber).catch((e: any) => Alert.alert("Erreur", e?.data?.message || "Action impossible."));
  const doComplete = () => completeRide(rideNumber).unwrap().then(() => refetch()).catch((e: any) => Alert.alert("Erreur", e?.data?.message || "Action impossible."));
  // Le passager montre son code à 4 chiffres : preuve que c'est la bonne personne.
  const doStart = async () => {
    if (!/^\d{4}$/.test(code.trim())) { Alert.alert("Code", "Demande au passager le code à 4 chiffres affiché dans son app."); return; }
    try { await startRide({ rideNumber, pickupCode: code.trim() }).unwrap(); setCode(""); refetch(); }
    catch (e: any) { Alert.alert("Démarrage impossible", e?.data?.message || "Code incorrect."); }
  };
  const doCancel = () => {
    Alert.alert("Annuler la course ?", "Le passager sera notifié immédiatement.", [
      { text: "Non", style: "cancel" },
      { text: "Oui, annuler", style: "destructive", onPress: () => cancelRideByChauffeur({ rideNumber }).catch(() => {}) },
    ]);
  };

  return (
    <View style={s.screen}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
      <SafeAreaView edges={["top"]} style={{ backgroundColor: C.bg }}>
        <View style={s.topBar}>
          <View style={{ width: 38 }} />
          <Text style={s.title} numberOfLines={1}>Course en cours</Text>
          <View style={{ width: 38 }} />
        </View>
      </SafeAreaView>

      <View style={[s.mapWrap, { height: Math.round(winH * 0.42) }]}>
        <LiveMap
          style={StyleSheet.absoluteFill}
          dark={isDark}
          status={ride?.status}
          pickupLabel={passenger ? (passenger.fullname || (passenger.username && !String(passenger.username).startsWith("quick_") ? passenger.username : "") || "Client") : null}
          destLabel={String(ride?.destinationAddress || "").split(",")[0].trim().slice(0, 30) || "Arrivée"}
          carLabel="Vous"
          pickupLat={ride?.pickupLat ? Number(ride.pickupLat) : null}
          pickupLng={ride?.pickupLng ? Number(ride.pickupLng) : null}
          destLat={ride?.destinationLat ? Number(ride.destinationLat) : null}
          destLng={ride?.destinationLng ? Number(ride.destinationLng) : null}
          chauffeurLat={myPos?.lat}
          chauffeurLng={myPos?.lng}
          padTop={44}
          padBottom={56}
          onRoute={(r) => { if (r.leg === wantedLeg) setRoute(r); }}
        />
        {live && (
          <View style={s.etaChip} pointerEvents="none">
            <Ionicons name={toDest ? "flag" : "person"} size={13} color="#fff" />
            <Text style={s.etaChipText}>
              {route ? `${toDest ? "Destination" : "Passager"} · ${route.durationMin} min · ${route.distanceKm} km` : myPos ? "Calcul de l'itinéraire…" : "Recherche de ta position GPS…"}
            </Text>
          </View>
        )}
        {live && (
          <TouchableOpacity style={s.navBtn} onPress={openNavigation} activeOpacity={0.88} accessibilityLabel="Ouvrir la navigation Google Maps">
            <Ionicons name="navigate" size={15} color="#fff" />
            <Text style={s.navBtnText}>Naviguer</Text>
          </TouchableOpacity>
        )}
      </View>
      {!!gpsError && <Text style={s.gpsError}>{gpsError}</Text>}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={s.sheet}>
          <View style={s.statusRow}>
            <Ionicons name="navigate-outline" size={16} color={C.primary} />
            <Text style={s.statusText}>{ride ? STATUS_LABEL[ride.status] : "Chargement…"}</Text>
          </View>

          {passenger && (
            <View style={s.driverCard}>
              <View style={s.driverAvatarWrap}>
                {avatarUri
                  ? <Image source={{ uri: avatarUri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                  : <Ionicons name="person" size={22} color={C.primary} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.driverName}>{passenger.fullname || passenger.username || "Passager"}</Text>
              </View>
              {!!passenger.telephone && (
                <TouchableOpacity style={s.callBtn} onPress={() => Linking.openURL(`tel:${passenger.telephone}`)}>
                  <Ionicons name="call" size={16} color="#fff" />
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={s.addrCard}>
            <View style={s.addrHeader}>
              <Ionicons name="radio-button-on" size={14} color={C.primary} />
              <Text style={s.addrLabel}>PRISE EN CHARGE</Text>
            </View>
            <Text style={s.addrText} numberOfLines={1}>{ride?.pickupAddress}</Text>
            <View style={[s.addrHeader, { marginTop: 10 }]}>
              <Ionicons name="location" size={14} color={C.text} />
              <Text style={s.addrLabel}>DESTINATION</Text>
            </View>
            <Text style={s.addrText} numberOfLines={1}>{ride?.destinationAddress}</Text>
          </View>

          <View style={s.fareCard}>
            <Text style={s.fareLabel}>
              {liveTrip ? "Compteur en cours" : "Montant de la course"}{ride?.passengers ? ` · ${ride.passengers} passager${ride.passengers > 1 ? "s" : ""}` : ""}
            </Text>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={s.fareVal}>{Number(liveTrip?.fare ?? ride?.estimatedFare ?? 0).toFixed(2)} EC</Text>
              {liveTrip && (
                <Text style={s.fareSub}>{liveTrip.distanceKm.toFixed(2)} km parcourus</Text>
              )}
            </View>
          </View>

          {ride?.status === "accepted" && (
            <TouchableOpacity style={s.primaryBtn} onPress={doArrived} disabled={arriving}>
              {arriving ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>Je suis arrivé</Text>}
            </TouchableOpacity>
          )}
          {(ride?.status === "arriving" || ride?.status === "accepted") && (
            <View style={{ marginTop: 12, gap: 8 }}>
              <Text style={s.waitingNoteText}>Passager à bord ? Entre le code qu'il te montre pour démarrer.</Text>
              <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" maxLength={4}
                placeholder="Code à 4 chiffres" placeholderTextColor={C.textMut} accessibilityLabel="Code du passager"
                style={{ height: 48, borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, color: C.text, fontSize: 20, letterSpacing: 6, textAlign: "center", backgroundColor: C.glass }} />
              <TouchableOpacity style={[s.primaryBtn, { backgroundColor: C.green, marginTop: 0 }]} onPress={doStart} disabled={starting}>
                {starting ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>Démarrer la course</Text>}
              </TouchableOpacity>
            </View>
          )}
          {ride?.status === "in_progress" && (
            <TouchableOpacity style={[s.primaryBtn, { backgroundColor: C.green }]} onPress={doComplete} disabled={completing}>
              {completing ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>Terminer la course</Text>}
            </TouchableOpacity>
          )}

          {ride?.status !== "in_progress" && (
            <TouchableOpacity style={s.cancelBtn} onPress={doCancel} disabled={cancelling}>
              <Ionicons name="close-circle-outline" size={16} color={C.red} />
              <Text style={s.cancelText}>Annuler la course</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function mkS(C: typeof LIGHT) { return StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 12 },
  title: { fontFamily: "LatoBold", fontSize: 16, color: C.text, flex: 1, textAlign: "center" },

  mapWrap: { height: 300, marginHorizontal: 12, borderRadius: 24, overflow: "hidden", backgroundColor: C.canvas },
  etaChip: { position: "absolute", top: 12, left: 12, right: 12, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.primary, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  etaChipText: { fontFamily: "LatoBold", fontSize: 12, color: "#fff", flexShrink: 1 },
  navBtn: { position: "absolute", left: 12, bottom: 12, flexDirection: "row", alignItems: "center", gap: 6, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: "#0F172A" },
  navBtnText: { fontFamily: "LatoBold", fontSize: 13, color: "#fff" },
  gpsError: { fontFamily: "LatoLight", fontSize: 12, color: C.red, textAlign: "center", marginTop: 8, marginHorizontal: 20 },

  sheet: { padding: 20, gap: 14 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusText: { fontFamily: "LatoBold", fontSize: 14, color: C.text, flex: 1 },

  driverCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.glass, borderRadius: 22, padding: 14, borderWidth: 1, borderColor: C.glassBord },
  driverAvatarWrap: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.canvas, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  driverName: { fontFamily: "LatoBold", fontSize: 14, color: C.text },
  driverMeta: { fontFamily: "LatoLight", fontSize: 11.5, color: C.textMut, marginTop: 2 },
  callBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },

  addrCard: { backgroundColor: C.glass, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.glassBord },
  addrHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  addrLabel: { fontFamily: "LatoBold", fontSize: 9.5, color: C.textMut, letterSpacing: 0.5 },
  addrText: { fontFamily: "LatoBold", fontSize: 13, color: C.text, marginTop: 4, marginLeft: 20 },

  fareCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.glass, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.glassBord },
  fareLabel: { fontFamily: "LatoLight", fontSize: 12.5, color: C.textSub },
  fareVal: { fontFamily: "LatoBold", fontSize: 18, color: C.primary },
  fareSub: { fontFamily: "LatoLight", fontSize: 11, color: C.textMut, marginTop: 2 },

  primaryBtn: { alignItems: "center", justifyContent: "center", height: 54, borderRadius: 20, backgroundColor: C.primary },
  primaryBtnText: { fontFamily: "LatoBold", fontSize: 14, color: "#fff" },
  waitingNote: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 54, borderRadius: 20, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBord },
  waitingNoteText: { fontFamily: "LatoLight", fontSize: 12.5, color: C.textMut },

  cancelBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "rgba(239,68,68,0.08)", borderRadius: 18, paddingVertical: 14 },
  cancelText: { fontFamily: "LatoBold", fontSize: 13, color: C.red },
}); }
