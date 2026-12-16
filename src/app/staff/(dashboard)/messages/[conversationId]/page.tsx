import { redirect } from "next/navigation";
import { StaffThread } from "@/components/staff/StaffThread";
import { requireClinicalStaff } from "@/lib/staff/access";

export const dynamic = "force-dynamic";

export default async function StaffConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const member = await requireClinicalStaff();
  const { conversationId } = await params;

  if (member.isDemo && conversationId !== "demo") redirect("/staff/messages");
  if (!member.isDemo && conversationId === "demo") redirect("/staff/messages");

  return (
    <StaffThread
      conversationId={conversationId}
      userId={member.isDemo ? null : member.userId}
      displayName={member.displayName}
    />
  );
}
