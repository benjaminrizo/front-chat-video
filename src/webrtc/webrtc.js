// src/webrtc/webrtc.js - VERSIÓN CORREGIDA
import Peer from "simple-peer/simplepeer.min.js";
import io from "socket.io-client";

const serverWebRTCUrl = import.meta.env.VITE_WEBRTC_URL;
const iceServerUrl = import.meta.env.VITE_ICE_SERVER_URL;
const iceServerUsername = import.meta.env.VITE_ICE_SERVER_USERNAME;
const iceServerCredential = import.meta.env.VITE_ICE_SERVER_CREDENTIAL;

let socket = null;
let peers = {};
let localMediaStream = null;
let screenStream = null;
let isScreenSharing = false;
let screenSharingPeerId = null;

// ✅ FIX: Función auxiliar para obtener el stream activo actual
function getCurrentStream() {
  return isScreenSharing && screenStream ? screenStream : localMediaStream;
}

function emitScreenShareEvent(isSharing, userId, isLocal = false) {
  const event = new CustomEvent("screenShareStatusChanged", {
    detail: { isSharing, userId, isLocal },
  });
  window.dispatchEvent(event);

  const root = document.body;
  if (isSharing) {
    root.classList.add("screen-sharing-mode", "screen-sharing-active", "screen-sharing-sidebar");
  } else {
    root.classList.remove("screen-sharing-mode", "screen-sharing-active", "screen-sharing-sidebar");
  }
}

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
    return await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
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

  socket.on("connect", () => console.log("Socket conectado:", socket.id));
  socket.on("introduction", handleIntroduction);
  socket.on("newUserConnected", handleNewUserConnected);
  socket.on("userDisconnected", handleUserDisconnected);
  socket.on("signal", handleSignal);
  socket.on("screenShareStarted", handleRemoteScreenShareStarted);
  socket.on("screenShareStopped", handleRemoteScreenShareStopped);
}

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
  if (peers[_id]?.peerConnection) {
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

  if (peers[from]?.peerConnection) {
    peers[from].peerConnection.signal(data);
  } else {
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
}

function handleRemoteScreenShareStopped(userId) {
  console.log("Remoto dejó de compartir:", userId);
  if (screenSharingPeerId === userId) {
    screenSharingPeerId = null;
    emitScreenShareEvent(false, null, false);
  }
}

function buildIceServers() {
  const iceServers = [];

  if (iceServerUrl) {
    const urls = iceServerUrl
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean)
      .map((u) => (!/^stun:|^turn:|^turns:/.test(u) ? `turn:${u}` : u));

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

// ✅ FIX PRINCIPAL: Usar getCurrentStream() en lugar de hardcodear localMediaStream
function createPeerConnection(theirSocketId, isInitiator = false) {
  const iceServers = buildIceServers();

  const peerConnection = new Peer({
    initiator: isInitiator,
    trickle: true,
    config: { iceServers },
    stream: null,
  });

  peerConnection.on("signal", (data) => {
    if (!socket) return;
    socket.emit("signal", theirSocketId, socket.id, data);
  });

  peerConnection.on("stream", (stream) => {
    updateClientMediaElements(theirSocketId, stream);
  });

  peerConnection.on("error", (err) => {
    console.warn("Peer error", theirSocketId, err);
  });

  peerConnection.on("close", () => {
    removeClientMediaElements(theirSocketId);
    try {
      peerConnection.destroy?.();
    } catch (e) {}
    delete peers[theirSocketId];
  });

  // ✅ CRÍTICO: Usar getCurrentStream() para enviar pantalla O cámara según estado actual
  const streamToSend = getCurrentStream();
  if (streamToSend) {
    try {
      peerConnection.addStream(streamToSend);
    } catch (e) {
      try {
        const pc = peerConnection._pc;
        if (pc?.addTrack) {
          streamToSend.getTracks().forEach((track) => {
            pc.addTrack(track, streamToSend);
          });
        }
      } catch (err) {
        console.error("No fue posible agregar stream al peer:", err);
      }
    }
  }

  return peerConnection;
}

// ✅ MEJORADO: Manejo más robusto de screen sharing
export async function startScreenShare() {
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: "always" },
      audio: false,
    });

    const vtrack = screenStream.getVideoTracks()[0];
    if (vtrack) {
      vtrack.onended = () => stopScreenShare();
    }

    isScreenSharing = true;
    screenSharingPeerId = socket?.id || "local";

    socket?.emit?.("screenShareStarted", socket.id);

    const localVideoEl = document.getElementById("localVideo");
    if (localVideoEl) localVideoEl.srcObject = screenStream;

    // Reemplazar tracks en peers existentes
    Object.values(peers).forEach(({ peerConnection }) => {
      if (!peerConnection || !screenStream) return;
      try {
        const pc = peerConnection._pc;
        const videoTrack = screenStream.getVideoTracks()[0];
        if (pc?.getSenders) {
          const sender = pc.getSenders().find((s) => s.track?.kind === "video");
          if (sender?.replaceTrack) {
            sender.replaceTrack(videoTrack);
          } else {
            pc.addTrack(videoTrack, screenStream);
          }
        } else {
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

  if (screenStream) {
    screenStream.getTracks().forEach((t) => t.stop());
    screenStream = null;
  }

  isScreenSharing = false;
  screenSharingPeerId = null;

  socket?.emit?.("screenShareStopped", socket.id);

  const localVideoEl = document.getElementById("localVideo");
  if (localVideoEl && localMediaStream) {
    localVideoEl.srcObject = localMediaStream;
  }

  // Restaurar cámara en peers existentes
  Object.values(peers).forEach(({ peerConnection }) => {
    if (!peerConnection || !localMediaStream) return;
    try {
      const pc = peerConnection._pc;
      const cameraTrack = localMediaStream.getVideoTracks()[0];
      if (pc?.getSenders) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender?.replaceTrack && cameraTrack) {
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

function createClientMediaElements(_id) {
  if (document.getElementById(`${_id}_wrapper`)) return;

  let container;
  if (screenSharingPeerId) {
    container = _id === screenSharingPeerId
      ? document.getElementById("remoteVideos")
      : document.getElementById("sidebarVideos");
  } else {
    container = document.getElementById("remoteVideos");
  }

  if (!container) {
    console.warn("Contenedor de videos no encontrado para:", _id);
    return;
  }

  const videoWrapper = document.createElement("div");
  videoWrapper.id = `${_id}_wrapper`;
  videoWrapper.className = "remote-video-wrapper";

  const videoEl = document.createElement("video");
  videoEl.id = `${_id}_video`;
  videoEl.autoplay = true;
  videoEl.playsInline = true;
  videoEl.muted = false;
  videoEl.style.width = "100%";

  const placeholder = document.createElement("div");
  placeholder.id = `${_id}_placeholder`;
  placeholder.className = "video-placeholder";
  placeholder.style.cssText = `
    position:absolute; inset:0; display:flex; align-items:center; justify-content:center;
    background: linear-gradient(135deg,#667eea 0%,#764ba2 100%); 
    color:white; font-size:48px; font-weight:700;
  `;
  placeholder.textContent = "🎤";

  videoWrapper.style.position = "relative";
  videoWrapper.appendChild(videoEl);
  videoWrapper.appendChild(placeholder);
  container.appendChild(videoWrapper);
}

function updateClientMediaElements(_id, stream) {
  if (screenSharingPeerId && _id === screenSharingPeerId) {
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
    const hasVideo = stream?.getVideoTracks().length > 0;
    if (placeholder) placeholder.style.display = hasVideo ? "none" : "flex";
  } else {
    createClientMediaElements(_id);
    const newVideo = document.getElementById(`${_id}_video`);
    if (newVideo) newVideo.srcObject = stream;
    const newPlaceholder = document.getElementById(`${_id}_placeholder`);
    if (newPlaceholder) {
      const hasVideo = stream?.getVideoTracks().length > 0;
      newPlaceholder.style.display = hasVideo ? "none" : "flex";
    }
  }
}

function removeClientMediaElements(_id) {
  const wrapper = document.getElementById(`${_id}_wrapper`);
  if (wrapper) wrapper.remove();
}

export function toggleAudio(muted) {
  if (!localMediaStream) return;
  localMediaStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
}

export function toggleVideo(videoOff) {
  if (!localMediaStream || isScreenSharing) return;
  localMediaStream.getVideoTracks().forEach((t) => (t.enabled = !videoOff));
}

export function getScreenSharingStatus() {
  return { isSharing: isScreenSharing, sharingPeerId: screenSharingPeerId };
}

export function disableOutgoingStream() {
  if (!localMediaStream) return;
  localMediaStream.getTracks().forEach((t) => (t.enabled = false));
}

export function enableOutgoingStream() {
  if (!localMediaStream) return;
  localMediaStream.getTracks().forEach((t) => (t.enabled = true));
}