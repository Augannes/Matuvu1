import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Field, Input, MoneyInput } from "../src/components/ui";

describe("Field", () => {
  it("associates the label with its control (accessibility)", () => {
    render(<Field label="Nom complet" required><Input /></Field>);
    expect(screen.getByLabelText(/Nom complet/)).toBeInstanceOf(HTMLInputElement);
  });
});

function MoneyHarness() {
  const [v, setV] = useState<number | null>(847750);
  return (<><Field label="Montant"><MoneyInput value={v} onChange={setV} /></Field><output>{String(v)}</output></>);
}

describe("MoneyInput", () => {
  it("shows the cents value and reports typed amounts in cents", () => {
    render(<MoneyHarness />);
    const input = screen.getByLabelText("Montant") as HTMLInputElement;
    expect(input.value).toBe("8477,50");
    fireEvent.change(input, { target: { value: "1 000,25" } });
    expect(screen.getByRole("status").textContent).toBe("100025");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("MoneyInput invalid text", () => {
  it("keeps the text, keeps the last valid value and blocks form submission", () => {
    render(<MoneyHarness />);
    const input = screen.getByLabelText("Montant") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "12,345" } });
    expect(input.value).toBe("12,345");
    expect(screen.getByRole("status").textContent).toBe("847750");
    expect(input.validity.valid).toBe(false);
    fireEvent.change(input, { target: { value: "12,34" } });
    expect(input.validity.valid).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("1234");
  });
});
