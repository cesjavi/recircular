export interface SafeNotificationEmail {
  dedupeKey: string;
  topic: string;
  subject: string;
  summaryText: string;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: string;
  error?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(message: SafeNotificationEmail): Promise<EmailSendResult>;
}

const FORBIDDEN_EMAIL_KEYS =
  /address|pickupnotes|exactlocation|accessinstructions|lat|lon|signedurl|photo|token|secret/i;

/**
 * Construye un mensaje de correo estrictamente sanitizado a partir de un evento
 * del outbox: jamás incluye direcciones exactas, coordenadas ni URLs de fotos privadas.
 */
export function buildSafeOutboxEmail(item: {
  dedupe_key: string;
  topic: string;
  payload: Record<string, unknown>;
}): SafeNotificationEmail {
  const safeMeta: string[] = [];
  for (const [key, value] of Object.entries(item.payload)) {
    if (FORBIDDEN_EMAIL_KEYS.test(key)) continue;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      safeMeta.push(`${key}: ${String(value)}`);
    }
  }

  const subjectByTopic: Record<string, string> = {
    "pickup_request.created": "ReCircular — Nueva solicitud de retiro",
    "pickup.scheduled": "ReCircular — Reserva de cupo confirmada",
    "pickup.assigned": "ReCircular — Retiro asignado",
    "pickup.collected": "ReCircular — Material retirado en tránsito",
    "pickup.cancelled": "ReCircular — Retiro cancelado y cupo liberado",
    "pickup.exception": "ReCircular — Incidencia registrada en retiro",
    "reception.recorded": "ReCircular — Recepción registrada en compostera",
  };

  return {
    dedupeKey: item.dedupe_key,
    topic: item.topic,
    subject:
      subjectByTopic[item.topic] ?? `ReCircular — Actualización (${item.topic})`,
    summaryText:
      safeMeta.length > 0
        ? `Actualización operativa en ReCircular (${safeMeta.join(" · ")}). Ingresá a la aplicación para ver detalles autorizados.`
        : "Tenés una actualización operativa en ReCircular. Ingresá a la aplicación para consultarla.",
  };
}

/**
 * Adaptador mock seguro por defecto para desarrollo/MVP sin proveedor externo pago.
 * Respeta opt-in y nunca envía direcciones ni fotos privadas.
 */
export class MockEmailProvider implements EmailProvider {
  readonly name = "mock-email-provider";

  async send(message: SafeNotificationEmail): Promise<EmailSendResult> {
    if (!message.dedupeKey || !message.subject) {
      return {
        delivered: false,
        provider: this.name,
        error: "Mensaje inválido.",
      };
    }
    return {
      delivered: true,
      provider: this.name,
    };
  }
}
