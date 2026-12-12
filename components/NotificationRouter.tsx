import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";

/* Appui sur une notification : ouvre l'écran concerné. Sert surtout au
 * chauffeur dont l'app était fermée — la notification « Nouvelle course »
 * l'amène directement sur l'écran où il peut accepter l'offre. */
export default function NotificationRouter() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    const id = response?.notification?.request?.identifier;
    const data: any = response?.notification?.request?.content?.data;
    if (!id || handled.current === id) return;
    handled.current = id;
    if (data?.type === "ride_offer") {
      // Laisse la navigation se monter quand l'app démarre depuis la notification.
      const t = setTimeout(() => { try { router.push("/transport/mode-chauffeur" as any); } catch {} }, 600);
      return () => clearTimeout(t);
    }
  }, [response, router]);

  return null;
}
