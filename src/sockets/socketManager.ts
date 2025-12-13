// src/sockets/socketManager.ts
import socketIOClient from "socket.io-client";

// ✅ Socket para CHAT (puerto 3000)
export const socket = socketIOClient(import.meta.env.VITE_SOCKET_URL);

export const disconnectSocket = () => {
    socket.disconnect();
};

// ✅ Socket para WEBRTC (puerto 9000) - SEPARADO
export const webrtcSocket = socketIOClient(import.meta.env.VITE_WEBRTC_URL);

export const disconnectWebRTCSocket = () => {
    webrtcSocket.disconnect();
};