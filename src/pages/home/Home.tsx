import Chat from "./chat/Chat";
import Interaction from "./interaction/Interaction";

const Home: React.FC = () => {
  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-[1800px] mx-auto">
        <h1 className="text-2xl md:text-3xl font-bold text-center text-purple-600 mb-4">
          EISC Meet - Chat y Video en Tiempo Real
        </h1>

        <div className="flex gap-4 w-full">
          <div className="flex-1 bg-white p-4 rounded-xl shadow-lg border border-gray-300">
            <h2 className="text-xl font-semibold text-center text-gray-800 mb-3">
              📹 Video Conferencia
            </h2>
            <Interaction />
          </div>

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
