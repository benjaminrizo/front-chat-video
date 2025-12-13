// src/webrtc/webrtc.js
import Peer from "simple-peer/simplepeer.min.js";
import io from "socket.io-client";

const serverWebRTCUrl = import.meta.env.VITE_WEBRTC_URL;
const iceServerUrl = import.meta.env.VITE_ICE_SERVER_URL;
const iceServerUsername = import.meta.env.VITE_ICE_SERVER_USERNAME;
const iceServerCredential = import.meta.env.VITE_ICE_SERVER_CREDENTIAL;

let socket = null;
let peers = {}; // { [id]: { peerConnection, createdAt } }
let localMediaStream = null;
let screenStream = null;
let isScreenSharing = false;
let screenSharingPeerId = null;

// Emitir evento personalizado para notificar cambios (listener en React)
function emitScreenShareEvent(isSharing, userId, isLocal = false) {
  const event = new CustomEvent("screenShareStatusChanged", {
    detail: { isSharing, userId, isLocal },
  });
  window.dispatchEvent(event);

  // También manipulamos clases en body/container para CSS
  const root = document.body;
  if (isSharing) {
    root.classList.add("screen-sharing-mode");
    root.classList.add("screen-sharing-active");
  } else {
    root.classList.remove("screen-sharing-mode");
    root.classList.remove("screen-sharing-active");
  }

  // Sidebar class (when someone is sharing)
  if (isSharing) {
    root.classList.add("screen-sharing-sidebar");
  } else {
    root.classList.remove("screen-sharing-sidebar");
  }
}

// Inicialización pública
export const initWebRTC = async () => {
  if (!Peer.WEBRTC_SUPPORT) {
    console.warn("WebRTC no soportado en este navegador.");
    return;
  }

  try {
    localMediaStream = await getMedia();
    const localVideoEl = document.getElementById("localVideo");
    if (localVideoEl && localMediaStream) {
      localVideoEl.srcObject = localMediaStream;
    }

    initSocketConnection();
  } catch (error) {
    console.error("Error inicializando WebRTC:", error);
  }
};

async function getMedia() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: true,
    });
  } catch (err) {
    console.warn("No se pudo obtener video; intento solo audio:", err);
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch (audioErr) {
      console.error("No se pudo obtener media:", audioErr);
      throw audioErr;
    }
  }
}

function initSocketConnection() {
  socket = io(serverWebRTCUrl);

  socket.on("connect", () => {
    console.log("Socket conectado:", socket.id);
  });

  socket.on("introduction", handleIntroduction);
  socket.on("newUserConnected", handleNewUserConnected);
  socket.on("userDisconnected", handleUserDisconnected);
  socket.on("signal", handleSignal);
  socket.on("screenShareStarted", handleRemoteScreenShareStarted);
  socket.on("screenShareStopped", handleRemoteScreenShareStopped);
}

/* ---------------- Handlers de signaling ---------------- */

function handleIntroduction(otherClientIds = []) {
  otherClientIds.forEach((theirId) => {
    if (theirId === socket.id) return;
    if (!peers[theirId]) {
      const pc = createPeerConnection(theirId, true);
      peers[theirId] = { peerConnection: pc, createdAt: Date.now() };
      createClientMediaElements(theirId);
    }
  });
}

function handleNewUserConnected(theirId) {
  if (!theirId || theirId === socket.id) return;
  if (!peers[theirId]) {
    peers[theirId] = {};
    createClientMediaElements(theirId);
  }
}

function handleUserDisconnected(_id) {
  if (!_id || _id === socket.id) return;
  removeClientMediaElements(_id);
  if (peers[_id] && peers[_id].peerConnection) {
    try {
      peers[_id].peerConnection.destroy?.();
    } catch (e) {}
  }
  delete peers[_id];

  if (screenSharingPeerId === _id) {
    screenSharingPeerId = null;
    emitScreenShareEvent(false, null, false);
  }
}

function handleSignal(to, from, data) {
  if (to !== socket.id) return;

  if (peers[from] && peers[from].peerConnection) {
    peers[from].peerConnection.signal(data);
  } else {
    // Crear peer si no existe
    const pc = createPeerConnection(from, false);
    peers[from] = { peerConnection: pc, createdAt: Date.now() };
    createClientMediaElements(from);
    pc.signal(data);
  }
}

function handleRemoteScreenShareStarted(userId) {
  console.log("Remoto empezó a compartir:", userId);
  screenSharingPeerId = userId;
  emitScreenShareEvent(true, userId, false);

  // Al detectarlo, reposicionar elementos DOM existentes si fuera necesario
  // (createClientMediaElements ya coloca según screenSharingPeerId)
}

function handleRemoteScreenShareStopped(userId) {
  console.log("Remoto dejó de compartir:", userId);
  if (screenSharingPeerId === userId) {
    screenSharingPeerId = null;
    emitScreenShareEvent(false, null, false);
  }
}

/* ---------------- Crear Peer ---------------- */

function buildIceServers() {
  const iceServers = [];

  if (iceServerUrl) {
    const urls = iceServerUrl
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean)
      .map((u) => {
        if (!/^stun:|^turn:|^turns:/.test(u)) {
          return `turn:${u}`;
        }
        return u;
      });

    urls.forEach((url) => {
      const serverConfig = { urls: url };
      if (iceServerUsername) serverConfig.username = iceServerUsername;
      if (iceServerCredential) serverConfig.credential = iceServerCredential;
      iceServers.push(serverConfig);
    });
  }

  if (!iceServers.length) {
    iceServers.push({ urls: "stun:stun.l.google.com:19302" });
  } else {
    const hasTurn = iceServers.some((s) =>
      Array.isArray(s.urls)
        ? s.urls.some((u) => u.startsWith("turn:") || u.startsWith("turns:"))
        : s.urls.startsWith("turn:") || s.urls.startsWith("turns:")
    );
    if (!hasTurn) iceServers.push({ urls: "stun:stun.l.google.com:19302" });
  }

  return iceServers;
}

function createPeerConnection(theirSocketId, isInitiator = false) {
  const iceServers = buildIceServers();

  const peerConnection = new Peer({
    initiator: isInitiator,
    trickle: true,
    config: { iceServers },
    stream: null, // agregaremos manualmente (ver abajo)
  });

  // cuando el peer genera su señal (offer/answer/candidates)
  peerConnection.on("signal", (data) => {
    if (!socket) return;
    socket.emit("signal", theirSocketId, socket.id, data);
  });

  // cuando recibimos stream remoto
  peerConnection.on("stream", (stream) => {
    updateClientMediaElements(theirSocketId, stream);
  });

  peerConnection.on("error", (err) => {
    console.warn("Peer error", theirSocketId, err);
  });

  peerConnection.on("close", () => {
    // limpiar
    removeClientMediaElements(theirSocketId);
    try {
      peerConnection.destroy?.();
    } catch (e) {}
    delete peers[theirSocketId];
  });

  // --------- Agregar stream al peer EN LA CREACIÓN (fix principal) ----------
  // Elegir qué stream enviar (si hay pantalla, se prioriza)
  const streamToSend = isScreenSharing && screenStream ? screenStream : localMediaStream;
  if (streamToSend) {
    try {
      peerConnection.addStream(streamToSend);
    } catch (e) {
      // En caso que simple-peer no acepte addStream (viejas versiones),
      // intentar añadir tracks manualmente a RTCPeerConnection
      try {
        const pc = peerConnection._pc;
        if (pc && pc.addTrack) {
          streamToSend.getTracks().forEach((track) => {
            pc.addTrack(track, streamToSend);
          });
        }
      } catch (err) {
        console.error("No fue posible agregar stream al peer:", err);
      }
    }
  }

  // Guardar
  return peerConnection;
}

/* ---------------- Screen-sharing (start/stop) ---------------- */

export async function startScreenShare() {
  try {
    // pedir pantalla
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: "always" },
      audio: false,
    });

    // manejar cuando usuario detiene desde navegador
    const vtrack = screenStream.getVideoTracks()[0];
    if (vtrack) {
      vtrack.onended = () => {
        stopScreenShare();
      };
    }

    isScreenSharing = true;
    screenSharingPeerId = socket?.id || "local"; // marca localmente

    // notificar al servidor
    socket?.emit?.("screenShareStarted", socket.id);

    // actualizar video local
    const localVideoEl = document.getElementById("localVideo");
    if (localVideoEl) localVideoEl.srcObject = screenStream;

    // Reemplazar track en cada peer (si existe sender) o agregar si no existe
    Object.values(peers).forEach(({ peerConnection }) => {
      if (!peerConnection || !screenStream) return;
      try {
        const pc = peerConnection._pc;
        const videoTrack = screenStream.getVideoTracks()[0];
        if (pc && pc.getSenders) {
          const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
          if (sender && sender.replaceTrack) {
            sender.replaceTrack(videoTrack);
          } else {
            // fallback: addTrack
            pc.addTrack(videoTrack, screenStream);
          }
        } else {
          // fallback simple-peer api
          peerConnection.addStream(screenStream);
        }
      } catch (err) {
        console.error("Error al reemplazar track por screenStream:", err);
      }
    });

    emitScreenShareEvent(true, "local", true);
    return true;
  } catch (error) {
    console.error("Error al iniciar screen share:", error);
    isScreenSharing = false;
    screenStream = null;
    return false;
  }
}

export function stopScreenShare() {
  if (!isScreenSharing) return;
  // detener tracks
  if (screenStream) {
    screenStream.getTracks().forEach((t) => t.stop());
    screenStream = null;
  }

  isScreenSharing = false;
  screenSharingPeerId = null;

  // notificar
  socket?.emit?.("screenShareStopped", socket.id);

  // volver local video a camera
  const localVideoEl = document.getElementById("localVideo");
  if (localVideoEl && localMediaStream) localVideoEl.srcObject = localMediaStream;

  // Reemplazar en peers el track por el track de la cámara
  Object.values(peers).forEach(({ peerConnection }) => {
    if (!peerConnection || !localMediaStream) return;
    try {
      const pc = peerConnection._pc;
      const cameraTrack = localMediaStream.getVideoTracks()[0];
      if (pc && pc.getSenders) {
        const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
        if (sender && sender.replaceTrack && cameraTrack) {
          sender.replaceTrack(cameraTrack);
        } else if (cameraTrack) {
          pc.addTrack(cameraTrack, localMediaStream);
        }
      } else {
        peerConnection.addStream(localMediaStream);
      }
    } catch (err) {
      console.error("Error al restablecer track de cámara:", err);
    }
  });

  emitScreenShareEvent(false, null, true);
}

/* ---------------- DOM helpers: crear/actualizar/remover elementos de video ---------------- */

function createClientMediaElements(_id) {
  // Si ya existe, no la creamos de nuevo
  if (document.getElementById(`${_id}_wrapper`)) return;

  // Decidir contenedor: si hay un usuario compartiendo, colocar al que comparte en main
  let container;
  if (screenSharingPeerId) {
    if (_id === screenSharingPeerId) {
      container = document.getElementById("remoteVideos"); // que vaya al área principal (grande)
    } else {
      container = document.getElementById("sidebarVideos"); // los demás al sidebar
    }
  } else {
    container = document.getElementById("remoteVideos");
  }

  if (!container) {
    console.warn("Contenedor de videos no encontrado para:", _id);
    return;
  }

  const videoWrapper = document.createElement("div");
  videoWrapper.id = `${_id}_wrapper`;
  videoWrapper.className = `remote-video-wrapper`;

  const videoEl = document.createElement("video");
  videoEl.id = `${_id}_video`;
  videoEl.autoplay = true;
  videoEl.playsInline = true;
  videoEl.muted = false; // remote videos no deben mutearse por defecto
  videoEl.style.width = "100%";

  const placeholder = document.createElement("div");
  placeholder.id = `${_id}_placeholder`;
  placeholder.className = "video-placeholder";
  placeholder.style.cssText = `
    position:absolute; inset:0; display:flex; align-items:center; justify-content:center;
    background: linear-gradient(135deg,#667eea 0%,#764ba2 100%); color:white; font-size:48px; font-weight:700;
  `;
  placeholder.textContent = "🎤";

  videoWrapper.style.position = "relative";
  videoWrapper.appendChild(videoEl);
  videoWrapper.appendChild(placeholder);
  container.appendChild(videoWrapper);
}

function updateClientMediaElements(_id, stream) {
  // Si el que envía el stream es el que comparte y estamos en modo sharing, moverlo al main
  if (screenSharingPeerId && _id === screenSharingPeerId) {
    // Asegurar que existe en remoteVideos
    const currentWrapper = document.getElementById(`${_id}_wrapper`);
    const main = document.getElementById("remoteVideos");
    if (currentWrapper && main && currentWrapper.parentElement !== main) {
      currentWrapper.remove();
      main.appendChild(currentWrapper);
    }
  }

  const videoEl = document.getElementById(`${_id}_video`);
  const placeholder = document.getElementById(`${_id}_placeholder`);

  if (videoEl) {
    videoEl.srcObject = stream;
    const hasVideo = stream && stream.getVideoTracks().length > 0;
    if (placeholder) placeholder.style.display = hasVideo ? "none" : "flex";
  } else {
    // Si no existe, crear elementos y volver a setear
    createClientMediaElements(_id);
    const newVideo = document.getElementById(`${_id}_video`);
    if (newVideo) newVideo.srcObject = stream;
    const newPlaceholder = document.getElementById(`${_id}_placeholder`);
    if (newPlaceholder) {
      const hasVideo = stream && stream.getVideoTracks().length > 0;
      newPlaceholder.style.display = hasVideo ? "none" : "flex";
    }
  }
}

function removeClientMediaElements(_id) {
  const wrapper = document.getElementById(`${_id}_wrapper`);
  if (wrapper) wrapper.remove();
}

/* ---------------- utilidades públicas ---------------- */

export function toggleAudio(muted) {
  if (!localMediaStream) return;
  localMediaStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
}

export function toggleVideo(videoOff) {
  if (!localMediaStream) return;
  // Si se está compartiendo pantalla, no togglear la cámara local (la pantalla está activa)
  if (isScreenSharing) return;
  localMediaStream.getVideoTracks().forEach((t) => (t.enabled = !videoOff));
}

export function getScreenSharingStatus() {
  return {
    isSharing: isScreenSharing,
    sharingPeerId: screenSharingPeerId,
  };
}

export function disableOutgoingStream() {
  if (!localMediaStream) return;
  localMediaStream.getTracks().forEach((t) => (t.enabled = false));
}

export function enableOutgoingStream() {
  if (!localMediaStream) return;
  localMediaStream.getTracks().forEach((t) => (t.enabled = true));
}
