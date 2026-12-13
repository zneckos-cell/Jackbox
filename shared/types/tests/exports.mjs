import assert from "node:assert/strict";
import * as contracts from "@jackbox/types";
import * as drawing from "@jackbox/types/drawing";
import { FakeClock, mockDrawingServer } from "@jackbox/types/testing";

assert.equal(contracts.DrawingDocument, drawing.DrawingDocument);
assert.equal(contracts.SCHEMA_VERSION, 1);
assert.equal(drawing.FORMAT_VERSION, 1);
assert.equal("ViewerContext" in drawing, false);
assert.equal("FakeClock" in contracts, false);
assert.equal(new FakeClock(1).nowMs(), 1);
assert.equal(typeof mockDrawingServer, "function");
