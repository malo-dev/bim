import { io } from 'socket.io-client';
import Constants from 'expo-constants';

const API_URL   = Constants.expoConfig?.extra?.API_URL ?? 'https://serverbimnext.masmara-dimajelo.org/api/v1';
const SOCKET_URL = API_URL.replace('/api/v1', '');

let socket = null;

/**
 * Connecte le socket et rejoint la room de l'utilisateur.
 * Réutilise la connexion existante si déjà connecté.
 */
export const connectSocket = (userId) => {
  if (socket?.connected) {
    if (userId) socket.emit('join', String(userId));
    return socket;
  }
  // Connexion déjà lancée mais pas encore établie : on la réutilise. Avant, un
  // deuxième socket était créé — les écrans déjà abonnés au premier (suivi de
  // course, offres chauffeur) restaient branchés sur une connexion orpheline.
  if (socket) {
    if (userId) socket.once('connect', () => socket?.emit('join', String(userId)));
    return socket;
  }

  // Capturé dans une constante locale (pas la variable de module `socket`) :
  // si disconnectSocket() remet `socket` à null pendant que la connexion est
  // encore en cours, le callback 'connect' tardif ne doit pas planter sur
  // `null.emit(...)` — il garde sa propre référence valide vers CETTE instance.
  const sock = io(SOCKET_URL, {
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 2000,
    // Réseau faible : on ne renonce jamais (avant : abandon après 10 essais,
    // plus aucun temps réel jusqu'au redémarrage de l'app).
    reconnectionDelayMax: 15000,
    timeout: 30000,
    reconnectionAttempts: Infinity,
  });

  sock.on('connect', () => {
    if (userId) sock.emit('join', String(userId));
  });

  sock.on('disconnect', () => {});

  sock.on('connect_error', () => {});

  socket = sock;
  return socket;
};

export const getSocket = () => socket;

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
