import { useEffect, useRef } from "react";
import { getSocket } from "@/services/socketService";

export type RideLocation = { latitude: number; longitude: number; distanceKm?: number; liveFare?: number };

/* Temps réel d'une course : changements de statut + position du chauffeur.
 *
 * Le serveur oublie la « salle » de la course à chaque coupure réseau : on la
 * rejoint donc à nouveau à chaque (re)connexion. Sans ça, après un passage en
 * zone sans réseau, la voiture restait figée sur la carte jusqu'à ce qu'on
 * quitte l'écran. Si le socket n'existe pas encore à l'ouverture de l'écran,
 * on réessaie jusqu'à ce qu'il soit là. */
export function useRideRoom(
  rideNumber: string | null | undefined,
  handlers: { onStatus?: (payload: any) => void; onLocation?: (payload: RideLocation) => void },
) {
  const ref = useRef(handlers);
  useEffect(() => { ref.current = handlers; });

  useEffect(() => {
    if (!rideNumber) return;
    let socket: any = null;
    let retry: ReturnType<typeof setInterval> | null = null;

    const join = () => socket?.emit("track_ride", rideNumber);
    const onStatus = (p: any) => {
      if (p?.rideNumber && p.rideNumber !== rideNumber) return;
      ref.current.onStatus?.(p);
    };
    const onLocation = (p: RideLocation) => {
      if (p?.latitude == null || p?.longitude == null) return;
      ref.current.onLocation?.(p);
    };

    const attach = () => {
      const s = getSocket();
      if (!s) return false;
      socket = s;
      s.on("connect", join);
      s.on("ride:status_updated", onStatus);
      s.on("ride:chauffeur_location", onLocation);
      if (s.connected) join();
      return true;
    };

    if (!attach()) retry = setInterval(() => { if (attach() && retry) { clearInterval(retry); retry = null; } }, 2000);

    return () => {
      if (retry) clearInterval(retry);
      socket?.off("connect", join);
      socket?.off("ride:status_updated", onStatus);
      socket?.off("ride:chauffeur_location", onLocation);
    };
  }, [rideNumber]);
}
