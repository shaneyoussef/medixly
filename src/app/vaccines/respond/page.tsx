import { redirect } from "next/navigation";

// Older messages linked here. Replies now happen on the vaccine card in the chat.
export default function VaccineRespondPage() {
  redirect("/chat?service=VACCINE");
}
