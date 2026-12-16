import { redirect } from "next/navigation";

// Vaccine booking lives in the chat now: this opens its card there.
export default function VaccinesPage() {
  redirect("/chat?service=VACCINE");
}
