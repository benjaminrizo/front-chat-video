import { useEffect, useState } from "react";
import Chat from "./chat/Chat";
import Interaction from "./interaction/Interaction";

const Home: React.FC = () => {
  const [someoneIsSharing, setSomeoneIsSharing] = useState(false);

  useEffect(() => {
    const handleScreenShare = (event: Event) => {
      const customEvent = event as CustomEvent<{ isSharing: boolean }>;
      setSomeoneIsSharing(customEvent.detail?.isSharing || false);
    };
    
    window.addEventListener('screenShareStatusChanged', handleScreenShare);
    return () => window.removeEventListener('screenShareStatusChanged', handleScreenShare);
  }, []);

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className={`mx-auto transition-all duration-300 ${
        someoneIsSharing ? 'max-w-[1920px]' : 'max-w-[1800px]'
      }`}>
        <h1 className="text-2xl md:text-3xl font-bold text-center text-purple-600 mb-4">
          EISC Meet - Chat y Video en Tiempo Real
        </h1>

        <div className="flex gap-4 w-full">
          {/* Área de Video - Se expande cuando hay screen share */}
          <div className={`bg-white p-4 rounded-xl shadow-lg border border-gray-300 transition-all ${
            someoneIsSharing ? 'flex-1' : 'flex-1'
          }`}>
            <h2 className="text-xl font-semibold text-center text-gray-800 mb-3">
              📹 Video Conferencia
            </h2>
            <Interaction />
          </div>

          {/* Chat - Mantiene su ancho fijo */}
          <div className="w-80 flex flex-col gap-3 bg-white p-4 rounded-xl shadow-lg border border-gray-300">
            <h2 className="text-lg font-semibold text-center text-gray-800">
              💬 Chat
            </h2>
            <Chat />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;