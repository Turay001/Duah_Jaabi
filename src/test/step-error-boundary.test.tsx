import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StepErrorBoundary } from "@/components/step-error-boundary";

function ExplodingStep({ fail }: { fail: boolean }) {
  if (fail) throw new Error("Lazy step failed to load");
  return <p>Registration form ready</p>;
}

describe("StepErrorBoundary", () => {
  it("shows a recoverable message instead of crashing the registration page", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { rerender } = render(
        <StepErrorBoundary resetKey="step-1">
          <ExplodingStep fail />
        </StepErrorBoundary>,
      );

      expect(screen.getByText("This page could not be loaded")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();

      rerender(
        <StepErrorBoundary resetKey="step-1">
          <ExplodingStep fail={false} />
        </StepErrorBoundary>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(screen.getByText("Registration form ready")).toBeTruthy();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("clears the error when the step changes", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      function Harness() {
        const [step, setStep] = useState(1);
        return (
          <>
            <button type="button" onClick={() => setStep(2)}>
              Next step
            </button>
            <StepErrorBoundary resetKey={step}>
              <ExplodingStep fail={step === 1} />
            </StepErrorBoundary>
          </>
        );
      }
      render(<Harness />);
      expect(screen.getByText("This page could not be loaded")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Next step" }));
      expect(screen.getByText("Registration form ready")).toBeTruthy();
    } finally {
      consoleError.mockRestore();
    }
  });
});
