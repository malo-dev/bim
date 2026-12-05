import { useEffect, useState } from "react";
import * as Updates from "expo-updates";

/**
 * Mises à jour OTA publiées via `eas update` (bundle JS, sans repasser par le
 * store). État UNIQUE partagé par toute l'app : le bouton « Mettre à jour
 * l'app » (components/UpdateButton, affiché sur tous les écrans, connexion
 * comprise) et tout autre écran voient la même chose.
 *
 *   - checkOta()          : demande au serveur Expo s'il y a une nouvelle version
 *                           (au plus une fois toutes les 30 s).
 *   - applyOta()          : télécharge la mise à jour puis recharge l'app.
 *   - checkOta(true)      : vérifie et installe directement, sans attendre un clic.
 *
 * Une fois la mise à jour installée, l'app tourne sur le nouveau bundle :
 * `available` repasse à false et le bouton disparaît jusqu'à la prochaine.
 */
type OtaState = { available: boolean; applying: boolean; failed: boolean };

let state: OtaState = { available: false, applying: false, failed: false };
let lastCheck = 0;
let checking = false;
const listeners = new Set<() => void>();
const set = (patch: Partial<OtaState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

const enabled = () => Updates.isEnabled && !__DEV__;

export async function applyOta() {
  if (state.applying || !enabled()) return;
  set({ applying: true, failed: false });
  try {
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync(); // l'app redémarre ici sur la nouvelle version
  } catch {
    // Réseau coupé pendant le téléchargement : le bouton reste, on peut réessayer.
    set({ applying: false, failed: true });
  }
}

export async function checkOta(autoApply = false, force = false) {
  if (!enabled() || checking || state.applying) return;
  if (state.available) { if (autoApply) await applyOta(); return; }
  const now = Date.now();
  if (!force && now - lastCheck < 30_000) return;
  lastCheck = now;
  checking = true;
  try {
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable) {
      set({ available: true });
      if (autoApply) await applyOta();
    }
  } catch {
    // Hors ligne : on réessaiera à la prochaine page / au prochain retour dans l'app.
  } finally {
    checking = false;
  }
}

export function useOtaUpdate() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return { available: state.available, applying: state.applying, failed: state.failed, apply: applyOta };
}
