// fast-check for Worker tests. apps/worker does not depend on fast-check, and this lane adds no
// dependencies, so the Worker's property tests import it through the engine package, where it is
// already installed. Replace with a direct devDependency if the Worker package gains one.
export { fc, test } from "@fast-check/vitest";
