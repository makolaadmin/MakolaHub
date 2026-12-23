import { describe, expect, it } from "vitest";
import { jointPickup, type PickupTimes } from "./pickup";

const times = (over: Partial<PickupTimes>): PickupTimes => ({
  timezone: "America/Chicago",
  asap: true,
  paused: false,
  prepMinutesMin: 20,
  prepMinutesMax: 30,
  slots: ["10:00", "10:15", "10:30"],
  ...over,
});

describe("jointPickup", () => {
  it("is the outlet's own times for one part", () => {
    expect(jointPickup([{ division: "store", times: times({}) }])).toEqual({ ...times({}), closed: [] });
    expect(jointPickup([])).toBeNull();
  });

  it("waits for the slowest part and offers only times that suit both", () => {
    const joint = jointPickup([
      { division: "kitchen", times: times({ slots: ["10:15", "10:30", "20:00"] }) },
      {
        division: "store",
        times: times({ prepMinutesMin: 5, prepMinutesMax: 45, slots: ["10:00", "10:30", "20:00"] }),
      },
    ])!;
    expect(joint.slots).toEqual(["10:30", "20:00"]);
    expect([joint.prepMinutesMin, joint.prepMinutesMax]).toEqual([20, 45]);
    expect(joint.asap).toBe(true);
  });

  it("offers no ASAP while one part is closed or paused, and says which", () => {
    const joint = jointPickup([
      { division: "kitchen", times: times({}) },
      { division: "store", times: times({ asap: false, paused: true }) },
    ])!;
    expect(joint).toMatchObject({ asap: false, paused: true, closed: ["store"] });
  });
});
