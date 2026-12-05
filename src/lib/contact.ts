// Reception contact details, sourced from VITE_WHATSAPP_NUMBER (see .env).
const number = (import.meta.env.VITE_WHATSAPP_NUMBER ?? '').replace(/\D/g, '');

// Opens a WhatsApp chat with reception; pass text to prefill the message.
export function whatsappHref(text?: string): string {
  const base = `https://wa.me/${number}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export const receptionTelHref = `tel:+${number}`;

// 260766742187 -> +260 76 674 2187
export const receptionPhoneDisplay = number
  ? `+${number.slice(0, 3)} ${number.slice(3, 5)} ${number.slice(5, 8)} ${number.slice(8)}`.trim()
  : '';
