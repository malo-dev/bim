import React, { useEffect, useMemo, useRef } from "react";
import { StyleSheet, View, ActivityIndicator } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { API_URL_BASE } from "@/constants/api";

/* Carte Google Maps en direct, servie par bim_server (/transport/map) et
 * affichée dans une WebView — pas de dépendance native (react-native-maps),
 * reste compatible Expo Go. L'état de la course (départ, arrivée, véhicule,
 * statut) est poussé dans la page sans la recharger ; la page trace
 * l'itinéraire utile et renvoie la distance / durée restantes (onRoute). */
export type RouteInfo = {
  /** to_pickup : véhicule → prise en charge · to_dest : véhicule → destination · trip : départ → destination */
  leg: "to_pickup" | "to_dest" | "trip";
  distanceKm: number;
  durationMin: number;
};

type Props = {
  pickupLat?: number | null;
  pickupLng?: number | null;
  destLat?: number | null;
  destLng?: number | null;
  chauffeurLat?: number | null;
  chauffeurLng?: number | null;
  /** Statut de la course : choisit le tronçon tracé (voir RouteInfo.leg). */
  status?: string | null;
  /** Étiquettes affichées sur la carte au-dessus du départ, de l'arrivée et du véhicule (ex. nom du client). */
  pickupLabel?: string | null;
  destLabel?: string | null;
  carLabel?: string | null;
  dark?: boolean;
  /** Hauteur (dp) masquée par l'interface en haut / en bas : la carte cadre le trajet dans la zone visible. */
  padTop?: number;
  padBottom?: number;
  onRoute?: (info: RouteInfo) => void;
  style?: any;
};

const point = (lat?: number | null, lng?: number | null) =>
  lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) ? { lat: Number(lat), lng: Number(lng) } : null;

export default function LiveMap({ pickupLat, pickupLng, destLat, destLng, chauffeurLat, chauffeurLng, status, pickupLabel, destLabel, carLabel, dark, padTop, padBottom, onRoute, style }: Props) {
  const webRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const ready = useRef(false);
  const onRouteRef = useRef(onRoute);
  useEffect(() => { onRouteRef.current = onRoute; });

  const params = new URLSearchParams();
  if (pickupLat != null && pickupLng != null) { params.set("pickupLat", String(pickupLat)); params.set("pickupLng", String(pickupLng)); }
  if (destLat != null && destLng != null) { params.set("destLat", String(destLat)); params.set("destLng", String(destLng)); }
  if (dark) params.set("dark", "1");
  const uri = `${API_URL_BASE}/transport/map?${params.toString()}`;

  const state = useMemo(() => JSON.stringify({
    pickup: point(pickupLat, pickupLng),
    dest: point(destLat, destLng),
    car: point(chauffeurLat, chauffeurLng),
    status: status ?? "",
    pickupLabel: pickupLabel ?? "",
    destLabel: destLabel ?? "",
    carLabel: carLabel ?? "",
    padTop: Math.round(padTop ?? 50),
    padBottom: Math.round(padBottom ?? 50),
  }), [pickupLat, pickupLng, destLat, destLng, chauffeurLat, chauffeurLng, status, pickupLabel, destLabel, carLabel, padTop, padBottom]);

  const stateRef = useRef(state);
  const push = () => {
    // setRideState : carte actuelle. Repli sur l'ancienne fonction tant que le
    // serveur n'a pas été mis à jour (la voiture bouge quand même).
    webRef.current?.injectJavaScript(
      `(function(){var s=${stateRef.current};if(window.setRideState){window.setRideState(s);}else if(s.car&&window.updateChauffeurPosition){window.updateChauffeurPosition(s.car.lat,s.car.lng);}})();true;`
    );
  };

  useEffect(() => { stateRef.current = state; if (ready.current) push(); }, [state]);

  return (
    <View style={[styles.wrap, style]}>
      <WebView
        ref={webRef as any}
        source={{ uri }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        onLoadStart={() => { ready.current = false; }}
        onMessage={(e: WebViewMessageEvent): void => {
          try {
            const msg = JSON.parse(e.nativeEvent.data);
            if (msg.type === "ready") {
              ready.current = true;
              push();
            } else if (msg.type === "route" && msg.leg) {
              onRouteRef.current?.({ leg: msg.leg, distanceKm: Number(msg.distanceKm), durationMin: Number(msg.durationMin) });
            }
          } catch {}
        }}
        startInLoadingState
        renderLoading={() => (
          <View style={[styles.loading, dark && { backgroundColor: "#0F1A2E" }]}><ActivityIndicator color="#0062FF" /></View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: "hidden" },
  web: { flex: 1, backgroundColor: "transparent" },
  loading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: "#EEF2F8" },
});
