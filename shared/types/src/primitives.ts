import { z } from "zod";

export const id = <Name extends string>() => z.uuid().brand<Name>();
export const Revision = z.int().nonnegative();
export const Timestamp = z.int().min(0).max(8_640_000_000_000_000);
export const plainText = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .regex(/^[^<>\p{Cc}\p{Cf}]+$/u);

export const DrawingId = id<"DrawingId">();
export type DrawingId = z.infer<typeof DrawingId>;
export const LayerId = id<"LayerId">();
export type LayerId = z.infer<typeof LayerId>;
export const OperationId = id<"OperationId">();
export type OperationId = z.infer<typeof OperationId>;
