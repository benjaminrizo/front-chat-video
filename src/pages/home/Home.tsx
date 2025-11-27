import Chat from "./chat/Chat";
import Interaction from "./interaction/Interaction";

const Home: React.FC = () => {
  return (
    <div className="min-h-screen bg-gray-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl md:text-4xl font-bold text-center text-purple-600 mb-8">
          EISC Meet - Chat y Video en Tiempo Real
        </h1>

        {/* Layout principal: Video arriba, Chat abajo en móvil / Lado a lado en desktop */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 w-full">
          
          {/* Sección de Video */}
          <div className="flex flex-col gap-4 bg-white p-6 rounded-xl shadow-lg border border-gray-300">
            <h2 className="text-2xl font-semibold text-center text-gray-800 mb-4">
              📹 Video Conferencia
            </h2>
            <Interaction />
          </div>

          {/* Sección de Chat */}
          <div className="flex flex-col gap-4 bg-white p-6 rounded-xl shadow-lg border border-gray-300 min-h-[600px]">
            <h2 className="text-2xl font-semibold text-center text-gray-800 mb-4">
              💬 Chat en Tiempo Real
            </h2>
            <Chat />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;