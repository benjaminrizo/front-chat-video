import Peer from "simple-peer/simplepeer.min.js";
import io from "socket.io-client";

// URLs and credentials for WebRTC and ICE servers
const serverWebRTCUrl = import.meta.env.VITE_WEBRTC_URL;
const iceServerUrl = import.meta.env.VITE_ICE_SERVER_URL;
const iceServerUsername = import.meta.env.VITE_ICE_SERVER_USERNAME;
const iceServerCredential = import.meta.env.VITE_ICE_SERVER_CREDENTIAL;

let socket = null;
let peers = {};
let localMediaStream = null;

/**
 * Initializes the WebRTC connection if supported.
 * @async
 * @function init
 */
export const initWebRTC = async () => {
  if (Peer.WEBRTC_SUPPORT) {
    try {
      localMediaStream = await getMedia();
      
      // Mostrar el video local
      const localVideoEl = document.getElementById("localVideo");
      if (localVideoEl) {
        localVideoEl.srcObject = localMediaStream;
      }
      
      initSocketConnection();
    } catch (error) {
      console.error("Failed to initialize WebRTC connection:", error);
    }
  } else {
    console.warn("WebRTC is not supported in this browser.");
  }
};

/**
 * Gets the user's media stream (audio AND video).
 * @async
 * @function getMedia
 * @returns {Promise<MediaStream>} The user's media stream.
 */
async function getMedia() {
  try {
    // Intentar con video primero
    return await navigator.mediaDevices.getUserMedia({ 
      audio: true,
      video: true
    });
  } catch (err) {
    console.warn("No se pudo obtener video, intentando solo con audio:", err);
    // Si falla, intentar solo con audio
    try {
      return await navigator.mediaDevices.getUserMedia({ 
        audio: true,
        video: false
      });
    } catch (audioErr) {
      console.error("Failed to get user media:", audioErr);
      throw audioErr;
    }
  }
}

/**
 * Initializes the socket connection and sets up event listeners.
 * @function initSocketConnection
 */
function initSocketConnection() {
  socket = io(serverWebRTCUrl);

  socket.on("introduction", handleIntroduction);
  socket.on("newUserConnected", handleNewUserConnected);
  socket.on("userDisconnected", handleUserDisconnected);
  socket.on("signal", handleSignal);
}

/**
 * Handles the introduction event.
 * @param {Array<string>} otherClientIds - Array of other client IDs.
 */
function handleIntroduction(otherClientIds) {
  otherClientIds.forEach((theirId) => {
    if (theirId !== socket.id) {
      peers[theirId] = { peerConnection: createPeerConnection(theirId, true) };
      createClientMediaElements(theirId);
    }
  });
}

/**
 * Handles the new user connected event.
 * @param {string} theirId - The ID of the newly connected user.
 */
function handleNewUserConnected(theirId) {
  if (theirId !== socket.id && !(theirId in peers)) {
    peers[theirId] = {};
    createClientMediaElements(theirId);
  }
}

/**
 * Handles the user disconnected event.
 * @param {string} _id - The ID of the disconnected user.
 */
function handleUserDisconnected(_id) {
  if (_id !== socket.id) {
    removeClientMediaElements(_id);
    delete peers[_id];
  }
}

/**
 * Handles the signal event.
 * @param {string} to - The ID of the receiving user.
 * @param {string} from - The ID of the sending user.
 * @param {any} data - The signal data.
 */
function handleSignal(to, from, data) {
  if (to !== socket.id) return;

  let peer = peers[from];
  if (peer && peer.peerConnection) {
    peer.peerConnection.signal(data);
  } else {
    let peerConnection = createPeerConnection(from, false);
    peers[from] = { peerConnection };
    peerConnection.signal(data);
  }
}

/**
 * Creates a new peer connection.
 * @function createPeerConnection
 * @param {string} theirSocketId - The socket ID of the peer.
 * @param {boolean} [isInitiator=false] - Whether the current client is the initiator.
 * @returns {Peer} The created peer connection.
 */
function createPeerConnection(theirSocketId, isInitiator = false) {
  const iceServers = [];

  if (iceServerUrl) {
    const urls = iceServerUrl
      .split(",")
      .map(url => url.trim())
      .filter(Boolean)
      .map(url => {
        if (!/^stun:|^turn:|^turns:/.test(url)) {
          return `turn:${url}`;
        }
        return url;
      });

    urls.forEach(url => {
      const serverConfig = { urls: url };
      if (iceServerUsername) {
        serverConfig.username = iceServerUsername;
      }
      if (iceServerCredential) {
        serverConfig.credential = iceServerCredential;
      }
      iceServers.push(serverConfig);
    });
  }

  if (!iceServers.length) {
    iceServers.push({ urls: "stun:stun.l.google.com:19302" });
  } else {
    const hasTurn = iceServers.some(server =>
      Array.isArray(server.urls)
        ? server.urls.some(url => url.startsWith("turn:") || url.startsWith("turns:"))
        : server.urls.startsWith("turn:") || server.urls.startsWith("turns:")
    );
    if (!hasTurn) {
      iceServers.push({ urls: "stun:stun.l.google.com:19302" });
    }
  }

  const peerConnection = new Peer({
    initiator: isInitiator,
    config: {
      iceServers,
    },
  });

  peerConnection.on("signal", (data) =>
    socket.emit("signal", theirSocketId, socket.id, data)
  );
  peerConnection.on("connect", () =>
    peerConnection.addStream(localMediaStream)
  );
  peerConnection.on("stream", (stream) =>
    updateClientMediaElements(theirSocketId, stream)
  );

  return peerConnection;
}

/**
 * Disables the outgoing media stream.
 * @function disableOutgoingStream
 */
export function disableOutgoingStream() {
  localMediaStream.getTracks().forEach((track) => {
    track.enabled = false;
  });
}

/**
 * Enables the outgoing media stream.
 * @function enableOutgoingStream
 */
export function enableOutgoingStream() {
  localMediaStream.getTracks().forEach((track) => {
    track.enabled = true;
  });
}

/**
 * NUEVO: Mutear/desmutear solo el audio
 */
export function toggleAudio(muted) {
  if (localMediaStream) {
    const audioTracks = localMediaStream.getAudioTracks();
    audioTracks.forEach(track => {
      track.enabled = !muted;
    });
  }
}

/**
 * NUEVO: Encender/apagar solo el video
 */
export function toggleVideo(videoOff) {
  if (localMediaStream) {
    const videoTracks = localMediaStream.getVideoTracks();
    videoTracks.forEach(track => {
      track.enabled = !videoOff;
    });
  }
}

/**
 * Creates media elements for a client (AUDIO + VIDEO si disponible).
 * @function createClientMediaElements
 * @param {string} _id - The ID of the client.
 */
function createClientMediaElements(_id) {
  // Crear contenedor para video/audio
  const videoContainer = document.getElementById("remoteVideos");
  if (videoContainer) {
    const videoWrapper = document.createElement("div");
    videoWrapper.id = `${_id}_wrapper`;
    videoWrapper.className = "remote-video-wrapper";
    
    const videoEl = document.createElement("video");
    videoEl.id = `${_id}_video`;
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.muted = false;
    
    // Agregar un placeholder visual
    const placeholder = document.createElement("div");
    placeholder.id = `${_id}_placeholder`;
    placeholder.style.cssText = `
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      font-size: 48px;
      font-weight: bold;
    `;
    placeholder.textContent = "🎤";
    
    videoWrapper.style.position = "relative";
    videoWrapper.appendChild(videoEl);
    videoWrapper.appendChild(placeholder);
    videoContainer.appendChild(videoWrapper);
  }
}

/**
 * Updates media elements for a client with a new stream.
 * @function updateClientMediaElements
 * @param {string} _id - The ID of the client.
 * @param {MediaStream} stream - The new media stream.
 */
function updateClientMediaElements(_id, stream) {
  const videoEl = document.getElementById(`${_id}_video`);
  const placeholder = document.getElementById(`${_id}_placeholder`);
  
  if (videoEl) {
    videoEl.srcObject = stream;
    
    // Ocultar placeholder si hay tracks de video
    const hasVideo = stream.getVideoTracks().length > 0;
    if (placeholder) {
      placeholder.style.display = hasVideo ? "none" : "flex";
    }
  }
}

/**
 * Removes media elements for a client.
 * @function removeClientMediaElements
 * @param {string} _id - The ID of the client.
 */
function removeClientMediaElements(_id) {
  const wrapper = document.getElementById(`${_id}_wrapper`);
  if (wrapper) {
    wrapper.remove();
  }
}