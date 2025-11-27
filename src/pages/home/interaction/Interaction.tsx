import { useState, useCallback } from "react";
import { initWebRTC, toggleAudio, toggleVideo } from "../../../webrtc/webrtc";

/**
 * Component for controlling voice/video input/output.
 * @returns {JSX.Element} The JSX.Element containing the voice control buttons.
 */
export default function Interaction() {
  const [isConnected, setIsConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [hasVideo, setHasVideo] = useState(true);

  // Function to start connection
  const connect = useCallback(async () => {
    setIsConnected(true);
    try {
      await initWebRTC();
      
      // Verificar si hay video disponible
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true }).catch(() => null);
      if (stream) {
        setHasVideo(stream.getVideoTracks().length > 0);
        stream.getTracks().forEach(track => track.stop());
      } else {
        setHasVideo(false);
      }
    } catch (error) {
      console.error("Error al conectar:", error);
    }
  }, []);

  // Function to toggle mute
  const handleToggleMute = useCallback(() => {
    const newMutedState = !isMuted;
    setIsMuted(newMutedState);
    toggleAudio(newMutedState);
  }, [isMuted]);

  // Function to toggle video
  const handleToggleVideo = useCallback(() => {
    const newVideoState = !isVideoOff;
    setIsVideoOff(newVideoState);
    toggleVideo(newVideoState);
  }, [isVideoOff]);

  return (
    <div className="flex flex-col gap-4 items-center">
      {/* Botón de conectar - Mostrar SOLO si no está conectado */}
      {!isConnected && (
        <button
          onClick={connect}
          className="bg-purple-600 hover:bg-purple-700 text-white px-8 py-4 rounded-lg font-bold text-lg transition shadow-lg"
        >
          🎤 Conectar y Hablar
        </button>
      )}

      {/* Mostrar video y controles SOLO cuando está conectado */}
      {isConnected && (
        <>
          {/* Video local o placeholder de audio */}
          <div className="w-full max-w-md">
            <div className="relative">
              <video
                id="localVideo"
                autoPlay
                playsInline
                muted
                className="w-full rounded-lg border-2 border-purple-600 bg-gray-900"
                style={{ display: hasVideo ? 'block' : 'none' }}
              />
              {!hasVideo && (
                <div 
                  className="w-full h-64 rounded-lg border-2 border-purple-600 flex items-center justify-center text-white text-6xl"
                  style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' }}
                >
                  🎤
                </div>
              )}
            </div>
            <p className="text-center text-sm text-gray-500 mt-2">
              {hasVideo ? "Tu video" : "Solo audio - No hay cámara"}
            </p>
          </div>

          {/* Videos/audios remotos */}
          <div id="remoteVideos" className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full"></div>

          {/* Botones de control */}
          <div className="flex gap-3">
            <button
              onClick={handleToggleMute}
              className={`px-6 py-3 rounded-lg font-medium transition ${
                isMuted
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : "bg-green-600 hover:bg-green-700 text-white"
              }`}
            >
              {isMuted ? "🔇 Desmutear" : "🔊 Mutear"}
            </button>

            {hasVideo && (
              <button
                onClick={handleToggleVideo}
                className={`px-6 py-3 rounded-lg font-medium transition ${
                  isVideoOff
                    ? "bg-red-600 hover:bg-red-700 text-white"
                    : "bg-green-600 hover:bg-green-700 text-white"
                }`}
              >
                {isVideoOff ? "📹 Encender Cámara" : "📵 Apagar Cámara"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}