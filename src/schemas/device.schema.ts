import { z } from "zod";

export const deviceSchema = z.object({
  name: z.string().min(1, "Device name is required"),
  uniqueId: z
    .string()
    .min(1, "Unique ID is required")
    .refine((val) => !/\s/.test(val), "IMEI number must not contain spaces"),
  sim: z
    .string()
    .min(1, "SIM number is required")
    .refine((val) => !/\s/.test(val), "SIM number must not contain spaces"),
  schoolId: z.string().optional(),
  branchId: z.string().optional(),
  routeObjId: z.string().optional(),
  category: z.string().min(1, "Category is required"),
  model: z.string().min(1, "Model is required"),
  driverObjId: z.string().optional(),
  speed: z.coerce.number().optional(),
  average: z.coerce.number().optional(),
  keyFeature: z.boolean(),
  subscriptionEndDate: z.string().min(1, "Subscription End Date is required"),
  password: z.string().optional(),
});

export type DeviceFormData = z.infer<typeof deviceSchema>;
