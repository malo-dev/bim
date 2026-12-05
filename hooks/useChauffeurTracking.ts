import * as Location from "expo-location";
import { useEffect, useState } from "react";
import axiosInstance from "@/services/axiosInstance";

/* Suivi GPS du chauffeur — UN SEUL suivi pour toute l'app, partagé entre
 * l'Espace Chauffeur (en ligne) et l'écran « course en cours ».
 *
 * Chaque position est envoyée au serveur (PUT /chauffeur/location), qui la
 * diffuse au passager et fait avancer le compteur kilométrique. Deux suivis en
 * parallèle compteraient les kilomètres en double : d'où ce module unique,
 * avec un seul envoi à la fois (la position la plus récente part ensuite). */
export type ChauffeurPos = { lat: number; lng: number; heading: number | null };

let users = 0;
let sub: Location.LocationSubscription | null = null;
let starting: Promise<void> | null = null;
let last: ChauffeurPos | null = null;
let error = "";
let sending = false;
let queued: ChauffeurPos | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

async function send(p: ChauffeurPos) {
  if (sending) { queued = p; return; }
  sending = true;
  try { await axiosInstance.put("/chauffeur/location", { latitude: p.lat, longitude: p.lng }); } catch {}
  sending = false;
  if (queued) { const next = queued; queued = null; send(next); }
}

async function start() {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      error = "Autorisation de localisation refusée — impossible de partager votre position.";
      notify();
      return;
    }
    error = "";
    const s = await Location.watchPositionAsync(
      // ~1 position toutes les 4 s ou tous les 10 m : assez fluide pour voir la
      // voiture avancer sur la carte du passager, sans vider la batterie.
      { accuracy: Location.Accuracy.High, timeInterval: 4000, distanceInterval: 10 },
      (pos) => {
        const h = pos.coords.heading;
        last = { lat: pos.coords.latitude, lng: pos.coords.longitude, heading: h != null && h >= 0 ? h : null };
        notify();
        send(last);
      },
    );
    // Plus personne n'en a besoin (écran quitté pendant la demande d'autorisation).
    if (users === 0) s.remove(); else sub = s;
  } catch {
    error = "Position GPS indisponible. Vérifie que la localisation est activée.";
  }
  notify();
}

function acquire() {
  users++;
  if (users === 1 && !sub && !starting) starting = start().finally(() => { starting = null; });
}

function release() {
  users = Math.max(0, users - 1);
  if (users === 0) { sub?.remove(); sub = null; queued = null; }
}

/** Active le suivi tant que `enabled` est vrai ; renvoie la dernière position connue. */
export function useChauffeurTracking(enabled: boolean) {
  const [, tick] = useState(0);

  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    acquire();
    return release;
  }, [enabled]);

  return { pos: last, error: enabled ? error : "" };
}
