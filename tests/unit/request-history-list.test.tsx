import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RequestHistoryList } from "@/components/requests/RequestHistoryList";
import type { PatientRequest } from "@/lib/requests/history";

const now = Date.now();
const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
const request = (reference: string, daysAgo: number, status: PatientRequest["status"]): PatientRequest => ({
  id: reference,
  reference,
  serviceId: "REFILL",
  status,
  submittedAt: iso(daysAgo),
  updatedAt: iso(daysAgo),
});

describe("RequestHistoryList", () => {
  it("groups the patient's requests by date with status in the patient's words", () => {
    render(
      <RequestHistoryList
        requests={[request("MX-AAAAA", 0, "READY"), request("MX-BBBBB", 30, "COMPLETED")]}
      />,
    );
    const list = screen.getByTestId("request-history");
    expect(within(list).getByText("Today")).toBeInTheDocument();
    expect(within(list).getByText("Earlier")).toBeInTheDocument();
    expect(within(list).getByText(/Ready · MX-AAAAA/)).toBeInTheDocument();
    expect(within(list).getByText(/Completed · MX-BBBBB/)).toBeInTheDocument();
    expect(within(list).queryByText("This week")).not.toBeInTheDocument();
  });

  it("says so when there are none", () => {
    render(<RequestHistoryList requests={[]} />);
    expect(screen.getByText(/no requests yet/i)).toBeInTheDocument();
  });
});
