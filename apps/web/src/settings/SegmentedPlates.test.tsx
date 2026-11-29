import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SegmentedPlates } from "./SegmentedPlates.tsx";

afterEach(cleanup);
const OPTIONS = [{ value: "a", label: "Alpha" }, { value: "b", label: "Beta", lang: "hi" }, { value: "c", label: "Gamma" }] as const;

function Harness({ onChange = () => undefined, disabled = false }: Readonly<{ onChange?: (v: string) => void; disabled?: boolean }>) {
  const [value, setValue] = useState("a");
  return (
    <>
      <h2 id="g">Group</h2>
      <SegmentedPlates name="g" labelledBy="g" value={value} options={OPTIONS} disabled={disabled} onChange={(v) => { setValue(v); onChange(v); }} />
    </>
  );
}

describe("SegmentedPlates (lane Y)", () => {
  it("is a real radio group named by its heading, with the chosen value checked", () => {
    render(<Harness />);
    expect(screen.getByRole("radiogroup", { name: "Group" })).toBeDefined();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect((screen.getByRole("radio", { name: "Alpha" }) as HTMLInputElement).checked).toBe(true);
  });
  it("changes the value by click, and only one radio is checked", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Gamma" }));
    expect(onChange).toHaveBeenLastCalledWith("c");
    expect((screen.getByRole("radio", { name: "Gamma" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: "Alpha" }) as HTMLInputElement).checked).toBe(false);
  });
  it("marks the choice with a tick as well as a fill, so it is not colour alone", () => {
    render(<Harness />);
    const labels = document.querySelectorAll("label");
    expect(labels).toHaveLength(3);
    for (const label of labels) {
      expect(label.querySelector("svg[aria-hidden='true']")).not.toBeNull();
      expect(Number.parseInt((label as HTMLElement).style.minHeight, 10)).toBeGreaterThanOrEqual(56);
    }
    expect((screen.getByRole("radio", { name: "Alpha" }) as HTMLInputElement).closest("label")?.className).toContain("group");
  });
  it("gives an option its own language", () => {
    render(<Harness />);
    expect(screen.getByText("Beta").getAttribute("lang")).toBe("hi");
  });
  it("disables every radio when disabled", () => {
    render(<Harness disabled />);
    for (const radio of screen.getAllByRole("radio")) expect((radio as HTMLInputElement).disabled).toBe(true);
  });
});
