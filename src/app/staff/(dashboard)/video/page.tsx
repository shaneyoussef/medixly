import { requireClinicalStaff } from "@/lib/staff/access";
import { StaffVideo } from "@/components/staff/StaffVideo";

export const dynamic = "force-dynamic";

export default async function StaffVideoPage() {
  await requireClinicalStaff();
  return <StaffVideo />;
}
