import { StaffVaccineBoard } from "@/components/vaccine/StaffVaccineBoard";
import { requireClinicalStaff } from "@/lib/staff/access";
import { loadVaccineBoard } from "@/lib/vaccine/staffActions";

export const dynamic = "force-dynamic";

export default async function StaffVaccinesPage() {
  await requireClinicalStaff();
  const board = await loadVaccineBoard();
  if ("error" in board) {
    return (
      <div className="card rounded-[22px] px-4 py-4">
        <h1 className="display text-[32px] leading-[34px]">Vaccines</h1>
        <p role="alert" className="mt-2 text-sm text-danger">
          {board.error}
        </p>
      </div>
    );
  }
  return <StaffVaccineBoard initial={board} />;
}
