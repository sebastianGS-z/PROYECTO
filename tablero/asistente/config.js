// Dirección del servidor del asistente con IA (Cloudflare Worker). No es secreta: la clave de Groq vive en el servidor.
// Vacía = el asistente usa solo el motor de reglas (sin IA). Ejemplo: "https://oaic-asistente-ia.SU-CUENTA.workers.dev/chat"
export const IA_URL = "https://oaic-asistente-ia.sgragedad.workers.dev/chat";
