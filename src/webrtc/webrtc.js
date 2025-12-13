// src/webrtc/webrtc.js - SOLUCIÓN DEFINITIVA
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
    
    // ✅ FIX: Esperar a que el video esté montado en el DOM
    const attachLocalVideo = () => {
      const localVideoEl = document.getElementById("localVideo");
      if (localVideoEl) {
        localVideoEl.srcObject = localMediaStream;
        // ✅ Forzar reproducción
        localVideoEl.play().catch(e => console.warn("Error auto-play:", e));
        console.log("✅ Video local asignado correctamente");
      } else {
        console.warn("⚠️ Video element no encontrado, reintentando...");
        setTimeout(attachLocalVideo, 200);
      }
    };
    
    // Dar un pequeño delay para que React monte el elemento
    setTimeout(attachLocalVideo, 100);
    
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
  socket = io(serverWebRTCUrl, {
    // 🔥 IMPORTANTE: Configuración para evitar múltiples conexiones
    reconnectionAttempts: 3,
    reconnectionDelay: 1000,
    timeout: 10000,
    transports: ['websocket', 'polling'], // Preferir websocket
  });

  socket.on("connect", () => {
    console.log("✅ Socket conectado:", socket.id);
    
    // Limpiar peers anteriores de conexiones previas
    Object.keys(peers).forEach(peerId => {
      if (peers[peerId]?.peerConnection) {
        try {
          peers[peerId].peerConnection.destroy();
        } catch (e) {}
      }
    });
    peers = {};
    console.log("🧹 Peers limpiados por reconexión");
  });
  
  // 🔥 NUEVO: Responder a pings del servidor
  socket.on("ping", () => {
    socket.emit("pong");
  });
  
  // 🔥 NUEVO: Manejar peer no encontrado
  socket.on("peerNotFound", (peerId) => {
    console.warn("⚠️ Peer no encontrado en servidor:", peerId);
    if (peers[peerId]) {
      removeClientMediaElements(peerId);
      if (peers[peerId]?.peerConnection) {
        try {
          peers[peerId].peerConnection.destroy();
        } catch (e) {}
      }
      delete peers[peerId];
    }
  });
  
  socket.on("disconnect", (reason) => {
    console.log("🔌 Socket desconectado. Razón:", reason);
  });
  
  socket.on("connect_error", (error) => {
    console.error("❌ Error de conexión:", error.message);
  });
  
  socket.on("introduction", handleIntroduction);
  socket.on("newUserConnected", handleNewUserConnected);
  socket.on("userDisconnected", handleUserDisconnected);
  socket.on("signal", handleSignal);
  socket.on("screenShareStarted", handleRemoteScreenShareStarted);
  socket.on("screenShareStopped", handleRemoteScreenShareStopped);
}

function handleIntroduction(otherClientIds = []) {
  console.log("📋 Introduction received. Peers:", otherClientIds);
  otherClientIds.forEach((theirId) => {
    // 🔥 IMPORTANTE: Nunca conectar consigo mismo
    if (theirId === socket.id) {
      console.warn("⚠️ Ignorando auto-conexión:", theirId);
      return;
    }
    
    // 🔥 IMPORTANTE: No crear peer duplicado
    if (peers[theirId]) {
      console.warn("⚠️ Peer ya existe:", theirId);
      return;
    }
    
    console.log("🔌 Creando conexión inicial con", theirId);
    const pc = createPeerConnection(theirId, true);
    peers[theirId] = { peerConnection: pc, createdAt: Date.now() };
    // ❌ NO crear elementos aquí - se crearán cuando llegue el stream
  });
}

function handleNewUserConnected(theirId) {
  // 🔥 IMPORTANTE: Ignorar si es nuestro propio ID
  if (!theirId || theirId === socket.id) {
    console.warn("⚠️ Ignorando evento newUserConnected para:", theirId);
    return;
  }
  
  // 🔥 FIX CRÍTICO: NO crear elementos UI aquí
  // Solo marcar que este peer existe, pero NO crear los elementos visuales
  // Los elementos se crearán cuando llegue el stream en handleSignal
  if (!peers[theirId]) {
    console.log("👤 Nuevo usuario conectado (esperando stream):", theirId);
    peers[theirId] = {}; // Placeholder vacío
    // ❌ NO llamar createClientMediaElements aquí
  } else {
    console.log("⚠️ Usuario ya existe en peers:", theirId);
  }
}

function handleUserDisconnected(_id) {
  if (!_id || _id === socket.id) {
    console.warn("⚠️ Ignorando desconexión de:", _id);
    return;
  }
  
  console.log("👋 Usuario desconectado:", _id);
  
  // Limpiar elementos UI
  removeClientMediaElements(_id);
  
  // Destruir y limpiar peer connection
  if (peers[_id]?.peerConnection) {
    try {
      peers[_id].peerConnection.destroy();
      console.log("✅ PeerConnection destruida para:", _id);
    } catch (e) {
      console.error("Error destruyendo peer:", e);
    }
  }
  
  delete peers[_id];

  // Si el que se desconectó estaba compartiendo, limpiar estado
  if (screenSharingPeerId === _id) {
    screenSharingPeerId = null;
    emitScreenShareEvent(false, null, false);
  }
  
  console.log("📊 Peers restantes:", Object.keys(peers).length);
}

function handleSignal(to, from, data) {
  if (to !== socket.id) return;

  console.log(`📡 Signal de ${from}:`, data.type || 'data');

  if (peers[from]?.peerConnection) {
    try {
      peers[from].peerConnection.signal(data);
    } catch (err) {
      console.error(`❌ Error procesando signal de ${from}:`, err);
    }
  } else {
    console.log(`🔌 Creando nueva conexión peer con ${from}`);
    const pc = createPeerConnection(from, false);
    peers[from] = { peerConnection: pc, createdAt: Date.now() };
    createClientMediaElements(from);
    
    try {
      pc.signal(data);
    } catch (err) {
      console.error(`❌ Error en initial signal de ${from}:`, err);
    }
  }
}

function handleRemoteScreenShareStarted(userId) {
  console.log("🖥️ Remoto empezó a compartir:", userId);
  screenSharingPeerId = userId;
  emitScreenShareEvent(true, userId, false);
}

function handleRemoteScreenShareStopped(userId) {
  console.log("🛑 Remoto dejó de compartir:", userId);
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

function createPeerConnection(theirSocketId, isInitiator = false) {
  const iceServers = buildIceServers();

  console.log(`🔌 Creando peer con ${theirSocketId} (initiator: ${isInitiator})`);

  const peerConnection = new Peer({
    initiator: isInitiator,
    trickle: true,
    config: { iceServers },
    // 🔥 CLAVE: NO establecer stream aquí - lo agregamos después
    stream: null,
  });

  peerConnection.on("signal", (data) => {
    if (!socket) return;
    console.log(`📤 Enviando signal a ${theirSocketId}:`, data.type);
    socket.emit("signal", theirSocketId, socket.id, data);
  });

  peerConnection.on("stream", (stream) => {
    console.log(`🎥 Stream recibido de ${theirSocketId}`, {
      tracks: stream.getTracks().map(t => ({
        kind: t.kind,
        enabled: t.enabled,
        readyState: t.readyState,
        id: t.id
      })),
      streamId: stream.id
    });
    
    // 🔥 IMPORTANTE: Esperar un momento antes de actualizar
    // para asegurar que el stream está completamente listo
    setTimeout(() => {
      updateClientMediaElements(theirSocketId, stream);
    }, 50);
  });
  
  // 🔥 NUEVO: Escuchar cambios en tracks del stream
  peerConnection.on("track", (track, stream) => {
    console.log(`🎵 Track recibido de ${theirSocketId}:`, {
      kind: track.kind,
      enabled: track.enabled,
      readyState: track.readyState
    });
    
    // Actualizar elementos cuando llegue un nuevo track
    setTimeout(() => {
      updateClientMediaElements(theirSocketId, stream);
    }, 50);
  });

  peerConnection.on("error", (err) => {
    console.error(`❌ Error peer con ${theirSocketId}:`, err);
  });

  peerConnection.on("close", () => {
    console.log(`🔌 Conexión cerrada con ${theirSocketId}`);
    removeClientMediaElements(theirSocketId);
    try {
      peerConnection.destroy?.();
    } catch (e) {}
    delete peers[theirSocketId];
  });

  peerConnection.on("connect", () => {
    console.log(`✅ Conectado con ${theirSocketId}`);
  });

  // 🔥 AGREGAR STREAM DESPUÉS DE CREAR LA CONEXIÓN
  const streamToSend = getCurrentStream();
  if (streamToSend) {
    try {
      console.log(`📹 Agregando ${streamToSend.getTracks().length} track(s) a ${theirSocketId}`);
      peerConnection.addStream(streamToSend);
    } catch (e) {
      console.error(`❌ Error agregando stream a ${theirSocketId}:`, e);
      // Fallback: agregar tracks individualmente
      try {
        const pc = peerConnection._pc;
        if (pc?.addTrack) {
          streamToSend.getTracks().forEach((track) => {
            pc.addTrack(track, streamToSend);
          });
        }
      } catch (err) {
        console.error("Fallback falló:", err);
      }
    }
  }

  return peerConnection;
}

// 🔥 FUNCIÓN MEJORADA: Reemplazar stream con manejo de errores robusto
async function replaceStreamInAllPeers(newStream) {
  if (!newStream) {
    console.warn("⚠️ No hay stream para reemplazar");
    return;
  }

  const peerIds = Object.keys(peers);
  console.log(`🔄 Reemplazando stream en ${peerIds.length} peer(s)...`);

  for (const peerId of peerIds) {
    const { peerConnection } = peers[peerId];
    
    if (!peerConnection) {
      console.warn(`⚠️ No hay peerConnection para ${peerId}`);
      continue;
    }

    try {
      const pc = peerConnection._pc;
      
      if (!pc || pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        console.warn(`⚠️ PeerConnection inválida para ${peerId}:`, pc?.connectionState);
        continue;
      }

      const senders = pc.getSenders();
      const newTracks = newStream.getTracks();
      
      console.log(`🔄 Procesando ${newTracks.length} track(s) para ${peerId}...`);

      for (const newTrack of newTracks) {
        const sender = senders.find(s => s.track?.kind === newTrack.kind);
        
        if (sender) {
          // Reemplazar track existente
          await sender.replaceTrack(newTrack);
          console.log(`✅ ${newTrack.kind} reemplazado para ${peerId}`);
        } else {
          // Agregar nuevo track si no existe
          pc.addTrack(newTrack, newStream);
          console.log(`✅ ${newTrack.kind} agregado a ${peerId}`);
        }
      }

      // 🔥 CLAVE: Esperar un poco entre peers para evitar saturación
      await new Promise(resolve => setTimeout(resolve, 50));

    } catch (err) {
      console.error(`❌ Error reemplazando stream para ${peerId}:`, err);
    }
  }

  console.log('✅ Reemplazo de stream completado');
}

// 🔥 MEJORADO: startScreenShare con mejor manejo
export async function startScreenShare() {
  try {
    console.log("🖥️ Iniciando screen share...");
    
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { 
        cursor: "always",
        displaySurface: "monitor" // Preferir monitor sobre ventana
      },
      audio: false,
    });

    console.log("✅ Screen stream obtenido:", screenStream.getTracks().map(t => ({
      kind: t.kind,
      id: t.id,
      enabled: t.enabled
    })));

    const vtrack = screenStream.getVideoTracks()[0];
    if (vtrack) {
      vtrack.onended = () => {
        console.log("🛑 Usuario detuvo screen share desde el navegador");
        stopScreenShare();
      };
    }

    isScreenSharing = true;
    screenSharingPeerId = socket?.id || "local";

    // 1. Actualizar video local
    const localVideoEl = document.getElementById("localVideo");
    if (localVideoEl) {
      localVideoEl.srcObject = screenStream;
      console.log("✅ Video local actualizado");
    }

    // 2. Notificar al servidor ANTES de renegociar
    socket?.emit("screenShareStarted", socket.id);
    console.log("📡 Notificación enviada al servidor");

    // 3. Esperar un momento para propagación
    await new Promise(resolve => setTimeout(resolve, 200));

    // 4. Reemplazar streams en peers existentes
    await replaceStreamInAllPeers(screenStream);

    // 5. Emitir evento local
    emitScreenShareEvent(true, "local", true);
    
    console.log("✅ Screen share iniciado completamente");
    return true;

  } catch (error) {
    console.error("❌ Error al iniciar screen share:", error);
    
    // Cleanup en caso de error
    if (screenStream) {
      screenStream.getTracks().forEach(t => t.stop());
    }
    
    isScreenSharing = false;
    screenStream = null;
    screenSharingPeerId = null;
    
    return false;
  }
}

export function stopScreenShare() {
  if (!isScreenSharing) {
    console.log("⚠️ No hay screen share activo");
    return;
  }

  console.log("🛑 Deteniendo screen share...");

  if (screenStream) {
    screenStream.getTracks().forEach((t) => {
      console.log(`⏹️ Deteniendo track: ${t.kind}`);
      t.stop();
    });
    screenStream = null;
  }

  isScreenSharing = false;
  screenSharingPeerId = null;

  // Notificar al servidor
  socket?.emit("screenShareStopped", socket.id);

  // Restaurar video local
  const localVideoEl = document.getElementById("localVideo");
  if (localVideoEl && localMediaStream) {
    localVideoEl.srcObject = localMediaStream;
    console.log("✅ Video local restaurado");
  }

  // Renegociar con stream original
  replaceStreamInAllPeers(localMediaStream);

  emitScreenShareEvent(false, null, true);
  
  console.log("✅ Screen share detenido");
}

function createClientMediaElements(_id) {
  if (document.getElementById(`${_id}_wrapper`)) {
    console.log(`⚠️ Elementos ya existen para ${_id}`);
    return;
  }

  let container;
  if (screenSharingPeerId) {
    container = _id === screenSharingPeerId
      ? document.getElementById("remoteVideos")
      : document.getElementById("sidebarVideos");
  } else {
    container = document.getElementById("remoteVideos");
  }

  if (!container) {
    console.warn(`⚠️ Contenedor no encontrado para ${_id}, reintentando en 500ms...`);
    
    // 🔥 SOLUCIÓN: Reintentar después de que React termine de renderizar
    setTimeout(() => {
      console.log(`🔄 Reintentando crear elementos para ${_id}`);
      createClientMediaElements(_id);
    }, 500);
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
  
  console.log(`✅ Elementos creados para ${_id}`);
}

function updateClientMediaElements(_id, stream) {
  console.log(`🔄 Actualizando elementos para ${_id}`, stream.getTracks().map(t => t.kind));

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
    // Forzar recreación del srcObject
    const oldSrc = videoEl.srcObject;
    
    // Si ya tiene un stream, limpiarlo primero
    if (oldSrc) {
      videoEl.srcObject = null;
      videoEl.load(); // Forzar reset del video element
    }
    
    // Pequeño delay para asegurar que el navegador procese el cambio
    setTimeout(() => {
      videoEl.srcObject = stream;
      
      // Forzar play por si acaso
      videoEl.play().catch(err => {
        console.warn(`⚠️ No se pudo auto-play video de ${_id}:`, err);
      });
      
      const hasVideo = stream?.getVideoTracks().length > 0;
      if (placeholder) {
        placeholder.style.display = hasVideo ? "none" : "flex";
      }
      
      // Log detallado del stream
      console.log(`✅ Video actualizado para ${_id}`, {
        hasVideo,
        tracks: stream.getTracks().map(t => ({
          kind: t.kind,
          enabled: t.enabled,
          readyState: t.readyState,
          muted: t.muted
        }))
      });
    }, 100);
    
  } else {
    console.log(`⚠️ No se encontró video element para ${_id}, creando...`);
    createClientMediaElements(_id);
    
    // 🔥 Esperar a que se cree el elemento antes de intentar usarlo
    setTimeout(() => {
      const newVideo = document.getElementById(`${_id}_video`);
      if (newVideo) {
        newVideo.srcObject = stream;
        newVideo.play().catch(err => {
          console.warn(`⚠️ No se pudo auto-play video de ${_id}:`, err);
        });
        
        const newPlaceholder = document.getElementById(`${_id}_placeholder`);
        if (newPlaceholder) {
          const hasVideo = stream?.getVideoTracks().length > 0;
          newPlaceholder.style.display = hasVideo ? "none" : "flex";
        }
        
        console.log(`✅ Video creado y configurado para ${_id}`);
      } else {
        console.error(`❌ No se pudo crear video element para ${_id}`);
      }
    }, 600); // Dar tiempo para que createClientMediaElements termine
  }
}

function removeClientMediaElements(_id) {
  const wrapper = document.getElementById(`${_id}_wrapper`);
  if (wrapper) {
    wrapper.remove();
    console.log(`✅ Elementos removidos para ${_id}`);
  }
}

export function toggleAudio(muted) {
  if (!localMediaStream) return;
  localMediaStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
  console.log(`🔊 Audio ${muted ? 'muteado' : 'activado'}`);
}

export function toggleVideo(videoOff) {
  if (!localMediaStream || isScreenSharing) return;
  localMediaStream.getVideoTracks().forEach((t) => (t.enabled = !videoOff));
  console.log(`📹 Video ${videoOff ? 'desactivado' : 'activado'}`);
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