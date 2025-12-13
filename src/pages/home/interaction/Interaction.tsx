// src/pages/home/interaction/Interaction.tsx
import React, { useCallback, useEffect, useState } from "react";
import {
  initWebRTC,
  toggleAudio,
  toggleVideo,
  startScreenShare,
  stopScreenShare,
} from "../../../webrtc/webrtc";

export default function Interaction() {
  const [isConnected, setIsConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [hasVideo, setHasVideo] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [someoneIsSharing, setSomeoneIsSharing] = useState(false);
  const [sharingUserId, setSharingUserId] = useState<string | null>(null);

  useEffect(() => {
    const handleScreenShareChange = (event: Event) => {
      const customEvent = event as CustomEvent<{
        isSharing: boolean;
        userId: string | null;
        isLocal: boolean;
      }>;
      const { isSharing, userId, isLocal } = customEvent.detail;
      setSomeoneIsSharing(isSharing);
      setSharingUserId(userId);
      if (isLocal) setIsScreenSharing(isSharing);
    };

    window.addEventListener("screenShareStatusChanged", handleScreenShareChange);
    return () =>
      window.removeEventListener(
        "screenShareStatusChanged",
        handleScreenShareChange
      );
  }, []);

  const connect = useCallback(async () => {
    try {
      // 🔥 CRÍTICO: Esperar a que React renderice completamente los contenedores
      await new Promise(resolve => setTimeout(resolve, 100));
      
      await initWebRTC();
      setIsConnected(true);

      const stream = await navigator.mediaDevices
        .getUserMedia({ audio: true, video: true })
        .catch(() => null);
      if (stream) {
        setHasVideo(stream.getVideoTracks().length > 0);
        stream.getTracks().forEach((t) => t.stop());
      } else {
        setHasVideo(false);
      }
    } catch (err) {
      console.error("Error al conectar:", err);
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    toggleAudio(newMuted);
  }, [isMuted]);

  const handleToggleVideo = useCallback(() => {
    const newVideoState = !isVideoOff;
    setIsVideoOff(newVideoState);
    toggleVideo(newVideoState);
  }, [isVideoOff]);

  const handleToggleScreenShare = useCallback(async () => {
    if (someoneIsSharing && !isScreenSharing) {
      alert("Alguien ya está compartiendo pantalla.");
      return;
    }

    if (isScreenSharing) {
      stopScreenShare();
    } else {
      const ok = await startScreenShare();
      if (!ok) alert("No se pudo iniciar la compartición de pantalla.");
    }
  }, [isScreenSharing, someoneIsSharing]);

  useEffect(() => {
    const root = document.body;
    if (someoneIsSharing) {
      root.classList.add("screen-sharing-active");
    } else {
      root.classList.remove("screen-sharing-active");
    }
    return () => root.classList.remove("screen-sharing-active");
  }, [someoneIsSharing]);

  return (
    <div className="flex flex-col gap-4 items-center w-full">
      {!isConnected ? (
        <button
          onClick={connect}
          className="bg-purple-600 hover:bg-purple-700 text-white px-8 py-4 rounded-lg font-bold text-lg transition shadow-lg"
        >
          🎤 Conectar y Hablar
        </button>
      ) : (
        <>
          {someoneIsSharing && (
            <div className="w-full mb-2 flex items-center gap-2 bg-red-50 p-3 rounded-lg border border-red-200">
              <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse"></div>
              <span className="text-sm font-medium text-red-700">
                {sharingUserId === "local"
                  ? "🖥️ Estás compartiendo tu pantalla"
                  : "🖥️ Alguien está compartiendo su pantalla"}
              </span>
            </div>
          )}

          <div className="w-full flex flex-col lg:flex-row gap-4">
            {/* Columna izquierda - Video local */}
            <div className="w-full lg:w-1/2">
              <div className="relative w-full">
                <div className="aspect-video w-full rounded-lg overflow-hidden bg-black">
                  <video
                    id="localVideo"
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                    style={{
                      display: hasVideo || isScreenSharing ? "block" : "none",
                    }}
                  />
                </div>

                {!hasVideo && !isScreenSharing && (
                  <div
                    className="w-full rounded-lg border-2 border-purple-600 flex items-center justify-center text-white text-6xl"
                    style={{
                      background:
                        "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
                      minHeight: "300px",
                    }}
                  >
                    🎤
                  </div>
                )}
              </div>

              <p className="text-center text-sm text-gray-500 mt-2">
                {isScreenSharing
                  ? "📺 Compartiendo pantalla"
                  : hasVideo
                  ? "📹 Tu video"
                  : "🎤 Solo audio - No hay cámara"}
              </p>
            </div>

            {/* Columna derecha - Videos remotos Y Sidebar (ambos siempre en DOM) */}
            <div className="w-full lg:w-1/2">
              {/* Sidebar - Oculto cuando nadie comparte */}
              <div className={someoneIsSharing ? "block" : "hidden"}>
                <h3 className="font-semibold text-gray-700 text-center pb-2 border-b mb-3">
                  👥 Participantes
                </h3>
                <div 
                  id="sidebarVideos" 
                  className="flex flex-col gap-3 overflow-y-auto"
                  style={{ maxHeight: "70vh" }}
                />
              </div>

              {/* Grid - Oculto cuando alguien comparte */}
              <div
                id="remoteVideos"
                className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${
                  someoneIsSharing ? "hidden" : "grid"
                }`}
              />
            </div>
          </div>

          {/* Controles */}
          <div className="flex gap-3 justify-center mt-4 flex-wrap">
            <button
              onClick={handleToggleMute}
              className={`px-6 py-3 rounded-lg font-medium transition shadow-md ${
                isMuted
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : "bg-green-600 hover:bg-green-700 text-white"
              }`}
              title={isMuted ? "Activar micrófono" : "Silenciar micrófono"}
            >
              {isMuted ? "🔇 Desmutear" : "🔊 Mutear"}
            </button>

            {hasVideo && (
              <button
                onClick={handleToggleVideo}
                disabled={isScreenSharing}
                className={`px-6 py-3 rounded-lg font-medium transition shadow-md ${
                  isVideoOff || isScreenSharing
                    ? "bg-red-600 hover:bg-red-700 text-white"
                    : "bg-green-600 hover:bg-green-700 text-white"
                } ${isScreenSharing ? "opacity-50 cursor-not-allowed" : ""}`}
                title={
                  isScreenSharing
                    ? "No disponible mientras compartes pantalla"
                    : isVideoOff
                    ? "Activar cámara"
                    : "Desactivar cámara"
                }
              >
                {isVideoOff || isScreenSharing ? "📵 Cámara Off" : "📹 Cámara On"}
              </button>
            )}

            <button
              onClick={handleToggleScreenShare}
              disabled={someoneIsSharing && !isScreenSharing}
              className={`px-6 py-3 rounded-lg font-medium transition shadow-md ${
                isScreenSharing
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : someoneIsSharing
                  ? "bg-gray-400 cursor-not-allowed text-white"
                  : "bg-blue-600 hover:bg-blue-700 text-white"
              }`}
              title={
                isScreenSharing
                  ? "Dejar de compartir"
                  : someoneIsSharing
                  ? "Alguien ya está compartiendo"
                  : "Compartir pantalla"
              }
            >
              {isScreenSharing ? "🛑 Detener" : "🖥️ Compartir"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}