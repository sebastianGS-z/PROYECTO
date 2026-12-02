// Dirección del servidor del asistente con IA (Cloudflare Worker). No es secreta: la clave de Groq vive en el servidor.
// Vacía = el asistente usa solo el motor de reglas (sin IA). Ejemplo: "https://oaic-asistente-ia.SU-CUENTA.workers.dev/chat"
export const IA_URL = "https://oaic-asistente-ia.sgragedad.workers.dev/chat";

// WhatsApp del equipo para la venta directa (página directo.html). Vacío = los botones aparecen desactivados.
// El repositorio es público: el número real NO se versiona. Vive en config.local.js (ignorado por git), con una línea:
//   export const WHATSAPP_EQUIPO = "3121234567";
// Formato: 10 dígitos de México (se antepone 52) o el número completo con lada internacional.
const local = await import("./config.local.js").catch(() => ({}));
export const WHATSAPP_EQUIPO = local.WHATSAPP_EQUIPO || "";
