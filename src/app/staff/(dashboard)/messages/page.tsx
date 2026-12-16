import { EncryptedInbox } from "@/components/staff/EncryptedInbox";
import { loadChatConversations } from "@/lib/chat/inbox";
import { requireClinicalStaff } from "@/lib/staff/access";

export const dynamic = "force-dynamic";

export default async function StaffMessagesPage() {
  const member = await requireClinicalStaff();

  if (member.isDemo) {
    return (
      <EncryptedInbox
        userId={null}
        displayName={member.displayName}
        conversations={[{ id: "demo", title: "Patient preview" }]}
        unavailable={false}
      />
    );
  }

  const loaded = await loadChatConversations();
  return (
    <EncryptedInbox
      userId={member.userId}
      displayName={member.displayName}
      conversations={loaded.ok ? loaded.conversations : []}
      unavailable={!loaded.ok}
    />
  );
}
