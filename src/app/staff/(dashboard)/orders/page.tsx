import { requireClinicalStaff } from "@/lib/staff/access";
import { StaffPlaceholder } from "@/components/staff/StaffPlaceholder";

export const dynamic = "force-dynamic";

export default async function StaffOrdersPage() {
  await requireClinicalStaff();
  return <StaffPlaceholder title="Orders" />;
}
