import Chat from "./chat/Chat";
import Interaction from "./interaction/Interaction";

const Home: React.FC = () => {
  return (
    <div className="h-screen bg-gray-100 p-4 md:p-6 flex flex-col">
      <div className="max-w-7xl mx-auto w-full flex flex-col flex-1">
        <h1 className="text-2xl md:text-3xl font-bold text-center text-purple-600 mb-4">
          EISC Meet - Chat y Video en Tiempo Real
        </h1>

        {/* Layout principal */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 w-full flex-1 overflow-hidden">
          
          {/* Sección de Video */}
          <div className="flex flex-col bg-white p-4 rounded-xl shadow-lg border border-gray-300 overflow-hidden">
            <h2 className="text-lg font-semibold text-center text-gray-800 mb-2">
              📹 Video Conferencia
            </h2>
            <div className="flex-1 overflow-hidden">
              <Interaction />
            </div>
          </div>

          {/* Sección de Chat */}
          <div className="flex flex-col bg-white p-4 rounded-xl shadow-lg border border-gray-300 overflow-hidden">
            <h2 className="text-lg font-semibold text-center text-gray-800 mb-2">
              💬 Chat en Tiempo Real
            </h2>
            <div className="flex-1 overflow-hidden">
              <Chat />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;