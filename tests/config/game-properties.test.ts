import { GameProperties } from "../../cdk/config";

const base = { name: "TestGame", containerImage: "img:latest", containerPath: "/data" };

test("default webhook fields", () => {
  const props = new GameProperties(base);
  expect(props.webhookEnabled).toBe(false);
  expect(props.idleShutdownMinutes).toBe(20);
});

test("idle shutdown minutes can be set", () => {
  expect(new GameProperties({ ...base, idleShutdownMinutes: 15 }).idleShutdownMinutes).toBe(15);
});

test("service and instance defaults", () => {
  const props = new GameProperties(base);
  expect(props.serviceType).toBe("EC2");
  expect(props.instanceType).toBe("t3a.large");
  expect(props.maxMibMemory).toBe(3072);
  expect(props.ports).toEqual([]);
});
