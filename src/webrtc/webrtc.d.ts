// src/webrtc/webrtc.d.ts
export function initWebRTC(): Promise<void>;
export function disableOutgoingStream(): void;
export function enableOutgoingStream(): void;
export function toggleAudio(muted: boolean): void;
export function toggleVideo(videoOff: boolean): void;
export function startScreenShare(): Promise<boolean>;
export function stopScreenShare(): void;
export function getScreenSharingStatus(): { isSharing: boolean; sharingPeerId: string | null };

// 🔥 NUEVAS funciones exportadas
export function getLocalMediaStream(): MediaStream | null;
export function getCameraStream(): MediaStream | null;