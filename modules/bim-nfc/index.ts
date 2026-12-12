import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/* BimPay sans contact (Android ↔ Android).
 * Le module natif n'existe que dans les builds Android qui l'embarquent : sur
 * iPhone, ou sur un build plus ancien qui reçoit ce code par mise à jour OTA,
 * `native` vaut null et toutes les fonctions deviennent sans effet. */
type Subscription = { remove: () => void };
type Native = {
  isSupported: () => boolean;
  isEnabled: () => boolean;
  canEmit: () => boolean;
  startEmitting: (payload: string) => boolean;
  stopEmitting: () => void;
  startReading: () => boolean;
  stopReading: () => void;
  addListener: (event: string, cb: (e: any) => void) => Subscription;
};

const native: Native | null = Platform.OS === "android" ? requireOptionalNativeModule<Native>("BimNfc") : null;

const safe = <T,>(fn: () => T, fallback: T): T => {
  try { return fn(); } catch { return fallback; }
};

/** Ce téléphone peut lire le téléphone d'un autre (payer). */
export const nfcCanRead = () => !!native && safe(() => native.isSupported() && native.isEnabled(), false);
/** Ce téléphone peut être lu (recevoir). */
export const nfcCanEmit = () => !!native && safe(() => native.canEmit() && native.isEnabled(), false);
/** Puce NFC présente mais désactivée dans les réglages. */
export const nfcIsOff = () => !!native && safe(() => native.isSupported() && !native.isEnabled(), false);

export const nfcStartEmitting = (payload: string) => !!native && safe(() => native.startEmitting(payload), false);
export const nfcStopEmitting = () => { if (native) safe(() => native.stopEmitting(), undefined); };
export const nfcStartReading = () => !!native && safe(() => native.startReading(), false);
export const nfcStopReading = () => { if (native) safe(() => native.stopReading(), undefined); };

const noop: Subscription = { remove: () => {} };
/** Informations lues sur le téléphone de celui qui reçoit (même contenu que le QR). */
export const nfcOnPayload = (cb: (data: string) => void): Subscription =>
  native ? safe(() => native.addListener("onPayload", (e) => { if (typeof e?.data === "string") cb(e.data); }), noop) : noop;
/** Le téléphone du payeur vient de lire nos informations. */
export const nfcOnRead = (cb: () => void): Subscription =>
  native ? safe(() => native.addListener("onPayloadRead", () => cb()), noop) : noop;

/* BimPay à proximité (iPhone ↔ iPhone, Bluetooth / Wi-Fi, sans internet).
 * Même principe que ci-dessus : absent d'un build → fonctions sans effet. */
type NearbyNative = {
  startAdvertising: (name: string, payload: string) => boolean;
  stopAdvertising: () => void;
  startBrowsing: () => boolean;
  stopBrowsing: () => void;
  addListener: (event: string, cb: (e: any) => void) => Subscription;
};
export type NearbyPeer = { id: string; name: string; data: string };

const nearby: NearbyNative | null = Platform.OS === "ios" ? requireOptionalNativeModule<NearbyNative>("BimNearby") : null;

/** Cet iPhone embarque le paiement à proximité. */
export const nearbyAvailable = () => !!nearby;
export const nearbyStartAdvertising = (name: string, payload: string) => !!nearby && safe(() => nearby.startAdvertising(name, payload), false);
export const nearbyStopAdvertising = () => { if (nearby) safe(() => nearby.stopAdvertising(), undefined); };
export const nearbyStartBrowsing = () => !!nearby && safe(() => nearby.startBrowsing(), false);
export const nearbyStopBrowsing = () => { if (nearby) safe(() => nearby.stopBrowsing(), undefined); };
export const nearbyOnFound = (cb: (peer: NearbyPeer) => void): Subscription =>
  nearby ? safe(() => nearby.addListener("onPeerFound", (e) => { if (e?.id && typeof e?.data === "string") cb({ id: String(e.id), name: String(e.name ?? ""), data: e.data }); }), noop) : noop;
export const nearbyOnLost = (cb: (id: string) => void): Subscription =>
  nearby ? safe(() => nearby.addListener("onPeerLost", (e) => { if (e?.id) cb(String(e.id)); }), noop) : noop;
