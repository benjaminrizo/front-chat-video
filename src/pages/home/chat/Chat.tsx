import React, { useEffect, useRef, useState } from "react";
import { socket } from "../../../sockets/socketManager";

type ChatMessage = {
  userId: string;
  message: string;
  timestamp: string;
};

const Chat: React.FC = () => {
  const usernameRef = useRef(
    `user-${Math.random().toString(36).slice(2, 8)}`
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState("");

  useEffect(() => {
    socket.emit("newUser", usernameRef.current);
  }, []);

  useEffect(() => {
    const handleIncomingMessage = (payload: ChatMessage) => {
      setMessages(prev => [...prev, payload]);
    };

    socket.on("chat:message", handleIncomingMessage);

    return () => {
      socket.off("chat:message", handleIncomingMessage);
    };
  }, []);

  const handleSendMessage = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedMessage = messageDraft.trim();

    if (!trimmedMessage) {
      return;
    }

    socket.emit("chat:message", {
      userId: usernameRef.current,
      message: trimmedMessage
    });

    setMessageDraft("");
  };

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Área de mensajes con fondo claro */}
      <div 
        className="flex-1 min-h-[400px] max-h-[600px] rounded-lg border-2 border-gray-300 p-4 overflow-y-auto flex flex-col gap-3"
        style={{ backgroundColor: '#f9fafb' }}
      >
        {messages.length === 0 ? (
          <p className="text-center mt-8" style={{ color: '#6b7280' }}>
            Aquí verás los mensajes del chat...
          </p>
        ) : (
          messages.map((msg, index) => {
            const isOwn = msg.userId === usernameRef.current;
            const time = new Date(msg.timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit"
            });

            return (
              <div
                key={`${msg.timestamp}-${index}`}
                className={`flex ${isOwn ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[75%] rounded-lg px-3 py-2 text-sm`}
                  style={isOwn ? {
                    backgroundColor: '#9333ea',
                    color: '#ffffff',
                    textAlign: 'right'
                  } : {
                    backgroundColor: '#e5e7eb',
                    color: '#111827'
                  }}
                >
                  <div style={{ fontSize: '0.75rem', opacity: 0.7, marginBottom: '0.25rem' }}>
                    {msg.userId} · {time}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {msg.message}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Formulario de envío */}
      <form
        onSubmit={handleSendMessage}
        className="flex gap-2 w-full"
      >
        <input
          className="flex-1 rounded-lg border-2 border-gray-300 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
          style={{ backgroundColor: '#ffffff', color: '#111827' }}
          placeholder="Escribe tu mensaje aquí..."
          value={messageDraft}
          onChange={event => setMessageDraft(event.target.value)}
        />
        <button 
          type="submit"
          className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg font-medium transition"
        >
          Enviar
        </button>
      </form>
    </div>
  );
};

export default Chat;