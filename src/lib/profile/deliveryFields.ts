import {
  MAX_ADDRESS_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PHONE_LENGTH,
  normalizeLine,
  type RefillDelivery,
} from "@/lib/chat/refill";

/** Columns written to the patient's own profile. A blank field is stored as null. */
export function deliveryProfileColumns(delivery: RefillDelivery): {
  delivery_phone: string | null;
  delivery_address: string | null;
  delivery_notes: string | null;
} {
  return {
    delivery_phone: blank(normalizeLine(delivery.phone, MAX_PHONE_LENGTH)),
    delivery_address: blank(normalizeLine(delivery.address, MAX_ADDRESS_LENGTH)),
    delivery_notes: blank(normalizeLine(delivery.notes, MAX_NOTES_LENGTH)),
  };
}

function blank(value: string): string | null {
  return value.length === 0 ? null : value;
}
